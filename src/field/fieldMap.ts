import * as THREE from 'three'
import { crater, seeded, type Random } from '@/components/3d/city/cityGeometry'
import { SILL, onWall, openingsOf, wallsOf, yawOf, type BuildingPlan, type Fitting, type WallPanel } from './buildingPlan'
import type { MapId } from './missions'
import { box, cylinder, floorPatch, rod, type Solid } from '@/components/3d/staticGeometry'

/* ============================================================================
 * Mappa del campo di prova
 * Un quartiere di città di un chilometro e mezzo di lato (480 unità da 3,3 m), a isolati
 * divisi da viali larghi, ridotto a macerie e trasformato in campo d'addestramento. Un piano
 * di palazzo è alto un'unità: un mech standard arriva al quinto o al sesto, un Titan al nono. Tutto è descritto attorno al centro della mappa, che
 * coincide con la piazzola di sgancio: la mappa si monta lì dove sta la baia
 * del mecha in collaudo.
 *
 * Il generatore restituisce, per ogni isolato, due liste di solidi (facciate
 * da texturizzare e allestimento a colori), le impronte degli edifici per i
 * collider, la rete delle strade per i nemici, i depositi e i bersagli.
 * ========================================================================== */

export const MAP_HALF = 240
/** Dove partono i reparti nemici, in frazione della distanza fra piazzola e ingresso degli ostili. */
export const INFANTRY_START = 0.55
/** Passo della griglia degli isolati, in unità della scena (3,3 m l'una): 46 di isolato e 14 di viale, quanto basta a due mech affiancati. */
export const BLOCK_PITCH = 60
export const STREET_WIDTH = 14
const BLOCK_SIZE = BLOCK_PITCH - STREET_WIDTH
/** Centri degli isolati lungo un asse: 0, ±60, ±120, ±180. */
export const BLOCK_CENTRES = [-180, -120, -60, 0, 60, 120, 180]
/** Assi delle strade: ±30, ±90, ±150, ±210. */
export const STREET_LINES = [-210, -150, -90, -30, 30, 90, 150, 210]
/** Altezza di un settore di palazzo, quello che crolla in un colpo solo: due piani, sei metri e mezzo. */
export const FLOOR_HEIGHT = 2

const CONCRETE = ['#8b8880', '#807d76', '#928e85', '#76736c', '#9a958a']
/** Intonaci dei palazzi, sbiaditi: la texture della facciata è chiara e prende questo colore. */
const PLASTER = ['#a39d8f', '#a09079', '#8f958c', '#a2918a', '#93918b', '#a89e86', '#8c8f93']
const BURNT = '#3f3b37'
const KERB = '#8f8c86'
const ASPHALT_PATCH = '#3b3a38'
const PAINT_WHITE = '#c9c6bc'
const PAINT_YELLOW = '#a98d42'
const STEEL = '#3b3f42'
const OLIVE = '#4a5340'

export type BlockKind = 'drop' | 'ruins' | 'plaza' | 'depot' | 'range'

export interface Footprint {
  x: number
  z: number
  w: number
  d: number
  h: number
  yaw: number
  /** Palazzo che si sbriciola e crolla, oppure oggetto (auto, container) che si sfascia. */
  kind?: 'building' | 'prop'
  /** Dove stanno i suoi solidi: isolato e intervalli nelle liste `facades` e `props`. */
  parts?: { block: number; facades?: [number, number]; props?: [number, number] }
  /** I palazzi che da vicino si vedono modulo per modulo. */
  plan?: BuildingPlan
}

/** Rimesse, magazzini e chioschi: ciò che da vicino si aggiunge ai loro parallelepipedi. */
export interface Hut {
  x: number
  z: number
  h: number
  /** L'impronta con cui crollano, se crollano. */
  index?: number
  fittings: Fitting[]
}

/** Un'arma appostata in un palazzo: il perno, dove guarda, e il palazzo con cui viene giù. */
export interface EmplacementSpot {
  kind: 'mg' | 'cannon'
  place: 'window' | 'roof'
  footprint: number
  x: number
  /** Quota del pavimento su cui poggia. */
  y: number
  z: number
  yaw: number
  /** Il vano che occupa, per non metterci l'infisso. */
  opening?: { alongX: boolean; side: number; cell: number; row: number }
}

/**
 * Un oggetto solido della mappa che non è un palazzo: ciò che si vede e non si deve poter
 * attraversare. Niente di tutto questo crolla. Le auto stanno a parte (`CarSpot`): le misure
 * le dà `carBounds` (`vehicles.ts`, le stesse con cui si disegnano). `fieldSolids` (`solids.ts`) li raccoglie tutti con le impronte, e da
 * quell'unico elenco nascono i collider del mech e i muri contro cui urta il pilota a piedi.
 */
export interface Obstacle {
  kind: 'rubble' | 'kiosk' | 'pylon' | 'mast' | 'cistern' | 'crate'
  x: number
  z: number
  /** Ingombro in pianta (per i cilindri `w` = `d` = diametro) e quota della cima, unità. */
  w: number
  d: number
  h: number
  /** Quota da cui parte, se non sta a terra. */
  bottom?: number
  yaw: number
  round?: boolean
  /** Ferma anche il mech: le macerie basse le calpesta, il pilota a piedi no. */
  mech: boolean
}

/** Cima minima delle macerie perché fermino il pilota: sotto, sono un gradino che si scavalca. */
export const RUBBLE_MIN_TOP = 0.2

export interface Depot {
  id: number
  x: number
  z: number
}

export interface TargetSpot {
  id: number
  x: number
  z: number
  /** Bersaglio su rotaia: corre avanti e indietro lungo `axis`. */
  rail?: { axis: 'x' | 'z'; amplitude: number; speed: number }
}

/** Un'auto abbandonata: quale modello di `components/3d/field/vehicles.ts`, dove, e se è bruciata. */
export interface CarSpot {
  x: number
  z: number
  yaw: number
  /** Indice in `CAR_MODELS`. */
  model: number
  burnt: boolean
}

/** Modelli del pacco delle auto: i primi sette sono auto, gli altri tre furgoni e fuoristrada. */
export const CAR_MODELS = ['car-compact', 'car-coupe', 'car-hatchback', 'car-sedan', 'car-sport', 'car-wagon', 'car-offroad', 'car-minivan', 'car-pickup', 'car-suv']
const CAR_KINDS = 7

/** Un carro armato a cuscino d'aria parcheggiato in un deposito. */
export interface TankSpot {
  x: number
  z: number
  yaw: number
}

export interface BlockGeometry {
  x: number
  z: number
  kind: BlockKind
  facades: Solid[]
  props: Solid[]
  /** Auto e furgoni abbandonati: si disegnano con i modelli del pacco, isolato per isolato. */
  cars: CarSpot[]
}

export interface FieldLayout {
  blocks: BlockGeometry[]
  footprints: Footprint[]
  depots: Depot[]
  targets: TargetSpot[]
  /** Incroci della rete stradale: i nodi su cui si muovono i nemici. */
  nodes: Array<[number, number]>
  /** Punti di partenza dei nemici, lontani dalla piazzola. */
  spawns: Array<[number, number]>
  /** Carri armati fermi nei depositi. */
  tanks: TankSpot[]
  /** Impianti abbandonati nelle piazze: il cementificio e i serbatoi del carburante. */
  industry: Array<{ model: 'cement-works' | 'oil-tank'; x: number; z: number; yaw: number }>
  /** Chioschi, tralicci, casse, cisterne e macerie: i solidi che non sono palazzi né auto. */
  obstacles: Obstacle[]
  huts: Hut[]
  emplacements: EmplacementSpot[]
}

/**
 * Misure dei modelli del pacco, unità, lette dagli accessor dei file `.glb` (la prova delle
 * collisioni le rilegge e le confronta): mezza larghezza, mezza lunghezza e cima.
 */
export const MODEL_BOUNDS = {
  'cement-works': { hw: 9.07, hd: 8.5, h: 6.18 },
  'oil-tank': { hw: 2.97, hd: 2.5, h: 4.45 },
  hovertank: { hw: 1.43, hd: 1.5, h: 1.63 }
} as const

/** Ingombri degli impianti: quelli dei modelli, a filo. */
const INDUSTRY_FOOTPRINT = {
  'cement-works': { w: MODEL_BOUNDS['cement-works'].hw * 2, d: MODEL_BOUNDS['cement-works'].hd * 2, h: MODEL_BOUNDS['cement-works'].h },
  'oil-tank': { w: MODEL_BOUNDS['oil-tank'].hw * 2, d: MODEL_BOUNDS['oil-tank'].hd * 2, h: MODEL_BOUNDS['oil-tank'].h }
} as const

/** Ingombro solido del carro a cuscino d'aria: quello del modello. */
const TANK_FOOTPRINT = { w: MODEL_BOUNDS.hovertank.hw * 2, d: MODEL_BOUNDS.hovertank.hd * 2, h: MODEL_BOUNDS.hovertank.h }

function pick<T>(random: Random, list: T[]): T {
  return list[Math.floor(random() * list.length)] ?? list[0]
}

/* -------------------------------------------------------------------------- */
/* Solidi: dalla geometria disegnata all'ingombro che ferma                    */
/* -------------------------------------------------------------------------- */

/** Lato minimo di un oggetto perché valga la pena fermare qualcuno: una sbarra sottile non è un muro. */
const MIN_SIDE = 0.15

/**
 * L'ingombro in pianta di un parallelepipedo già messo in scena, rotazioni comprese (stesso
 * ordine di Eulero di `mergeSolids`), o `null` se la cima sta sotto `minTop` o è troppo sottile.
 */
function boxObstacle(solid: Solid, kind: Obstacle['kind'], mech: boolean, minTop: number): Obstacle | null {
  const { width, height, depth } = (solid.geometry as THREE.BoxGeometry).parameters
  const [rx, ry, rz] = solid.rotation ?? [0, 0, 0]
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))
  const corner = new THREE.Vector3()
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        corner.set((sx * width) / 2, (sy * height) / 2, (sz * depth) / 2).applyQuaternion(turn)
        minX = Math.min(minX, corner.x + solid.position[0])
        maxX = Math.max(maxX, corner.x + solid.position[0])
        minY = Math.min(minY, corner.y + solid.position[1])
        maxY = Math.max(maxY, corner.y + solid.position[1])
        minZ = Math.min(minZ, corner.z + solid.position[2])
        maxZ = Math.max(maxZ, corner.z + solid.position[2])
      }
    }
  }
  if (maxY < minTop || Math.min(maxX - minX, maxZ - minZ) < MIN_SIDE) return null
  return { kind, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ, h: maxY, bottom: Math.max(0, minY), yaw: 0, mech }
}

