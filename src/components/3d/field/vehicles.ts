import * as THREE from 'three'
import { WORLD_SCALE } from '@/lib/scale'

/* ============================================================================
 * Auto, furgoni e pick-up abbandonati nelle strade della mappa
 * Disegnati in codice, in metri veri e poi portati nella scala della scena:
 * scocca a pezzi (fiancata, cofano, cabina con i vetri e i montanti), paraurti,
 * fari davanti e dietro, targa, maniglie, specchietti e quattro ruote con il
 * battistrada a tasselli e il cerchio. Pick-up e furgoni portano un carico
 * (casse, fusti, gomme, telone). Ogni modello è una lista piatta di triangoli
 * con normale e colore per vertice e, dove c'è vernice, un numero che dice di
 * quanto schiarirla o scurirla: la tinta la sceglie ogni auto al momento di
 * metterla nella mappa, quindi dieci modelli bastano per una strada varia.
 * Un'auto costa meno di 340 triangoli, quanto il modello che sostituisce.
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

/** Come `onSide`, ma `t` va da 0 (dietro) a 1 (davanti) lungo il bordo del solido a quella quota: segue i montanti inclinati. */
function onSideAlong(soup: Soup, solid: Loft, sx: number, t: [number, number], y: [number, number], face: Face, lift = 0.004): void {
  const at = (u: number, yy: number): V3 => [sx * (solid.half(yy) + lift), yy, solid.back(yy) + (solid.front(yy) - solid.back(yy)) * u]
  soup.quad(at(t[0], y[0]), at(t[1], y[0]), at(t[1], y[1]), at(t[0], y[1]), [sx, 0, 0], face)
}

