import * as THREE from 'three'
import { WORLD_SCALE } from '@/lib/scale'

/* ============================================================================
 * Auto, furgoni e pick-up abbandonati nelle strade della mappa
 * Disegnati in codice, in metri veri e poi portati nella scala della scena:
 * una carrozzeria curva a sezioni con i passaruota tondi, l'abitacolo con vetri e
 * montanti a filo, paraurti, fari, targa, fughe, maniglie, specchietti e quattro
 * ruote con il battistrada a tasselli e il cerchio. Pick-up e furgoni portano un carico
 * (casse, fusti, gomme, telone). Ogni modello è una lista piatta di triangoli
 * con normale e colore per vertice e, dove c'è vernice, un numero che dice di
 * quanto schiarirla o scurirla: la tinta la sceglie ogni auto al momento di
 * metterla nella mappa, quindi dieci modelli bastano per una strada varia.
 * Un'auto costa in media meno di 800 triangoli: in mappa ce ne sono più di mille.
 * ========================================================================== */

type V3 = [number, number, number]
/** Una faccia: colore fisso (esadecimale) oppure vernice, con il tono per cui moltiplicare la tinta dell'auto. */
type Face = string | number

const PLASTIC = '#2a2a2c'
const GLASS = '#1b242c'
const BUMPER = '#3a3a3c'
const LAMP = '#d7d3bf'
const TAIL = '#8a1f1a'
const PLATE = '#b8b6a8'
const ARCH = '#121212'
const SHADE = '#0b0a09'
const HANDLE = '#6c6c6a'
const TREAD = ['#161617', '#272729']
const SIDEWALL = '#222224'
const RIM = '#8e8f8c'
const WOOD = ['#7a6244', '#6b5638', '#867050']
const DRUM = ['#2f4f6f', '#7a3a2a', '#4a5340']
const TARP = '#59604a'

class Soup {
  position: number[] = []
  normal: number[] = []
  color: number[] = []
  paint: number[] = []
  private tint = new THREE.Color()

  /** Un triangolo; la normale è quella geometrica, girata verso `out` se punta all'interno. */
  tri(a: V3, b: V3, c: V3, out: V3, face: Face): void {
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const uz = b[2] - a[2]
    const vx = c[0] - a[0]
    const vy = c[1] - a[1]
    const vz = c[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-9) return
    nx /= length
    ny /= length
    nz /= length
    const second = nx * out[0] + ny * out[1] + nz * out[2] < 0 ? c : b
    const third = second === b ? c : b
    if (second === c) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    if (typeof face === 'string') this.tint.set(face)
    else this.tint.setRGB(1, 1, 1)
    for (const point of [a, second, third]) {
      this.position.push(point[0], point[1], point[2])
      this.normal.push(nx, ny, nz)
      this.color.push(this.tint.r, this.tint.g, this.tint.b)
      this.paint.push(typeof face === 'number' ? face : 0)
    }
  }

  /**
   * Una pelle curva: griglia di punti [riga][colonna] con le normali medie delle facce
   * vicine, così i pannelli sfumano uno nell'altro. `face` sceglie il colore di ogni
   * maglia (`null`: la maglia manca). `mirror` la ripete sull'altro fianco.
   */
  skin(grid: V3[][], face: (row: number, column: number) => Face | null, mirror = true): void {
    const normals = grid.map((row) => row.map(() => new THREE.Vector3()))
    const cells: Array<[number, number]> = []
    const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let r = 0; r + 1 < grid.length; r += 1) {
      for (let c = 0; c + 1 < grid[r].length; c += 1) {
        a.fromArray(grid[r + 1][c + 1]).sub(b.fromArray(grid[r][c]))
        b.fromArray(grid[r + 1][c]).sub(n.fromArray(grid[r][c + 1]))
        n.crossVectors(a, b)
        for (const [i, j] of [[r, c], [r + 1, c], [r, c + 1], [r + 1, c + 1]]) normals[i][j].add(n)
        cells.push([r, c])
      }
    }
    // Sulla mezzeria le due metà si toccano: lì la normale non ha una parte di lato.
    normals.forEach((row, r) => row.forEach((normal, c) => {
      if (mirror && Math.abs(grid[r][c][0]) < 1e-6) normal.x = 0
      if (normal.lengthSq() < 1e-12) normal.set(0, 1, 0)
      normal.normalize()
    }))
    for (const side of mirror ? [1, -1] : [1]) {
      for (const [r, c] of cells) {
        const tone = face(r, c)
        if (tone === null) continue
        this.tint.set(typeof tone === 'string' ? tone : '#ffffff')
        const corners = [[r, c], [r + 1, c + 1], [r + 1, c], [r, c], [r, c + 1], [r + 1, c + 1]]
        for (let k = 0; k < 6; k += 3) {
          const three = [corners[k], corners[k + 1], corners[k + 2]]
          const [p, q, w] = three.map(([i, j]) => grid[i][j])
          if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5 || Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]) < 1e-5 || Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]) < 1e-5) continue
          for (const [i, j] of side > 0 ? three : three.reverse()) {
            this.position.push(grid[i][j][0] * side, grid[i][j][1], grid[i][j][2])
            this.normal.push(normals[i][j].x * side, normals[i][j].y, normals[i][j].z)
            this.color.push(this.tint.r, this.tint.g, this.tint.b)
            this.paint.push(typeof tone === 'number' ? tone : 0)
          }
        }
      }
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, out: V3, face: Face): void {
    this.tri(a, b, c, out, face)
    this.tri(a, c, d, out, face)
  }
}