/** Traliccio della linea elettrica come ingombro: le quattro gambe, dal piede alla cima. */
function pylonObstacle(x: number, z: number, height: number): Obstacle {
  const foot = height * 0.1
  return { kind: 'pylon', x, z, w: foot * 2 + 0.1, d: foot * 2 + 0.1, h: height, yaw: 0, mech: true }
}

/* -------------------------------------------------------------------------- */
/* Edificio in rovina, versione leggera per la mappa                          */
/* -------------------------------------------------------------------------- */

/**
 * Ciò che fa di un guscio un palazzo: zoccolo, cornicione, balconi davanti alle finestre, pluviali,
 * condizionatori, portone con la pensilina, e sul tetto torrino, sfiati, cisterna e antenna. Solo da
 * vedere, dentro gli intervalli del palazzo: crolla con lui. Il caso è suo, così la pianta non cambia.
 */
function dressing(panels: WallPanel[], roof: { x: number; z: number; w: number; d: number; y: number }, full: number, tone: string, props: Solid[]): Pick<BuildingPlan, 'trim' | 'door' | 'fittings'> {
  // I palazzi del perimetro si vedono da lontano: niente balconi, che da soli costano quanto il resto.
  const far = Math.max(Math.abs(roof.x), Math.abs(roof.z)) > MAP_HALF - 12
  const random = seeded(Math.round((roof.x * 73 + roof.z * 179) * 10) + 90001)
  const trim = pick(random, CONCRETE)
  const awning = pick(random, ['#6b3a30', '#3d4d5a', '#5a5f45', '#7a6a4a'])
  const fittings: Fitting[] = []
  let entrance: BuildingPlan['door'] = null
  const fit = (p: WallPanel, kind: string, along: number, y: number, scale?: Fitting['scale']): void => {
    fittings.push({ kind, x: p.alongX ? p.x + along : p.x, y, z: p.alongX ? p.z : p.z + along, yaw: yawOf(p.alongX, p.side), scale })
  }
  const put = (p: WallPanel, along: number, y: number, out: number, size: [number, number, number], color: string): void => {
    const [length, height, depth] = size
    const off = p.side * (out + depth / 2)
    props.push(p.alongX ? box([length, height, depth], [p.x + along, y, p.z + off], color) : box([depth, height, length], [p.x + off, y, p.z + along], color))
  }
  const door = Math.floor(random() * panels.length)
  panels.forEach((p, index) => {
    if (!far) put(p, 0, 0.14, 0, [p.width, 0.28, 0.05], trim)
    // Il cornicione resta solo dove il muro è intero.
    if (p.h > full - 0.05) put(p, 0, p.h - 0.06, -0.05, [p.width + 0.02, 0.16, 0.2], trim)
    // Le finestre della texture stanno a passo di un'unità nel mondo: balconi e motori si mettono in asse.
    const centre = p.alongX ? p.x : p.z
    const bay = Math.floor(centre + (random() < 0.5 ? -1 : 0)) + 0.5 - centre
    if (index === door) {
      entrance = { alongX: p.alongX, side: p.side, along: centre + bay }
      fit(p, 'portone', bay, 0)
      put(p, bay, 0.42, 0.01, [0.72, 0.84, 0.04], '#2b2a28')
      put(p, bay, 0.92, 0, [1.3, 0.07, 0.55], awning)
      put(p, bay, 0.05, 0, [1.1, 0.1, 0.4], trim)
    } else if (!far && random() < 0.2) {
      for (let y = 1.08; y < p.h - 0.7; y += 1) {
        if (random() < 0.2) continue
        put(p, bay, y, 0, [1.02, 0.06, 0.42], trim)
        const bars = random() < 0.5
        put(p, bay, y + 0.2, 0.39, [1.02, 0.3, 0.03], bars ? STEEL : awning)
        fit(p, bars ? 'balcone' : 'balcone-pannelli', bay, Math.floor(y) + SILL)
      }
    } else if (!far && random() < 0.4) {
      const y = 1.2 + Math.floor(random() * Math.max(1, p.h - 1.6))
      if (y < p.h - 0.3) {
        put(p, bay + 0.5, y, 0, [0.3, 0.22, 0.16], '#a8a79f')
        fit(p, 'condizionatore', bay + 0.5, y)
      }
    }
    if (!far && index % 3 === 0) {
      put(p, p.width / 2 - 0.12, p.h / 2, 0, [0.06, p.h - 0.1, 0.06], '#55524b')
      for (let y = 0; y + 0.3 < p.h; y += 1) fit(p, 'pluviale', p.width / 2 - 0.12, y, [1, Math.min(1, p.h - y), 1])
    }
    // Dove il piano di sopra è caduto resta il bordo spezzato, con i ferri.
    if (p.h < full - 0.05) {
      const teeth = Math.max(1, Math.round(p.width))
      for (let k = 0; k < teeth; k += 1) fit(p, 'moncone', -p.width / 2 + ((k + 0.5) * p.width) / teeth, p.h, [p.width / teeth, 0.6 + random() * 0.8, 1])
    }
  })
  const at = (tx: number, tz: number): [number, number] => [roof.x + tx * roof.w, roof.z + tz * roof.d]
  const [sx, sz] = at(random() * 0.3 - 0.15, random() * 0.3 - 0.15)
  const top = (kind: string, x: number, z: number, yaw = 0) => fittings.push({ kind, x, y: roof.y, z, yaw })
  top('torrino', sx, sz, random() < 0.5 ? 0 : Math.PI)
  props.push(box([1.5, 0.8, 1.2], [sx, roof.y + 0.4, sz], tone), box([1.7, 0.08, 1.4], [sx, roof.y + 0.84, sz], trim))
  for (let k = 0; k < 2; k += 1) {
    const [vx, vz] = at(random() * 0.7 - 0.35, 0.3 * (k === 0 ? 1 : -1))
    props.push(box([0.6, 0.35, 0.45], [vx, roof.y + 0.17, vz], '#7d7f7d'))
    top('sfiato', vx, vz, k * Math.PI)
  }
  if (random() < 0.5) {
    const [cx, cz] = at(0.32, random() * 0.4 - 0.2)
    top('cisterna', cx, cz)
    props.push(cylinder(0.42, 0.7, [cx, roof.y + 0.45, cz], '#5f6b70', 8), box([0.6, 0.12, 0.6], [cx, roof.y + 0.06, cz], STEEL))
  }
  if (random() < 0.5) props.push(rod([sx, roof.y + 0.85, sz], [sx, roof.y + 2.3, sz], 0.025, STEEL, 4), box([0.7, 0.03, 0.03], [sx, roof.y + 2.1, sz], STEEL))
  fittings.push({ kind: 'antenna', x: sx + 0.3, y: roof.y + 0.86, z: sz, yaw: random() * 3 })
  for (let k = 0; k < 2; k += 1) top('parabola', ...at(random() * 0.8 - 0.4, random() * 0.8 - 0.4), random() * 6)
  return { trim, door: entrance, fittings }
}

/** Solai: guaina e cemento sporco. */
const SLAB = '#68645c'

/**
 * Guscio di un palazzo colpito: muri perimetrali a pannelli larghi un modulo,
 * ognuno alto quanto il crollo gli ha lasciato, un solaio in cima a ciò che
 * resta, uno spezzato che pende sul lato più colpito e un cumulo di macerie.
 * Le finestre le mette la texture delle facciate, non la geometria: un
 * palazzo intero costa poche decine di parallelepipedi.
 */
function shell(x: number, z: number, w: number, d: number, floors: number, damage: number, random: Random, facades: Solid[], props: Solid[], obstacles: Obstacle[]): Footprint {
  const tone = pick(random, PLASTER)
  const full = floors * FLOOR_HEIGHT
  const collapse = random() < 0.5 ? -1 : 1
  const heightAt = (t: number): number => {
    const toward = collapse === 1 ? t : 1 - t
    const lost = Math.floor(damage * toward * floors * (0.6 + random() * 0.6))
    return Math.max(1, floors - lost) * FLOOR_HEIGHT - (random() < 0.35 ? random() * 0.9 : 0)
  }
  let lowest = full
  const panelsUp: WallPanel[] = []
  // Muri lungo X (fronte e retro) e lungo Z (fianchi), a pannelli larghi una campata di quattro finestre.
  for (const [length, across, alongX] of [
    [w, d, true],
    [d, w, false]
  ] as const) {
    const panels = Math.max(2, Math.round(length / 4))
    const panel = length / panels
    for (const side of [-1, 1]) {
      for (let k = 0; k < panels; k += 1) {
        const t = (k + 0.5) / panels
        const h = heightAt(alongX ? t : (k + 0.5) / panels)
        lowest = Math.min(lowest, h)
        const along = -length / 2 + (k + 0.5) * panel
        const px = alongX ? x + along : x + (side * across) / 2
        const pz = alongX ? z + (side * across) / 2 : z + along
        const size: [number, number, number] = alongX ? [panel + 0.02, h, 0.35] : [0.35, h, panel + 0.02]
        const color = random() < 0.12 ? BURNT : tone
        facades.push(box(size, [px, h / 2, pz], color))
        panelsUp.push({ x: alongX ? px : px + side * 0.175, z: alongX ? pz + side * 0.175 : pz, alongX, side, width: panel, h, color })
      }
    }
  }
  // Solaio in cima a ciò che resta e uno spezzato che pende verso il crollo.
  facades.push(box([w - 0.4, 0.3, d - 0.4], [x, lowest - 0.15, z], SLAB))
  facades.push(box([w * 0.45, 0.28, d * 0.8], [x + collapse * w * 0.3, lowest - 0.9, z], SLAB, [0, 0, collapse * 0.45]))
  const before = props.length
  const dressed = dressing(panelsUp, { x, z, w: w - 1, d: d - 1, y: lowest }, full, tone, props)
  const plan: BuildingPlan = { x, z, w, d, full, lowest, tone, panels: panelsUp, dress: props.length - before, ...dressed }
  // Macerie dal lato del crollo, fuori dall'edificio: lì le si vede dalla strada.
  for (let k = 0; k < 12 + damage * 16; k += 1) {
    const size = 0.2 + random() * random() * 1.1
    props.push(
      box(
        [size, size * (0.3 + random() * 0.4), size * (0.6 + random() * 0.7)],
        [x + collapse * (w / 2 + random() * 3), size * 0.15, z + (random() - 0.5) * d],
        random() < 0.3 ? BURNT : pick(random, CONCRETE),
        [random() * 0.5, random() * Math.PI, random() * 0.5]
      )
    )
    const rubble = boxObstacle(props[props.length - 1], 'rubble', false, RUBBLE_MIN_TOP)
    if (rubble) obstacles.push(rubble)
  }
  return { x, z, w: w + 0.4, d: d + 0.4, h: full, yaw: 0, plan }
}

