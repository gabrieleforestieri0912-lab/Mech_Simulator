import { carBounds } from '@/components/3d/field/vehicles'
import { CAR_MODELS, MAP_HALF, type FieldLayout, type Obstacle } from './fieldMap'

/* ============================================================================
 * I solidi della mappa
 * Un solo elenco di tutto ciò che si vede e non si attraversa: le impronte dei
 * palazzi e degli impianti, le auto, i chioschi, i tralicci, le casse, le
 * cisterne, le macerie alte. Da qui nascono i collider del mech (`FieldMap.tsx`)
 * e i muri contro cui urta il pilota a piedi: una persona è troppo piccola per
 * affidarsi a un solo raggio fisico, che a un angolo di taglio o a uno spigolo
 * la fa entrare nel muro. Qui si risolve il cerchio del suo ingombro contro i
 * rettangoli (ruotati) e i cerchi dei solidi, e si scivola lungo il bordo.
 * Tutto in coordinate della mappa (l'origine è la piazzola), unità di scena.
 * Nessuna dipendenza da React né dalla fisica: si prova con `npm test`.
 * ========================================================================== */

/** Raggio del pilota a piedi: l'aria che tiene da un muro (lo stesso `FOOT_GAP` della camera). */
export const WALKER_RADIUS = 0.25
/** Altezza del pilota, unità: un metro e settantacinque. */
export const WALKER_HEIGHT = 1.75 / 3.3
/** Un gradino alto quanto questo lo sale camminando: trentatré centimetri. */
export const STEP_UP = 0.1
/** I pedoni non escono dalla mappa: il perimetro di palazzi ha varchi fra un edificio e l'altro. */
export const WALK_LIMIT = MAP_HALF - 2

export type SolidSource = 'footprint' | 'car' | Obstacle['kind']

/** Un solido: rettangolo ruotato (o cerchio) in pianta, con la quota di base e di cima. */
export interface SolidBox {
  source: SolidSource
  x: number
  z: number
  w: number
  d: number
  yaw: number
  bottom: number
  top: number
  round: boolean
  /** Ferma anche il mech: le macerie basse restano al solo pilota. */
  mech: boolean
  /** Indice nelle impronte della mappa: se quell'edificio crolla, il solido sparisce. */
  footprint?: number
}

export interface FieldSolids {
  list: SolidBox[]
  /** Griglia di ricerca: celle da `CELL` unità, ognuna con gli indici dei solidi che la toccano. */
  grid: Map<number, number[]>
}

const CELL = 8
const cellKey = (cx: number, cz: number): number => (cx + 1000) * 4096 + (cz + 1000)

const cache = new WeakMap<FieldLayout, FieldSolids>()

/** Mette un elenco di solidi nella griglia di ricerca. */
export function indexSolids(list: SolidBox[]): FieldSolids {
  const grid = new Map<number, number[]>()
  list.forEach((solid, index) => {
    const reach = solid.round ? solid.w / 2 : Math.hypot(solid.w, solid.d) / 2
    for (let cx = Math.floor((solid.x - reach) / CELL); cx <= Math.floor((solid.x + reach) / CELL); cx += 1) {
      for (let cz = Math.floor((solid.z - reach) / CELL); cz <= Math.floor((solid.z + reach) / CELL); cz += 1) {
        const key = cellKey(cx, cz)
        const cell = grid.get(key)
        if (cell) cell.push(index)
        else grid.set(key, [index])
      }
    }
  })
  return { list, grid }
}

/** Tutti i solidi di una mappa, raccolti una volta sola. */
export function fieldSolids(layout: FieldLayout): FieldSolids {
  const known = cache.get(layout)
  if (known) return known
  const list: SolidBox[] = []
  layout.footprints.forEach((print, index) => {
    list.push({
      source: 'footprint',
      x: print.x,
      z: print.z,
      w: print.w,
      d: print.d,
      yaw: print.yaw,
      bottom: 0,
      top: print.h,
      round: false,
      mech: true,
      footprint: index
    })
  })
  for (const block of layout.blocks) {
    for (const car of block.cars) {
      const bounds = carBounds(CAR_MODELS[car.model])
      list.push({
        source: 'car',
        x: car.x,
        z: car.z,
        w: bounds.hw * 2,
        d: bounds.hd * 2,
        yaw: car.yaw,
        bottom: 0,
        top: bounds.h,
        round: false,
        mech: true
      })
    }
  }
  for (const item of layout.obstacles) {
    list.push({
      source: item.kind,
      x: item.x,
      z: item.z,
      w: item.w,
      d: item.d,
      yaw: item.yaw,
      bottom: item.bottom ?? 0,
      top: item.h,
      round: item.round ?? false,
      mech: item.mech
    })
  }
  const built = indexSolids(list)
  cache.set(layout, built)
  return built
}

