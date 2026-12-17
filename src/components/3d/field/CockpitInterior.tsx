import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getChassis } from '@/data/partsCatalog'
import { playerIntegrity } from '@/field/damage'
import { field, useFieldStore } from '@/field/fieldState'
import { drawArmament, drawCautions, drawCondition, drawNavigation } from '@/field/instruments'
import { sound } from '@/audio/engine'
import { useHangarStore } from '@/store/useHangarStore'
import { COCKPIT_SHELL } from '../parts/ChassisModel'
import { useWhip } from '../parts/motion'
import { CAUTION_FRAME, SCREENS, STICK_BASE, getCabin, getCrack, getSmudges, getStick, screenRotation, type ScreenFrame } from './cabinGeometry'

/* ============================================================================
 * Cabina in prima persona
 * L'abitacolo sta fermo rispetto allo scafo: girando lo sguardo si vedono i
 * fianchi, il tetto, le mani sulle cloche. Gli schermi sono veri strumenti,
 * ridisegnati a turno uno per fotogramma utile. Si accende quando la camera
 * si siede al posto di guida e sparisce nella vista esterna.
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

/** Dove il vetro si crepa, e sotto quale integrità. */
const CRACKS: Array<{ below: number; position: [number, number, number]; size: number; turn: number }> = [
  { below: 0.75, position: [0.42, 0.16, 0.9], size: 0.5, turn: 0.4 },
  { below: 0.5, position: [-0.46, 0.08, 0.92], size: 0.6, turn: 2.1 },
  { below: 0.3, position: [0.14, 0.3, 0.86], size: 0.6, turn: 4 }
]

export function CockpitInterior() {
  const phase = useFieldStore((state) => state.phase)
  if (phase === 'idle') return null
  return <Cabin />
}

function Cabin() {
  const scene = useThree((state) => state.scene)
  const bayId = useHangarStore((state) => state.activeBay)
  const style = useHangarStore((state) => getChassis(state.bays[state.activeBay - 1]?.loadout.chassisId)?.style ?? 'bastion')
  const root = useRef<THREE.Group>(null)
  const left = useRef<THREE.Mesh>(null)
  const right = useRef<THREE.Mesh>(null)
  const cracks = useRef<Array<THREE.Mesh | null>>([])
  const tag = useRef<THREE.Group>(null)
  useWhip(tag)

  const instruments = useMemo(
    () => [
      createInstrument(SCREENS.condition, 512, 355, drawCondition),
      createInstrument(SCREENS.navigation, 512, 355, drawNavigation),
      createInstrument(SCREENS.armament, 512, 355, drawArmament),
      createInstrument(CAUTION_FRAME, 820, 48, drawCautions)
    ],
    []
  )
  const shell = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), [])
  useEffect(
    () => () => {
      for (const { texture } of instruments) texture.dispose()
      shell.dispose()
    },
    [instruments, shell]
  )

  const clock = useRef({ redraw: 0, turn: 0, survey: 0 })
  const hands = useRef({ forward: 0, turn: 0, yaw: 0, pitch: 0, lastYaw: 0, lastPitch: 0, grip: 0 })
  const shells = useRef<THREE.Object3D[]>([])

  // Uscendo dalla cabina il guscio esterno del mech torna visibile e il suono si riapre.
  useEffect(
    () => () => {
      for (const object of shells.current) object.visible = true
      sound.setCabin(false)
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
    h.turn += (field.input.turn - h.turn) * ease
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

    const integrity = playerIntegrity()
    CRACKS.forEach(({ below }, index) => {
      const mesh = cracks.current[index]
      if (mesh) mesh.visible = integrity < below
    })

    // Sole dentro la cabina quando esplode qualcosa, e allarme rosso a fine corsa.
    const alarm = integrity < 0.25 && field.time % 1 < 0.5 ? 0.35 : 0
    const struck = Math.max(0, 1 - (field.time - field.player.lastHit.at) * 5) * 0.5
    shell.color.setRGB(1 + struck + alarm, 1 + struck - alarm * 0.4, 1 + struck - alarm * 0.4)

    clock.current.redraw -= delta
    if (clock.current.redraw <= 0) {
      clock.current.redraw = REDRAW_EVERY
      instruments[clock.current.turn].redraw()
      clock.current.turn = (clock.current.turn + 1) % instruments.length
    }
  })

  return (
    <group ref={root} visible={false} name="cabin">
      <mesh geometry={getCabin(style)} material={shell} frustumCulled={false} />
      <mesh ref={left} geometry={getStick(1)} material={shell} position={STICK_BASE} frustumCulled={false} />
      <mesh ref={right} geometry={getStick(-1)} material={shell} position={[-STICK_BASE[0], STICK_BASE[1], STICK_BASE[2]]} frustumCulled={false} />

      {instruments.map(({ frame, texture }, index) => (
        <mesh key={index} position={frame.position} rotation={screenRotation(frame)} frustumCulled={false}>
          <planeGeometry args={frame.size} />
          <meshBasicMaterial map={texture} toneMapped={false} fog={false} />
        </mesh>
      ))}

      {/* Piastrine appese alla traversa: oscillano con i passi. */}
      <group position={[0.5, 0.46, 0.64]}>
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
      <mesh position={[0, 0.16, 0.95]} rotation={[0.36, Math.PI, 0]} renderOrder={10}>
        <planeGeometry args={[1.7, 0.95]} />
        <meshBasicMaterial map={getSmudges()} transparent depthWrite={false} fog={false} opacity={0.8} />
      </mesh>
      {CRACKS.map((crack, index) => (
        <mesh key={index} ref={(node) => (cracks.current[index] = node)} visible={false} position={crack.position} rotation={[0.36, Math.PI, crack.turn]} renderOrder={11}>
          <planeGeometry args={[crack.size, crack.size]} />
          <meshBasicMaterial map={getCrack()} transparent depthWrite={false} fog={false} />
        </mesh>
      ))}
    </group>
  )
}