/* -------------------------------------------------------------------------- */
/* Arredo di strada e di campo                                                */
/* -------------------------------------------------------------------------- */

/** Marciapiedi attorno all'isolato: cordoli bassi che il mecha scavalca. */
function kerbs(x: number, z: number, facades: Solid[]): void {
  const half = BLOCK_SIZE / 2
  facades.push(box([BLOCK_SIZE, 0.06, 0.3], [x, 0.03, z - half], KERB))
  facades.push(box([BLOCK_SIZE, 0.06, 0.3], [x, 0.03, z + half], KERB))
  facades.push(box([0.3, 0.06, BLOCK_SIZE], [x - half, 0.03, z], KERB))
  facades.push(box([0.3, 0.06, BLOCK_SIZE], [x + half, 0.03, z], KERB))
}

/** Traliccio della linea elettrica, alto una ventina di metri: poco più di un mech. */
function pylon(x: number, z: number, height = 6): Solid[] {
  const foot = height * 0.1
  return [
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => rod([x + dx * foot, 0, z + dz * foot], [x, height, z], 0.05, STEEL, 4)),
    ...[0.62, 0.76, 0.9].map((level, k) => box([2 - k * 0.45, 0.07, 0.07], [x, height * level, z], STEEL))
  ]
}

/** Capannoni e rimesse addossati che riempiono un'impronta, a un piano o due: ciò che un mech abbatte con un calcio. */
function lowrise(x: number, z: number, w: number, d: number, h: number, random: Random, facades: Solid[], huts: Hut[], index?: number): void {
  const columns = Math.max(1, Math.round(w / 2.2))
  const rows = Math.max(1, Math.round(d / 2.2))
  const tone = pick(random, PLASTER)
  for (let i = 0; i < columns; i += 1) {
    for (let k = 0; k < rows; k += 1) {
      const height = h * (0.55 + random() * 0.45)
      const [sw, sd] = [(w / columns) * 0.86, (d / rows) * 0.86]
      const [sx, sz] = [x + ((i + 0.5) / columns - 0.5) * w, z + ((k + 0.5) / rows - 0.5) * d]
      facades.push(box([sw, height, sd], [sx, height / 2, sz], random() < 0.7 ? tone : pick(random, PLASTER)))
      // Tetto sporgente con il colmo, e la saracinesca sul lato lungo.
      const front = k === 0 ? -1 : 1
      facades.push(
        box([sw + 0.14, 0.07, sd + 0.14], [sx, height + 0.035, sz], STEEL),
        box([sw + 0.14, 0.07, sd * 0.3], [sx, height + 0.1, sz], STEEL),
        box([sw * 0.5, Math.min(0.9, height * 0.7), 0.04], [sx, Math.min(0.9, height * 0.7) / 2, sz + front * (sd / 2 + 0.02)], '#4c4f50')
      )
      const fittings: Fitting[] = [
        { kind: 'lamiera', x: sx, y: height + 0.15, z: sz, yaw: front > 0 ? 0 : Math.PI, scale: [sw / 1.82, 1, sd / 1.94] },
        { kind: 'saracinesca', x: sx, y: 0, z: sz + front * (sd / 2 + 0.04), yaw: front > 0 ? 0 : Math.PI, scale: [(sw * 0.5) / 0.91, Math.min(0.9, height * 0.7) / 0.87, 1] }
      ]
      if (height > 1) for (const side of [-1, 1]) fittings.push({ kind: 'grata', x: sx + side * (sw / 2), y: SILL, z: Math.round(sz - 0.5) + 0.5, yaw: (side * Math.PI) / 2 })
      huts.push({ x: sx, z: sz, h: height, index, fittings })
    }
  }
}

const CAR_PAINT = ['#b9b6ae', '#2c2f33', '#7a3128', '#3b4c5c', '#8f8a78', '#4d5547']

/**
 * Ciò che resta in strada e nei cortili, a misura d'uomo: auto e furgoni abbandonati,
 * blocchi di macerie, chioschi e baracche. Solo da vedere: il mech ci passa sopra.
 */
function carpet(bx: number, bz: number, count: number, keep: number, footprints: Footprint[], random: Random, props: Solid[], cars: CarSpot[], obstacles: Obstacle[], huts: Hut[]): void {
  const taken = footprints.filter((print) => Math.abs(print.x - bx) < BLOCK_PITCH && Math.abs(print.z - bz) < BLOCK_PITCH)
  for (let k = 0; k < count; k += 1) {
    const roll = random()
    // Le auto stanno anche sui viali attorno all'isolato, il resto nei cortili.
    const spread = roll < 0.45 ? BLOCK_PITCH - 1 : BLOCK_SIZE - 1
    const x = bx + (random() - 0.5) * spread
    const z = bz + (random() - 0.5) * spread
    if (Math.hypot(x - bx, z - bz) < keep) continue
    if (taken.some((print) => Math.abs(x - print.x) < print.w / 2 + 0.9 && Math.abs(z - print.z) < print.d / 2 + 0.9)) continue
    if (roll < 0.45) {
      // Auto di quattro metri e mezzo, o furgone: quasi tutte in fila lungo la strada, qualcuna di traverso.
      const van = random() < 0.2
      const yaw = (random() < 0.5 ? 0 : Math.PI / 2) + (random() < 0.25 ? (random() - 0.5) * 1.4 : (random() - 0.5) * 0.12)
      const paint = random() < 0.2 ? BURNT : pick(random, CAR_PAINT)
      // Il modello viene dal posto, non da un'altra estrazione: così il resto della mappa non cambia.
      const spread01 = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
      const model = van ? CAR_KINDS + Math.floor(spread01 * (CAR_MODELS.length - CAR_KINDS)) : Math.floor(spread01 * CAR_KINDS)
      cars.push({ x, z, yaw, model, burnt: paint === BURNT })
    } else if (roll < 0.8) {
      const size = 0.3 + random() * random() * 1.3
      props.push(box([size, size * (0.3 + random() * 0.4), size * (0.6 + random() * 0.7)], [x, size * 0.15, z], random() < 0.25 ? BURNT : pick(random, CONCRETE), [random() * 0.5, random() * Math.PI, random() * 0.5]))
      const rubble = boxObstacle(props[props.length - 1], 'rubble', false, RUBBLE_MIN_TOP)
      if (rubble) obstacles.push(rubble)
    } else {
      // Chiosco, garage o baracca: un piano scarso.
      const height = 0.75 + random() * 0.35
      props.push(box([1.2 + random() * 1.6, height, 1.2 + random() * 1.6], [x, height / 2, z], random() < 0.15 ? '#8a5d48' : pick(random, PLASTER), [0, random() < 0.5 ? 0 : Math.PI / 2, 0]))
      const kiosk = boxObstacle(props[props.length - 1], 'kiosk', true, 0)
      if (kiosk) {
        obstacles.push(kiosk)
        props.push(box([kiosk.w + 0.16, 0.06, kiosk.d + 0.16], [x, height + 0.03, z], STEEL), box([0.34, Math.min(0.68, height - 0.05), 0.03], [x, Math.min(0.68, height - 0.05) / 2, z + kiosk.d / 2 + 0.01], '#2b2a28'))
        const under = height - SILL
        huts.push({
          x,
          z,
          h: height,
          fittings: [
            { kind: 'lamiera', x, y: height + 0.1, z, yaw: 0, scale: [kiosk.w / 1.82, 0.8, kiosk.d / 1.94] },
            ...[-1, 1].map((side): Fitting => ({ kind: 'grata', x: x + side * (kiosk.w / 2), y: SILL + 0.05, z, yaw: (side * Math.PI) / 2, scale: [0.8, Math.min(1, under / 0.6), 1] }))
          ]
        })
      }
    }
  }
}

/** Deposito di munizioni: magazzini, hangar, cisterna, antenna e piazzola segnata. */
function depotProps(x: number, z: number, random: Random, props: Solid[], facades: Solid[], obstacles: Obstacle[], huts: Hut[]): void {
  lowrise(x - 8, z - 6, 6.3, 2.6, 1.5, random, facades, huts)
  lowrise(x - 8, z + 6, 6.3, 2.6, 1.5, random, facades, huts)
  for (let k = 0; k < 8; k += 1) {
    props.push(box([1.1, 0.6, 0.7], [x + 4 + (k % 4) * 1.2, 0.3 + Math.floor(k / 4) * 0.62, z - 8], OLIVE))
    const crate = boxObstacle(props[props.length - 1], 'crate', true, 0)
    if (crate) obstacles.push(crate)
  }
  props.push(cylinder(1.6, 1.1, [x + 7, 0.55, z + 7], '#2e3329', 16))
  obstacles.push({ kind: 'cistern', x: x + 7, z: z + 7, w: 3.2, d: 3.2, h: 1.1, yaw: 0, round: true, mech: true })
  props.push(rod([x + 10, 0, z - 10], [x + 10, 9, z - 10], 0.06, STEEL, 6))
  // Il palo dell'antenna: sottile, ma si vede e non si attraversa.
  obstacles.push({ kind: 'mast', x: x + 10, z: z - 10, w: 0.3, d: 0.3, h: 9, yaw: 0, mech: true })
  props.push(box([1.6, 1.0, 0.04], [x + 10.8, 8.4, z - 10], '#8a2a22'))
  // Piazzola di rifornimento: quadrato giallo e croce bianca.
  for (const [dx, dz, w, d] of [
    [0, -5, 10, 0.3],
    [0, 5, 10, 0.3],
    [-5, 0, 0.3, 10],
    [5, 0, 0.3, 10]
  ]) {
    facades.push(floorPatch([w, d], [x + dx, 0.012, z + dz], PAINT_YELLOW))
  }
  facades.push(floorPatch([4, 0.6], [x, 0.013, z], PAINT_WHITE))
  facades.push(floorPatch([0.6, 4], [x, 0.013, z], PAINT_WHITE))
}

