import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { getBayLayout } from '@/data/bays'
import { spawnWash } from '@/field/effects'
import { CABLE_LENGTH, dropPose, field, useFieldStore } from '@/field/fieldState'
import { getStencilTexture } from '@/lib/textures'
import { useHangarStore } from '@/store/useHangarStore'
import type { PaintDefinition, Vec3 } from '@/types/mecha'
import { useMechaMaterials, type MechaMaterials } from '../materials'
import { Loft, Prism } from '../parts/Armor'
import { RivetRow } from '../parts/Greebles'
import { StaticBatch } from '../StaticBatch'

/* ============================================================================
 * Elicottero da trasporto pesante a due rotori in tandem
 * Disegno originale su misure reali: 16 m di fusoliera, rotori da 18 m che si
 * intersecano, pilone posteriore alto con le due turbine, pinne-serbatoio sui
 * fianchi, rampa di coda. Il muso si abbassa quando accelera e si alza quando
 * frena, con l'inerzia di venti tonnellate; a bassa quota il flusso dei rotori
 * spazza la polvere della piazzola.
 * ========================================================================== */

const PAINT: PaintDefinition = {
  id: 'helicopter',
  name: 'Verde aeronautico',
  primary: '#4b5239',
  secondary: '#363c2a',
  dark: '#16180f',
  accent: '#a89f80',
  lens: '#f0d9b0',
  roughness: 0.78,
  metalness: 0.08
}

const ROTOR_RADIUS = 9
/** Giri del rotore: circa 225 al minuto. */
const ROTOR_SPEED = 23
const BLADES = [0, 1, 2]
/** Secondi in cui l'elicottero si allontana dopo lo sgancio. */
const DEPARTURE_SECONDS = 14
/** Mozzi dei due rotori: quello dietro è più alto, così le pale non si toccano. */
const FRONT_HUB: Vec3 = [0, 3.45, 5.1]
const REAR_HUB: Vec3 = [0, 5.15, -6.2]
/** Sotto questa quota il flusso solleva polvere, metri. */
const WASH_HEIGHT = 34

let blurTexture: THREE.CanvasTexture | null = null

/** Le pale in moto: tre ventagli sfumati, più densi verso la punta. */
function getBlur(): THREE.CanvasTexture {
  if (blurTexture) return blurTexture
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const image = ctx.createImageData(size, size)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5
        const dy = (y + 0.5) / size - 0.5
        const radius = Math.hypot(dx, dy) * 2
        if (radius > 1 || radius < 0.08) continue
        const sector = (((Math.atan2(dy, dx) / (Math.PI * 2)) * 3 + 3) % 1) ** 2.2
        const i = (y * size + x) * 4
        // Un cerchio chiaro in punta: le estremità delle pale sono verniciate.
        const tip = radius > 0.955 && radius < 0.985
        image.data[i] = tip ? 190 : 22
        image.data[i + 1] = tip ? 170 : 23
        image.data[i + 2] = tip ? 90 : 22
        image.data[i + 3] = (tip ? 70 : 26 + sector * 78) * Math.min(1, (1 - radius) * 30)
      }
    }
    ctx.putImageData(image, 0, 0)
  }
  blurTexture = new THREE.CanvasTexture(canvas)
  blurTexture.colorSpace = THREE.SRGBColorSpace
  return blurTexture
}

