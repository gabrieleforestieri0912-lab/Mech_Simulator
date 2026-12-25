import { useEffect, useMemo, useRef } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getPilot } from '@/data/crew'
import { getChassis } from '@/data/partsCatalog'
import { playerIntegrity } from '@/field/damage'
import { ALARM_ON, alarmGlow, isCritical } from '@/field/alarm'
import { EJECT_THRESHOLD, field, pushMessage, useFieldStore } from '@/field/fieldState'
import { useRideStore } from '@/field/hijack'
import { drawArmament, drawCautions, drawClock, drawCondition, drawNavigation, drawStores } from '@/field/instruments'
import { worldKmh } from '@/lib/scale'
import { sound } from '@/audio/engine'
import { drawingHeld, useBootStore } from '@/store/useBootStore'
import { useHangarStore } from '@/store/useHangarStore'
import { usePilotPoses } from '../pilotPoses'
import { warmDraw } from '../SceneWarmup'
import { COCKPIT_SHELL } from '../parts/ChassisModel'
import { useWhip } from '../parts/motion'
import { CAUTION_FRAMES, DIALS, FAN, SCREENS, SIDE_FRAMES, STICK_BASE, getAlarmLamps, getCabin, getCabinGlow, getCrack, getPapers, getSmudges, getStick, needleAngle, screenRotation, type ScreenFrame, getPilotBody } from './cabinGeometry'

/* ============================================================================
 * Cabina in prima persona
 * L'abitacolo sta fermo rispetto allo scafo: girando lo sguardo si vedono i
 * fianchi, il tetto, le mani sulle cloche. Gli schermi sono veri strumenti,
 * ridisegnati a turno uno per fotogramma utile. Si accende quando la camera
 * si siede al posto di guida e sparisce nella vista esterna.
 *
 * La cabina sta in una scena sua, disegnata dopo il mondo con la profondità
 * azzerata, come le armi in mano nei giochi in prima persona: è grande quanto
 * una cabina vera, quindi più del muso di un mech in questa scala, e senza
 * questo passaggio corazze, spalle e armi del mech la attraverserebbero.
 * ========================================================================== */

/** Secondi fra un ridisegno e il successivo: ogni schermo si aggiorna otto volte al secondo. */
const REDRAW_EVERY = 1 / 32

interface Instrument {
  frame: ScreenFrame
  texture: THREE.CanvasTexture
  redraw: () => void
}

function createInstrument(frame: ScreenFrame, width: number, height: number, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): Instrument {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return {
    frame,
    texture,
    redraw: () => {
      if (!ctx) return
      draw(ctx, width, height)
      texture.needsUpdate = true
    }
  }
}

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Strisce d'emergenza spente e accese. */
const LAMP_OFF = new THREE.Color('#2b0c0a')
const LAMP_ON = new THREE.Color('#ff3a28')

/** Che cosa legge ogni quadrante, da 0 a 1. */
const DIAL_VALUE: Record<(typeof DIALS)[number]['id'], () => number> = {
  fuel: () => field.player.fuel,
  battery: () => field.player.battery,
  heat: () => Math.max(0, ...field.player.weapons.filter((state) => !state.ejected).map((state) => state.heat)),
  speed: () => worldKmh(field.player.speed) / 100
}

/** Dove il vetro si crepa, e sotto quale integrità. */
const CRACKS: Array<{ below: number; position: [number, number, number]; size: number; turn: number }> = [
  { below: 0.75, position: [0.42, 0.16, 0.9], size: 0.5, turn: 0.4 },
  { below: 0.5, position: [-0.46, 0.08, 0.92], size: 0.6, turn: 2.1 },
  { below: 0.3, position: [0.14, 0.3, 0.86], size: 0.6, turn: 4 }
]

/** Lancetta con il perno nell'origine, e pala del ventilatore. */
const NEEDLE = new THREE.BoxGeometry(0.0026, 0.04, 0.0015).translate(0, 0.013, 0)
const BLADE = new THREE.PlaneGeometry(0.02, 0.036).rotateY(0.5).translate(0, 0.024, 0)