/** Bersaglio: piastra d'acciaio quadrata di quattro metri e mezzo su un cavalletto, all'altezza del petto di un mech. */
export function targetSolids(): Solid[] {
  return [
    box([1.6, 0.2, 1.2], [0, 0.1, 0], '#2a2e31'),
    box([0.16, 1.8, 0.16], [0, 1.0, 0], '#2a2e31'),
    box([1.4, 1.4, 0.08], [0, 2.4, 0], '#5a6066'),
    cylinder(0.45, 0.02, [0, 2.4, -0.05], '#c9c6bc', 20, [Math.PI / 2, 0, 0]),
    cylinder(0.2, 0.02, [0, 2.4, -0.06], '#a8322a', 16, [Math.PI / 2, 0, 0])
  ]
}

/* -------------------------------------------------------------------------- */
/* Mappa                                                                      */
/* -------------------------------------------------------------------------- */

const DEPOT_BLOCKS: Array<[number, number]> = [
  [-120, 120],
  [120, -60],
  [60, 180]
]
const RANGE_BLOCKS: Array<[number, number]> = [
  [0, 60],
  [-60, -120],
  [120, 120]
]

/** Silo d'acciaio: un cilindro su basamento, con la cupola e la scala. */
function silo(x: number, z: number, radius: number, height: number, props: Solid[]): void {
  props.push(cylinder(radius + 0.4, 0.5, [x, 0.25, z], KERB, 20))
  props.push(cylinder(radius, height, [x, 0.5 + height / 2, z], '#8d8f8c', 20))
  props.push(cylinder(radius * 0.6, 0.7, [x, 0.85 + height, z], '#6f7270', 20))
  for (const level of [0.3, 0.65]) props.push(cylinder(radius + 0.08, 0.25, [x, 0.5 + height * level, z], '#7a5a42', 20))
  props.push(rod([x + radius + 0.2, 0, z], [x + radius + 0.2, height + 0.8, z], 0.08, STEEL, 6))
  for (const side of [-0.14, 0.14]) props.push(rod([x + side, 0.3, z + radius + 0.12], [x + side, height + 0.6, z + radius + 0.12], 0.03, STEEL, 4))
  for (let y = 0.7; y < height + 0.5; y += 0.4) props.push(box([0.28, 0.03, 0.03], [x, y, z + radius + 0.12], STEEL))
  props.push(cylinder(radius + 0.22, 0.06, [x, height + 0.45, z], STEEL, 20), cylinder(0.3, 0.25, [x, height + 1.3, z], '#4c4f50', 10))
}

/**
 * Isolato industriale: un capannone lungo e basso e, di fronte, una fila di silos
 * o una schiera di magazzini. Più aperto di un isolato di palazzi: si combatte da lontano.
 */
function industrialBlock(bx: number, bz: number, block: number, random: Random, facades: Solid[], props: Solid[], footprints: Footprint[], obstacles: Obstacle[], huts: Hut[]): void {
  const side = random() < 0.5 ? -1 : 1
  const w = 24 + random() * 14
  const d = 13 + random() * 4
  const f0 = facades.length
  const p0 = props.length
  const shed = shell(bx + (random() - 0.5) * 6, bz + side * 12, w, d, 2 + Math.floor(random() * 2), 0.15 + random() * 0.5, random, facades, props, obstacles)
  footprints.push({ ...shed, kind: 'building', parts: { block, facades: [f0, facades.length], props: [p0, props.length] } })

  if (random() < 0.5) {
    for (let k = -1; k <= 1; k += 1) {
      if (random() < 0.25) continue
      const radius = 3 + random() * 1.2
      const height = 5 + random() * 4
      const x = bx + k * 12
      const z = bz - side * 12
      const s0 = props.length
      silo(x, z, radius, height, props)
      footprints.push({ x, z, w: (radius + 0.4) * 2, d: (radius + 0.4) * 2, h: height + 1, yaw: 0, kind: 'building', parts: { block, props: [s0, props.length] } })
    }
  } else {
    for (let k = 0; k < 5; k += 1) {
      const x = bx - 16 + k * 8
      const z = bz - side * (8 + random() * 9)
      const h = random() < 0.4 ? 2.8 : 1.5
      const c0 = facades.length
      lowrise(x, z, 6.3, 2.6, h, random, facades, huts, footprints.length)
      footprints.push({ x, z, w: 6.3, d: 2.6, h, yaw: 0, kind: 'prop', parts: { block, facades: [c0, facades.length] } })
    }
  }
  for (let k = 0; k < 2; k += 1) props.push(...crater(bx + (random() - 0.5) * 30, bz, 1.2 + random() * 2))
}

/** La torre di controllo è un parallelepipedo solo, ma da vicino ha i vani e gli impianti dei palazzi. */
function towerPlan(x: number, z: number, side: number, h: number): BuildingPlan {
  const panels = [true, false].flatMap((alongX) => [-1, 1].map((way): WallPanel => ({ x: alongX ? x : x + (way * side) / 2, z: alongX ? z + (way * side) / 2 : z, alongX, side: way, width: side, h, color: PLASTER[2] })))
  const top = h + 0.65
  return {
    x, z, w: side, d: side, full: h, lowest: h, tone: PLASTER[2], trim: PLASTER[4], panels, walls: 1, dress: 0,
    door: { alongX: true, side: 1, along: -15.5 },
    fittings: [
      { kind: 'portone', x: -15.5, y: 0, z: z + side / 2, yaw: 0 },
      { kind: 'antenna', x: x - 0.8, y: top, z: z - 0.8, yaw: 0.4 },
      { kind: 'parabola', x: x + 0.9, y: top, z: z + 0.6, yaw: 0.7 },
      { kind: 'sfiato', x, y: top, z: z + 0.2, yaw: 0 }
    ]
  }
}

/** Quanti palazzi dell'interno hanno un'arma alla finestra, e quanti un cannone sul tetto. */
const ARMED = { window: 0.3, roof: 0.2 }

/**
 * Le armi appostate: mitragliatrici alle finestre dei piani bassi, verso la strada, e cannoni
 * automatici sui tetti, dal lato in cui il muro è più basso. Il caso viene dal posto: la pianta non cambia.
 */
function emplacementsIn(footprints: Footprint[]): EmplacementSpot[] {
  const spots: EmplacementSpot[] = []
  footprints.forEach((print, footprint) => {
    const { plan } = print
    if (!plan || print.kind !== 'building' || Math.max(Math.abs(print.x), Math.abs(print.z)) > MAP_HALF - 12) return
    const random = seeded(Math.round((print.x * 131 + print.z * 57) * 10) + 40001)
    // La strada sta dal lato lontano dal centro dell'isolato.
    const middle = (v: number) => Math.round(v / BLOCK_PITCH) * BLOCK_PITCH
    const streets = wallsOf(plan).filter((wall) => wall.side * (wall.alongX ? print.z - middle(print.z) : print.x - middle(print.x)) > 0)
    if (random() < ARMED.window && streets.length > 0) {
      const wall = pick(random, streets)
      const free = openingsOf(plan, wall).filter((opening) => opening.row >= 1 && opening.row <= 3 && opening.row + 1 < plan.lowest)
      if (free.length > 0) {
        const opening = pick(random, free)
        spots.push({ kind: 'mg', place: 'window', footprint, ...onWall(wall, opening.cell + 0.5, -0.4), y: opening.row + 0.06, yaw: wall.yaw, opening: { alongX: wall.alongX, side: wall.side, ...opening } })
      }
    }
    if (random() < ARMED.roof && plan.w > 10 && plan.d > 9) {
      const low = wallsOf(plan).flatMap((wall) => wall.panels.map((panel) => ({ wall, panel }))).sort((a, b) => a.panel.h - b.panel.h)[0]
      spots.push({ kind: 'cannon', place: 'roof', footprint, ...onWall(low.wall, (low.panel.from + low.panel.to) / 2, -1.1), y: plan.lowest, yaw: low.wall.yaw })
    }
  })
  return spots
}

/* -------------------------------------------------------------------------- */
/* Arredo degli spazi aperti                                                  */
/* -------------------------------------------------------------------------- */

const RUST = ['#7a3a28', '#35556b', '#5d6b4a', '#8a7b52', '#6b6a66', '#94532c']
const BARK = '#5b5044'
const SAND = '#8d7f5f'
/** Metà della carreggiata lasciata libera ai mech e ai convogli, unità; il resto del viale è marciapiede. */
const LANE = 4.6
/** Oltre questa quota dal centro corre l'anello esterno, con la pista del caccia: lì non si mette nulla. */
const FURNISHED = 203
/** Quanti gruppi di ogni cosa per tipo di isolato. */
const FURNITURE: Record<BlockKind, { sheds: number; containers: number; trees: number; bags: number; hedgehogs: number }> = {
  ruins: { sheds: 3, containers: 2, trees: 9, bags: 2, hedgehogs: 1 },
  plaza: { sheds: 6, containers: 3, trees: 20, bags: 4, hedgehogs: 2 },
  range: { sheds: 2, containers: 6, trees: 8, bags: 5, hedgehogs: 1 },
  depot: { sheds: 1, containers: 4, trees: 6, bags: 4, hedgehogs: 2 },
  drop: { sheds: 1, containers: 2, trees: 5, bags: 3, hedgehogs: 0 }
}