interface LoftSpec {
  y: [number, number]
  /** z dietro e davanti, alla base e in cima. */
  base: [number, number]
  top: [number, number]
  /** Mezza larghezza alla base e in cima. */
  hw: [number, number]
  x?: number
  faces: { top?: Face; front?: Face; back?: Face; side?: Face; bottom?: Face }
}

interface Loft {
  spec: LoftSpec
  /** Mezza larghezza alla quota `y`. */
  half: (y: number) => number
  front: (y: number) => number
  back: (y: number) => number
}

/** Tronco di piramide con le facce piane: base e cima rettangolari, la cima più stretta o spostata. */
function loft(soup: Soup, spec: LoftSpec): Loft {
  const { y, base, top, hw, faces } = spec
  const x = spec.x ?? 0
  const corner = (sx: number, high: boolean, front: boolean): V3 => [x + sx * hw[high ? 1 : 0], y[high ? 1 : 0], (high ? top : base)[front ? 1 : 0]]
  if (faces.top !== undefined) soup.quad(corner(-1, true, false), corner(-1, true, true), corner(1, true, true), corner(1, true, false), [0, 1, 0], faces.top)
  if (faces.front !== undefined) soup.quad(corner(-1, false, true), corner(1, false, true), corner(1, true, true), corner(-1, true, true), [0, 0, 1], faces.front)
  if (faces.back !== undefined) soup.quad(corner(1, false, false), corner(-1, false, false), corner(-1, true, false), corner(1, true, false), [0, 0, -1], faces.back)
  if (faces.bottom !== undefined) soup.quad(corner(-1, false, false), corner(1, false, false), corner(1, false, true), corner(-1, false, true), [0, -1, 0], faces.bottom)
  if (faces.side !== undefined) {
    for (const sx of [-1, 1]) soup.quad(corner(sx, false, false), corner(sx, false, true), corner(sx, true, true), corner(sx, true, false), [sx, 0, 0], faces.side)
  }
  const t = (value: number): number => (value - y[0]) / (y[1] - y[0] || 1)
  const lerp = (pair: [number, number], at: number): number => pair[0] + (pair[1] - pair[0]) * at
  return {
    spec,
    half: (at) => lerp(hw, t(at)),
    front: (at) => lerp([base[1], top[1]], t(at)),
    back: (at) => lerp([base[0], top[0]], t(at))
  }
}

function box(soup: Soup, centre: V3, size: V3, faces: LoftSpec['faces'], bottom = false): void {
  loft(soup, {
    y: [centre[1] - size[1] / 2, centre[1] + size[1] / 2],
    base: [centre[2] - size[2] / 2, centre[2] + size[2] / 2],
    top: [centre[2] - size[2] / 2, centre[2] + size[2] / 2],
    hw: [size[0] / 2, size[0] / 2],
    x: centre[0],
    faces: bottom ? { ...faces, bottom: faces.side } : faces
  })
}

/** Un pezzo disegnato sulla fiancata di un solido, un soffio fuori. `z` e `y` assoluti: i fianchi di un tronco sono piani. */
function onSide(soup: Soup, solid: Loft, sx: number, z: [number, number], y: [number, number], face: Face, lift = 0.004): void {
  const at = (zz: number, yy: number): V3 => [sx * (solid.half(yy) + lift), yy, zz]
  soup.quad(at(z[0], y[0]), at(z[1], y[0]), at(z[1], y[1]), at(z[0], y[1]), [sx, 0, 0], face)
}

function onBack(soup: Soup, solid: Loft, x: [number, number], y: [number, number], face: Face, lift = 0.004): void {
  const at = (xx: number, yy: number): V3 => [xx, yy, solid.back(yy) - lift]
  soup.quad(at(x[0], y[0]), at(x[1], y[0]), at(x[1], y[1]), at(x[0], y[1]), [0, 0, -1], face)
}

/** Cilindro con l'asse in verticale: fusti e pile di gomme. */
function drum(soup: Soup, centre: V3, radius: number, height: number, face: Face, lid: Face, segments = 8): void {
  const ring = (angle: number, y: number): V3 => [centre[0] + radius * Math.cos(angle), y, centre[2] + radius * Math.sin(angle)]
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2
    const b = ((i + 1) / segments) * Math.PI * 2
    const mid = (a + b) / 2
    const low = centre[1] - height / 2
    const high = centre[1] + height / 2
    soup.quad(ring(a, low), ring(b, low), ring(b, high), ring(a, high), [Math.cos(mid), 0, Math.sin(mid)], face)
    soup.tri([centre[0], high, centre[2]], ring(b, high), ring(a, high), [0, 1, 0], lid)
  }
}