function Rotor({ position, direction, phase, materials }: { position: Vec3; direction: 1 | -1; phase: number; materials: MechaMaterials }) {
  const spin = useRef<THREE.Group>(null)
  const disc = useRef<THREE.Mesh>(null)
  useFrame((_, delta) => {
    if (spin.current) spin.current.rotation.y += ROTOR_SPEED * Math.min(delta, 0.05) * direction
    // Il ventaglio gira piano: è l'impressione che lascia la pala, non la pala.
    if (disc.current) disc.current.rotation.z += 3.1 * delta * direction
  })
  return (
    <group position={position}>
      <group ref={spin} rotation={[0, phase, 0]}>
        <StaticBatch signature="rotor">
          <mesh material={materials.dark}>
            <cylinderGeometry args={[0.34, 0.46, 0.34, 16]} />
          </mesh>
          <mesh position={[0, 0.26, 0]} material={materials.steel}>
            <cylinderGeometry args={[0.16, 0.26, 0.2, 14]} />
          </mesh>
          {BLADES.map((k) => (
            <group key={k} rotation={[0, (k * Math.PI * 2) / 3, 0]}>
              {/* Cerniera, smorzatore e attacco della pala */}
              <mesh position={[0, 0.05, 0.62]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel}>
                <cylinderGeometry args={[0.1, 0.13, 0.8, 10]} />
              </mesh>
              <mesh position={[0.17, 0.02, 0.6]} rotation={[Math.PI / 2, 0, 0.25]} material={materials.dark}>
                <cylinderGeometry args={[0.045, 0.045, 0.62, 8]} />
              </mesh>
              {/* Sotto carico la pala si alza verso la punta e sta inclinata sul passo */}
              <group position={[0, 0.06, 1]} rotation={[-0.045, 0, 0.11 * direction]}>
                <Prism axis="z" bottom={[0.66, 0.085]} top={[0.6, 0.05]} height={ROTOR_RADIUS - 1.4} position={[0, 0, (ROTOR_RADIUS - 1.4) / 2]} material={materials.dark} />
                <Prism axis="z" bottom={[0.61, 0.054]} top={[0.46, 0.036]} height={0.4} position={[0, 0, ROTOR_RADIUS - 1.2]} material={materials.accent} />
              </group>
            </group>
          ))}
        </StaticBatch>
      </group>
      <mesh ref={disc} position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={7}>
        <circleGeometry args={[ROTOR_RADIUS, 48]} />
        <meshBasicMaterial map={getBlur()} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

/** Montante della vetrata, steso fra due punti. */
function Frame({ from, to, material }: { from: Vec3; to: Vec3; material: THREE.Material }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from)
    const direction = new THREE.Vector3(...to).sub(a)
    const size = direction.length()
    return {
      position: a.addScaledVector(direction, 0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
      length: size
    }
    // Gli estremi sono costanti letterali: si confrontano per valore.
  }, [from.join(), to.join()])
  return (
    <mesh position={position} quaternion={quaternion} material={material}>
      <boxGeometry args={[0.07, length, 0.07]} />
    </mesh>
  )
}