/** Container da sei o dodici metri con le nervature e i montanti delle porte; `along` lungo x. */
function container(x: number, y: number, z: number, long: boolean, along: boolean, color: string): Solid[] {
  const size = long ? 3.7 : 1.85
  const at = (l: number, w: number, h: number): [number, number, number] => (along ? [l, h, w] : [w, h, l])
  const put = (l: number, h: number, w: number): [number, number, number] => (along ? [x + l, y + h, z + w] : [x + w, y + h, z + l])
  const solids = [box(at(size, 0.74, 0.79), put(0, 0.395, 0), color)]
  for (let l = -size / 2 + 0.23; l < size / 2 - 0.1; l += 0.31) solids.push(box(at(0.07, 0.78, 0.66), put(l, 0.4, 0), color))
  for (const w of [-0.18, 0.18]) solids.push(box(at(0.03, 0.04, 0.7), put(size / 2 + 0.01, 0.4, w), STEEL))
  return solids
}

/** Albero senza più foglie: il tronco un po' storto e i rami che restano. */
function bareTree(x: number, z: number, height: number, random: Random): Solid[] {
  // Dritto fin sopra la testa di chi passa, poi storto: così l'ingombro a terra è quello che si vede.
  const knee: [number, number, number] = [x, 0.56, z]
  const top: [number, number, number] = [x + (random() - 0.5) * 0.5, height * 0.62, z + (random() - 0.5) * 0.5]
  const thick = 0.045 + height * 0.009
  const solids = [rod([x, 0, z], knee, thick, BARK, 6), rod(knee, top, thick * 0.8, BARK, 5)]
  /** Un ramo e, finché ne restano, i due in cui si divide: sempre più corti e sottili. */
  const branch = (root: [number, number, number], angle: number, reach: number, width: number, forks: number): void => {
    const tip: [number, number, number] = [root[0] + Math.sin(angle) * reach, root[1] + reach * (0.7 + random() * 0.6), root[2] + Math.cos(angle) * reach]
    solids.push(rod(root, tip, width, BARK, forks > 0 ? 4 : 3))
    if (forks > 0) for (const way of [-1, 1]) branch(tip, angle + way * (0.4 + random() * 0.5), reach * 0.62, width * 0.55, forks - 1)
  }
  const branches = 4 + Math.floor(random() * 2)
  for (let k = 0; k < branches; k += 1) {
    const from = 0.45 + (k / branches) * 0.55
    const root: [number, number, number] = [x + (top[0] - x) * from, knee[1] + (top[1] - knee[1]) * from, z + (top[2] - z) * from]
    branch(root, k * 2.4 + random(), height * (0.15 + random() * 0.08), thick * 0.5, k === 0 ? 2 : 1)
  }
  return solids
}

/**
 * Riempie ciò che la pianta lascia vuoto: rimesse, container impilati, alberi spogli, postazioni di
 * sacchi e cavalli di Frisia negli isolati; lampioni, pali con i cavi e barriere lungo i marciapiedi.
 * Ogni isolato ha il suo caso, così i palazzi, i depositi e i bersagli restano dove sono sempre stati.
 */
function furnish(map: MapId, blocks: BlockGeometry[], footprints: Footprint[], obstacles: Obstacle[], huts: Hut[], targets: TargetSpot[], spawns: Array<[number, number]>): void {
  blocks.forEach((block, index) => {
    const { x: bx, z: bz, kind, props, facades } = block
    const random = seeded(Math.round(bx * 7 + bz * 131) + 90001 + (map === 'industrial' ? 17 : 0))
    const near = <T extends { x: number; z: number }>(list: T[]) => list.filter((entry) => Math.abs(entry.x - bx) < 62 && Math.abs(entry.z - bz) < 62)
    /** Ingombri già presi: centro e mezze misure, allineati agli assi. */
    const taken: Array<[number, number, number, number]> = [
      ...near(footprints).map((print): [number, number, number, number] => {
        const round = Math.abs(Math.sin(2 * print.yaw)) > 0.01 ? Math.hypot(print.w, print.d) / 2 : 0
        return [print.x, print.z, round || print.w / 2, round || print.d / 2]
      }),
      ...near(obstacles).map((entry): [number, number, number, number] => [entry.x, entry.z, Math.max(entry.w, entry.d) / 2, Math.max(entry.w, entry.d) / 2]),
      ...near(blocks.flatMap((other) => other.cars)).map((car): [number, number, number, number] => [car.x, car.z, 0.8, 0.8]),
      ...near(targets).map(({ x, z, rail }): [number, number, number, number] => [x, z, 3 + (rail?.axis === 'x' ? rail.amplitude : 0), 3 + (rail?.axis === 'z' ? rail.amplitude : 0)])
    ]
    if (kind === 'drop') taken.push([-6, 7, 17, 18])
    if (kind === 'depot') taken.push([bx + 2, bz, 13, 13])
    // Dove si schierano i reparti: attorno alla piazzola e a metà strada dagli ingressi.
    taken.push([0, -20, 14, 5], ...spawns.map(([x, z]): [number, number, number, number] => [x * INFANTRY_START - 2, z * INFANTRY_START - 2, 8, 8]))
    const free = (x: number, z: number, hw: number, hd: number): boolean => {
      if (Math.abs(x) + hw > FURNISHED || Math.abs(z) + hd > FURNISHED) return false
      for (const line of STREET_LINES) if (Math.abs(x - line) < LANE + hw || Math.abs(z - line) < LANE + hd) return false
      return taken.every(([tx, tz, tw, td]) => Math.abs(x - tx) > hw + tw || Math.abs(z - tz) > hd + td)
    }
    /** Cerca un posto libero nell'isolato e lo occupa. */
    const spot = (hw: number, hd: number): [number, number] | null => {
      for (let k = 0; k < 14; k += 1) {
        const x = bx + (random() - 0.5) * (BLOCK_SIZE - 2 * hw)
        const z = bz + (random() - 0.5) * (BLOCK_SIZE - 2 * hd)
        if (!free(x, z, hw, hd)) continue
        taken.push([x, z, hw, hd])
        return [x, z]
      }
      return null
    }
    /** Un solido che ferma il pilota a piedi ma che un mech calpesta. */
    const low = (solid: Solid): void => {
      props.push(solid)
      const stop = boxObstacle(solid, 'rubble', false, RUBBLE_MIN_TOP)
      if (stop) obstacles.push(stop)
    }
    const amount = FURNITURE[kind]
    const industrial = map === 'industrial' ? 2 : 1

    for (let k = 0; k < amount.sheds; k += 1) {
      const [w, d] = random() < 0.5 ? [4.4, 2.2] : [2.2, 4.4]
      const at = spot(w / 2 + 0.8, d / 2 + 0.8)
      if (!at) continue
      const h = 1.2 + random() * 1.4
      const f0 = facades.length
      lowrise(at[0], at[1], w, d, h, random, facades, huts, footprints.length)
      footprints.push({ x: at[0], z: at[1], w, d, h, yaw: 0, kind: 'prop', parts: { block: index, facades: [f0, facades.length] } })
    }
    for (let k = 0; k < amount.containers * industrial; k += 1) {
      const long = random() < 0.6
      const along = random() < 0.5
      const [w, d] = along ? [long ? 3.7 : 1.85, 0.8] : [0.8, long ? 3.7 : 1.85]
      const rows = 1 + Math.floor(random() * 2.4)
      const [wide, deep] = along ? [w, d * rows * 1.08] : [w * rows * 1.08, d]
      const at = spot(wide / 2 + 0.5, deep / 2 + 0.5)
      if (!at) continue
      for (let row = 0; row < rows; row += 1) {
        const shift = (row - (rows - 1) / 2) * 0.86
        const levels = 1 + Math.floor(random() * 2.2)
        const [x, z] = along ? [at[0], at[1] + shift] : [at[0] + shift, at[1]]
        const p0 = props.length
        for (let level = 0; level < levels; level += 1) props.push(...container(x, level * 0.79, z, long, along, pick(random, RUST)))
        footprints.push({ x, z, w, d, h: levels * 0.79, yaw: 0, kind: 'prop', parts: { block: index, props: [p0, props.length] } })
      }
    }
    for (let k = 0; k < amount.bags; k += 1) {
      // Postazione a ferro di cavallo: tre lati di sacchi, su tre file sfalsate.
      const at = spot(1.5, 1.5)
      if (!at) continue
      const open = Math.floor(random() * 4)
      for (let side = 0; side < 4; side += 1) {
        if (side === open) continue
        const alongX = side % 2 === 0
        const way = side < 2 ? 1 : -1
        const px = at[0] + (alongX ? 0 : way)
        const pz = at[1] + (alongX ? way : 0)
        const stop: Obstacle = { kind: 'rubble', x: px, z: pz, w: alongX ? 2.2 : 0.26, d: alongX ? 0.26 : 2.2, h: 0.36, yaw: 0, mech: false }
        obstacles.push(stop)
        for (let row = 0; row < 3; row += 1) {
          for (let bag = 0; bag < 6 - (row % 2); bag += 1) {
            const l = -1.1 + 0.19 + bag * 0.365 + (row % 2) * 0.18
            props.push(box(alongX ? [0.35, 0.125, 0.24] : [0.24, 0.125, 0.35], [px + (alongX ? l : 0), 0.06 + row * 0.12, pz + (alongX ? 0 : l)], SAND, [0, (random() - 0.5) * 0.16, 0]))
          }
        }
      }
    }
    for (let k = 0; k < amount.hedgehogs; k += 1) {
      // Cavalli di Frisia in fila: tre travi saldate a croce, un metro e mezzo l'uno.
      const at = spot(2.6, 0.5)
      if (!at) continue
      for (let n = -2; n <= 2; n += 1) {
        const x = at[0] + n * 1.05
        const turn = random() * Math.PI
        for (let beam = 0; beam < 3; beam += 1) {
          const angle = turn + (beam * Math.PI * 2) / 3
          const [dx, dz] = [Math.sin(angle) * 0.19, Math.cos(angle) * 0.19]
          props.push(rod([x - dx, 0, at[1] - dz], [x + dx, 0.42, at[1] + dz], 0.028, '#4a3a30', 4))
        }
        obstacles.push({ kind: 'rubble', x, z: at[1], w: 0.44, d: 0.44, h: 0.42, yaw: 0, mech: false })
      }
    }
    for (let k = 0; k < amount.trees; k += 1) {
      const at = spot(0.45, 0.45)
      if (!at) continue
      const height = 1.5 + random() * 1.7
      props.push(...bareTree(at[0], at[1], height, random))
      obstacles.push({ kind: 'mast', x: at[0], z: at[1], w: 0.18, d: 0.18, h: height * 0.62, yaw: 0, mech: false })
    }

    // Marciapiedi: lampioni a sud e a est, pali della luce con i cavi a ovest, barriere qua e là.
    const kerb = BLOCK_SIZE / 2 + 1
    for (let k = -1; k <= 1; k += 1) {
      for (const south of [true, false]) {
        const [x, z] = south ? [bx + k * 15 + 4, bz + kerb] : [bx + kerb, bz + k * 15 + 4]
        const broken = random()
        if (broken < 0.2 || !free(x, z, 0.2, 0.2)) continue
        const lean = broken < 0.45 ? (random() - 0.5) * 0.9 : 0
        const [ox, oz] = south ? [0, 0.75] : [0.75, 0]
        const head: [number, number, number] = [x + lean + ox, 2.62, z + lean * 0.6 + oz]
        props.push(
          // Quelli colpiti sono piegati a mezza altezza.
          rod([x, 0, z], [x, 0.7, z], 0.035, STEEL, 5),
          rod([x, 0.7, z], [x + lean, 2.5, z + lean * 0.6], 0.032, STEEL, 5),
          rod([x + lean, 2.5, z + lean * 0.6], head, 0.022, STEEL, 4),
          box(south ? [0.1, 0.05, 0.26] : [0.26, 0.05, 0.1], head, '#77797a')
        )
        obstacles.push({ kind: 'mast', x, z, w: 0.16, d: 0.16, h: 2.5, yaw: 0, mech: false })
      }
    }
    let last: [number, number, number] | null = null
    for (let k = 0; k < 4; k += 1) {
      const x = bx - kerb
      const z = bz - 21 + k * 14
      if (random() < 0.12 || !free(x, z, 0.2, 0.2)) {
        last = null
        continue
      }
      const top: [number, number, number] = [x + (random() - 0.5) * 0.25, 2.9, z]
      props.push(rod([x, 0, z], top, 0.05, '#4b4035', 5), box([1.1, 0.06, 0.06], [top[0], 2.72, z], '#4b4035'))
      obstacles.push({ kind: 'mast', x, z, w: 0.18, d: 0.18, h: 2.9, yaw: 0, mech: false })
      if (last) {
        for (const side of [-0.48, 0, 0.48]) {
          // Il cavo fa la pancia: due tratti che si incontrano in basso, a metà campata.
          const middle: [number, number, number] = [(last[0] + top[0]) / 2 + side, 2.35, (last[2] + z) / 2]
          props.push(rod([last[0] + side, 2.75, last[2]], middle, 0.008, '#1c1c1c', 3), rod(middle, [top[0] + side, 2.75, z], 0.008, '#1c1c1c', 3))
        }
      }
      last = top
    }
    for (let k = 0; k < 3; k += 1) {
      const south = random() < 0.5
      const start = (random() - 0.5) * 30
      for (let n = 0; n < 4; n += 1) {
        const l = start + n * 1.02
        const [x, z] = south ? [bx + l, bz + kerb + 0.7] : [bx + kerb + 0.7, bz + l]
        if (!free(x, z, south ? 0.5 : 0.12, south ? 0.12 : 0.5)) continue
        const turn = (random() - 0.5) * 0.2
        props.push(box(south ? [0.95, 0.09, 0.22] : [0.22, 0.09, 0.95], [x, 0.045, z], '#a19d92', [0, turn, 0]))
        low(box(south ? [0.95, 0.3, 0.1] : [0.1, 0.3, 0.95], [x, 0.15, z], '#a19d92', [0, turn, 0]))
      }
    }
  })
}