/** Una ruota: battistrada a tasselli che si alternano, fianco, cerchio. `axis` è x per le ruote di fianco, z per la ruota di scorta. */
function wheel(soup: Soup, centre: V3, axis: 'x' | 'z', outward: 1 | -1, radius: number, width: number, segments = 10): void {
  const along = (offset: number, angle: number, scale = 1): V3 => {
    const u = radius * scale * Math.cos(angle)
    const v = radius * scale * Math.sin(angle)
    return axis === 'x' ? [centre[0] + offset, centre[1] + u, centre[2] + v] : [centre[0] + u, centre[1] + v, centre[2] + offset]
  }
  const axisVector = (sign: number): V3 => (axis === 'x' ? [sign, 0, 0] : [0, 0, sign])
  const outer = (outward * width) / 2
  const inner = -outer
  const hubSet = outer + outward * 0.006
  const hubCentre: V3 = axis === 'x' ? [centre[0] + hubSet, centre[1], centre[2]] : [centre[0], centre[1], centre[2] + hubSet]
  const sideCentre: V3 = axis === 'x' ? [centre[0] + outer, centre[1], centre[2]] : [centre[0], centre[1], centre[2] + outer]
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2
    const b = ((i + 1) / segments) * Math.PI * 2
    const mid = (a + b) / 2
    const radial: V3 = axis === 'x' ? [0, Math.cos(mid), Math.sin(mid)] : [Math.cos(mid), Math.sin(mid), 0]
    soup.quad(along(inner, a), along(inner, b), along(outer, b), along(outer, a), radial, TREAD[i % 2])
    soup.tri(sideCentre, along(outer, a), along(outer, b), axisVector(outward), SIDEWALL)
    soup.tri(hubCentre, along(hubSet, a, 0.58), along(hubSet, b, 0.58), axisVector(outward), RIM)
  }
}

/* -------------------------------------------------------------------------- */
/* Modelli                                                                    */
/* -------------------------------------------------------------------------- */

type Shape = 'car' | 'pickup' | 'van' | 'suv' | 'jeep' | 'sport'

interface Kind {
  shape: Shape
  /** Metri: lunghezza, larghezza, altezza, quota della linea di cintura (cima della scocca). */
  l: number
  w: number
  h: number
  belt: number
  /** Raggio della ruota. */
  r: number
  /** z dei due assi: dietro e davanti. */
  axles: [number, number]
  /** Cabina: base dietro e davanti, cima dietro e davanti. */
  cabin: [number, number, number, number]
}

const KINDS: Record<string, Kind> = {
  'car-compact': { shape: 'car', l: 3.6, w: 1.65, h: 1.5, belt: 0.9, r: 0.29, axles: [-1.1, 1.05], cabin: [-1.45, 0.85, -1.35, 0.5] },
  'car-coupe': { shape: 'car', l: 4.3, w: 1.78, h: 1.3, belt: 0.82, r: 0.31, axles: [-1.3, 1.35], cabin: [-1.35, 0.55, -1.05, 0.1] },
  'car-hatchback': { shape: 'car', l: 3.95, w: 1.72, h: 1.45, belt: 0.88, r: 0.3, axles: [-1.2, 1.2], cabin: [-1.8, 0.8, -1.55, 0.4] },
  'car-sedan': { shape: 'car', l: 4.7, w: 1.8, h: 1.45, belt: 0.88, r: 0.31, axles: [-1.45, 1.4], cabin: [-1.15, 0.95, -0.85, 0.4] },
  'car-sport': { shape: 'sport', l: 4.4, w: 1.9, h: 1.15, belt: 0.7, r: 0.32, axles: [-1.35, 1.4], cabin: [-1.0, 0.5, -0.65, 0.0] },
  'car-wagon': { shape: 'car', l: 4.75, w: 1.8, h: 1.5, belt: 0.9, r: 0.31, axles: [-1.45, 1.45], cabin: [-2.05, 0.9, -1.9, 0.45] },
  'car-offroad': { shape: 'jeep', l: 4.0, w: 1.82, h: 1.85, belt: 1.05, r: 0.4, axles: [-1.25, 1.2], cabin: [-1.75, 0.6, -1.7, 0.5] },
  'car-minivan': { shape: 'van', l: 5.3, w: 2.0, h: 2.4, belt: 1.0, r: 0.34, axles: [-1.7, 1.65], cabin: [0.75, 2.2, 0.75, 1.8] },
  'car-pickup': { shape: 'pickup', l: 5.3, w: 1.88, h: 1.78, belt: 0.98, r: 0.37, axles: [-1.65, 1.6], cabin: [-0.15, 1.35, 0.0, 1.0] },
  'car-suv': { shape: 'suv', l: 4.75, w: 1.95, h: 1.82, belt: 1.05, r: 0.37, axles: [-1.45, 1.45], cabin: [-2.2, 1.0, -2.05, 0.65] }
}

/** Quanti carichi o allestimenti diversi ha un modello: il numero di varianti da cui scegliere. */
export function carVariants(model: string): number {
  switch (KINDS[model]?.shape) {
    case 'pickup':
      return 6
    case 'van':
    case 'suv':
    case 'jeep':
      return 2
    default:
      return 1
  }
}

export function carModels(): string[] {
  return Object.keys(KINDS)
}

