import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { field, useFieldStore } from '@/field/fieldState'
import { WORLD_SCALE } from '@/lib/scale'
import { CHUTE } from '@/sim/parachute'
import { clothMaterial } from '../surfaces'

/* ============================================================================
 * La vela del pilota lanciato
 * Un paracadute a profilo alare: nove cassoni gonfi fra le centine, le bocche
 * scure sul bordo d'attacco, quattro file di funicelle che si raccolgono sulle
 * bretelle. Il bordo d'uscita si abbassa dal lato del freno tirato. Tutto segue
 * `field.eject`; il corpo appeso lo disegna `OnFoot.tsx`. A terra la vela si
 * affloscia e resta lì.
 * ========================================================================== */

const CELLS = 9
/** Suddivisioni di un cassone lungo l'apertura. */
const ACROSS = 4
const SPAN = 9.2
const CHORD = CHUTE.area / SPAN
const RADIUS = CHUTE.lines
/** Profilo: posizione lungo la corda (0 davanti) e spessore sopra e sotto. */
const PROFILE = [0, 0.02, 0.08, 0.18, 0.32, 0.5, 0.7, 0.86, 1]
const THICK = [0.02, 0.055, 0.1, 0.132, 0.138, 0.112, 0.068, 0.03, 0.004]
const CLOTH = ['#5b5f45', '#6b6c50', '#4d5340']

/** Un punto della vela: `u` −1…1 lungo l'apertura, `c` lungo la corda, `h` altezza sopra la corda, metri; `brake` 0-1. */
function wing(u: number, c: number, h: number, brake: number, out: THREE.Vector3): THREE.Vector3 {
  const angle = (u * SPAN) / 2 / RADIUS
  // Il freno piega l'ultimo terzo della corda verso il basso.
  const flap = Math.max(0, c - 0.62) / 0.38
  const radius = RADIUS + h - brake * flap * flap * 0.75
  // Alle estremità la corda si accorcia un poco.
  const chord = CHORD * (1 - 0.14 * u * u)
  return out.set(Math.sin(angle) * radius, Math.cos(angle) * radius - 0.22 * (c - 0.3), chord * (0.36 - c) - brake * flap * 0.15)
}

function buildCanopy(): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const morphs: [number[], number[]] = [[], []]
  const index: number[] = []
  const point = new THREE.Vector3()
  const color = new THREE.Color()
  const vertex = (u: number, c: number, h: number, tone: THREE.Color) => {
    wing(u, c, h, 0, point)
    positions.push(point.x, point.y, point.z)
    colors.push(tone.r, tone.g, tone.b)
    // I due bersagli di forma: freno sinistro e destro, ognuno sulla sua mezza ala.
    for (const side of [0, 1] as const) {
      const share = THREE.MathUtils.smoothstep(side === 0 ? u : -u, -0.15, 0.55)
      wing(u, c, h, share, point)
      morphs[side].push(point.x, point.y, point.z)
    }
    return positions.length / 3 - 1
  }
  const columns = CELLS * ACROSS
  for (const face of [1, -1]) {
    for (let cell = 0; cell < CELLS; cell += 1) {
      const tone = color.set(CLOTH[face < 0 ? 2 : cell % 2]).clone()
      const from = positions.length / 3
      for (let k = 0; k <= ACROSS; k += 1) {
        const u = ((cell * ACROSS + k) / columns) * 2 - 1
        // Fra una centina e l'altra il tessuto si gonfia; sulla centina la cucitura è più scura.
        const bulge = Math.sin((k / ACROSS) * Math.PI)
        const seam = tone.clone().multiplyScalar(k === 0 || k === ACROSS ? 0.62 : 1)
        PROFILE.forEach((c, row) => {
          const h = THICK[row] * CHORD * (face > 0 ? 1 : -0.32) + face * bulge * 0.075 * Math.min(1, THICK[row] * 9)
          vertex(u, c, h, seam)
        })
      }
      for (let k = 0; k < ACROSS; k += 1) {
        for (let row = 0; row < PROFILE.length - 1; row += 1) {
          const a = from + k * PROFILE.length + row
          const b = a + PROFILE.length
          if (face > 0) index.push(a, a + 1, b, b, a + 1, b + 1)
          else index.push(a, b, a + 1, b, b + 1, a + 1)
        }
      }
    }
  }
  // Bocche dei cassoni: il buio dentro la vela.
  const dark = new THREE.Color('#15160f')
  for (let cell = 0; cell < CELLS; cell += 1) {
    const [l, r] = [cell + 0.12, cell + 0.88].map((k) => (k / CELLS) * 2 - 1)
    const at = [vertex(l, -0.012, 0.15, dark), vertex(r, -0.012, 0.15, dark), vertex(r, -0.004, -0.05, dark), vertex(l, -0.004, -0.05, dark)]
    index.push(at[0], at[1], at[2], at[0], at[2], at[3])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometry.morphAttributes.position = morphs.map((list) => new THREE.Float32BufferAttribute(list, 3))
  return geometry
}