/** Per mappa: il seme del generatore e quanti isolati restano piazze aperte. */
const MAP_SPEC: Record<MapId, { seed: number; plaza: number }> = {
  district: { seed: 2031, plaza: 0.16 },
  industrial: { seed: 4077, plaza: 0.2 }
}

export function buildFieldLayout(map: MapId = 'district'): FieldLayout {
  const spec = MAP_SPEC[map]
  const random = seeded(spec.seed)
  const blocks: BlockGeometry[] = []
  const footprints: Footprint[] = []
  const depots: Depot[] = []
  const targets: TargetSpot[] = []
  const tanks: TankSpot[] = []
  const obstacles: Obstacle[] = []
  const huts: Hut[] = []

  for (const bx of BLOCK_CENTRES) {
    for (const bz of BLOCK_CENTRES) {
      const facades: Solid[] = []
      const props: Solid[] = []
      const cars: CarSpot[] = []
      const isDrop = bx === 0 && bz === 0
      const isDepot = DEPOT_BLOCKS.some(([x, z]) => x === bx && z === bz)
      const isRange = RANGE_BLOCKS.some(([x, z]) => x === bx && z === bz)
      const kind: BlockKind = isDrop ? 'drop' : isDepot ? 'depot' : isRange ? 'range' : random() < spec.plaza ? 'plaza' : 'ruins'
      kerbs(bx, bz, facades)

      if (kind === 'ruins' && map === 'industrial') {
        industrialBlock(bx, bz, blocks.length, random, facades, props, footprints, obstacles, huts)
      } else if (kind === 'ruins') {
        // Da due a quattro palazzi sul bordo dell'isolato, con un cortile in mezzo.
        const half = BLOCK_SIZE / 2
        const corners: Array<[number, number]> = [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1]
        ]
        for (const [sx, sz] of corners) {
          if (random() < 0.25) continue
          const w = 12 + random() * 9
          const d = 10 + random() * 9
          const x = bx + sx * (half - w / 2 - 1)
          const z = bz + sz * (half - d / 2 - 1)
          const floors = 2 + Math.floor(random() * 5)
          const f0 = facades.length
          const p0 = props.length
          const print = shell(x, z, w, d, floors, 0.3 + random() * 0.7, random, facades, props, obstacles)
          footprints.push({ ...print, kind: 'building', parts: { block: blocks.length, facades: [f0, facades.length], props: [p0, props.length] } })
        }
        for (let k = 0; k < 3; k += 1) props.push(...crater(bx + (random() - 0.5) * 14, bz + (random() - 0.5) * 14, 1.2 + random() * 2))
      } else if (kind === 'plaza') {
        for (let k = 0; k < 5; k += 1) props.push(...crater(bx + (random() - 0.5) * 36, bz + (random() - 0.5) * 36, 1.5 + random() * 3))
        const f0 = facades.length
        lowrise(bx - 8, bz + 6, 4.4, 4.4, 1.6, random, facades, huts, footprints.length)
        footprints.push({ x: bx - 8, z: bz + 6, w: 4.4, d: 4.4, h: 1.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f0, facades.length] } })
      } else if (kind === 'depot') {
        depotProps(bx, bz, random, props, facades, obstacles, huts)
        depots.push({ id: depots.length, x: bx, z: bz })
        footprints.push({ x: bx - 8, z: bz - 6, w: 6.3, d: 2.6, h: 1.5, yaw: 0 }, { x: bx - 8, z: bz + 6, w: 6.3, d: 2.6, h: 1.5, yaw: 0 })
        // Un carro armato a cuscino d'aria parcheggiato dietro il serbatoio, con il muso verso la strada.
        const tank = { x: bx + 14, z: bz - 2, yaw: (depots.length % 2) * Math.PI }
        tanks.push(tank)
        footprints.push({ x: tank.x, z: tank.z, ...TANK_FOOTPRINT, yaw: 0 })
      } else if (kind === 'range') {
        // Poligono: un'area sgomberata, con i tralicci ai lati e bersagli a più distanze.
        props.push(...pylon(bx - 20, bz, 8), ...pylon(bx + 20, bz, 8))
        obstacles.push(pylonObstacle(bx - 20, bz, 8), pylonObstacle(bx + 20, bz, 8))
        targets.push({ id: targets.length, x: bx - 10, z: bz + 4 }, { id: targets.length + 1, x: bx + 12, z: bz - 6 })
        targets.push({ id: targets.length, x: bx, z: bz + 8, rail: { axis: 'x', amplitude: 14, speed: 0.35 } })
      } else {
        // Piazzola di sgancio: base avanzata con la torre di controllo e i suoi alloggi.
        const f0 = facades.length
        lowrise(17, 2, 2.6, 6.3, 2.2, random, facades, huts, footprints.length)
        const f1 = facades.length
        // La torre di controllo della base: venti metri di cemento, buona come riparo e per orientarsi.
        facades.push(box([2.6, 6.2, 2.6], [-16, 3.1, -14], PLASTER[2]), box([3.4, 0.7, 3.4], [-16, 6.5, -14], PLASTER[4]))
        const f2 = facades.length
        props.push(...pylon(16, -16, 8), ...pylon(-18, 16, 8))
        obstacles.push(pylonObstacle(16, -16, 8), pylonObstacle(-18, 16, 8))
        footprints.push(
          { x: 17, z: 2, w: 2.6, d: 6.3, h: 2.2, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f0, f1] } },
          { x: -16, z: -14, w: 3.4, d: 3.4, h: 6.9, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f1, f2] }, plan: towerPlan(-16, -14, 2.6, 6.2) }
        )
        for (let k = 0; k < 24; k += 1) {
          const angle = (k / 24) * Math.PI * 2
          facades.push(box([0.8, 0.012, 0.3], [Math.cos(angle) * 9, 0.012, Math.sin(angle) * 9], k % 2 === 0 ? PAINT_YELLOW : '#1b1b1a', [0, -angle + Math.PI / 2, 0]))
        }
      }

      // Sui viali: un isolato rimasto in mezzo, i tralicci, le voragini.
      if (!isDrop) {
        if (random() < 0.5) {
          const side = random() < 0.5 ? -1 : 1
          const cx = bx + side * (BLOCK_PITCH / 2)
          const cz = bz + (random() - 0.5) * 30
          const f0 = facades.length
          lowrise(cx, cz, 2, 4.4, 1.3, random, facades, huts, footprints.length)
          footprints.push({ x: cx, z: cz, w: 2.0, d: 4.4, h: 1.3, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f0, facades.length] } })
        }
        if (random() < 0.6) {
          const px = bx - BLOCK_SIZE / 2 - 1.2
          const pz = bz + (random() - 0.5) * 40
          props.push(...pylon(px, pz))
          obstacles.push(pylonObstacle(px, pz, 6))
        }
        if (random() < 0.4) props.push(...crater(bx + BLOCK_PITCH / 2, bz + (random() - 0.5) * 30, 1 + random() * 2.5))
        if (random() < 0.25) props.push(floorPatch([STREET_WIDTH - 2, 6 + random() * 8], [bx + BLOCK_PITCH / 2, 0.011, bz + (random() - 0.5) * 20], ASPHALT_PATCH))
      }
      carpet(bx, bz, isDrop ? 80 : 70, isDrop ? 11 : kind === 'depot' || kind === 'range' ? 8 : 0, footprints, random, props, cars, obstacles, huts)
      blocks.push({ x: bx, z: bz, kind, facades, props, cars })
    }
  }

  // Bersagli sparsi nelle piazze e agli incroci, per il poligono a distanza.
  for (const [x, z, rail] of [
    [-90, 30, null],
    [90, -30, null],
    [-30, -150, { axis: 'z', amplitude: 18, speed: 0.25 }],
    [150, 30, null],
    [-150, -90, null],
    [30, 210, { axis: 'x', amplitude: 20, speed: 0.3 }],
    [-210, 150, null],
    [210, -150, null]
  ] as const) {
    targets.push({ id: targets.length, x, z, rail: rail ?? undefined })
  }

  const squares = blocks.filter((block) => block.kind === 'plaza').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
  // Nella seconda piazza il cementificio abbandonato, nella terza due serbatoi del carburante.
  const industry: FieldLayout['industry'] = []
  if (squares[1]) industry.push({ model: 'cement-works', x: squares[1].x + 6, z: squares[1].z - 6, yaw: 0 })
  if (squares[2]) industry.push({ model: 'oil-tank', x: squares[2].x + 4, z: squares[2].z - 7, yaw: 0 }, { model: 'oil-tank', x: squares[2].x + 11, z: squares[2].z - 7, yaw: Math.PI })
  for (const site of industry) footprints.push({ x: site.x, z: site.z, ...INDUSTRY_FOOTPRINT[site.model], yaw: 0 })

  const spawns: Array<[number, number]> = [
    [-150, 210],
    [210, 150],
    [150, -210],
    [-210, -150]
  ]
  furnish(map, blocks, footprints, obstacles, huts, targets, spawns)

  // Perimetro: una fascia di palazzi alti e macerie che chiude la mappa.
  const edge: BlockGeometry = { x: 0, z: 0, kind: 'ruins', facades: [], props: [], cars: [] }
  for (const side of [-1, 1]) {
    for (let t = -MAP_HALF; t < MAP_HALF; t += 24) {
      const floors = map === 'industrial' ? 3 + Math.floor(random() * 3) : 5 + Math.floor(random() * 6)
      for (const [x, z, w, d] of [
        [t + 12, side * (MAP_HALF - 8), 22, 12],
        [side * (MAP_HALF - 8), t + 12, 12, 22]
      ] as const) {
        const f0 = edge.facades.length
        const p0 = edge.props.length
        const print = shell(x, z, w, d, floors, 0.4 * random(), random, edge.facades, edge.props, obstacles)
        footprints.push({ ...print, kind: 'building', parts: { block: blocks.length, facades: [f0, edge.facades.length], props: [p0, edge.props.length] } })
      }
    }
  }
  blocks.push(edge)

  const nodes: Array<[number, number]> = []
  for (const x of STREET_LINES) for (const z of STREET_LINES) nodes.push([x, z])

  return { blocks, footprints, depots, targets, nodes, spawns, tanks, industry, obstacles, huts, emplacements: emplacementsIn(footprints) }
}