/** Curva morbida da 0 a 1. */
const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }

/**
 * La carrozzeria: sezioni da coda a muso, ognuna dal sottoporta alla mezzeria del cofano.
 * Il bordo basso sale seguendo il cerchio dei passaruota, le punte si stringono in pianta
 * e il cofano scende verso il muso.
 */
function bodyShell(soup: Soup, kind: Kind, top: (z: number) => number, open: [number, number] | null): (z: number, k: number) => V3 {
  const { l, w, belt, r, axles } = kind
  const arch = r * 1.2
  const end = l / 2
  const zs = [-end, -end + 0.07, -end + 0.24, ...axles.flatMap((z) => [-1, -0.72, 0, 0.72, 1].map((k) => z + k * arch)), (axles[0] + axles[1]) / 2, end - 0.24, end - 0.07, end]
    .filter((z) => z >= -end && z <= end)
    .sort((p, q) => p - q)
    .filter((z, i, all) => i === 0 || z - all[i - 1] > 0.03)
  const section = (z: number): V3[] => {
    // 0 a metà auto, 1 alla punta: quanto si stringe e si abbassa.
    const tip = ease((Math.abs(z) - end + 0.62) / 0.62)
    const nose = Math.max(0, (Math.abs(z) - end + 0.24) / 0.24)
    const half = (w / 2) * (1 - 0.13 * tip * tip - 0.05 * nose * nose)
    const high = top(z) - 0.13 * nose * nose
    let low = 0.2 + 0.1 * tip
    for (const axle of axles) if (Math.abs(z - axle) < arch - 1e-4) low = Math.max(low, r + Math.sqrt(arch * arch - (z - axle) ** 2))
    const line = (y: number): number => Math.min(high - 0.06, Math.max(low, y))
    // Il parafango sporge un dito attorno alla ruota.
    const flare = axles.reduce((most, axle) => Math.max(most, 1 - Math.abs(z - axle) / (arch * 1.5)), 0) * 0.03
    return [
      [half * 0.95 + flare, low, z],
      [half + flare, line(low + (belt - low) * 0.45), z],
      [half * 0.985, line(belt - 0.13), z],
      [half * 0.9, high, z],
      [half * 0.45, high + 0.035, z],
      [0, high + 0.045, z]
    ]
  }
  const grid = zs.map(section)
  soup.skin(grid, (row, column) => {
    const middle = (zs[row] + zs[row + 1]) / 2
    if (open && column >= 3 && middle > open[0] && middle < open[1]) return null
    // Paraurti e fascia bassa in plastica alle due punte.
    if (column === 0 && Math.abs(middle) > end - 0.24) return BUMPER
    return column >= 3 ? 1.05 : 1
  })
  // Le due punte, chiuse da una faccia leggermente bombata: paraurti, targa, mascherina.
  for (const sign of [1, -1]) {
    const rim = section(sign * end)
    const bulge = (p: V3, depth: number): V3 => [p[0], p[1], p[2] + sign * depth]
    const half = rim[1][0]
    const high = rim[3][1]
    const rows = [0, 0.38, 0.42, 1].map((t) => {
      const y = rim[0][1] + (high - rim[0][1]) * t
      const depth = t < 0.4 ? 0.05 : 0.018
      // L'ultima riga combacia con il bordo del cofano, bombatura compresa.
      if (t === 1) return [rim[3], bulge([half * 0.8, high + 0.008, sign * end], 0), rim[4], rim[5]]
      return [bulge([half, y, sign * end], 0), bulge([half * 0.86, y, sign * end], depth), bulge([half * 0.42, y, sign * end], depth + 0.014), bulge([0, y, sign * end], depth + 0.018)]
    })
    soup.skin(sign > 0 ? [...rows].reverse() : rows, (row, column) => {
      const from = sign > 0 ? 2 - row : row
      if (from === 0) return BUMPER
      if (from === 1) return ARCH
      return sign > 0 ? (column === 2 ? '#17181a' : 1) : 1
    })
  }
  // Punto della fiancata alla quota `y`, un soffio fuori: per fughe, maniglie e fanali.
  return (z, y) => {
    const points = section(z)
    let k = 0
    while (k < 2 && y > points[k + 1][1]) k += 1
    const [p, q] = [points[k], points[k + 1]]
    const t = Math.max(0, Math.min(1, (y - p[1]) / (q[1] - p[1] || 1)))
    return [p[0] + (q[0] - p[0]) * t + 0.006, y, z]
  }
}