/** Funicelle: da ogni centina, quattro attacchi lungo la corda, fino ai quattro anelli delle bretelle. */
function buildLines(): THREE.BufferGeometry {
  const positions: number[] = []
  const morphs: [number[], number[]] = [[], []]
  const point = new THREE.Vector3()
  const knot = new THREE.Vector3()
  const ring = new THREE.Vector3()
  const push = (p: THREE.Vector3, list: number[]) => list.push(p.x, p.y, p.z)
  for (let rib = 0; rib <= CELLS; rib += 1) {
    const u = (rib / CELLS) * 2 - 1
    const side = u >= 0 ? 1 : -1
    ;[0.07, 0.33, 0.6, 0.97].forEach((c, row) => {
      const rear = row === 3
      ring.set(side * 0.21, rear ? 0.62 : 0.66, row < 2 ? 0.07 : -0.07)
      // Due rami si uniscono a metà strada.
      wing(Math.round(u * 2) / 2, Math.min(c, 0.7), -1, 0, knot).lerp(ring, 0.55)
      for (const target of [positions, ...morphs]) {
        const brake = target === positions ? 0 : THREE.MathUtils.smoothstep(target === morphs[0] ? u : -u, -0.15, 0.55)
        push(wing(u, c, -THICK[Math.min(8, row * 2 + 1)] * CHORD * 0.3, brake, point), target)
        push(knot, target)
        push(knot, target)
        push(ring, target)
      }
    })
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.morphAttributes.position = morphs.map((list) => new THREE.Float32BufferAttribute(list, 3))
  return geometry
}

/** Il seggiolino: guscio, poggiatesta, cuscini, tubi dei razzi. Cade quando la vela si apre. */
function Seat({ innerRef }: { innerRef: RefObject<THREE.Group> }) {
  return (
    <group ref={innerRef} visible={false} scale={1 / WORLD_SCALE}>
      {(
        [
          [[0.5, 0.95, 0.09], [0, -0.35, -0.24], '#2c2e2c'],
          [[0.36, 0.26, 0.12], [0, 0.06, -0.2], '#1b1c1b'],
          [[0.5, 0.1, 0.46], [0, -0.86, 0.02], '#2c2e2c'],
          [[0.42, 0.06, 0.4], [0, -0.79, 0.03], '#4c4e39'],
          [[0.05, 0.3, 0.46], [0.26, -0.72, 0], '#353834'],
          [[0.05, 0.3, 0.46], [-0.26, -0.72, 0], '#353834'],
          [[0.12, 0.05, 0.05], [0, -0.74, 0.27], '#b08a2a']
        ] as Array<[[number, number, number], [number, number, number], string]>
      ).map(([size, position, color], k) => (
        <mesh key={k} position={position} castShadow>
          <boxGeometry args={size} />
          <meshStandardMaterial color={color} roughness={0.7} metalness={0.25} />
        </mesh>
      ))}
      {[-0.2, 0.2].map((x) => (
        <mesh key={x} position={[x, -0.4, -0.33]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 1.1, 14]} />
          <meshStandardMaterial color="#6a6d6b" roughness={0.45} metalness={0.7} />
        </mesh>
      ))}
    </group>
  )
}

const basis = new THREE.Matrix4()
const ahead = new THREE.Vector3()
const left = new THREE.Vector3()
const upward = new THREE.Vector3()
const tumble = new THREE.Quaternion()

/** L'assetto di chi pende sotto la vela: l'alto lungo le funicelle, il muso dove punta la vela. */
export function hangingTurn(out: THREE.Quaternion): THREE.Quaternion {
  const { eject } = field
  const t = field.time - eject.at
  if (eject.flight) upward.copy(eject.flight.up)
  else upward.set(Math.sin(t * 0.9) * 0.06, 1, Math.cos(t * 0.7) * 0.05).normalize()
  ahead.set(Math.sin(eject.heading), 0, Math.cos(eject.heading))
  left.crossVectors(upward, ahead).normalize()
  ahead.crossVectors(left, upward)
  return out.setFromRotationMatrix(basis.makeBasis(left, upward, ahead))
}