function Airframe({ materials }: { materials: MechaMaterials }) {
  return (
    <StaticBatch signature="airframe">
      {/* Fusoliera: sezione quasi quadrata, coda che sale verso la rampa, muso raccordato */}
      <Loft
        roundness={3.8}
        stations={[
          { at: -8.1, width: 2.1, height: 1.5, lift: 1.0 },
          { at: -7.2, width: 3.0, height: 2.5, lift: 0.55 },
          { at: -5.2, width: 3.6, height: 3.5, lift: 0.04 },
          { at: 4.6, width: 3.6, height: 3.5 },
          { at: 6.2, width: 3.3, height: 3.1, lift: -0.16 },
          { at: 7.4, width: 2.6, height: 2.2, lift: -0.5 },
          { at: 8.2, width: 1.6, height: 1.2, lift: -0.86 },
          { at: 8.5, width: 0.8, height: 0.6, lift: -1.0 }
        ]}
        material={materials.primary}
      />
      {/* Vetrata della cabina con i suoi montanti, e i due vetri bassi del muso */}
      <Loft
        roundness={3.4}
        stations={[
          { at: 5.5, width: 3.12, height: 1.5, lift: 0.86 },
          { at: 6.6, width: 2.98, height: 1.42, lift: 0.62 },
          { at: 7.5, width: 2.36, height: 1.06, lift: 0.18 },
          { at: 8.1, width: 1.5, height: 0.56, lift: -0.22 }
        ]}
        material={materials.canopy}
      />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Frame from={[side * 0.5, 1.42, 6.45]} to={[side * 0.44, 0.02, 8.16]} material={materials.secondary} />
          <Frame from={[side * 1.42, 1.24, 6.3]} to={[side * 1.08, 0.2, 7.62]} material={materials.secondary} />
          <Frame from={[side * 1.58, 0.35, 5.5]} to={[side * 1.16, -0.08, 7.5]} material={materials.secondary} />
          <mesh position={[side * 0.62, -1.02, 7.98]} rotation={[0.75, side * 0.35, 0]} material={materials.canopy}>
            <boxGeometry args={[0.62, 0.42, 0.04]} />
          </mesh>
        </group>
      ))}
      <Frame from={[0, 1.46, 6.45]} to={[0, 0.08, 8.2]} material={materials.secondary} />
      <Frame from={[-1.3, 1.52, 6.05]} to={[1.3, 1.52, 6.05]} material={materials.secondary} />

      {/* Pilone anteriore, dorsale dell'albero di trasmissione, pilone posteriore */}
      <Prism bottom={[2.2, 4.0]} top={[1.1, 2.1]} topShift={[0, 0.1]} height={1.5} position={[0, 2.35, 5.0]} material={materials.primary} />
      <Loft roundness={3} position={[0, 1.86, 0]} stations={[{ at: -5, width: 1.1, height: 0.7 }, { at: 3.6, width: 0.9, height: 0.6 }]} material={materials.secondary} />
      <Prism bottom={[1.9, 5.0]} top={[0.95, 2.5]} topShift={[0, -0.35]} height={3.2} position={[0, 3.25, -5.7]} material={materials.primary} />
      <Prism bottom={[1.0, 0.5]} top={[0.7, 0.3]} height={1.1} position={[0, 4.2, -7.5]} rotation={[-0.3, 0, 0]} material={materials.secondary} />

      {[-1, 1].map((side) => (
        <group key={side}>
          {/* Turbina: presa d'aria con il filtro, gondola, scarico annerito */}
          <group position={[side * 1.5, 2.75, -5.5]} rotation={[Math.PI / 2, 0, 0]}>
            <mesh material={materials.primary} castShadow>
              <cylinderGeometry args={[0.52, 0.46, 2.5, 18]} />
            </mesh>
            <mesh position={[0, 1.42, 0]} material={materials.secondary}>
              <cylinderGeometry args={[0.4, 0.56, 0.4, 18]} />
            </mesh>
            <mesh position={[0, 1.64, 0]} material={materials.dark}>
              <sphereGeometry args={[0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            <mesh position={[side * 0.16, -1.5, 0]} rotation={[0, 0, side * 0.3]} material={materials.dark}>
              <cylinderGeometry args={[0.4, 0.34, 0.7, 18, 1, true]} />
            </mesh>
          </group>
          <Prism axis={side === 1 ? 'x' : '-x'} bottom={[0.5, 1.4]} top={[0.4, 1.1]} height={0.8} position={[side * 0.95, 2.7, -5.5]} material={materials.secondary} />

          {/* Pinna laterale: serbatoi, bocchettone, fanale d'atterraggio */}
          <Loft
            roundness={2.8}
            position={[side * 1.98, -1.12, -0.6]}
            stations={[
              { at: -4.6, width: 0.4, height: 0.5 },
              { at: -3.7, width: 1.02, height: 1.2 },
              { at: 3.9, width: 1.02, height: 1.2 },
              { at: 5.0, width: 0.5, height: 0.6 }
            ]}
            material={materials.primary}
          />
          <mesh position={[side * 2.5, -0.9, 1.2]} rotation={[0, 0, Math.PI / 2]} material={materials.steel}>
            <cylinderGeometry args={[0.1, 0.1, 0.04, 12]} />
          </mesh>

          {/* Oblò bordati e porta laterale */}
          {[-3.4, -1.7, 0, 1.7].map((z) => (
            <group key={z} position={[side * 1.79, 0.55, z]} rotation={[0, 0, Math.PI / 2]}>
              <mesh material={materials.secondary}>
                <cylinderGeometry args={[0.32, 0.32, 0.06, 20]} />
              </mesh>
              <mesh position={[0, -side * 0.012, 0]} material={materials.canopy}>
                <cylinderGeometry args={[0.25, 0.25, 0.07, 20]} />
              </mesh>
            </group>
          ))}
          <Prism bottom={[0.05, 1.05]} top={[0.05, 1.0]} height={1.8} position={[side * 1.79, 0.1, 3.5]} material={materials.secondary} />
          <RivetRow from={[side * 1.81, 1.25, -4.8]} to={[side * 1.81, 1.25, 2.6]} count={22} normal="x" material={materials.dark} size={0.022} />
          <RivetRow from={[side * 1.81, -0.35, -4.8]} to={[side * 1.81, -0.35, 2.6]} count={22} normal="x" material={materials.dark} size={0.022} />

          {/* Carrello: due ruote gemellate davanti, una dietro, con l'ammortizzatore */}
          {[
            { z: 3.1, twin: true },
            { z: -4.3, twin: false }
          ].map(({ z, twin }) => (
            <group key={z} position={[side * 1.9, -2.0, z]}>
              <mesh position={[0, 0.1, 0]} material={materials.steel}>
                <cylinderGeometry args={[0.07, 0.07, 0.9, 10]} />
              </mesh>
              <Frame from={[0, 0.4, 0.5]} to={[0, -0.25, 0]} material={materials.secondary} />
              {(twin ? [-0.22, 0.22] : [0]).map((x) => (
                <group key={x} position={[x, -0.36, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <mesh material={materials.rubber} castShadow>
                    <cylinderGeometry args={[0.38, 0.38, 0.24, 20]} />
                  </mesh>
                  <mesh material={materials.steel}>
                    <cylinderGeometry args={[0.17, 0.17, 0.26, 12]} />
                  </mesh>
                </group>
              ))}
            </group>
          ))}
        </group>
      ))}

      {/* Rampa di coda chiusa, con le sue nervature */}
      <Prism bottom={[2.3, 0.1]} top={[2.0, 0.1]} height={2.5} position={[0, -0.42, -7.15]} rotation={[-0.62, 0, 0]} material={materials.secondary} />
      {[-0.6, 0, 0.6].map((x) => (
        <mesh key={x} position={[x, -0.48, -7.22]} rotation={[-0.62, 0, 0]} material={materials.dark}>
          <boxGeometry args={[0.06, 2.3, 0.08]} />
        </mesh>
      ))}
      {/* Vano del gancio, gancio baricentrico, antenne, sonda */}
      <Prism bottom={[0.8, 1.2]} top={[1.0, 1.5]} height={0.24} position={[0, -1.82, 0]} material={materials.dark} />
      <mesh position={[0, -2.05, 0]} material={materials.steel}>
        <torusGeometry args={[0.16, 0.05, 8, 16]} />
      </mesh>
      <Frame from={[0.5, 2.0, 2.4]} to={[0.5, 2.8, 2.1]} material={materials.dark} />
      <Frame from={[-0.6, -1.7, 4.2]} to={[-0.6, -2.2, 3.9]} material={materials.dark} />
      <mesh position={[0.9, -1.3, 8.1]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel}>
        <cylinderGeometry args={[0.018, 0.026, 1.1, 8]} />
      </mesh>
    </StaticBatch>
  )
}

/** Luci di via, anticollisione rossa a lampi e faro d'atterraggio. */
function Lights() {
  const beacon = useRef<THREE.Mesh>(null)
  const strobe = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime % 1.2
    if (beacon.current) beacon.current.visible = t < 0.16
    if (strobe.current) strobe.current.visible = t > 0.6 && t < 0.65
  })
  const lamp = (position: Vec3, color: string, radius = 0.09) => (
    <mesh position={position}>
      <sphereGeometry args={[radius, 10, 8]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  )
  return (
    <>
      {lamp([2.5, -1.0, 4.2], '#ff3b30')}
      {lamp([-2.5, -1.0, 4.2], '#37e06b')}
      {lamp([0, -1.45, 7.7], '#fff6dc', 0.14)}
      <mesh ref={beacon} position={[0, -1.98, -2.4]}>
        <sphereGeometry args={[0.15, 10, 8]} />
        <meshBasicMaterial color="#ff4a3d" toneMapped={false} />
      </mesh>
      <mesh ref={strobe} position={[0, 4.9, -7.6]}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
    </>
  )
}

/** Un cavo teso fra due punti del mondo, aggiornato a ogni fotogramma. */
function Cable({ cable }: { cable: { from: THREE.Vector3; to: THREE.Vector3 } }) {
  const ref = useRef<THREE.Mesh>(null)
  const scratch = useMemo(() => ({ up: new THREE.Vector3(0, 1, 0), direction: new THREE.Vector3() }), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const { up, direction } = scratch
    direction.subVectors(cable.to, cable.from)
    const length = direction.length()
    mesh.position.copy(cable.from).addScaledVector(direction, 0.5)
    mesh.scale.set(1, Math.max(0.01, length), 1)
    mesh.quaternion.setFromUnitVectors(up, direction.normalize())
  })
  return (
    <mesh ref={ref}>
      <cylinderGeometry args={[0.035, 0.035, 1, 6]} />
      <meshStandardMaterial color="#1a1b1c" roughness={0.6} metalness={0.5} />
    </mesh>
  )
}