/** L'abitacolo: vetri e montanti a filo, spigoli tondi in pianta, tetto bombato. */
function greenhouse(soup: Soup, kind: Kind, base: number, wide: number, narrow: number, closed = 0): void {
  const { h, cabin } = kind
  // Mezza pianta, dal parabrezza al lunotto: [x, z] da -1 a 1.
  const plan: Array<[number, number]> = [[0, 1], [0.86, 0.985], [0.985, 0.9], [1, 0.02 + closed], [1, -0.06 + closed], [0.99, -0.86], [0.88, -0.985], [0, -1]]
  const ring = (t: number, shrink = 1, lift = 0): V3[] => {
    const back = cabin[0] + (cabin[2] - cabin[0]) * t
    const front = cabin[1] + (cabin[3] - cabin[1]) * t
    const half = (wide + (narrow - wide) * t + 0.035 * Math.sin(Math.PI * t)) * shrink
    return plan.map(([x, z]) => [x * half, base + (h - 0.05 - base) * t + lift, (back + front) / 2 + (z * (front - back) * shrink) / 2])
  }
  const rows = [ring(0), ring(0.5), ring(0.93), ring(1), ring(1, 0.9, 0.04), ring(1, 0.02, 0.05)]
  // Dal basso all'alto con il muso per primo la griglia guarda in dentro: si gira l'ordine delle colonne.
  soup.skin(rows.map((row) => [...row].reverse()), (row, column) => {
    if (row >= 2) return 1.08
    const at = plan.length - 2 - column
    return at === 1 || at === 3 || at === 5 ? 0.92 : GLASS
  })
}