/* -------------------------------------------------------------------------- */
/* Texture delle facciate                                                     */
/* -------------------------------------------------------------------------- */

/** Unità per ripetizione della texture: quattro finestre per quattro piani, un piano per unità. */
export const FACADE_TILE: [number, number] = [4, 4]
/** Da lontano finestre e muri si mescolano in un grigio scuro: si schiarisce, come farebbe la luce riflessa dei vetri. */
export const FACADE_LIGHT = new THREE.Color(1.45, 1.47, 1.52)
/** Punto della texture con solo cemento liscio: lo usano tetti e solai. */
const PLAIN_UV: [number, number] = [0.03, 0.985]

/**
 * UV proiettate in metri sulle facce delle facciate: la texture delle finestre
 * ha la stessa scala su un pannello di due metri e su uno di cinque, e i piani
 * si allineano in altezza fra pannelli vicini. Le facce orizzontali (tetti,
 * solai) prendono un punto di solo cemento.
 */
export function projectFacadeUvs(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const uv = geometry.attributes.uv
  if (!position || !normal || !uv) return geometry
  for (let i = 0; i < position.count; i += 1) {
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    const nz = Math.abs(normal.getZ(i))
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    if (ny > nx && ny > nz) uv.setXY(i, PLAIN_UV[0], PLAIN_UV[1])
    else if (nx > nz) uv.setXY(i, z / FACADE_TILE[0], y / FACADE_TILE[1])
    else uv.setXY(i, x / FACADE_TILE[0], y / FACADE_TILE[1])
  }
  uv.needsUpdate = true
  return geometry
}

interface FacadeTextures {
  map: THREE.CanvasTexture
  bump: THREE.CanvasTexture
}

let facadeTextures: FacadeTextures | null = null

/** Che finestra ha disegnato la texture in ogni modulo, riga dal basso: da vicino l'infisso è quello. */
export const facadeCells: Array<{ kind: WindowKind; balcony: boolean }> = []

export type WindowKind = 'glass' | 'broken' | 'burnt' | 'boarded' | 'curtain'

/**
 * Facciata di un palazzo a pannelli prefabbricati, quattro moduli per quattro
 * piani: giunti fra i pannelli, marcapiano, finestre di sei tipi (vetro con il
 * riflesso del cielo, vetri rotti, bruciate con la fuliggine, chiuse con le
 * assi, con una tenda strappata, con il balcone), colature dai davanzali, ruggine
 * sotto le ringhiere, colpi d'arma e crateri con i ferri scoperti. In toni
 * chiari: il colore dell'intonaco lo dà il vertice, uno per palazzo. Accanto,
 * la mappa di rilievo con finestre incassate, giunti e davanzali.
 */
