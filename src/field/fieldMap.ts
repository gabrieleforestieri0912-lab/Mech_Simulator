import * as THREE from 'three'
import { crater, seeded, type Random } from '@/components/3d/city/cityGeometry'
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
}

/**
 * Un oggetto solido della mappa che non è un palazzo: ciò che si vede e non si deve poter
 * attraversare. Niente di tutto questo crolla. Le auto stanno a parte (`CarSpot`): le misure
 * le dà `CAR_BOUNDS`. `fieldSolids` (`solids.ts`) li raccoglie tutti con le impronte, e da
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

/** Un'auto abbandonata: quale modello del pacco (`assets/models/cars.glb`), dove, e se è bruciata. */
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
  /** Il relitto del colosso a quattro zampe, in una piazza: centro, rotazione e scala del modello. */
  monument?: { x: number; z: number; yaw: number; scale: number }
  /** Carri armati fermi nei depositi. */
  tanks: TankSpot[]
  /** Impianti abbandonati nelle piazze: il cementificio e i serbatoi del carburante. */
  industry: Array<{ model: 'cement-works' | 'oil-tank'; x: number; z: number; yaw: number }>
  /** Chioschi, tralicci, casse, cisterne e macerie: i solidi che non sono palazzi né auto. */
  obstacles: Obstacle[]
}

/**
 * Misure dei modelli del pacco, unità, lette dagli accessor dei file `.glb` (la prova delle
 * collisioni le rilegge e le confronta): mezza larghezza, mezza lunghezza e cima.
 */
export const MODEL_BOUNDS = {
  'cement-works': { hw: 9.07, hd: 8.5, h: 6.18 },
  'oil-tank': { hw: 2.97, hd: 2.5, h: 4.45 },
  hovertank: { hw: 1.43, hd: 1.5, h: 1.63 },
  colossus: { hw: 2.85, hd: 2.76, h: 4.15 }
} as const

/** Auto e furgoni: mezza larghezza (X) e mezza lunghezza (Z) del modello e cima, nell'ordine di `CAR_MODELS`. */
export const CAR_BOUNDS: Array<{ hw: number; hd: number; h: number }> = [
  { hw: 0.2, hd: 0.485, h: 0.4 },
  { hw: 0.25, hd: 0.63, h: 0.38 },
  { hw: 0.25, hd: 0.59, h: 0.39 },
  { hw: 0.25, hd: 0.65, h: 0.39 },
  { hw: 0.25, hd: 0.58, h: 0.3 },
  { hw: 0.26, hd: 0.655, h: 0.4 },
  { hw: 0.3, hd: 0.58, h: 0.47 },
  { hw: 0.26, hd: 0.68, h: 0.52 },
  { hw: 0.27, hd: 0.77, h: 0.51 },
  { hw: 0.31, hd: 0.675, h: 0.51 }
]

/** Ingombri degli impianti: quelli dei modelli, a filo. */
const INDUSTRY_FOOTPRINT = {
  'cement-works': { w: MODEL_BOUNDS['cement-works'].hw * 2, d: MODEL_BOUNDS['cement-works'].hd * 2, h: MODEL_BOUNDS['cement-works'].h },
  'oil-tank': { w: MODEL_BOUNDS['oil-tank'].hw * 2, d: MODEL_BOUNDS['oil-tank'].hd * 2, h: MODEL_BOUNDS['oil-tank'].h }
} as const

/** Ingombro solido del carro a cuscino d'aria: quello del modello. */
const TANK_FOOTPRINT = { w: MODEL_BOUNDS.hovertank.hw * 2, d: MODEL_BOUNDS.hovertank.hd * 2, h: MODEL_BOUNDS.hovertank.h }