function build(kind: Kind, variant: number): Soup {
  const soup = new Soup()
  const { l, w, h, belt, r, axles, cabin } = kind
  const hw = w / 2
  const shape = kind.shape
  const pickup = shape === 'pickup'
  const van = shape === 'van'
  const floorTop = 0.78
  const boxy = shape === 'jeep' || shape === 'suv' || van || pickup

  // L'ombra sotto l'auto: queste auto non ne proiettano, e senza sembrano sospese.
  soup.quad([-hw * 0.88, 0.03, -l / 2 + 0.3], [hw * 0.88, 0.03, -l / 2 + 0.3], [hw * 0.88, 0.03, l / 2 - 0.3], [-hw * 0.88, 0.03, l / 2 - 0.3], [0, 1, 0], SHADE)

  // Cofano che scende verso il muso, baule appena più basso della cintura; il cassone del pick-up alle sue sponde.
  const drop = boxy ? 0.07 : 0.17
  const top = (z: number): number => {
    if (z > cabin[1]) return belt - drop * ease((z - cabin[1]) / (l / 2 - cabin[1]))
    if (pickup && z < cabin[0]) return floorTop + 0.3
    return z < cabin[0] ? belt - 0.04 * ease((cabin[0] - z) / 0.5) : belt
  }
  const side = bodyShell(soup, kind, top, pickup ? [-l / 2 + 0.1, cabin[0] - 0.05] : null)
  // Il buio fra le ruote: dietro i passaruota non si deve vedere attraverso.
  loft(soup, { y: [0.24, belt - 0.16], base: [-l / 2 + 0.2, l / 2 - 0.2], top: [-l / 2 + 0.2, l / 2 - 0.2], hw: [hw - 0.27, hw - 0.27], faces: { side: ARCH, top: pickup ? '#2b2b2c' : undefined } })

  // Pezzi posati sulla fiancata curva, due strisce in verticale perché ne seguano la pancia.
  const onBody = (z: [number, number], y: [number, number], face: Face): void => {
    const middle = (y[0] + y[1]) / 2
    for (const sx of [-1, 1]) {
      const at = (zz: number, yy: number): V3 => { const p = side(zz, yy); return [p[0] * sx, p[1], p[2]] }
      const steps: Array<[number, number]> = y[1] - y[0] > 0.3 ? [[y[0], middle], [middle, y[1]]] : [y]
      for (const [low, high] of steps) soup.quad(at(z[0], low), at(z[1], low), at(z[1], high), at(z[0], high), [sx, 0, 0], face)
    }
  }
  // Fari e fanali che girano attorno all'angolo, e la targa.
  const lamps = (sign: 1 | -1, face: Face): void => {
    const end = sign * (l / 2)
    const y: [number, number] = [top(end) - 0.27, top(end) - 0.15]
    for (const sx of [-1, 1]) {
      const x = (k: number): number => sx * hw * k
      soup.quad([x(0.42), y[0], end + sign * 0.034], [x(0.8), y[0], end + sign * 0.026], [x(0.79), y[1], end + sign * 0.026], [x(0.4), y[1], end + sign * 0.034], [0, 0, sign], face)
    }
    onBody(sign > 0 ? [end - 0.2, end - 0.02] : [end + 0.02, end + 0.2], y, face)
  }
  lamps(1, LAMP)
  lamps(-1, TAIL)
  soup.quad([-0.26, 0.4, -l / 2 - 0.075], [0.26, 0.4, -l / 2 - 0.075], [0.26, 0.51, -l / 2 - 0.075], [-0.26, 0.51, -l / 2 - 0.075], [0, 0, -1], PLATE)

  // Fughe delle portiere e maniglie.
  const doorEnd = Math.min(pickup || van ? cabin[1] - 0.3 : cabin[1] - 0.05, axles[1] - r * 1.25)
  const doorStart = Math.max(pickup || van ? cabin[0] + 0.1 : cabin[0] + 0.25, axles[0] + r * 1.25)
  const seam = (doorEnd - doorStart) / 2
  for (const z of pickup || van ? [doorStart, doorEnd] : [doorStart, doorStart + seam, doorEnd]) onBody([z - 0.012, z + 0.012], [0.28, belt - 0.04], PLASTIC)
  for (const z of pickup || van ? [doorStart + 0.08] : [doorStart + 0.06, doorStart + seam + 0.06]) onBody([z, z + 0.15], [belt - 0.2, belt - 0.165], HANDLE)

  const wide = hw * (boxy ? 0.93 : 0.89)
  greenhouse(soup, kind, belt - 0.02, wide, hw * (shape === 'jeep' ? 0.9 : boxy ? 0.83 : 0.72), van || pickup ? -0.6 : 0)
  // Specchietti.
  for (const sx of [-1, 1]) box(soup, [sx * (hw * 0.88 + 0.06), belt + 0.07, cabin[1] - 0.22], [0.12, 0.13, 0.1], { top: PLASTIC, front: PLASTIC, back: PLASTIC, side: PLASTIC })

  // Il cassone chiuso del furgone, dietro la cabina.
  let rear: Loft | null = null
  if (van) rear = loft(soup, { y: [belt - 0.03, h], base: [-l / 2 + 0.05, cabin[0] + 0.05], top: [-l / 2 + 0.12, cabin[0] + 0.05], hw: [hw * 0.93, hw * 0.86], faces: { top: 1.1, front: 1, back: 1, side: 1 } })

  // Ruote.
  for (const sx of [-1, 1] as const) {
    for (const z of axles) wheel(soup, [sx * (hw - 0.13), r, z], 'x', sx, r, 0.22)
  }

  if (shape === 'sport') {
    // Alettone e i suoi due sostegni.
    box(soup, [0, belt + 0.2, -l / 2 + 0.22], [w * 0.8, 0.035, 0.28], { top: 0.8, front: 0.8, back: 0.8, side: 0.8 })
    for (const sx of [-1, 1]) box(soup, [sx * w * 0.3, belt + 0.08, -l / 2 + 0.22], [0.04, 0.22, 0.16], { side: 0.8, front: 0.8, back: 0.8 })
  }

  if (pickup) {
    // Sponde del cassone sopra il pianale.
    for (const sx of [-1, 1]) box(soup, [sx * (hw - 0.06), floorTop + 0.15, (-l / 2 + cabin[0]) / 2], [0.1, 0.3, cabin[0] + l / 2 - 0.1], { top: 1, side: 1, front: 1, back: 1 })
    box(soup, [0, floorTop + 0.15, -l / 2 + 0.08], [w - 0.02, 0.3, 0.08], { top: 1, side: 1, front: 1, back: 1 })
    box(soup, [0, floorTop + 0.22, cabin[0] - 0.1], [w - 0.02, 0.44, 0.08], { top: 1, side: 1, front: 1, back: 1 })
    const zc = (-l / 2 + cabin[0]) / 2
    if (variant === 1) {
      // Casse di legno e di metallo.
      box(soup, [-0.4, floorTop + 0.3, zc + 0.5], [0.8, 0.6, 0.8], { top: WOOD[0], front: WOOD[1], back: WOOD[1], side: WOOD[2] })
      box(soup, [0.45, floorTop + 0.25, zc + 0.5], [0.7, 0.5, 0.7], { top: WOOD[2], front: WOOD[0], back: WOOD[0], side: WOOD[1] })
      box(soup, [0, floorTop + 0.25, zc - 0.5], [1.1, 0.5, 0.7], { top: '#59604a', front: '#4a5340', back: '#4a5340', side: '#4a5340' })
      box(soup, [-0.2, floorTop + 0.75, zc + 0.5], [0.6, 0.4, 0.6], { top: WOOD[1], front: WOOD[2], back: WOOD[2], side: WOOD[0] })
    } else if (variant === 2) {
      for (const [dx, dz, c] of [[-0.45, 0.55, 0], [0.4, 0.55, 1], [-0.45, -0.3, 2], [0.4, -0.3, 0], [0, -1.0, 1]] as const) drum(soup, [dx, floorTop + 0.4, zc + dz], 0.26, 0.8, DRUM[c], '#3a3d3a')
    } else if (variant === 3) {
      for (const [dx, dz, up] of [[-0.4, 0.5, 0], [0.4, 0.5, 0], [-0.4, -0.5, 0], [0.4, -0.5, 0], [0, 0, 1]] as const) drum(soup, [dx, floorTop + 0.15 + up * 0.3, zc + dz], 0.34, 0.3, '#18181a', '#26262a', 8)
    } else if (variant === 4) {
      // Telone steso sul carico.
      loft(soup, { y: [floorTop, floorTop + 0.55], base: [-l / 2 + 0.2, cabin[0] - 0.2], top: [-l / 2 + 0.45, cabin[0] - 0.5], hw: [hw - 0.1, hw * 0.55], faces: { top: TARP, front: TARP, back: TARP, side: TARP } })
    } else if (variant === 5) {
      // Mucchio di sacchi di sabbia.
      for (const [dx, dz, up] of [[-0.35, 0.6, 0], [0.35, 0.6, 0], [-0.35, -0.1, 0], [0.35, -0.1, 0], [0, 0.25, 1], [0, 0.95, 1]] as const) box(soup, [dx, floorTop + 0.14 + up * 0.26, zc + dz], [0.6, 0.26, 0.5], { top: '#9a8f72', front: '#857b61', back: '#857b61', side: '#8c8266' })
    }
  }

  if (van) {
    // Cassone: tetto chiaro, portelloni dietro, fascia di colore sulla fiancata.
    const cargo = rear as Loft
    onBack(soup, cargo, [-0.012, 0.012], [belt, h - 0.1], PLASTIC, 0.004)
    onBack(soup, cargo, [-0.3, -0.1], [1.15, 1.3], HANDLE, 0.006)
    for (const sx of [-1, 1]) {
      onSide(soup, cargo, sx, [-l / 2 + 0.6, cabin[0] - 0.3], [1.45, 1.8], variant === 1 ? '#a8322a' : '#c9c5b8', 0.004)
      // Porta scorrevole.
      onSide(soup, cargo, sx, [-0.6 - 0.008, -0.6 + 0.008], [belt, h - 0.1], PLASTIC, 0.006)
    }
  }

  if (shape === 'suv' || shape === 'jeep') {
    // Barre sul tetto.
    for (const sx of [-1, 1]) box(soup, [sx * hw * 0.55, h + 0.04, (cabin[2] + cabin[3]) / 2], [0.05, 0.05, cabin[3] - cabin[2] - 0.2], { top: PLASTIC, side: PLASTIC, front: PLASTIC, back: PLASTIC })
    for (const z of [cabin[2] + 0.35, cabin[3] - 0.35]) box(soup, [0, h + 0.04, z], [w * 0.95 * 0.8, 0.05, 0.05], { top: PLASTIC, side: PLASTIC, front: PLASTIC, back: PLASTIC })
    if (variant === 1 && shape === 'suv') {
      box(soup, [0, h + 0.3, (cabin[2] + cabin[3]) / 2 + 0.1], [0.9, 0.5, 1.0], { top: WOOD[0], front: WOOD[1], back: WOOD[1], side: WOOD[2] })
    }
  }
  if (shape === 'jeep') {
    // Ruota di scorta dietro, e il paraurti da fuoristrada.
    wheel(soup, [0, belt + 0.02, -l / 2 - 0.2], 'z', -1, r * 0.95, 0.24)
    if (variant === 1) box(soup, [0, belt + 0.55, l / 2 - 0.1], [w * 0.8, 0.1, 0.1], { top: PLASTIC, side: PLASTIC, front: PLASTIC, back: PLASTIC })
  }
  return soup
}