/** Gli indici dei solidi che possono stare entro `radius` dal punto. */
function near(solids: FieldSolids, x: number, z: number, radius: number, visit: (solid: SolidBox) => void): void {
  const seen = new Set<number>()
  for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx += 1) {
    for (let cz = Math.floor((z - radius) / CELL); cz <= Math.floor((z + radius) / CELL); cz += 1) {
      for (const index of solids.grid.get(cellKey(cx, cz)) ?? []) {
        if (seen.has(index)) continue
        seen.add(index)
        visit(solids.list[index])
      }
    }
  }
}

/** Un edificio crollato non è più lì. */
const standing = (solid: SolidBox, down?: ReadonlySet<number>): boolean => solid.footprint === undefined || !down?.has(solid.footprint)

/**
 * Distanza con segno dal bordo del solido al punto, in pianta: negativa dentro. Per i
 * rettangoli è la distanza dal più vicino dei quattro lati (o, fuori dagli spigoli, dallo
 * spigolo stesso).
 */
export function signedDistance(solid: SolidBox, x: number, z: number): number {
  const dx = x - solid.x
  const dz = z - solid.z
  if (solid.round) return Math.hypot(dx, dz) - solid.w / 2
  const cos = Math.cos(solid.yaw)
  const sin = Math.sin(solid.yaw)
  const lx = dx * cos - dz * sin
  const lz = dx * sin + dz * cos
  const qx = Math.abs(lx) - solid.w / 2
  const qz = Math.abs(lz) - solid.d / 2
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0)
}

/** Il solido ferma chi sta con i piedi a quota `y`? Sotto un gradino lo si sale, sopra la testa lo si passa. */
function blocks(solid: SolidBox, y: number): boolean {
  return solid.top > y + STEP_UP + 1e-6 && solid.bottom < y + WALKER_HEIGHT
}

/**
 * Spinge fuori dai solidi il cerchio di `radius` centrato in `at`, in ordine, finché non ne
 * tocca più nessuno. Restituisce se si è mosso.
 */
function pushOut(solids: FieldSolids, at: { x: number; z: number }, y: number, radius: number, down?: ReadonlySet<number>, mechOnly = false): boolean {
  let moved = false
  for (let pass = 0; pass < 4; pass += 1) {
    let pushed = false
    near(solids, at.x, at.z, radius + 1, (solid) => {
      if ((mechOnly && !solid.mech) || !standing(solid, down) || !blocks(solid, y)) return
      const dx = at.x - solid.x
      const dz = at.z - solid.z
      if (solid.round) {
        const reach = solid.w / 2 + radius
        const length = Math.hypot(dx, dz)
        if (length >= reach) return
        const nx = length > 1e-6 ? dx / length : 1
        const nz = length > 1e-6 ? dz / length : 0
        at.x += nx * (reach - length)
        at.z += nz * (reach - length)
        pushed = true
        return
      }
      const cos = Math.cos(solid.yaw)
      const sin = Math.sin(solid.yaw)
      const lx = dx * cos - dz * sin
      const lz = dx * sin + dz * cos
      const hx = solid.w / 2
      const hz = solid.d / 2
      const cx = Math.max(-hx, Math.min(hx, lx))
      const cz = Math.max(-hz, Math.min(hz, lz))
      let px = lx - cx
      let pz = lz - cz
      const distance = Math.hypot(px, pz)
      if (distance >= radius) return
      if (distance > 1e-6) {
        px = (px / distance) * (radius - distance)
        pz = (pz / distance) * (radius - distance)
      } else {
        // Il centro è dentro: lo si porta fuori dal lato più vicino.
        const toX = hx - Math.abs(lx)
        const toZ = hz - Math.abs(lz)
        if (toX < toZ) {
          px = Math.sign(lx || 1) * (toX + radius)
          pz = 0
        } else {
          px = 0
          pz = Math.sign(lz || 1) * (toZ + radius)
        }
      }
      at.x += px * cos + pz * sin
      at.z += -px * sin + pz * cos
      pushed = true
    })
    if (!pushed) break
    moved = true
  }
  return moved
}

/** Il passo più lungo che si fa in una volta: oltre, si divide, perché un muro sottile non si salti. */
const MAX_STEP = 0.1

/**
 * Sposta chi va a piedi da (`x`, `z`) di (`dx`, `dz`): i solidi alti più di un gradino lo
 * fermano e lo fanno scivolare lungo il bordo; fuori dalla mappa non si esce. Scrive il
 * risultato in `out` (può essere lo stesso oggetto di partenza). `y` è la quota dei piedi.
 */