export function CockpitInterior() {
  const phase = useFieldStore((state) => state.phase)
  if (phase === 'idle') return null
  return <Cabin />
}

function Cabin() {
  const scene = useThree((state) => state.scene)
  const cabinScene = useMemo(() => new THREE.Scene(), [])
  const bayId = useHangarStore((state) => state.activeBay)
  // La cabina è quella del mech guidato: anche di uno rubato.
  const rideChassis = useRideStore((state) => state.ride?.loadout.chassisId)
  const style = useHangarStore((state) => getChassis(rideChassis ?? state.bays[state.activeBay - 1]?.loadout.chassisId)?.style ?? 'model')
  const figures = usePilotPoses()
  // Busto e gambe che il pilota vede sotto di sé hanno i colori di chi siede in quel mech.
  const pilot = useHangarStore((state) => getPilot(state.bays[state.activeBay - 1]?.loadout.pilotId))
  const root = useRef<THREE.Group>(null)
  const left = useRef<THREE.Mesh>(null)
  const right = useRef<THREE.Mesh>(null)
  const cracks = useRef<Array<THREE.Mesh | null>>([])
  const tag = useRef<THREE.Group>(null)
  const needles = useRef<Array<THREE.Mesh | null>>([])
  const blades = useRef<THREE.Group>(null)
  useWhip(tag)

  const instruments = useMemo(
    () => [
      createInstrument(SCREENS.condition, 512, 355, drawCondition),
      createInstrument(SCREENS.navigation, 512, 355, drawNavigation),
      createInstrument(SCREENS.armament, 512, 355, drawArmament),
      createInstrument(CAUTION_FRAMES[0], 410, 48, (ctx, width, height) => drawCautions(ctx, width, height, 0)),
      createInstrument(CAUTION_FRAMES[1], 410, 48, (ctx, width, height) => drawCautions(ctx, width, height, 1)),
      createInstrument(SIDE_FRAMES.stores, 380, 150, drawStores),
      createInstrument(SIDE_FRAMES.clock, 380, 150, drawClock)
    ],
    []
  )
  const shell = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), [])
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }), [])
  const lamps = useMemo(() => new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), [])
  /** Condizioni critiche, e da quando. */
  const critical = useRef({ on: false, since: 0 })
  useEffect(
    () => () => {
      for (const { texture } of instruments) texture.dispose()
      shell.dispose()
      glow.dispose()
      lamps.dispose()
    },
    [instruments, shell, glow, lamps]
  )

  const clock = useRef({ redraw: 0, turn: 0, survey: 0 })
  const hands = useRef({ forward: 0, turn: 0, yaw: 0, pitch: 0, lastYaw: 0, lastPitch: 0, grip: 0 })
  const shells = useRef<THREE.Object3D[]>([])

  // Uscendo dalla cabina il guscio esterno del mech torna visibile e il suono si riapre.
  useEffect(
    () => () => {
      for (const object of shells.current) object.visible = true
      sound.setCabin(false)
      field.cabin.alarm = false
    },
    []
  )

  useFrame((_, rawDelta) => {
    const group = root.current
    if (!group) return
    const delta = Math.min(rawDelta, 0.1)
    const { active, position, heading } = field.cabin
    group.visible = active
    sound.setCabin(active)

    // Allarme: la soglia si segue sempre, ma suona e lampeggia solo per chi sta seduto qui dentro.
    const integrity = playerIntegrity()
    const danger = critical.current
    const before = danger.on
    danger.on = isCritical(before, integrity)
    if (danger.on && !before) {
      danger.since = field.time
      if (active) pushMessage(`Integrità sotto il ${ALARM_ON * 100}%: ripara, o lanciati quando vuoi. Sotto il ${EJECT_THRESHOLD * 100}% il mech non si può più recuperare, a zero cede`, 'critical')
    }
    field.cabin.alarm = active && danger.on

    // Da dentro il muso esterno non si deve vedere: coprirebbe la plancia.
    clock.current.survey -= delta
    if (clock.current.survey <= 0) {
      clock.current.survey = 0.5
      const found: THREE.Object3D[] = []
      scene.getObjectByName(`mecha-bay${bayId}`)?.parent?.traverse((object) => object.name === COCKPIT_SHELL && found.push(object))
      shells.current = found
    }
    for (const object of shells.current) object.visible = !active
    if (!active) return

    const tremor = Math.min(1, field.player.speed / 5) * 0.0016
    group.position.copy(position)
    group.position.y += Math.sin(field.time * 47) * tremor
    group.rotation.set(Math.sin(field.time * 39) * tremor, heading, Math.sin(field.time * 31) * tremor)

    /* ------------------------------- Comandi -------------------------------- */
    const h = hands.current
    const ease = 1 - Math.exp(-delta * 12)
    h.forward += (field.input.forward - h.forward) * ease
    // La cloche sinistra va di lato sia per lo spostamento laterale sia per la virata a mano.
    h.turn += (THREE.MathUtils.clamp(field.input.strafe + field.input.turn, -1, 1) - h.turn) * ease
    // La cloche destra segue quanto in fretta si sposta lo sguardo, non dove punta.
    const rate = (now: number, before: number) => THREE.MathUtils.clamp((now - before) / Math.max(1e-3, delta) / 2.5, -1, 1)
    h.yaw += (rate(field.look.yaw, h.lastYaw) - h.yaw) * ease
    h.pitch += (rate(field.look.pitch, h.lastPitch) - h.pitch) * ease
    h.lastYaw = field.look.yaw
    h.lastPitch = field.look.pitch
    h.grip += ((field.input.trigger || field.input.fireAll ? 1 : 0) - h.grip) * (1 - Math.exp(-delta * 30))
    left.current?.rotation.set(h.forward * 0.28, 0, -h.turn * 0.24)
    right.current?.rotation.set(-h.pitch * 0.22 + h.grip * 0.03, 0, -h.yaw * 0.24)
    if (right.current) right.current.position.y = STICK_BASE[1] - h.grip * 0.004

    // Lancette con la loro inerzia, e un fremito quando il mech cammina.
    DIALS.forEach(({ id }, index) => {
      const needle = needles.current[index]
      if (!needle) return
      const want = needleAngle(DIAL_VALUE[id]()) + Math.sin(field.time * 43 + index * 2) * tremor * 9
      needle.rotation.z += (want - needle.rotation.z) * (1 - Math.exp(-delta * 7))
    })
    // Il ventilatore va a batteria: con quella scarica si ferma.
    if (blades.current) blades.current.rotation.z -= delta * 26 * Math.min(1, field.player.battery * 4)

    CRACKS.forEach(({ below }, index) => {
      const mesh = cracks.current[index]
      if (mesh) mesh.visible = integrity < below
    })

    // Sole dentro la cabina quando esplode qualcosa, e luce rossa d'emergenza con l'allarme.
    const alarm = danger.on ? alarmGlow(field.time - danger.since, REDUCED_MOTION) : 0
    lamps.color.lerpColors(LAMP_OFF, LAMP_ON, alarm)
    const struck = Math.max(0, 1 - (field.time - field.player.lastHit.at) * 5) * 0.5
    shell.color.setRGB(1 + struck + alarm * 0.4, 1 + struck - alarm * 0.82, 1 + struck - alarm * 0.84)
    // Le pareti di strumenti tremolano appena, e calano con la batteria.
    const power = 0.55 + 0.45 * Math.min(1, field.player.battery * 3)
    glow.color.setScalar(power * (0.94 + Math.sin(field.time * 23) * 0.03 + Math.sin(field.time * 7.3) * 0.03))

    clock.current.redraw -= delta
    if (clock.current.redraw <= 0) {
      clock.current.redraw = REDRAW_EVERY
      instruments[clock.current.turn].redraw()
      clock.current.turn = (clock.current.turn + 1) % instruments.length
    }
  })

  // Priorità 1: da qui in poi il disegno lo fa questo componente. Prima il mondo, poi sopra la cabina.
  const warmed = useRef(false)
  useFrame(({ gl, camera }) => {
    const { stage } = useBootStore.getState()
    if (drawingHeld(stage)) return
    // Un disegno a vuoto sotto la copertina: la prima volta in cabina, a sgancio in corso, non si ferma.
    if (stage === 'settle' && !warmed.current && root.current) {
      warmed.current = true
      warmDraw(gl, cabinScene, camera, root.current)
    }
    gl.render(scene, camera)
    if (!field.cabin.active) return
    const autoClear = gl.autoClear
    gl.autoClear = false
    gl.clearDepth()
    gl.render(cabinScene, camera)
    gl.autoClear = autoClear
  }, 1)

  return createPortal(
    <group ref={root} visible={false} name="cabin">
      <mesh geometry={getCabin(style)} material={shell} frustumCulled={false} />
      <mesh geometry={getCabinGlow()} material={glow} frustumCulled={false} />
      <mesh geometry={getAlarmLamps()} material={lamps} frustumCulled={false} />
      <mesh geometry={getPilotBody(figures.seduto, pilot)} material={shell} frustumCulled={false} />
      {/* Le cloche, con mano e avambraccio del pilota stretti sopra: si muovono insieme. */}
      <mesh ref={left} geometry={getStick(1, pilot)} material={shell} position={STICK_BASE} frustumCulled={false} />
      <mesh ref={right} geometry={getStick(-1, pilot)} material={shell} position={[-STICK_BASE[0], STICK_BASE[1], STICK_BASE[2]]} frustumCulled={false} />

      {instruments.map(({ frame, texture }, index) => (
        <mesh key={index} position={frame.position} rotation={screenRotation(frame)} frustumCulled={false}>
          <planeGeometry args={frame.size} />
          <meshBasicMaterial map={texture} toneMapped={false} fog={false} />
        </mesh>
      ))}

      <mesh geometry={getPapers().geometry} frustumCulled={false}>
        <meshBasicMaterial map={getPapers().texture} vertexColors transparent color="#b9bdbb" fog={false} />
      </mesh>
      {DIALS.map(({ id, frame }, index) => (
        <group key={id} position={frame.position} rotation={screenRotation(frame)}>
          <mesh ref={(node) => (needles.current[index] = node)} position={[0, 0, 0.004]} geometry={NEEDLE} frustumCulled={false}>
            <meshBasicMaterial color="#ff7a2e" fog={false} />
          </mesh>
        </group>
      ))}
      <group position={FAN.position} rotation={screenRotation(FAN)}>
        <group ref={blades}>
          {[0, 1, 2].map((k) => (
            <mesh key={k} geometry={BLADE} rotation={[0, 0, (k * Math.PI * 2) / 3]} frustumCulled={false}>
              <meshBasicMaterial color="#3b4246" fog={false} side={THREE.DoubleSide} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Piastrine appese al montante: oscillano con i passi. */}
      <group position={[0.74, 0.54, 0.5]}>
        <group ref={tag}>
          <mesh position={[0, -0.05, 0]}>
            <cylinderGeometry args={[0.0015, 0.0015, 0.1, 4]} />
            <meshBasicMaterial color="#6d7276" fog={false} />
          </mesh>
          {[0, 1].map((k) => (
            <mesh key={k} position={[k * 0.006, -0.115, k * 0.004]} rotation={[0, 0.5 + k * 0.5, k * 0.16]}>
              <boxGeometry args={[0.022, 0.036, 0.002]} />
              <meshBasicMaterial color={k ? '#8f9599' : '#70767a'} fog={false} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Vetro: polvere sempre, crepe quando il mech è messo male. */}
      <mesh position={[0, 0, 0.98]} rotation={[0.2, Math.PI, 0]} renderOrder={10}>
        <planeGeometry args={[2.1, 1.7]} />
        <meshBasicMaterial map={getSmudges()} transparent depthWrite={false} fog={false} opacity={0.4} />
      </mesh>
      {CRACKS.map((crack, index) => (
        <mesh key={index} ref={(node) => (cracks.current[index] = node)} visible={false} position={crack.position} rotation={[0.36, Math.PI, crack.turn]} renderOrder={11}>
          <planeGeometry args={[crack.size, crack.size]} />
          <meshBasicMaterial map={getCrack()} transparent depthWrite={false} fog={false} />
        </mesh>
      ))}
    </group>,
    cabinScene
  )
}