/**
 * Elicottero dello sgancio. Segue la stessa traiettoria del mech appeso
 * (`dropPose`): arriva, si ferma sulla piazzola, cala il carico e, a cavi
 * sganciati, riprende quota e se ne va. L'assetto non è scritto: viene
 * dall'accelerazione che ha davvero.
 */
export function Helicopter() {
  const phase = useFieldStore((state) => state.phase)
  const activeBay = useHangarStore((state) => state.activeBay)
  const materials = useMechaMaterials(PAINT)
  const marking = getStencilTexture('AF 07', PAINT.accent)
  const group = useRef<THREE.Group>(null)
  const cablesGroup = useRef<THREE.Group>(null)
  const cables = useMemo(() => Array.from({ length: 4 }, () => ({ from: new THREE.Vector3(), to: new THREE.Vector3() })), [])
  const flight = useMemo(
    () => ({ pose: new THREE.Vector3(), last: new THREE.Vector3(), velocity: new THREE.Vector3(), before: new THREE.Vector3(), pitch: 0, roll: 0, fresh: 0, releasedAt: -1, wash: 0 }),
    []
  )

  useEffect(() => () => sound.setRotor(null), [])

  useFrame((_, rawDelta) => {
    const node = group.current
    if (!node || rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.1)
    const layout = getBayLayout(activeBay)
    const rig = field.playerRig
    const mechHeight = rig?.height ?? 6
    const { pose } = flight
    const sin = Math.sin(layout.yaw)
    const cos = Math.cos(layout.yaw)
    if (phase === 'drop') {
      flight.releasedAt = -1
      dropPose(field.drop.progress, layout.yaw, pose)
    } else {
      if (flight.releasedAt < 0) flight.releasedAt = field.time
      const t = field.time - flight.releasedAt
      // Alleggerito di colpo sale, poi abbassa il muso e se ne va virando.
      const run = Math.max(0, t - 1.2)
      const along = run * run * 1.5
      const aside = run ** 3 * 0.05
      pose.set(sin * along + cos * aside, 3.2 * (1 - Math.exp(-t * 1.6)) + run * 2.4, cos * along - sin * aside)
    }
    // In volo stazionario una macchina così non è mai ferma.
    const time = field.time
    const drift = phase === 'drop' ? 0.14 : 0.05
    node.position.set(
      layout.position[0] + pose.x + Math.sin(time * 0.7) * drift,
      pose.y + mechHeight + CABLE_LENGTH + 2.2 + Math.sin(time * 1.1) * drift * 0.6,
      layout.position[2] + pose.z + Math.cos(time * 0.53) * drift
    )

    const away = flight.releasedAt >= 0 ? time - flight.releasedAt : 0
    const flying = phase === 'drop' || away < DEPARTURE_SECONDS
    node.visible = flying
    if (cablesGroup.current) cablesGroup.current.visible = flying
    sound.setRotor(flying ? (node.position.toArray() as Vec3) : null)
    if (!flying) return

    // Assetto: il rotore tira dove la macchina accelera.
    flight.velocity.subVectors(node.position, flight.last).divideScalar(delta)
    flight.last.copy(node.position)
    flight.fresh += 1
    if (flight.fresh > 2 && flight.velocity.lengthSq() < 10_000) {
      const ax = (flight.velocity.x - flight.before.x) / delta
      const az = (flight.velocity.z - flight.before.z) / delta
      const forward = THREE.MathUtils.clamp(ax * sin + az * cos, -9, 9)
      const side = THREE.MathUtils.clamp(ax * cos - az * sin, -9, 9)
      const cruise = flight.velocity.x * sin + flight.velocity.z * cos
      const ease = 1 - Math.exp(-delta * 1.7)
      flight.pitch += (THREE.MathUtils.clamp(forward * 0.032 + cruise * 0.0022, -0.28, 0.3) - flight.pitch) * ease
      flight.roll += (THREE.MathUtils.clamp(-side * 0.05, -0.3, 0.3) - flight.roll) * ease
    }
    flight.before.copy(flight.velocity)
    node.rotation.set(flight.pitch + Math.sin(time * 0.9) * 0.008, layout.yaw, flight.roll + Math.sin(time * 0.61) * 0.012, 'YXZ')

    // Flusso dei rotori: più è basso, più polvere scappa dalla piazzola.
    const altitude = node.position.y
    flight.wash -= delta
    if (altitude < WASH_HEIGHT && flight.wash <= 0) {
      flight.wash = 0.045
      spawnWash(node.position, 1 - altitude / WASH_HEIGHT)
    }

    // Quattro bretelle: dal gancio alle spalle del carico, due davanti e due dietro.
    const hookY = node.position.y - 2.1
    const shoulder = (rig?.hull.width ?? 2) / 2
    const reach = (rig?.hull.depth ?? 1.2) * 0.35
    cables.forEach((cable, index) => {
      const x = index % 2 === 0 ? -1 : 1
      const z = index < 2 ? -1 : 1
      cable.from.set(node.position.x, hookY, node.position.z)
      if (phase === 'drop') {
        const px = x * shoulder
        const pz = z * reach
        cable.to.set(layout.position[0] + pose.x + px * cos + pz * sin, pose.y + mechHeight - 0.5, layout.position[2] + pose.z - px * sin + pz * cos)
      } else {
        // Sganciate, pendono e restano indietro mentre la macchina accelera.
        const trail = Math.min(0.9, away * 0.12)
        const swing = Math.sin(time * 2.3 + index) * 0.25
        cable.to.set(node.position.x + x * 0.5 * cos - sin * trail * CABLE_LENGTH + swing, hookY - CABLE_LENGTH * 0.8 * (1 - trail * 0.3), node.position.z - x * 0.5 * sin - cos * trail * CABLE_LENGTH + swing)
      }
    })
  })

  if (phase === 'idle') return null
  return (
    <>
      <group ref={group} name="helicopter">
        <Airframe materials={materials} />
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 1.83, -0.05, -2.9]} rotation={[0, (side * Math.PI) / 2, 0]}>
            <planeGeometry args={[2.2, 0.55]} />
            <meshLambertMaterial map={marking} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ))}
        <Rotor position={FRONT_HUB} direction={1} phase={0} materials={materials} />
        <Rotor position={REAR_HUB} direction={-1} phase={Math.PI / 3} materials={materials} />
        <Lights />
      </group>
      <group ref={cablesGroup}>
        {cables.map((cable, index) => (
          <Cable key={index} cable={cable} />
        ))}
      </group>
    </>
  )
}
