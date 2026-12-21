import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

/* ============================================================================
 * Forme dei detriti
 * Otto frammenti irregolari, generati una volta sola in codice (nessun file
 * 3D): massi di cemento, schegge, lastre spezzate, lamiere piegate, profilati
 * a L, tubi spezzati e vetri rotti. Ognuno ha un seme fisso, quindi le forme
 * sono sempre le stesse. Ogni geometria sta in un cubo unitario centrato
 * nell'origine, con la base piatta verso il basso (asse y), e si ridimensiona
 * con `aspect`: così una lastra è sottile, un tubo lungo, un vetro quasi un foglio.
 * Parte pura, provata in `tests/detriti.test.ts`.
 * ========================================================================== */

export type DebrisMaterial = 'concrete' | 'metal' | 'glass'

export type DebrisShapeId = 'chunk' | 'shard' | 'slab' | 'sheet' | 'angle' | 'pipe' | 'pane' | 'splinter'

export interface DebrisShape {
  id: DebrisShapeId
  material: DebrisMaterial
  /** Proporzioni del pezzo rispetto alla sua dimensione (x lungo, y alto, z largo). */
  aspect: readonly [number, number, number]
}

/** L'ordine è quello delle mesh istanziate: l'indice di un pezzo nel serbatoio è l'indice qui. */
export const DEBRIS_SHAPES: readonly DebrisShape[] = [
  { id: 'chunk', material: 'concrete', aspect: [1, 0.7, 0.85] },
  { id: 'shard', material: 'concrete', aspect: [1.3, 0.35, 0.5] },
  { id: 'slab', material: 'concrete', aspect: [1.2, 0.2, 1] },
  { id: 'sheet', material: 'metal', aspect: [1.3, 0.28, 1] },
  { id: 'angle', material: 'metal', aspect: [1.2, 0.45, 0.55] },
  { id: 'pipe', material: 'metal', aspect: [1.6, 0.22, 0.22] },
  { id: 'pane', material: 'glass', aspect: [1, 0.07, 0.8] },
  { id: 'splinter', material: 'glass', aspect: [1.4, 0.1, 0.18] }
]

/** Che cosa si rompe: da qui dipende il miscuglio di forme che vola via. */
export type DebrisMix = 'concrete' | 'building' | 'metal' | 'blast'

/** Peso di ogni forma (nello stesso ordine di `DEBRIS_SHAPES`) per ogni miscuglio. */
export const DEBRIS_MIXES: Record<DebrisMix, readonly number[]> = {
  // Asfalto e cemento a terra: solo pietrame.
  concrete: [0.45, 0.3, 0.25, 0, 0, 0, 0, 0],
  // Un palazzo: soprattutto cemento, con ferri, lamiere e vetri delle finestre.
  building: [0.3, 0.2, 0.2, 0.06, 0.06, 0.06, 0.06, 0.06],
  // Container, serbatoi, veicoli: lamiera, profilati e tubi.
  metal: [0, 0, 0, 0.4, 0.3, 0.3, 0, 0],
  // Un'esplosione: schegge di ogni tipo, più metallo che pietra.
  blast: [0.1, 0.2, 0.1, 0.25, 0.2, 0.15, 0, 0]
}

/** Sceglie una forma del miscuglio con `roll` tra 0 e 1. */
export function pickShape(mix: DebrisMix, roll: number): number {
  const weights = DEBRIS_MIXES[mix]
  let left = roll * weights.reduce((sum, weight) => sum + weight, 0)
  for (let index = 0; index < weights.length; index += 1) {
    left -= weights[index]
    if (left < 0 && weights[index] > 0) return index
  }
  // Un tiro al limite superiore: l'ultima forma con peso.
  for (let index = weights.length - 1; index >= 0; index -= 1) if (weights[index] > 0) return index
  return 0
}

