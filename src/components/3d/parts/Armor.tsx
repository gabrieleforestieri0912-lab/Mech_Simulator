import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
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

/** Smusso degli spigoli, metri: prende la luce, e la vernice lì se ne va per prima. */
const CHAMFER = 0.02
/** Quanto si schiarisce uno spigolo consumato: da vernice quasi intatta a metallo a vista. */
const EDGE_WEAR: [number, number] = [1.05, 1.9]
/** Fascia attorno allo spigolo in cui la vernice cede a scaglie, metri. */
const WEAR_BAND = 0.045

/** Valore 0-1 ripetibile per un punto: l'usura cambia lungo lo spigolo ma è sempre la stessa. */
function grain(x: number, y: number, z: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return v - Math.floor(v)
}

function edgeWear(point: THREE.Vector3): number {
  const t = grain(point.x, point.y, point.z)
  return EDGE_WEAR[0] + (EDGE_WEAR[1] - EDGE_WEAR[0]) * t * t
}

/**
 * Prisma con tutti gli spigoli smussati, a facce piane. Il colore dei vertici
 * porta l'usura: uno sulle facce, più chiaro sugli smussi.
 */
function buildPrism({ bottom, top, height, topShift = [0, 0] }: PrismSpec): THREE.BufferGeometry {
  const y = height / 2
  const at = (size: Size2, shift: Size2, level: number, sx: number, sz: number) =>
    new THREE.Vector3(shift[0] + (sx * size[0]) / 2, level, shift[1] + (sz * size[1]) / 2)
  const ring = (size: Size2, shift: Size2, level: number) => [at(size, shift, level, -1, -1), at(size, shift, level, 1, -1), at(size, shift, level, 1, 1), at(size, shift, level, -1, 1)]
  const corners = [...ring(bottom, [0, 0], -y), ...ring(top, topShift, y)]
  const faces = [
    [7, 6, 5, 4],
    [0, 1, 2, 3],
    [3, 2, 6, 7],
    [1, 0, 4, 5],
    [2, 1, 5, 6],
    [0, 3, 7, 4]
  ]
  const cut = Math.min(CHAMFER, Math.min(height, ...bottom, ...top) * 0.2)
  const centre = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(8)

  /** Angolo di una faccia arretrato lungo i suoi due lati. */
  const inset = faces.map((face) =>
    face.map((corner, i) => {
      const origin = corners[corner]
      const toward = (other: number) => new THREE.Vector3().subVectors(corners[other], origin).normalize().multiplyScalar(cut)
      return origin.clone().add(toward(face[(i + 1) % 4])).add(toward(face[(i + 3) % 4]))
    })
  )

  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  type Point = { at: THREE.Vector3; tone: number }
  const triangle = (points: [Point, Point, Point]) => {
    const [p0, p1, p2] = points.map(({ at: point }) => point)
    const normal = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0))
    // Il solido è convesso: una faccia che guarda il centro è girata al contrario.
    const ordered = normal.dot(new THREE.Vector3().subVectors(p0, centre)) < 0 ? [points[0], points[2], points[1]] : points
    for (const { at: point, tone } of ordered) {
      positions.push(point.x, point.y, point.z)
      uvs.push((point.x + point.z) * UV_SCALE, point.y * UV_SCALE)
      colors.push(tone, tone, tone)
    }
  }
  const quad = (p0: Point, p1: Point, p2: Point, p3: Point) => {
    triangle([p0, p1, p2])
    triangle([p0, p2, p3])
  }
  const edge = (point: THREE.Vector3): Point => ({ at: point, tone: edgeWear(point) })

  // Ogni faccia ha una cornice consumata e un centro integro.
  const band = Math.min(WEAR_BAND, Math.min(height, ...bottom, ...top) * 0.22)
  for (const face of inset) {
    const outer = face.map((point) => ({ at: point, tone: 1.08 + 0.34 * grain(point.z, point.x, point.y) }))
    const inner = face.map((point, i) => {
      const toward = (other: THREE.Vector3) => new THREE.Vector3().subVectors(other, point).normalize().multiplyScalar(band)
      return { at: point.clone().add(toward(face[(i + 1) % 4])).add(toward(face[(i + 3) % 4])), tone: 1 }
    })
    quad(inner[0], inner[1], inner[2], inner[3])
    for (let i = 0; i < 4; i += 1) quad(outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i])
  }
  /** Il punto della faccia `face` che corrisponde allo spigolo `corner`. */
  const pointOf = (face: number, corner: number) => inset[face][faces[face].indexOf(corner)]
  for (let i = 0; i < faces.length; i += 1) {
    for (let j = i + 1; j < faces.length; j += 1) {
      const shared = faces[i].filter((corner) => faces[j].includes(corner))
      if (shared.length === 2) quad(edge(pointOf(i, shared[0])), edge(pointOf(i, shared[1])), edge(pointOf(j, shared[1])), edge(pointOf(j, shared[0])))
    }
  }
  for (let corner = 0; corner < 8; corner += 1) {
    const [f0, f1, f2] = faces.flatMap((face, index) => (face.includes(corner) ? [index] : []))
    triangle([edge(pointOf(f0, corner)), edge(pointOf(f1, corner)), edge(pointOf(f2, corner))])
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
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
const LOFT_SEGMENTS = 20
/** Sopra questo angolo fra due facce lo spigolo resta vivo: lamiera piegata, non plastica gonfiata. */
const CREASE = 0.42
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
  const colors: number[] = []
  const indices: number[] = []
  const ring = LOFT_SEGMENTS
  const profile = Array.from({ length: ring }, (_, k) => superellipse((k / ring) * Math.PI * 2, roundness))

  const last = stations.length - 1
  const put = (station: LoftStation, px: number, py: number, worn: boolean, bend = false) => {
    const point = new THREE.Vector3((px * station.width) / 2, (py * station.height) / 2 + (station.lift ?? 0), station.at)
    positions.push(point.x, point.y, point.z)
    const tone = worn ? edgeWear(point) : bend ? 1 + 0.3 * grain(point.x, point.y, point.z) : 1
    colors.push(tone, tone, tone)
  }
  // Il bordo delle due bocche è consumato come gli spigoli dei prismi, la piega subito dopo un po' meno.
  stations.forEach((station, index) => {
    for (const [px, py] of profile) put(station, px, py, index === 0 || index === last, index === 1 || index === last - 1)
  })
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
    put(station, 0, 0, false)
    for (const [px, py] of profile) put(station, px, py, false)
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
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return toCreasedNormals(geometry, CREASE)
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

const oiledCache = new Map<string, THREE.BufferGeometry>()

/** Cilindro unto: snodi e testate dei martinetti, con il grasso che si raccoglie a chiazze. */
export function oiledCylinder(radius: number, height: number, segments = 14): THREE.BufferGeometry {
  const key = `${radius.toFixed(3)}:${height.toFixed(3)}:${segments}`
  let geometry = oiledCache.get(key)
  if (!geometry) {
    geometry = new THREE.CylinderGeometry(radius, radius, height, segments, 3)
    const { position } = geometry.attributes
    const tones = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i += 1) tones.fill(0.3 + 0.65 * grain(position.getX(i), position.getY(i), position.getZ(i)), i * 3, i * 3 + 3)
    geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3))
    oiledCache.set(key, geometry)
  }
  return geometry
}

/** Articolazione: tamburo, anelli di tenuta e coperchio del perno. */
export function Joint({ position, radius, width, housing, ring, axis = 'x' }: JointProps) {
  return (
    <group position={position} rotation={JOINT_ROTATION[axis]}>
      <mesh geometry={oiledCylinder(radius, width)} material={housing} castShadow />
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
