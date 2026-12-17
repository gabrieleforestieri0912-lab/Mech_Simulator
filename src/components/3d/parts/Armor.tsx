import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'

/* ============================================================================
 * Primitive di corazza
 * I mecha sono fatti di solidi a facce piane: il prisma rastremato sostituisce
 * il parallelepipedo e dà piastre inclinate, cunei, prue e artigli con una
 * sola geometria parametrica.
 * ========================================================================== */

type Size2 = [number, number]

export interface PrismSpec {
  /** Rettangolo di base (larghezza X, profondità Z), a y = −height/2. */
  bottom: Size2
  /** Rettangolo superiore, a y = +height/2. */
  top: Size2
  height: number
  /** Spostamento (X, Z) del rettangolo superiore rispetto alla base. */
  topShift?: Size2
}

/** Densità delle UV: metri di superficie per ripetizione della normal map. */
const UV_SCALE = 0.6

/*
 * Le forme derivano dal catalogo, quindi l'insieme è finito: le geometrie
 * vengono condivise tra tutti i mecha e non serve mai liberarle.
 */
const prismCache = new Map<string, THREE.BufferGeometry>()

function buildPrism({ bottom, top, height, topShift = [0, 0] }: PrismSpec): THREE.BufferGeometry {
  const y = height / 2
  const corner = (size: Size2, shift: Size2, level: number, sx: number, sz: number) =>
    new THREE.Vector3(shift[0] + (sx * size[0]) / 2, level, shift[1] + (sz * size[1]) / 2)

  const b = [corner(bottom, [0, 0], -y, -1, -1), corner(bottom, [0, 0], -y, 1, -1), corner(bottom, [0, 0], -y, 1, 1), corner(bottom, [0, 0], -y, -1, 1)]
  const t = [corner(top, topShift, y, -1, -1), corner(top, topShift, y, 1, -1), corner(top, topShift, y, 1, 1), corner(top, topShift, y, -1, 1)]

  // Ogni faccia è un quadrilatero con i vertici in senso antiorario visti da fuori.
  const faces = [
    [t[3], t[2], t[1], t[0]],
    [b[0], b[1], b[2], b[3]],
    [b[3], b[2], t[2], t[3]],
    [b[1], b[0], t[0], t[1]],
    [b[2], b[1], t[1], t[2]],
    [b[0], b[3], t[3], t[0]]
  ]

  const positions: number[] = []
  const uvs: number[] = []
  for (const [p0, p1, p2, p3] of faces) {
    const u = p0.distanceTo(p1) * UV_SCALE
    const v = p1.distanceTo(p2) * UV_SCALE
    const corners: Array<[THREE.Vector3, number, number]> = [
      [p0, 0, 0],
      [p1, u, 0],
      [p2, u, v],
      [p0, 0, 0],
      [p2, u, v],
      [p3, 0, v]
    ]
    for (const [point, cu, cv] of corners) {
      positions.push(point.x, point.y, point.z)
      uvs.push(cu, cv)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

export function getPrismGeometry(spec: PrismSpec): THREE.BufferGeometry {
  const shift = spec.topShift ?? [0, 0]
  const key = [...spec.bottom, ...spec.top, spec.height, ...shift].map((value) => value.toFixed(3)).join('|')
  let geometry = prismCache.get(key)
  if (!geometry) {
    geometry = buildPrism(spec)
    prismCache.set(key, geometry)
  }
  return geometry
}

type MeshProps = Omit<ThreeElements['mesh'], 'geometry' | 'args'>

/** Asse lungo cui si sviluppa l'altezza del prisma. */
type PrismAxis = 'y' | 'z' | '-z' | 'x' | '-x'

const AXIS_ROTATION: Record<PrismAxis, Vec3> = {
  y: [0, 0, 0],
  // +Y locale → +Z: la "profondità" della sezione diventa l'asse verticale rovesciato.
  z: [Math.PI / 2, 0, 0],
  '-z': [-Math.PI / 2, 0, 0],
  x: [0, 0, -Math.PI / 2],
  '-x': [0, 0, Math.PI / 2]
}

interface PrismProps extends PrismSpec, MeshProps {
  axis?: PrismAxis
  shadow?: boolean
}

/**
 * Solido rastremato. Con `axis` l'altezza si sviluppa lungo un altro asse:
 * utile per prue, dita e speroni, che sono prismi "coricati".
 */
export function Prism({ bottom, top, height, topShift, axis = 'y', shadow = true, rotation, children, ...mesh }: PrismProps) {
  const geometry = getPrismGeometry({ bottom, top, height, topShift })
  if (axis === 'y') {
    return (
      <mesh geometry={geometry} rotation={rotation} castShadow={shadow} receiveShadow={shadow} {...mesh}>
        {children}
      </mesh>
    )
  }
  const { position, scale, ...rest } = mesh
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <mesh geometry={geometry} rotation={AXIS_ROTATION[axis]} castShadow={shadow} receiveShadow={shadow} {...rest}>
        {children}
      </mesh>
    </group>
  )
}

/* -------------------------------------------------------------------------- */
/* Lamiere curve                                                              */
/* -------------------------------------------------------------------------- */

/** Una sezione del solido: a quota `at` lungo l'asse, larga `width`, alta `height`, spostata di `lift`. */
export interface LoftStation {
  at: number
  width: number
  height: number
  lift?: number
}

/** Segmenti attorno alla sezione: abbastanza per una curva liscia a distanza di camera. */
const LOFT_SEGMENTS = 16
const loftCache = new Map<string, THREE.BufferGeometry>()

/**
 * Punto di una superellisse: `roundness` 2 è un'ellisse, 4 un rettangolo con
 * gli spigoli molto arrotondati, oltre 8 quasi un rettangolo.
 */
function superellipse(angle: number, roundness: number): [number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const e = 2 / roundness
  return [Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e]
}

function buildLoft(stations: LoftStation[], roundness: number): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const ring = LOFT_SEGMENTS
  const profile = Array.from({ length: ring }, (_, k) => superellipse((k / ring) * Math.PI * 2, roundness))

  for (const station of stations) {
    for (const [px, py] of profile) {
      positions.push((px * station.width) / 2, (py * station.height) / 2 + (station.lift ?? 0), station.at)
    }
  }
  // Fianco: anelli consecutivi cuciti a quadrilateri, con l'ultimo punto che torna al primo.
  for (let i = 0; i < stations.length - 1; i += 1) {
    for (let k = 0; k < ring; k += 1) {
      const a = i * ring + k
      const b = i * ring + ((k + 1) % ring)
      const c = a + ring
      const d = b + ring
      indices.push(a, b, d, a, d, c)
    }
  }
  // Tappi piatti alle due estremità, con vertici propri: lo spigolo resta netto.
  for (const [index, facing] of [
    [0, -1],
    [stations.length - 1, 1]
  ] as const) {
    const station = stations[index]
    const start = positions.length / 3
    positions.push(0, station.lift ?? 0, station.at)
    for (const [px, py] of profile) positions.push((px * station.width) / 2, (py * station.height) / 2 + (station.lift ?? 0), station.at)
    for (let k = 0; k < ring; k += 1) {
      const a = start + 1 + k
      const b = start + 1 + ((k + 1) % ring)
      if (facing === 1) indices.push(start, a, b)
      else indices.push(start, b, a)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  // Le UV vere le assegna StaticBatch proiettando sul cubo: qui serve solo che l'attributo esista.
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function getLoftGeometry(stations: LoftStation[], roundness: number): THREE.BufferGeometry {
  const key = `${roundness.toFixed(2)}:${stations.map((s) => [s.at, s.width, s.height, s.lift ?? 0].map((v) => v.toFixed(3)).join(',')).join(';')}`
  let geometry = loftCache.get(key)
  if (!geometry) {
    geometry = buildLoft(stations, roundness)
    loftCache.set(key, geometry)
  }
  return geometry
}

/** Asse lungo cui si susseguono le sezioni. Con `y` la sezione sta in XZ: `height` diventa la profondità. */
type LoftAxis = 'z' | 'y' | 'x'

const LOFT_ROTATION: Record<LoftAxis, Vec3> = {
  z: [0, 0, 0],
  // +Z locale → +Y: la sezione resta in pianta, con "height" lungo −Z.
  y: [-Math.PI / 2, 0, 0],
  x: [0, Math.PI / 2, 0]
}

interface LoftProps extends MeshProps {
  stations: LoftStation[]
  /** Esponente della superellisse: 2 ellisse, 3-4 lamiera stampata, 6 e oltre scatola smussata. */
  roundness?: number
  axis?: LoftAxis
  shadow?: boolean
}

/**
 * Solido curvo per sezioni successive: scafi a uovo, cupole, gusci di coscia,
 * musi arrotondati. Le sezioni sono superellissi, quindi lo stesso componente
 * va dal cilindro alla scatola con gli spigoli smussati.
 */
export function Loft({ stations, roundness = 3, axis = 'z', shadow = true, position, rotation, scale, children, ...mesh }: LoftProps) {
  const geometry = getLoftGeometry(stations, roundness)
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <mesh geometry={geometry} rotation={LOFT_ROTATION[axis]} castShadow={shadow} receiveShadow={shadow} {...mesh}>
        {children}
      </mesh>
    </group>
  )
}

/**
 * Guscio a sezione costante rastremato: il caso più comune, un pezzo che va
 * da `from` a `to` lungo l'asse con le estremità smussate.
 */
export function shell(length: number, start: [number, number], end: [number, number], bevel = 0.12): LoftStation[] {
  const b = Math.min(bevel, length * 0.2)
  return [
    { at: 0, width: start[0] * 0.82, height: start[1] * 0.82 },
    { at: b, width: start[0], height: start[1] },
    { at: length - b, width: end[0], height: end[1] },
    { at: length, width: end[0] * 0.82, height: end[1] * 0.82 }
  ].map((station) => ({ ...station, width: Math.max(0.01, station.width), height: Math.max(0.01, station.height) })) as LoftStation[]
}

interface JointProps {
  position?: Vec3
  radius: number
  width: number
  housing: THREE.Material
  ring: THREE.Material
  /** Asse del perno: X per le articolazioni sagittali, Y per le ralle. */
  axis?: 'x' | 'y' | 'z'
}

const JOINT_ROTATION: Record<NonNullable<JointProps['axis']>, Vec3> = {
  x: [0, 0, Math.PI / 2],
  y: [0, 0, 0],
  z: [Math.PI / 2, 0, 0]
}

/** Articolazione: tamburo, anelli di tenuta e coperchio del perno. */
export function Joint({ position, radius, width, housing, ring, axis = 'x' }: JointProps) {
  return (
    <group position={position} rotation={JOINT_ROTATION[axis]}>
      <mesh material={housing} castShadow>
        <cylinderGeometry args={[radius, radius, width, 14]} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, end * width * 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} material={ring}>
          <torusGeometry args={[radius * 1.02, radius * 0.11, 6, 18]} />
        </mesh>
      ))}
      <mesh material={ring}>
        <cylinderGeometry args={[radius * 0.42, radius * 0.42, width * 1.08, 8]} />
      </mesh>
    </group>
  )
}