/** Numero pseudocasuale deterministico (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Punti sull'ellissoide con il raggio disturbato: un masso a facce irregolari. */
function pebblePoints(rand: () => number, count: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  for (let k = 0; k < count; k += 1) {
    const u = rand() * 2 - 1
    const angle = rand() * Math.PI * 2
    const ring = Math.sqrt(1 - u * u)
    const radius = 0.34 + rand() * 0.16
    points.push(new THREE.Vector3(Math.cos(angle) * ring * radius, u * radius * 0.85, Math.sin(angle) * ring * radius))
  }
  return points
}

/** Una scheggia: un vertice lontano e una base irregolare dalla parte opposta. */
function shardPoints(rand: () => number): THREE.Vector3[] {
  const points = [new THREE.Vector3(0.5, (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.2)]
  const base = 3 + Math.floor(rand() * 2)
  for (let k = 0; k < base; k += 1) {
    const angle = (k / base) * Math.PI * 2 + rand() * 0.7
    points.push(new THREE.Vector3(-0.5 + rand() * 0.18, Math.sin(angle) * (0.28 + rand() * 0.2), Math.cos(angle) * (0.28 + rand() * 0.2)))
  }
  return points
}

/**
 * Un poligono irregolare con due facce leggermente diverse e non parallele,
 * come una lastra spezzata: `sides` angoli sul bordo, un contorno che gira
 * a passi disuguali e con raggio variabile.
 */
function platePoints(rand: () => number, sides: number, wobble: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  const start = rand() * Math.PI * 2
  const angles: number[] = []
  let total = 0
  for (let k = 0; k < sides; k += 1) {
    const step = 0.55 + rand() * 0.9
    angles.push(total)
    total += step
  }
  for (let k = 0; k < sides; k += 1) {
    const angle = start + (angles[k] / total) * Math.PI * 2
    const radius = 0.34 + rand() * 0.16
    for (const face of [-1, 1]) {
      const jitter = wobble * (rand() - 0.5)
      points.push(new THREE.Vector3(Math.cos(angle) * radius + jitter, face * 0.5 + (rand() - 0.5) * 0.12, Math.sin(angle) * radius - jitter))
    }
  }
  return points
}

/** Chiave per saldare i vertici uguali: due facce che si toccano si spostano insieme. */
function keyOf(x: number, y: number, z: number): string {
  return `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`
}

/**
 * Rende il pezzo definitivo: triangoli non indicizzati (ombreggiatura a
 * facce, come un pezzo spaccato), contenuto in un cubo unitario centrato,
 * normali e coordinate di texture proiettate sulla faccia dominante.
 */
function finish(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source
  const position = flat.getAttribute('position') as THREE.BufferAttribute
  const box = new THREE.Box3().setFromBufferAttribute(position)
  const size = box.getSize(new THREE.Vector3())
  const centre = box.getCenter(new THREE.Vector3())
  const out = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i += 1) {
    out[i * 3] = (position.getX(i) - centre.x) / Math.max(size.x, 1e-4)
    out[i * 3 + 1] = (position.getY(i) - centre.y) / Math.max(size.y, 1e-4)
    out[i * 3 + 2] = (position.getZ(i) - centre.z) / Math.max(size.z, 1e-4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3))
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i += 1) {
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    const nz = Math.abs(normal.getZ(i))
    const x = out[i * 3] + 0.5
    const y = out[i * 3 + 1] + 0.5
    const z = out[i * 3 + 2] + 0.5
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x
      uv[i * 2 + 1] = z
    } else if (nx >= nz) {
      uv[i * 2] = z
      uv[i * 2 + 1] = y
    } else {
      uv[i * 2] = x
      uv[i * 2 + 1] = y
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.computeBoundingSphere()
  if (flat !== source) flat.dispose()
  source.dispose()
  return geometry
}