/** La variante di `carTemplate` per chi la guarda da lontano. */
export const FAR = -1

/** L'auto oltre un centinaio di metri: scocca, abitacolo, cassone, ruote e fari in una quarantina di triangoli. */
function buildFar({ shape, l, w, h, belt, r, axles, cabin }: Kind): Soup {
  const soup = new Soup()
  const hw = w / 2
  const end = l / 2
  soup.quad([-hw, 0.03, -end + 0.1], [hw, 0.03, -end + 0.1], [hw, 0.03, end - 0.1], [-hw, 0.03, end - 0.1], [0, 1, 0], SHADE)
  loft(soup, { y: [0.28, belt], base: [-end, end], top: [-end + 0.06, end - 0.12], hw: [hw, hw * 0.92], faces: { top: 1.05, front: 1, back: 1, side: 1 } })
  loft(soup, { y: [belt, h], base: [cabin[0], cabin[1]], top: [cabin[2], cabin[3]], hw: [hw * 0.89, hw * 0.76], faces: { top: 1.08, front: GLASS, back: GLASS, side: GLASS } })
  if (shape === 'van') loft(soup, { y: [belt, h], base: [-end + 0.05, cabin[0]], top: [-end + 0.12, cabin[0]], hw: [hw * 0.93, hw * 0.86], faces: { top: 1.1, front: 1, back: 1, side: 1 } })
  for (const sx of [-1, 1]) {
    for (const z of axles) soup.quad([sx * (hw + 0.01), 0.02, z - r], [sx * (hw + 0.01), 0.02, z + r], [sx * (hw + 0.01), r * 2, z + r * 0.7], [sx * (hw + 0.01), r * 2, z - r * 0.7], [sx, 0, 0], ARCH)
  }
  for (const [z, face] of [[1, LAMP], [-1, TAIL]] as const) soup.quad([-hw * 0.8, belt - 0.32, z * (end + 0.01)], [hw * 0.8, belt - 0.32, z * (end + 0.01)], [hw * 0.8, belt - 0.2, z * (end + 0.01)], [-hw * 0.8, belt - 0.2, z * (end + 0.01)], [0, 0, z], face)
  return soup
}

/* -------------------------------------------------------------------------- */
/* Geometrie pronte                                                           */
/* -------------------------------------------------------------------------- */

export interface CarTemplate {
  position: Float32Array
  normal: Float32Array
  color: Float32Array
  /** Per vertice: 0 se il colore è fisso, altrimenti il tono della vernice. */
  paint: Float32Array
  triangles: number
}

const cache = new Map<string, CarTemplate>()