/** Secondi in cui la vela si affloscia a terra, e per cui ci resta. */
const COLLAPSE = 1.8
const REMAINS = 90

export function PilotChute() {
  const phase = useFieldStore((state) => state.phase)
  const rig = useRef<THREE.Group>(null)
  const seat = useRef<THREE.Group>(null)
  const { canopy, lines } = useMemo(() => {
    const material = clothMaterial('#ffffff', { camo: false })
    material.side = THREE.DoubleSide
    const canopy = new THREE.Mesh(buildCanopy(), material)
    canopy.castShadow = true
    const lines = new THREE.LineSegments(buildLines(), new THREE.LineBasicMaterial({ color: '#8f8b78' }))
    canopy.frustumCulled = lines.frustumCulled = false
    return { canopy, lines }
  }, [])
  const drop = useRef({ y: 0, speed: 0, x: 0, z: 0, falling: false })

  useFrame((_, rawDelta) => {
    const { eject } = field
    const delta = Math.min(rawDelta, 0.1)
    const group = rig.current
    if (!group || !seat.current) return

    /* Seggiolino: con il pilota finché il razzo spinge e frena, poi cade per conto suo. */
    const chair = seat.current
    const fallen = drop.current
    if (eject.active && eject.chute < 0.15) {
      fallen.falling = true
      Object.assign(fallen, { x: eject.pilot.x, y: eject.pilot.y, z: eject.pilot.z, speed: 0 })
      hangingTurn(chair.quaternion)
    } else if (fallen.falling) {
      fallen.speed = Math.min(16, fallen.speed + 2.97 * delta)
      fallen.y -= fallen.speed * delta
      chair.quaternion.multiply(tumble.setFromAxisAngle(left.set(0.8, 0.2, 0.5).normalize(), delta * 2.4))
      if (fallen.y < 0.12) fallen.falling = false
    }
    chair.visible = fallen.falling
    chair.position.set(fallen.x, fallen.y, fallen.z)

    /* La vela, in metri attorno alle bretelle del pilota. */
    const { landed } = eject
    const rest = !eject.active && landed ? field.time - landed.at : -1
    group.visible = eject.active ? eject.chute > 0.01 : rest >= 0 && rest < REMAINS
    if (!group.visible) return
    const breathe = Math.sin(field.time * 2.3) * 0.012
    if (landed && !eject.active) {
      // Senza peso appeso la vela passa avanti, tocca con il bordo d'attacco e si appiattisce.
      const f = THREE.MathUtils.smoothstep(rest, 0, COLLAPSE)
      group.position.copy(landed.position).setY(landed.position.y + 0.12 + 0.28 * (1 - f))
      group.rotation.set(f * 1.54, landed.heading, 0, 'YXZ')
      group.scale.set(1 - 0.2 * f, 1 - 0.12 * f, Math.max(0.05, 1 - f)).divideScalar(WORLD_SCALE)
      lines.visible = f < 0.98
      return
    }
    lines.visible = true
    const open = eject.chute
    group.position.copy(eject.pilot)
    hangingTurn(group.quaternion)
    // Si apre prima in lunghezza, poi in larghezza, cassone dopo cassone.
    const span = 0.07 + 0.93 * THREE.MathUtils.smoothstep(open, 0.2, 1)
    group.scale.set(span * (1 + breathe), 0.72 + 0.28 * THREE.MathUtils.smoothstep(open, 0, 0.45), 0.25 + 0.75 * THREE.MathUtils.smoothstep(open, 0.1, 0.8)).divideScalar(WORLD_SCALE)
    const brakes = eject.flight?.brakes ?? [0.1, 0.1]
    for (const mesh of [canopy, lines]) {
      mesh.morphTargetInfluences![0] = brakes[0] + breathe * 2
      mesh.morphTargetInfluences![1] = brakes[1] - breathe * 2
    }
  })

  // In combattimento c'è solo il lancio voluto: la vela resta nascosta finché non parte.
  if (phase !== 'ejecting' && phase !== 'over' && phase !== 'combat') return null
  return (
    <>
      <group ref={rig} visible={false}>
        <primitive object={canopy} />
        <primitive object={lines} />
      </group>
      <Seat innerRef={seat} />
    </>
  )
}