/** Lamiera piegata: una griglia con una piega netta, un'onda e un angolo strappato. */
function sheetGeometry(rand: () => number): THREE.BufferGeometry {
  const nx = 5
  const nz = 4
  const geometry = new THREE.PlaneGeometry(1, 1, nx, nz)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const crease = (rand() - 0.5) * 0.4
  const slope = 0.5 + rand() * 0.5
  const wave = 0.05 + rand() * 0.06
  const phase = rand() * 6
  const torn = new Map<string, number>()
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const z = position.getZ(i)
    const key = keyOf(x, 0, z)
    if (!torn.has(key)) torn.set(key, rand())
    let y = Math.max(0, x - crease) * slope + Math.sin(z * 5 + phase) * wave
    let nextX = x + (torn.get(key)! - 0.5) * 0.08
    let nextZ = z + (torn.get(key)! - 0.5) * 0.08
    // L'angolo strappato: il vertice d'angolo rientra e si solleva.
    if (x > 0.45 && z > 0.45) {
      nextX -= 0.3
      nextZ -= 0.22
      y += 0.2
    }
    position.setXYZ(i, nextX, y, nextZ)
  }
  return geometry
}

/** Profilato a L con le due estremità spezzate in modo irregolare. */
function angleGeometry(rand: () => number): THREE.BufferGeometry {
  const t = 0.16
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(1, 0)
  shape.lineTo(1, t)
  shape.lineTo(t, t)
  shape.lineTo(t, 0.85)
  shape.lineTo(0, 0.85)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 })
  // L'asse lungo del profilato diventa x.
  geometry.translate(-0.5, -0.4, -0.5)
  geometry.rotateY(Math.PI / 2)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const shifts = new Map<string, number[]>()
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const key = keyOf(x, y, z)
    if (!shifts.has(key)) shifts.set(key, [rand(), rand(), rand()])
    const [a, b, c] = shifts.get(key)!
    // Solo gli spigoli all'estremità si strappano: lungo l'asse e di lato.
    const end = Math.abs(x) > 0.49 ? Math.sign(x) : 0
    position.setXYZ(i, x + end * (a - 0.7) * 0.28, y + (end !== 0 ? (b - 0.5) * 0.12 : 0), z + (end !== 0 ? (c - 0.5) * 0.12 : 0))
  }
  return geometry
}

/** Tubo spezzato: aperto, con i due orli seghettati e un leggero incurvamento. */
function pipeGeometry(rand: () => number): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true)
  geometry.rotateZ(Math.PI / 2)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const jagged = new Map<string, number>()
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const key = keyOf(x, y, z)
    if (!jagged.has(key)) jagged.set(key, rand())
    const roll = jagged.get(key)!
    const end = Math.sign(x)
    position.setXYZ(i, x - end * roll * 0.16, y - x * x * 0.18, z)
  }
  return geometry
}

const BUILDERS: Record<DebrisShapeId, (rand: () => number) => THREE.BufferGeometry> = {
  chunk: (rand) => new ConvexGeometry(pebblePoints(rand, 12)),
  shard: (rand) => new ConvexGeometry(shardPoints(rand)),
  slab: (rand) => new ConvexGeometry(platePoints(rand, 6 + Math.floor(rand() * 2), 0.1)),
  sheet: sheetGeometry,
  angle: angleGeometry,
  pipe: pipeGeometry,
  // Un vetro rotto ha tre o cinque lati, mai quattro: un rettangolo sottile non è un vetro rotto.
  pane: (rand) => new ConvexGeometry(platePoints(rand, rand() < 0.5 ? 3 : 5, 0.06)),
  splinter: (rand) => new ConvexGeometry(shardPoints(rand))
}

/** Un seme diverso per ogni forma, fisso per sempre. */
const SEEDS: Record<DebrisShapeId, number> = { chunk: 7101, shard: 7213, slab: 7331, sheet: 7457, angle: 7589, pipe: 7681, pane: 7793, splinter: 7907 }

/** La geometria di una forma, sempre la stessa: il chiamante la libera con `dispose`. */
export function buildDebrisGeometry(id: DebrisShapeId): THREE.BufferGeometry {
  return finish(BUILDERS[id](seeded(SEEDS[id])))
}