export function getFacadeTextures(): FacadeTextures {
  if (facadeTextures) return facadeTextures
  const size = 1024
  const cell = size / 4
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size / 2
  bumpCanvas.height = size / 2
  const ctx = canvas.getContext('2d')
  const bump = bumpCanvas.getContext('2d')
  const random = seeded(77)
  if (ctx && bump) {
    bump.scale(0.5, 0.5)
    const relief = (value: number, x: number, y: number, w: number, h: number) => {
      bump.fillStyle = `rgb(${value},${value},${value})`
      bump.fillRect(x, y, w, h)
    }
    relief(150, 0, 0, size, size)

    // Cemento: chiazze larghe, poi grana fine e inerti.
    ctx.fillStyle = '#ebe8e1'
    ctx.fillRect(0, 0, size, size)
    for (let k = 0; k < 140; k += 1) {
      const x = random() * size
      const y = random() * size
      const r = 20 + random() * 90
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const dark = random() < 0.6
      g.addColorStop(0, dark ? `rgba(60,55,48,${0.04 + random() * 0.07})` : `rgba(255,255,250,${0.05 + random() * 0.07})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let k = 0; k < 26000; k += 1) {
      const v = random()
      ctx.fillStyle = v < 0.5 ? `rgba(40,38,34,${0.05 + random() * 0.1})` : `rgba(255,255,255,${0.05 + random() * 0.1})`
      ctx.fillRect(random() * size, random() * size, 1 + random() * 1.5, 1 + random() * 1.5)
    }

    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const x = col * cell
        const y = row * cell
        // Ogni pannello ha la sua tinta: alcuni sono stati rifatti, altri anneriti.
        ctx.fillStyle = random() < 0.5 ? `rgba(255,252,245,${random() * 0.08})` : `rgba(50,46,40,${random() * 0.08})`
        ctx.fillRect(x, y, cell, cell)

        // Marcapiano in basso, con l'ombra del gocciolatoio.
        const slab = y + cell - 22
        ctx.fillStyle = 'rgba(70,66,58,0.16)'
        ctx.fillRect(x, slab, cell, 22)
        ctx.fillStyle = 'rgba(255,255,255,0.18)'
        ctx.fillRect(x, slab, cell, 2)
        ctx.fillStyle = 'rgba(20,18,16,0.28)'
        ctx.fillRect(x, slab + 20, cell, 2)
        relief(185, x, slab, cell, 20)
        relief(110, x, slab + 20, cell, 2)

        // Giunti verticali fra i pannelli.
        ctx.fillStyle = 'rgba(25,23,20,0.45)'
        ctx.fillRect(x, y, 3, cell)
        ctx.fillStyle = 'rgba(255,255,255,0.25)'
        ctx.fillRect(x + 3, y, 1, cell)
        relief(95, x, y, 3, cell)

        const wx = x + 64
        const wy = y + 54
        const ww = 128
        const wh = 118
        const roll = random()
        const kind: WindowKind = roll < 0.34 ? 'glass' : roll < 0.55 ? 'broken' : roll < 0.7 ? 'burnt' : roll < 0.84 ? 'boarded' : 'curtain'
        const balcony = random() < 0.22
        facadeCells[(3 - row) * 4 + col] = { kind, balcony }

        // Fuliggine sopra la finestra bruciata, prima di tutto il resto.
        if (kind === 'burnt') {
          for (let k = 0; k < 9; k += 1) {
            const px = wx + ww * (0.15 + random() * 0.7)
            const py = wy - random() * 70
            const r = 30 + random() * 55
            const g = ctx.createRadialGradient(px, py, 0, px, py, r)
            g.addColorStop(0, `rgba(18,16,14,${0.25 + random() * 0.25})`)
            g.addColorStop(1, 'rgba(18,16,14,0)')
            ctx.fillStyle = g
            ctx.fillRect(px - r, py - r, r * 2, r * 2)
          }
        }

        // Spalletta: il vano è incassato, ombra in alto e a sinistra.
        ctx.fillStyle = 'rgba(30,28,24,0.5)'
        ctx.fillRect(wx - 8, wy - 8, ww + 16, wh + 16)
        relief(40, wx - 6, wy - 6, ww + 12, wh + 12)

        if (kind === 'glass' || kind === 'broken' || kind === 'curtain') {
          // Interno buio con la parete di fondo appena visibile.
          const inside = ctx.createLinearGradient(0, wy, 0, wy + wh)
          inside.addColorStop(0, '#1a1918')
          inside.addColorStop(1, '#0e0d0c')
          ctx.fillStyle = inside
          ctx.fillRect(wx, wy, ww, wh)
          ctx.fillStyle = 'rgba(70,64,56,0.35)'
          ctx.fillRect(wx + 18, wy + 30, ww - 36, wh - 30)
        }
        if (kind === 'glass') {
          // Vetro che riflette il cielo coperto, più chiaro in alto.
          const glass = ctx.createLinearGradient(wx, wy, wx + ww * 0.6, wy + wh)
          glass.addColorStop(0, 'rgba(150,160,168,0.75)')
          glass.addColorStop(0.55, 'rgba(70,78,86,0.7)')
          glass.addColorStop(1, 'rgba(40,44,48,0.65)')
          ctx.fillStyle = glass
          ctx.fillRect(wx, wy, ww, wh)
          ctx.fillStyle = 'rgba(255,255,255,0.12)'
          ctx.beginPath()
          ctx.moveTo(wx + 10, wy + wh)
          ctx.lineTo(wx + 40, wy)
          ctx.lineTo(wx + 58, wy)
          ctx.lineTo(wx + 28, wy + wh)
          ctx.fill()
        }
        if (kind === 'broken') {
          // Schegge rimaste nel telaio.
          ctx.fillStyle = 'rgba(120,130,138,0.7)'
          for (let k = 0; k < 7; k += 1) {
            const edge = Math.floor(random() * 4)
            const t = random()
            const px = edge < 2 ? wx + t * ww : edge === 2 ? wx : wx + ww
            const py = edge < 2 ? (edge === 0 ? wy : wy + wh) : wy + t * wh
            ctx.beginPath()
            ctx.moveTo(px, py)
            ctx.lineTo(px + (random() - 0.5) * 34, py + (edge === 0 ? 1 : edge === 1 ? -1 : (random() - 0.5)) * (12 + random() * 26))
            ctx.lineTo(px + (random() - 0.5) * 30, py + (edge === 0 ? 1 : -1) * 4)
            ctx.fill()
          }
        }
        if (kind === 'burnt') {
          ctx.fillStyle = '#0a0a09'
          ctx.fillRect(wx, wy, ww, wh)
        }
        if (kind === 'boarded') {
          // Assi di compensato inchiodate di traverso, grigie di pioggia.
          for (let k = 0; k < 5; k += 1) {
            const by = wy + 4 + k * 23
            ctx.fillStyle = k % 2 ? '#8d775a' : '#9b8464'
            ctx.fillRect(wx - 6, by, ww + 12, 19)
            ctx.fillStyle = 'rgba(40,32,24,0.25)'
            for (let g = 0; g < 4; g += 1) ctx.fillRect(wx - 6, by + 3 + g * 4 + random() * 2, ww + 12, 1)
            ctx.fillStyle = 'rgba(160,160,155,0.3)'
            ctx.fillRect(wx - 6, by, ww + 12, 19)
            ctx.fillStyle = '#3a342c'
            ctx.fillRect(wx - 2, by + 8, 3, 3)
            ctx.fillRect(wx + ww - 1, by + 8, 3, 3)
            relief(175, wx - 6, by, ww + 12, 19)
          }
        }
        if (kind === 'curtain') {
          // Tenda scolorita, strappata, che pende da un lato.
          const width = ww * (0.35 + random() * 0.4)
          const left = random() < 0.5
          for (let k = 0; k < width; k += 6) {
            const shade = 120 + Math.sin(k * 0.9) * 22
            ctx.fillStyle = `rgb(${shade},${shade * 0.88},${shade * 0.72})`
            const length = wh * (0.65 + random() * 0.35)
            ctx.fillRect(left ? wx + k : wx + ww - k - 6, wy, 6, length)
          }
        }
        if (kind !== 'burnt' && kind !== 'boarded') {
          // Telaio in alluminio con montante e traverso.
          ctx.fillStyle = kind === 'broken' ? '#6d6c67' : '#c9c8c2'
          ctx.fillRect(wx, wy, ww, 5)
          ctx.fillRect(wx, wy + wh - 5, ww, 5)
          ctx.fillRect(wx, wy, 5, wh)
          ctx.fillRect(wx + ww - 5, wy, 5, wh)
          ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh)
          ctx.fillRect(wx, wy + wh * 0.32, ww, 4)
        } else if (kind === 'burnt') {
          ctx.fillStyle = '#2a2724'
          ctx.fillRect(wx, wy, ww, 4)
          ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh * 0.6)
        }

        // Davanzale sporgente, e le colature che partono da lì.
        ctx.fillStyle = '#d6d2c9'
        ctx.fillRect(wx - 10, wy + wh + 2, ww + 20, 8)
        ctx.fillStyle = 'rgba(20,18,16,0.35)'
        ctx.fillRect(wx - 10, wy + wh + 10, ww + 20, 3)
        relief(210, wx - 10, wy + wh + 2, ww + 20, 8)
        for (let k = 0; k < 7; k += 1) {
          const sx = wx - 6 + random() * (ww + 12)
          const length = 30 + random() * (cell - 70)
          const g = ctx.createLinearGradient(0, wy + wh + 12, 0, wy + wh + 12 + length)
          const a = kind === 'burnt' ? 0.3 : 0.08 + random() * 0.12
          g.addColorStop(0, `rgba(45,40,34,${a})`)
          g.addColorStop(1, 'rgba(45,40,34,0)')
          ctx.fillStyle = g
          ctx.fillRect(sx, wy + wh + 12, 1 + random() * 4, length)
        }

        if (balcony) {
          // Balcone: soletta sotto la finestra e ringhiera che gocciola ruggine.
          const by = wy + wh + 14
          ctx.fillStyle = '#c8c4ba'
          ctx.fillRect(wx - 26, by, ww + 52, 12)
          ctx.fillStyle = 'rgba(20,18,16,0.4)'
          ctx.fillRect(wx - 26, by + 12, ww + 52, 5)
          relief(225, wx - 26, by, ww + 52, 12)
          ctx.fillStyle = '#3c3632'
          ctx.fillRect(wx - 26, wy + wh - 40, ww + 52, 4)
          for (let bx = wx - 24; bx < wx + ww + 26; bx += 9) ctx.fillRect(bx, wy + wh - 40, 2, 54)
          for (let k = 0; k < 6; k += 1) {
            const sx = wx - 20 + random() * (ww + 40)
            const g = ctx.createLinearGradient(0, by + 17, 0, by + 17 + 50 + random() * 60)
            g.addColorStop(0, 'rgba(120,64,30,0.35)')
            g.addColorStop(1, 'rgba(120,64,30,0)')
            ctx.fillStyle = g
            ctx.fillRect(sx, by + 17, 2 + random() * 3, 110)
          }
        }
      }
    }

    // Colature dalla cima del pannello: la pioggia che scende dai solai.
    for (let k = 0; k < 90; k += 1) {
      const sx = random() * size
      const sy = Math.floor(random() * 4) * cell
      const length = 40 + random() * 160
      const g = ctx.createLinearGradient(0, sy, 0, sy + length)
      g.addColorStop(0, `rgba(50,46,40,${0.06 + random() * 0.1})`)
      g.addColorStop(1, 'rgba(50,46,40,0)')
      ctx.fillStyle = g
      ctx.fillRect(sx, sy, 2 + random() * 8, length)
    }

    // Crateri di granata: cemento saltato, nucleo più scuro, ferri scoperti.
    for (let k = 0; k < 4; k += 1) {
      const cx = 40 + random() * (size - 80)
      const cy = 40 + random() * (size - 80)
      const r = 18 + random() * 22
      ctx.fillStyle = 'rgba(105,100,92,0.9)'
      ctx.beginPath()
      for (let a = 0; a < 12; a += 1) {
        const angle = (a / 12) * Math.PI * 2
        const rr = r * (0.7 + random() * 0.5)
        ctx.lineTo(cx + Math.cos(angle) * rr, cy + Math.sin(angle) * rr)
      }
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = 'rgba(55,52,48,0.9)'
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(90,52,30,0.9)'
      ctx.lineWidth = 2
      for (let b = 0; b < 3; b += 1) {
        ctx.beginPath()
        ctx.moveTo(cx - r, cy - r * 0.4 + b * r * 0.4)
        ctx.lineTo(cx + r, cy - r * 0.4 + b * r * 0.4 + (random() - 0.5) * 6)
        ctx.stroke()
      }
      bump.fillStyle = 'rgb(70,70,70)'
      bump.beginPath()
      bump.arc(cx, cy, r * 0.85, 0, Math.PI * 2)
      bump.fill()
    }

    // Colpi d'arma: buco scuro, alone di cemento sbriciolato più chiaro.
    for (let k = 0; k < 160; k += 1) {
      const cx = random() * size
      const cy = random() * size
      const r = 2 + random() * 4
      ctx.fillStyle = 'rgba(235,232,225,0.55)'
      ctx.beginPath()
      ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(35,32,28,0.85)'
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2)
      ctx.fill()
      bump.fillStyle = 'rgb(80,80,80)'
      bump.beginPath()
      bump.arc(cx, cy, r * 1.2, 0, Math.PI * 2)
      bump.fill()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  for (const texture of [map, bumpMap]) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 8
  }
  map.colorSpace = THREE.SRGBColorSpace
  facadeTextures = { map, bump: bumpMap }
  return facadeTextures
}