export function moveWalker(
  solids: FieldSolids,
  x: number,
  z: number,
  dx: number,
  dz: number,
  y: number,
  out: { x: number; z: number },
  radius = WALKER_RADIUS,
  down?: ReadonlySet<number>,
  mechOnly = false
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP))
  out.x = x
  out.z = z
  for (let k = 0; k < steps; k += 1) {
    out.x += dx / steps
    out.z += dz / steps
    out.x = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, out.x))
    out.z = Math.max(-WALK_LIMIT, Math.min(WALK_LIMIT, out.z))
    pushOut(solids, out, y, radius, down, mechOnly)
  }
}

/** Quota del suolo sotto il punto: il terreno, o la cima del solido più alto su cui si sale. */
export function groundAt(solids: FieldSolids, x: number, z: number, y: number, down?: ReadonlySet<number>): number {
  let ground = 0
  near(solids, x, z, 0.5, (solid) => {
    if (!standing(solid, down) || solid.bottom > ground + STEP_UP || solid.top > y + STEP_UP + 1e-6 || solid.top <= ground) return
    if (signedDistance(solid, x, z) <= 0) ground = solid.top
  })
  return ground
}

/** La quota del primo soffitto sopra la testa, se c'è: la base del solido più basso che sta sopra chi è a quota `y`. */
export function ceilingAt(solids: FieldSolids, x: number, z: number, y: number, down?: ReadonlySet<number>): number {
  let ceiling = Infinity
  near(solids, x, z, 0.5, (solid) => {
    if (!standing(solid, down) || solid.bottom < y + WALKER_HEIGHT - 1e-6 || solid.bottom >= ceiling) return
    if (signedDistance(solid, x, z) <= 0) ceiling = solid.bottom
  })
  return ceiling
}

/**
 * Quanto un corpo largo `radius` entra in un solido: zero se è fuori, altrimenti la profondità
 * a cui il suo centro sta oltre il bordo (per i prove che misurano la penetrazione).
 */
export function penetration(solid: SolidBox, x: number, z: number): number {
  return Math.max(0, -signedDistance(solid, x, z))
}

/** Quanta strada dentro un solido ferma uno scoppio, unità: sotto, lo si è solo sfiorato o si parte dalla sua faccia. */
const MIN_THROUGH = 0.2

/** La parte di [t0, t1] in cui `a + t·d` sta fra `low` e `high`. */
function slab(a: number, d: number, low: number, high: number, span: [number, number]): boolean {
  if (Math.abs(d) < 1e-9) return a >= low && a <= high
  const enter = (low - a) / d
  const leave = (high - a) / d
  span[0] = Math.max(span[0], Math.min(enter, leave))
  span[1] = Math.min(span[1], Math.max(enter, leave))
  return span[0] < span[1]
}

/** Il segmento (coordinate della mappa) attraversa un solido ancora in piedi? */
export function segmentBlocked(solids: FieldSolids, ax: number, ay: number, az: number, bx: number, by: number, bz: number, down?: ReadonlySet<number>): boolean {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const length = Math.hypot(dx, dy, dz)
  if (length < MIN_THROUGH) return false
  let blocked = false
  near(solids, (ax + bx) / 2, (az + bz) / 2, length / 2 + 1, (solid) => {
    if (blocked || !standing(solid, down)) return
    const span: [number, number] = [0, 1]
    if (!slab(ay, dy, solid.bottom, solid.top, span)) return
    const x = ax - solid.x
    const z = az - solid.z
    if (solid.round) {
      const a = dx * dx + dz * dz
      const b = 2 * (x * dx + z * dz)
      const c = x * x + z * z - (solid.w / 2) ** 2
      if (a < 1e-9) {
        if (c > 0) return
      } else {
        const root = b * b - 4 * a * c
        if (root <= 0) return
        span[0] = Math.max(span[0], (-b - Math.sqrt(root)) / (2 * a))
        span[1] = Math.min(span[1], (-b + Math.sqrt(root)) / (2 * a))
      }
    } else {
      const cos = Math.cos(solid.yaw)
      const sin = Math.sin(solid.yaw)
      if (!slab(x * cos - z * sin, dx * cos - dz * sin, -solid.w / 2, solid.w / 2, span)) return
      if (!slab(x * sin + z * cos, dx * sin + dz * cos, -solid.d / 2, solid.d / 2, span)) return
    }
    blocked = (span[1] - span[0]) * length > MIN_THROUGH
  })
  return blocked
}