function onFront(soup: Soup, solid: Loft, x: [number, number], y: [number, number], face: Face, lift = 0.004): void {
  const at = (xx: number, yy: number): V3 => [xx, yy, solid.front(yy) + lift]
  soup.quad(at(x[0], y[0]), at(x[1], y[0]), at(x[1], y[1]), at(x[0], y[1]), [0, 0, 1], face)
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

/** Le facce che servono a un solido chiuso in alto: tutto vernice, il tetto un poco più chiaro. */
const bodyFaces = (top = 1.05): LoftSpec['faces'] => ({ top, front: 1, back: 1, side: 1 })

function build(kind: Kind, variant: number): Soup {
  const soup = new Soup()
  const { l, w, h, belt, r, axles, cabin } = kind
  const hw = w / 2
  const shape = kind.shape
  const pickup = shape === 'pickup'
  const van = shape === 'van'
  // Dove finisce la scocca alta davanti: il furgone e il pick-up hanno il cofano corto, le altre più lungo.
  const hoodSlope = van ? 0.45 : 0.24
  const bodyBack = pickup ? cabin[0] - 0.05 : van ? cabin[0] - 0.05 : -l / 2 + 0.04

  // Soglie in plastica, da una ruota all'altra.
  const sill = loft(soup, { y: [0.17, 0.42], base: [-l / 2 + 0.25, l / 2 - 0.25], top: [-l / 2 + 0.25, l / 2 - 0.25], hw: [hw * 0.93, hw * 0.93], faces: { side: PLASTIC } })
  // Scocca: fiancate, cofano e baule.
  const body = loft(soup, { y: [0.42, belt], base: [bodyBack, l / 2 - 0.04], top: [bodyBack + 0.06, l / 2 - 0.04 - hoodSlope], hw: [hw, hw * 0.94], faces: bodyFaces() })

  // Paraurti davanti e dietro.
  loft(soup, { y: [0.26, 0.58], base: [l / 2 - 0.22, l / 2 + 0.04], top: [l / 2 - 0.22, l / 2 + 0.02], hw: [hw * 0.97, hw * 0.95], faces: { front: BUMPER, side: BUMPER, top: BUMPER } })
  loft(soup, { y: [0.26, 0.58], base: [-l / 2 - 0.04, -l / 2 + 0.22], top: [-l / 2 - 0.02, -l / 2 + 0.22], hw: [hw * 0.97, hw * 0.95], faces: { back: BUMPER, side: BUMPER, top: BUMPER } })

  // Fari davanti, griglia e targhe.
  const lampY: [number, number] = [belt - 0.26, belt - 0.08]
  for (const sx of [-1, 1]) {
    onFront(soup, body, sx > 0 ? [hw * 0.5, hw * 0.92] : [-hw * 0.92, -hw * 0.5], lampY, LAMP)
    onBack(soup, body, sx > 0 ? [hw * 0.55, hw * 0.94] : [-hw * 0.94, -hw * 0.55], lampY, TAIL)
  }
  onFront(soup, body, [-hw * 0.34, hw * 0.34], [0.5, belt - 0.12], ARCH)
  onBack(soup, body, [-0.26, 0.26], [0.5, 0.62], PLATE, 0.012)

  // Dietro la scocca bassa c'è il cassone del pick-up o del furgone: i passaruota del ponte posteriore stanno su quello.
  const floorTop = 0.78
  let rear: Loft | null = null
  if (pickup) rear = loft(soup, { y: [0.42, floorTop], base: [-l / 2 + 0.04, cabin[0] - 0.05], top: [-l / 2 + 0.04, cabin[0] - 0.05], hw: [hw, hw * 0.97], faces: { top: '#2b2b2c', side: 1, back: 1 } })
  if (van) rear = loft(soup, { y: [0.46, h], base: [-l / 2 + 0.04, cabin[0]], top: [-l / 2 + 0.06, cabin[0]], hw: [hw, hw * 0.97], faces: { top: 1.15, front: 1, back: 1, side: 1 } })

  // Passaruota scuri, maniglie e linee delle portiere.
  for (const sx of [-1, 1]) {
    for (const z of axles) {
      const solid = rear && z < bodyBack ? rear : body
      onSide(soup, sill, sx, [z - r * 1.05, z + r * 1.05], [0.18, 0.42], ARCH, 0.006)
      onSide(soup, solid, sx, [z - r * 0.85, z + r * 0.85], [solid.spec.y[0], Math.min(r * 2 + 0.08, solid.spec.y[1])], ARCH, 0.006)
    }
  }
  const doorEnd = pickup || van ? cabin[1] - 0.3 : cabin[1] - 0.05
  const doorStart = pickup || van ? cabin[0] + 0.2 : cabin[0] + 0.25
  const seam = (doorEnd - doorStart) / 2
  for (const sx of [-1, 1]) {
    for (const z of [doorStart, doorStart + seam, doorEnd]) onSide(soup, body, sx, [z - 0.008, z + 0.008], [0.46, belt - 0.02], PLASTIC, 0.003)
    for (const z of [doorStart + seam * 0.35, doorStart + seam * 1.35]) onSide(soup, body, sx, [z, z + 0.14], [belt - 0.14, belt - 0.1], HANDLE, 0.005)
  }

  // Cabina: vetri su tutti i lati, tetto in vernice, montanti.
  const roofTop = h
  const roofHw: [number, number] = shape === 'jeep' ? [hw * 0.92, hw * 0.9] : shape === 'suv' ? [hw * 0.92, hw * 0.82] : [hw * 0.9, hw * 0.8]
  const top = loft(soup, { y: [belt, roofTop], base: [cabin[0], cabin[1]], top: [cabin[2], cabin[3]], hw: roofHw, faces: { top: 1.12, front: GLASS, back: GLASS, side: GLASS } })
  for (const sx of [-1, 1]) {
    onSideAlong(soup, top, sx, [0.46, 0.53], [belt, roofTop], 0.95)
    onSideAlong(soup, top, sx, [0, 0.07], [belt, roofTop], 0.95)
    // Specchietto.
    box(soup, [sx * (hw * 0.93 + 0.08), belt + 0.1, cabin[1] - 0.05], [0.1, 0.14, 0.2], { top: 0.9, front: 0.9, back: 0.9, side: 0.9 })
  }

  // Ruote.
  for (const sx of [-1, 1] as const) {
    for (const z of axles) wheel(soup, [sx * (hw - 0.1 + 0.03), r, z], 'x', sx, r, 0.22)
  }

  if (shape === 'sport') {
    // Alettone e prese d'aria sul cofano.
    box(soup, [0, belt + 0.26, -l / 2 + 0.22], [w * 0.8, 0.04, 0.3], { top: 0.8, front: 0.8, back: 0.8, side: 0.8 })
    for (const sx of [-1, 1]) box(soup, [sx * w * 0.3, belt + 0.13, -l / 2 + 0.22], [0.05, 0.22, 0.18], { top: 0.8, side: 0.8, front: 0.8, back: 0.8 })
    onFront(soup, body, [-hw * 0.7, hw * 0.7], [0.3, 0.42], ARCH, 0.02)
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
    onBack(soup, cargo, [-0.012, 0.012], [0.55, h - 0.1], PLASTIC, 0.004)
    onBack(soup, cargo, [-0.3, -0.1], [1.15, 1.3], HANDLE, 0.006)
    for (const sx of [-1, 1]) {
      onSide(soup, cargo, sx, [-l / 2 + 0.6, cabin[0] - 0.3], [1.45, 1.8], variant === 1 ? '#a8322a' : '#c9c5b8', 0.004)
      // Porta scorrevole.
      onSide(soup, cargo, sx, [-0.6 - 0.008, -0.6 + 0.008], [0.55, h - 0.1], PLASTIC, 0.006)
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
  const soup = build(kind, variant)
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

/** Fonde le auto di un gruppo di isolati in una geometria sola: colore per vertice, normali, niente indici. */
export function mergeCars(cars: CarPlacement[]): THREE.BufferGeometry {
  const templates = cars.map((car) => carTemplate(car.model, car.variant))
  const vertices = templates.reduce((sum, template) => sum + template.position.length / 3, 0)
  const position = new Float32Array(vertices * 3)
  const normal = new Float32Array(vertices * 3)
  const color = new Float32Array(vertices * 3)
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
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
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
  const fade = 0.8 + placeHash(x, z, 2) * 0.3
  const gray = (base.r + base.g + base.b) / 3
  return base.lerp(new THREE.Color(gray, gray, gray), 0.25).multiplyScalar(fade)
}