/** Il modello in scala di scena, con il muso verso +z, le ruote su y = 0. Si costruisce una volta sola. */
export function carTemplate(model: string, variant = 0): CarTemplate {
  const key = `${model}:${variant}`
  const known = cache.get(key)
  if (known) return known
  const kind = KINDS[model] ?? KINDS['car-sedan']
  const soup = variant === FAR ? buildFar(kind) : build(kind, variant)
  const scale = 1 / WORLD_SCALE
  const template: CarTemplate = {
    position: Float32Array.from(soup.position, (value) => value * scale),
    normal: Float32Array.from(soup.normal),
    color: Float32Array.from(soup.color),
    paint: Float32Array.from(soup.paint),
    triangles: soup.position.length / 9
  }
  cache.set(key, template)
  return template
}

/** Ingombro di un modello, unità: mezza larghezza (X), mezza lunghezza (Z) e cima, i più grandi fra le sue varianti, attorno all'origine dell'auto. */
export interface CarBounds {
  hw: number
  hd: number
  h: number
}

const boundsCache = new Map<string, CarBounds>()

/** Le misure dell'auto disegnate qui sopra sono l'unica sorgente: disegno e solidi di collisione (`solids.ts`) le leggono da qui. */
export function carBounds(model: string): CarBounds {
  const known = boundsCache.get(model)
  if (known) return known
  const bounds: CarBounds = { hw: 0, hd: 0, h: 0 }
  for (let variant = 0; variant < carVariants(model); variant += 1) {
    const { position } = carTemplate(model, variant)
    for (let i = 0; i < position.length; i += 3) {
      bounds.hw = Math.max(bounds.hw, Math.abs(position[i]))
      bounds.h = Math.max(bounds.h, position[i + 1])
      bounds.hd = Math.max(bounds.hd, Math.abs(position[i + 2]))
    }
  }
  boundsCache.set(model, bounds)
  return bounds
}

export interface CarPlacement {
  model: string
  variant: number
  x: number
  z: number
  yaw: number
  /** Tinta della vernice. */
  paint: THREE.Color
  /** Per quanto si moltiplicano tutti i colori: un'auto bruciata tiene appena un'ombra. */
  tone: number
}

/** Fonde le auto di un gruppo di isolati in una geometria sola: colore per vertice, normali, niente indici; `solidStarts` dice dove comincia ognuna. */
export function mergeCars(cars: CarPlacement[]): THREE.BufferGeometry {
  const templates = cars.map((car) => carTemplate(car.model, car.variant))
  const vertices = templates.reduce((sum, template) => sum + template.position.length / 3, 0)
  const position = new Float32Array(vertices * 3)
  const normal = new Float32Array(vertices * 3)
  const color = new Float32Array(vertices * 3)
  const starts = new Int32Array(cars.length + 1)
  let at = 0
  cars.forEach((car, index) => {
    const template = templates[index]
    const cos = Math.cos(car.yaw)
    const sin = Math.sin(car.yaw)
    const count = template.position.length / 3
    for (let i = 0; i < count; i += 1, at += 1) {
      const px = template.position[i * 3]
      const nx = template.normal[i * 3]
      // Rotazione attorno a y: x' = x cos + z sin, z' = -x sin + z cos.
      position[at * 3] = car.x + px * cos + template.position[i * 3 + 2] * sin
      position[at * 3 + 1] = template.position[i * 3 + 1]
      position[at * 3 + 2] = car.z - px * sin + template.position[i * 3 + 2] * cos
      normal[at * 3] = nx * cos + template.normal[i * 3 + 2] * sin
      normal[at * 3 + 1] = template.normal[i * 3 + 1]
      normal[at * 3 + 2] = -nx * sin + template.normal[i * 3 + 2] * cos
      const tint = template.paint[i]
      const factor = car.tone
      color[at * 3] = (tint > 0 ? car.paint.r * tint : template.color[i * 3]) * factor
      color[at * 3 + 1] = (tint > 0 ? car.paint.g * tint : template.color[i * 3 + 1]) * factor
      color[at * 3 + 2] = (tint > 0 ? car.paint.b * tint : template.color[i * 3 + 2]) * factor
    }
    starts[index + 1] = at
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.userData.solidStarts = starts
  return geometry
}

/** Vernici stinte dal sole e dalla polvere: l'auto ne prende una dal suo posto, senza toccare il resto della mappa. */
const PAINTS = ['#a8322a', '#b9b6ae', '#2c2f33', '#3b4c5c', '#8f8a78', '#4d5547', '#b59a3a', '#2f6f73', '#7a3128', '#5a6b8c', '#8d8f8c', '#6b4a2f']

/** Numero in [0, 1) che dipende solo dal posto e da `salt`: stabile da una partita all'altra. */
export function placeHash(x: number, z: number, salt = 0): number {
  return Math.abs(Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453) % 1
}

export function paintFor(x: number, z: number): THREE.Color {
  const base = new THREE.Color(PAINTS[Math.floor(placeHash(x, z, 1) * PAINTS.length)])
  // Un po' più chiara o più scura, e sbiadita verso il grigio.
  const fade = 0.5 + placeHash(x, z, 2) * 0.25
  const gray = (base.r + base.g + base.b) / 3
  return base.lerp(new THREE.Color(gray, gray, gray), 0.42).multiplyScalar(fade)
}