/** Scala del relitto: il modello è largo 5,7 unità, nel campo una quarantina di metri. */
const MONUMENT_SCALE = 2.4
/** Ingombro solido del relitto, ruotato come lui: le zampe ad arco restano appena fuori dal rettangolo. */
const MONUMENT_FOOTPRINT = { w: MODEL_BOUNDS.colossus.hw * 2 * MONUMENT_SCALE * 0.95, d: MODEL_BOUNDS.colossus.hd * 2 * MONUMENT_SCALE * 0.95, h: MODEL_BOUNDS.colossus.h * MONUMENT_SCALE }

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
        facades.push(box(size, [px, h / 2, pz], random() < 0.12 ? BURNT : tone))
      }
    }
  }
  // Solaio in cima a ciò che resta e uno spezzato che pende verso il crollo.
  facades.push(box([w - 0.4, 0.3, d - 0.4], [x, lowest - 0.15, z], tone))
  facades.push(box([w * 0.45, 0.28, d * 0.8], [x + collapse * w * 0.3, lowest - 0.9, z], tone, [0, 0, collapse * 0.45]))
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
  return { x, z, w: w + 0.4, d: d + 0.4, h: full, yaw: 0 }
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
function lowrise(x: number, z: number, w: number, d: number, h: number, random: Random, facades: Solid[]): void {
  const columns = Math.max(1, Math.round(w / 2.2))
  const rows = Math.max(1, Math.round(d / 2.2))
  const tone = pick(random, PLASTER)
  for (let i = 0; i < columns; i += 1) {
    for (let k = 0; k < rows; k += 1) {
      const height = h * (0.55 + random() * 0.45)
      facades.push(box([(w / columns) * 0.86, height, (d / rows) * 0.86], [x + ((i + 0.5) / columns - 0.5) * w, height / 2, z + ((k + 0.5) / rows - 0.5) * d], random() < 0.7 ? tone : pick(random, PLASTER)))
    }
  }
}

const CAR_PAINT = ['#b9b6ae', '#2c2f33', '#7a3128', '#3b4c5c', '#8f8a78', '#4d5547']

/**
 * Ciò che resta in strada e nei cortili, a misura d'uomo: auto e furgoni abbandonati,
 * blocchi di macerie, chioschi e baracche. Solo da vedere: il mech ci passa sopra.
 */
function carpet(bx: number, bz: number, count: number, keep: number, footprints: Footprint[], random: Random, props: Solid[], cars: CarSpot[], obstacles: Obstacle[]): void {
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
      if (kiosk) obstacles.push(kiosk)
    }
  }
}

/** Deposito di munizioni: magazzini, hangar, cisterna, antenna e piazzola segnata. */
function depotProps(x: number, z: number, random: Random, props: Solid[], facades: Solid[], obstacles: Obstacle[]): void {
  lowrise(x - 8, z - 6, 6.3, 2.6, 1.5, random, facades)
  lowrise(x - 8, z + 6, 6.3, 2.6, 1.5, random, facades)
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
}

/**
 * Isolato industriale: un capannone lungo e basso e, di fronte, una fila di silos
 * o una schiera di magazzini. Più aperto di un isolato di palazzi: si combatte da lontano.
 */
function industrialBlock(bx: number, bz: number, block: number, random: Random, facades: Solid[], props: Solid[], footprints: Footprint[], obstacles: Obstacle[]): void {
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
      lowrise(x, z, 6.3, 2.6, h, random, facades)
      footprints.push({ x, z, w: 6.3, d: 2.6, h, yaw: 0, kind: 'prop', parts: { block, facades: [c0, facades.length] } })
    }
  }
  for (let k = 0; k < 2; k += 1) props.push(...crater(bx + (random() - 0.5) * 30, bz, 1.2 + random() * 2))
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
        industrialBlock(bx, bz, blocks.length, random, facades, props, footprints, obstacles)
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
        lowrise(bx - 8, bz + 6, 4.4, 4.4, 1.6, random, facades)
        footprints.push({ x: bx - 8, z: bz + 6, w: 4.4, d: 4.4, h: 1.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f0, facades.length] } })
      } else if (kind === 'depot') {
        depotProps(bx, bz, random, props, facades, obstacles)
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
        lowrise(17, 2, 2.6, 6.3, 2.2, random, facades)
        const f1 = facades.length
        // La torre di controllo della base: venti metri di cemento, buona come riparo e per orientarsi.
        facades.push(box([2.6, 6.2, 2.6], [-16, 3.1, -14], PLASTER[2]), box([3.4, 0.7, 3.4], [-16, 6.5, -14], PLASTER[4]))
        const f2 = facades.length
        props.push(...pylon(16, -16, 8), ...pylon(-18, 16, 8))
        obstacles.push(pylonObstacle(16, -16, 8), pylonObstacle(-18, 16, 8))
        footprints.push(
          { x: 17, z: 2, w: 2.6, d: 6.3, h: 2.2, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f0, f1] } },
          { x: -16, z: -14, w: 3.4, d: 3.4, h: 6.9, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [f1, f2] } }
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
          lowrise(cx, cz, 2, 4.4, 1.3, random, facades)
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
      carpet(bx, bz, isDrop ? 80 : 70, isDrop ? 11 : kind === 'depot' || kind === 'range' ? 8 : 0, footprints, random, props, cars, obstacles)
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

  // Il relitto del colosso: nella piazza più vicina alla piazzola di sgancio, così lo si vede subito.
  const squares = blocks.filter((block) => block.kind === 'plaza').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
  const square = squares[0]
  // Nella seconda piazza il cementificio abbandonato, nella terza due serbatoi del carburante.
  const industry: FieldLayout['industry'] = []
  if (squares[1]) industry.push({ model: 'cement-works', x: squares[1].x + 6, z: squares[1].z - 6, yaw: 0 })
  if (squares[2]) industry.push({ model: 'oil-tank', x: squares[2].x + 4, z: squares[2].z - 7, yaw: 0 }, { model: 'oil-tank', x: squares[2].x + 11, z: squares[2].z - 7, yaw: Math.PI })
  for (const site of industry) footprints.push({ x: site.x, z: site.z, ...INDUSTRY_FOOTPRINT[site.model], yaw: 0 })
  let monument: FieldLayout['monument']
  if (square) {
    // Nella metà della piazza lasciata libera dal casotto, che sta a (−8, +6) dal centro.
    monument = { x: square.x + 6, z: square.z - 6, yaw: random() * Math.PI * 2, scale: MONUMENT_SCALE }
    footprints.push({ x: monument.x, z: monument.z, ...MONUMENT_FOOTPRINT, yaw: monument.yaw })
  }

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
  const spawns: Array<[number, number]> = [
    [-150, 210],
    [210, 150],
    [150, -210],
    [-210, -150]
  ]

  return { blocks, footprints, depots, targets, nodes, spawns, monument, tanks, industry, obstacles }
}