/** Come costruire il collider del mech per un solido: forma, mezze misure, centro e rotazione (yaw). */
export interface ColliderSpec {
  shape: 'cuboid' | 'cylinder'
  /** Cuboide: mezze misure in x, y, z. Cilindro: mezza altezza in y e raggio in x (z uguale). */
  half: [number, number, number]
  centre: [number, number, number]
  yaw: number
}

export function colliderSpec(solid: SolidBox): ColliderSpec {
  const half = (solid.top - solid.bottom) / 2
  const centre: [number, number, number] = [solid.x, solid.bottom + half, solid.z]
  if (solid.round)
    return {
      shape: 'cylinder',
      half: [solid.w / 2, half, solid.w / 2],
      centre,
      yaw: 0
    }
  return {
    shape: 'cuboid',
    half: [solid.w / 2, half, solid.d / 2],
    centre,
    yaw: solid.yaw
  }
}

/** I solidi che stanno entro `radius` dal punto (anche di poco più: sono scelti per cella). */
export function nearbySolids(solids: FieldSolids, x: number, z: number, radius: number): SolidBox[] {
  const found: SolidBox[] = []
  near(solids, x, z, radius, (solid) => found.push(solid))
  return found
}

/** Raggio entro cui i collider dei solidi stanno nel mondo fisico attorno al mech, e raggio oltre cui si tolgono. Unità. */
export const PROP_NEAR = 70
export const PROP_KEEP = 95

const extent = (solid: SolidBox): number => (solid.round ? solid.w / 2 : Math.hypot(solid.w, solid.d) / 2)

/**
 * Quali collider dei solidi (auto, chioschi, tralicci, casse, cisterne) aggiungere e togliere al mondo fisico
 * perché ci siano quelli vicini al mech in (`x`, `z`): migliaia sempre presenti costerebbero a ogni passo
 * fisico. Si aggiunge ciò che sta entro `PROP_NEAR` e si toglie ciò che è oltre `PROP_KEEP`: nella fascia fra i due
 * non si cambia nulla, così un mech fermo sul confine di una cella non crea e distrugge forme a ogni passo.
 * Con la velocità di un mech (una ventina di unità al secondo al massimo) la fascia è un paio di secondi di margine.
 */
export function planProps(solids: FieldSolids, live: Iterable<SolidBox>, x: number, z: number): { add: SolidBox[]; remove: SolidBox[] } {
  const have = new Set(live)
  const add: SolidBox[] = []
  for (const solid of nearbySolids(solids, x, z, PROP_NEAR + 20)) {
    if (!solid.mech || solid.footprint !== undefined || have.has(solid)) continue
    if (Math.hypot(solid.x - x, solid.z - z) - extent(solid) <= PROP_NEAR) add.push(solid)
  }
  const remove: SolidBox[] = []
  for (const solid of have) if (Math.hypot(solid.x - x, solid.z - z) - extent(solid) > PROP_KEEP) remove.push(solid)
  return { add, remove }
}

/** Forme create o tolte per fotogramma quando il mech cambia zona: poche, perché il costo per fotogramma non salga. */
export const PROP_BATCH = 60

/**
 * La finestra di collider attorno al mech: a ogni fotogramma dice quali creare e quali togliere (`PROP_BATCH` in
 * tutto, ma la prima volta, con la finestra vuota, tutto subito: il mech non parte senza i suoi muri). Si
 * ripianifica quando il mech cambia cella di dieci unità; dentro la stessa cella l'insieme resta quello.
 */
export class PropWindow {
  private zone = ''
  private adding: SolidBox[] = []
  private removing: SolidBox[] = []

  constructor(private readonly solids: FieldSolids) {}

  step(x: number, z: number, live: ReadonlyMap<SolidBox, unknown>): { add: SolidBox[]; remove: SolidBox[] } {
    const zone = `${Math.floor(x / 10)},${Math.floor(z / 10)}`
    if (zone !== this.zone) {
      this.zone = zone
      const plan = planProps(this.solids, live.keys(), x, z)
      this.adding = plan.add
      this.removing = plan.remove
    }
    let budget = live.size === 0 ? Infinity : PROP_BATCH
    const remove: SolidBox[] = []
    const add: SolidBox[] = []
    while (budget > 0 && this.removing.length > 0) {
      remove.push(this.removing.pop() as SolidBox)
      budget -= 1
    }
    while (budget > 0 && this.adding.length > 0) {
      const item = this.adding.pop() as SolidBox
      if (live.has(item)) continue
      add.push(item)
      budget -= 1
    }
    return { add, remove }
  }
}