/* -------------------------------------------------------------------------- */
/* Terreno visto dall'alto                                                    */
/* -------------------------------------------------------------------------- */

/** Lato del terreno che una ripetizione copre: un isolato con mezza strada per parte. */
export const GROUND_TILE = BLOCK_PITCH
let groundTexture: THREE.CanvasTexture | null = null

/**
 * Suolo a misura d'uomo: l'isolato lastricato al centro, con il marciapiede e il cortile
 * in terra battuta, e attorno metà dei viali, con le corsie, lo spartitraffico e le
 * strisce pedonali agli incroci. Sopra, crepe, rattoppi, macchie d'olio e cenere.
 */
export function getCityGround(): THREE.CanvasTexture {
  if (groundTexture) return groundTexture
  const size = 2048
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const random = seeded(313)
  if (ctx) {
    const unit = size / GROUND_TILE
    const street = (STREET_WIDTH / 2) * unit
    const block = size - street * 2

    // Asfalto dei viali, con la grana.
    ctx.fillStyle = '#4c4a46'
    ctx.fillRect(0, 0, size, size)
    for (let k = 0; k < 60000; k += 1) {
      ctx.fillStyle = random() < 0.5 ? `rgba(20,19,18,${0.1 + random() * 0.2})` : `rgba(150,146,136,${0.06 + random() * 0.12})`
      ctx.fillRect(random() * size, random() * size, 1 + random() * 1.6, 1 + random() * 1.6)
    }
    // Rattoppi rettangolari e tombini.
    for (let k = 0; k < 70; k += 1) {
      const along = random() * size
      const across = (random() - 0.5) * street * 1.8
      const vertical = random() < 0.5
      const w = unit * (0.6 + random() * 2.4)
      const h = unit * (0.5 + random() * 1.2)
      ctx.fillStyle = `rgba(${28 + random() * 16},${27 + random() * 14},${26 + random() * 12},${0.35 + random() * 0.3})`
      for (const shift of [0, size]) ctx.fillRect(vertical ? across + shift - w / 2 : along, vertical ? along : across + shift - h / 2, w, h)
      if (k % 5 === 0) {
        ctx.fillStyle = '#2b2a28'
        for (const shift of [0, size]) {
          ctx.beginPath()
          ctx.arc(vertical ? across + shift : along, vertical ? along : across + shift, unit * 0.11, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }

    // Segnaletica consumata: spartitraffico sull'asse, tre corsie per senso, strisce pedonali.
    const paint = (alpha: number) => `rgba(206,200,182,${alpha})`
    for (const vertical of [true, false]) {
      const line = (across: number, from: number, length: number, width: number, alpha: number) => {
        ctx.fillStyle = paint(alpha * (0.6 + random() * 0.4))
        for (const shift of [0, size]) {
          if (vertical) ctx.fillRect(across + shift - width / 2, from, width, length)
          else ctx.fillRect(from, across + shift - width / 2, length, width)
        }
      }
      // Fuori dagli incroci: il tratto lungo l'isolato.
      for (const side of [-1, 1]) {
        line(side * unit * 0.14, street, block, 2.5, 0.75)
        line(side * (street - unit * 0.5), street, block, 2, 0.55)
        for (const lane of [2.2, 4.3]) {
          for (let t = street + unit; t < size - street - unit; t += unit * 3) line(side * unit * lane, t, unit * 1.2, 2, 0.6)
        }
        // Strisce pedonali ai due capi, larghe quattro metri.
        for (const at of [street + unit * 0.4, size - street - unit * 1.6]) {
          for (let across = unit * 0.5; across < street - unit * 0.3; across += unit * 0.34) line(side * across, at, unit * 1.2, unit * 0.16, 0.6)
        }
      }
    }

    // Isolato: marciapiede a lastre, poi il cortile in terra battuta e ghiaia.
    ctx.fillStyle = '#8b877d'
    ctx.fillRect(street, street, block, block)
    const yard = unit * 2.4
    ctx.fillStyle = '#6f6a5d'
    ctx.fillRect(street + yard, street + yard, block - yard * 2, block - yard * 2)
    for (let k = 0; k < 50000; k += 1) {
      const x = street + random() * block
      const y = street + random() * block
      ctx.fillStyle = random() < 0.5 ? `rgba(40,37,32,${0.08 + random() * 0.16})` : `rgba(210,204,188,${0.06 + random() * 0.12})`
      ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 2)
    }
    // Giunti delle lastre del marciapiede, due metri l'una.
    ctx.fillStyle = 'rgba(40,38,34,0.3)'
    for (let t = street; t <= size - street; t += unit * 0.6) {
      for (const edge of [street, size - street - yard]) {
        ctx.fillRect(t, edge, 1, yard)
        ctx.fillRect(edge, t, yard, 1)
      }
    }
    for (const edge of [street + yard / 2, size - street - yard / 2]) {
      ctx.fillRect(street, edge, block, 1)
      ctx.fillRect(edge, street, 1, block)
    }
    // Cordolo chiaro verso la strada.
    ctx.fillStyle = 'rgba(190,186,174,0.8)'
    for (const edge of [street, size - street - 3]) {
      ctx.fillRect(street, edge, block, 3)
      ctx.fillRect(edge, street, 3, block)
    }
    // Vialetti e piazzali di cemento nel cortile.
    for (let k = 0; k < 14; k += 1) {
      const w = unit * (2 + random() * 7)
      const h = unit * (2 + random() * 7)
      const x = street + yard + random() * (block - yard * 2 - w)
      const y = street + yard + random() * (block - yard * 2 - h)
      ctx.fillStyle = `rgba(${132 + random() * 22},${128 + random() * 20},${118 + random() * 18},0.55)`
      ctx.fillRect(x, y, w, h)
      ctx.strokeStyle = 'rgba(40,38,34,0.25)'
      ctx.strokeRect(x + 0.5, y + 0.5, w, h)
    }

    // Crepe: spezzate sottili che attraversano asfalto e lastre.
    ctx.lineWidth = 1.2
    for (let k = 0; k < 150; k += 1) {
      let x = random() * size
      let y = random() * size
      let heading = random() * Math.PI * 2
      ctx.strokeStyle = `rgba(22,20,18,${0.3 + random() * 0.35})`
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let n = 0; n < 6 + random() * 10; n += 1) {
        heading += (random() - 0.5) * 1.3
        x += Math.cos(heading) * unit * (0.2 + random() * 0.5)
        y += Math.sin(heading) * unit * (0.2 + random() * 0.5)
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    // Macchie larghe di cenere, olio e polvere.
    for (let n = 0; n < 70; n += 1) {
      const x = random() * size
      const y = random() * size
      const r = 30 + random() * 170
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
      gradient.addColorStop(0, random() < 0.55 ? `rgba(30,27,24,${0.2 + random() * 0.25})` : `rgba(176,166,146,${0.12 + random() * 0.16})`)
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradient
      // Le macchie che escono da un lato rientrano dall'altro: la ripetizione non ha giunte.
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        ctx.setTransform(1, 0, 0, 1, dx, dy)
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
  }
  groundTexture = new THREE.CanvasTexture(canvas)
  groundTexture.wrapS = groundTexture.wrapT = THREE.RepeatWrapping
  groundTexture.colorSpace = THREE.SRGBColorSpace
  groundTexture.anisotropy = 16
  return groundTexture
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

type WindowKind = 'glass' | 'broken' | 'burnt' | 'boarded' | 'curtain'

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
