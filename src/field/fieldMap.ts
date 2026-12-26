import * as THREE from 'three'
import { seeded, type Random } from '@/components/3d/city/cityGeometry'
import { SILL, onWall, openingsOf, wallsOf, yawOf, type BuildingPlan, type Fitting, type WallPanel } from './buildingPlan'
import type { MapId } from './missions'
import { box, type Solid } from '@/components/3d/staticGeometry'

/* ============================================================================
 * Mappa del campo di prova
 * Un quartiere di città di un chilometro e mezzo di lato (480 unità da 3,3 m), a isolati
 * divisi da viali larghi, ridotto a macerie e trasformato in campo d'addestramento. Un piano
 * di palazzo è alto un'unità: un mech standard arriva al quinto o al sesto, un Titan al nono. Tutto è descritto attorno al centro della mappa, che
 * coincide con la piazzola di sgancio: la mappa si monta lì dove sta la baia
 * del mecha in collaudo.
 *
 * Il generatore restituisce, per ogni isolato, due liste di solidi (facciate
 * da texturizzare e allestimento: scatole che a schermo diventano i modelli di
 * `arredi.glb`, uno per scatola), le impronte degli edifici per i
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

/** Un modello di `arredi.glb` al posto di una scatola: `size` e `position` sono l'ingombro, con il centro a mezz'altezza. */
const model = (name: string, size: [number, number, number], position: [number, number, number], color = '#ffffff', rotation?: [number, number, number]): Solid => ({ ...box(size, position, color, rotation), model: name })

/** Una delle `count` varianti di un modello, scelta dal posto: il caso della pianta non cambia. */
const variantAt = (name: string, count: number, x: number, z: number): string => `${name}-${1 + Math.floor((Math.abs(Math.sin(x * 41.3 + z * 17.9) * 9973.13) % 1) * count)}`

/** Sotto questo lato le macerie sono schegge, sopra lastre con i ferri: le prime sono migliaia. */
const SLAB_SIZE = 1

/** Un pezzo di muro o di solaio a terra; `size` è il suo lato più lungo. */
function rubble(size: [number, number, number], x: number, z: number, color: string, rotation: [number, number, number]): Solid {
  return model(size[0] < SLAB_SIZE ? variantAt('scheggia', 3, x, z) : variantAt('maceria', 6, x, z), size, [x, size[0] * 0.15, z], color, rotation)
}

/** Cratere: labbro di terra smossa attorno al fondo scuro. */
const crater = (x: number, z: number, radius: number): Solid => model('cratere', [radius * 2, Math.min(0.17, radius * 0.1), radius * 2], [x, Math.min(0.17, radius * 0.1) / 2, z])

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
  const put = (name: string, p: WallPanel, along: number, y: number, out: number, size: [number, number, number], color?: string): void => {
    const off = p.side * (out + size[2] / 2)
    props.push(model(name, size, p.alongX ? [p.x + along, y, p.z + off] : [p.x + off, y, p.z + along], color, [0, yawOf(p.alongX, p.side), 0]))
  }
  const door = Math.floor(random() * panels.length)
  panels.forEach((p, index) => {
    if (!far) put('zoccolo', p, 0, 0.14, 0, [p.width, 0.28, 0.05], trim)
    // Il cornicione resta solo dove il muro è intero.
    if (p.h > full - 0.05) put('cornicione', p, 0, p.h - 0.06, -0.05, [p.width + 0.02, 0.16, 0.2], trim)
    // Le finestre della texture stanno a passo di un'unità nel mondo: balconi e motori si mettono in asse.
    const centre = p.alongX ? p.x : p.z
    const bay = Math.floor(centre + (random() < 0.5 ? -1 : 0)) + 0.5 - centre
    if (index === door) {
      entrance = { alongX: p.alongX, side: p.side, along: centre + bay }
      fit(p, 'portone', bay, 0)
      put('porta', p, bay, 0.42, 0.01, [0.72, 0.84, 0.04])
      put('pensilina', p, bay, 0.92, 0, [1.3, 0.07, 0.55], awning)
      put('gradino', p, bay, 0.05, 0, [1.1, 0.1, 0.4], trim)
    } else if (!far && random() < 0.2) {
      for (let y = 1.08; y < p.h - 0.7; y += 1) {
        if (random() < 0.2) continue
        put('soletta', p, bay, y, 0, [1.02, 0.06, 0.42], trim)
        const bars = random() < 0.5
        put(bars ? 'ringhiera' : 'parapetto', p, bay, y + 0.18, 0.39, [1.02, 0.3, 0.03], awning)
        fit(p, bars ? 'balcone' : 'balcone-pannelli', bay, Math.floor(y) + SILL)
      }
    } else if (!far && random() < 0.4) {
      const y = 1.2 + Math.floor(random() * Math.max(1, p.h - 1.6))
      if (y < p.h - 0.3) {
        put('clima', p, bay + 0.5, y, 0, [0.3, 0.22, 0.16])
        fit(p, 'condizionatore', bay + 0.5, y)
      }
    }
    if (!far && index % 3 === 0) {
      put('tubo', p, p.width / 2 - 0.12, p.h / 2, 0, [0.06, p.h - 0.1, 0.06])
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
  props.push(model('torrino-tetto', [1.5, 0.88, 1.2], [sx, roof.y + 0.44, sz], tone))
  for (let k = 0; k < 2; k += 1) {
    const [vx, vz] = at(random() * 0.7 - 0.35, 0.3 * (k === 0 ? 1 : -1))
    props.push(model('sfiato-tetto', [0.6, 0.35, 0.45], [vx, roof.y + 0.17, vz], '#7d7f7d'))
    top('sfiato', vx, vz, k * Math.PI)
  }
  if (random() < 0.5) {
    const [cx, cz] = at(0.32, random() * 0.4 - 0.2)
    top('cisterna', cx, cz)
    props.push(model('cisterna-tetto', [0.84, 0.82, 0.84], [cx, roof.y + 0.41, cz]))
  }
  if (random() < 0.5) props.push(model('antenna-tetto', [0.09, 1.45, 0.09], [sx, roof.y + 1.57, sz]))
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
      rubble(
        [size, size * (0.3 + random() * 0.4), size * (0.6 + random() * 0.7)],
        x + collapse * (w / 2 + random() * 3),
        z + (random() - 0.5) * d,
        random() < 0.3 ? BURNT : pick(random, CONCRETE),
        [random() * 0.5, random() * Math.PI, random() * 0.5]
      )
    )
    const stop = boxObstacle(props[props.length - 1], 'rubble', false, RUBBLE_MIN_TOP)
    if (stop) obstacles.push(stop)
  }
  return { x, z, w: w + 0.4, d: d + 0.4, h: full, yaw: 0, plan }
}

/* -------------------------------------------------------------------------- */
/* Arredo di strada e di campo                                                */
/* -------------------------------------------------------------------------- */

/** Marciapiedi attorno all'isolato: cordoli bassi che il mecha scavalca. */
function kerbs(x: number, z: number, props: Solid[]): void {
  const half = BLOCK_SIZE / 2
  for (const side of [-1, 1]) {
    props.push(model('cordolo', [BLOCK_SIZE, 0.06, 0.3], [x, 0.03, z + side * half], KERB))
    props.push(model('cordolo', [BLOCK_SIZE, 0.06, 0.3], [x + side * half, 0.03, z], KERB, [0, Math.PI / 2, 0]))
  }
}

/** Traliccio della linea elettrica, alto una ventina di metri: poco più di un mech. */
function pylon(x: number, z: number, height = 6): Solid {
  const side = height * 0.2 + 0.1
  return model('traliccio', [side, height, side], [x, height / 2, z])
}

/** Da questa altezza una baracca ha due piani. */
const TWO_FLOORS = 1.6

/** Capannoni e rimesse addossati che riempiono un'impronta, a un piano o due: ciò che un mech abbatte con un calcio. */
function lowrise(x: number, z: number, w: number, d: number, h: number, random: Random, props: Solid[], huts: Hut[], index?: number): void {
  const columns = Math.max(1, Math.round(w / 2.2))
  const rows = Math.max(1, Math.round(d / 2.2))
  const tone = pick(random, PLASTER)
  for (let i = 0; i < columns; i += 1) {
    for (let k = 0; k < rows; k += 1) {
      const height = h * (0.55 + random() * 0.45)
      const [sw, sd] = [(w / columns) * 0.86, (d / rows) * 0.86]
      const [sx, sz] = [x + ((i + 0.5) / columns - 0.5) * w, z + ((k + 0.5) / rows - 0.5) * d]
      // La saracinesca guarda sul lato lungo.
      const front = k === 0 ? -1 : 1
      props.push(model(height > TWO_FLOORS ? 'baracca-alta' : 'baracca-bassa', [sw, height, sd], [sx, height / 2, sz], random() < 0.7 ? tone : pick(random, PLASTER), [0, front > 0 ? 0 : Math.PI, 0]))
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
      const kind = van ? CAR_KINDS + Math.floor(spread01 * (CAR_MODELS.length - CAR_KINDS)) : Math.floor(spread01 * CAR_KINDS)
      cars.push({ x, z, yaw, model: kind, burnt: paint === BURNT })
    } else if (roll < 0.8) {
      const size = 0.3 + random() * random() * 1.3
      props.push(rubble([size, size * (0.3 + random() * 0.4), size * (0.6 + random() * 0.7)], x, z, random() < 0.25 ? BURNT : pick(random, CONCRETE), [random() * 0.5, random() * Math.PI, random() * 0.5]))
      const stop = boxObstacle(props[props.length - 1], 'rubble', false, RUBBLE_MIN_TOP)
      if (stop) obstacles.push(stop)
    } else {
      // Chiosco, garage o baracca: un piano scarso.
      const height = 0.75 + random() * 0.35
      props.push(model(variantAt('chiosco', 3, x, z), [1.2 + random() * 1.6, height, 1.2 + random() * 1.6], [x, height / 2, z], random() < 0.15 ? '#8a5d48' : pick(random, PLASTER), [0, random() < 0.5 ? 0 : Math.PI / 2, 0]))
      const kiosk = boxObstacle(props[props.length - 1], 'kiosk', true, 0)
      if (kiosk) {
        obstacles.push(kiosk)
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
function depotProps(x: number, z: number, random: Random, props: Solid[], obstacles: Obstacle[], huts: Hut[]): void {
  lowrise(x - 8, z - 6, 6.3, 2.6, 1.5, random, props, huts)
  lowrise(x - 8, z + 6, 6.3, 2.6, 1.5, random, props, huts)
  for (let k = 0; k < 8; k += 1) {
    props.push(model('casse', [1.1, 0.6, 0.7], [x + 4 + (k % 4) * 1.2, 0.3 + Math.floor(k / 4) * 0.62, z - 8], OLIVE))
    const crate = boxObstacle(props[props.length - 1], 'crate', true, 0)
    if (crate) obstacles.push(crate)
  }
  props.push(model('cisterna', [3.2, 1.1, 3.2], [x + 7, 0.55, z + 7], '#565f4c'))
  obstacles.push({ kind: 'cistern', x: x + 7, z: z + 7, w: 3.2, d: 3.2, h: 1.1, yaw: 0, round: true, mech: true })
  props.push(model('antenna-torre', [0.3, 9, 0.3], [x + 10, 4.5, z - 10]))
  // Il palo dell'antenna: sottile, ma si vede e non si attraversa.
  obstacles.push({ kind: 'mast', x: x + 10, z: z - 10, w: 0.3, d: 0.3, h: 9, yaw: 0, mech: true })
  // Piazzola di rifornimento: quadrato giallo e croce bianca.
  props.push(model('piazzola-deposito', [10, 0.012, 10], [x, 0.012, z]))
}

/** Bersaglio: piastra d'acciaio quadrata di quattro metri e mezzo su un cavalletto, all'altezza del petto di un mech. */
export const targetSolids = (): Solid[] => [model('bersaglio', [1.6, 3.1, 1.2], [0, 1.55, 0])]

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

/** Silo d'acciaio: basamento, corpo con la scala e cupola, tre pezzi che crollano ognuno per sé. */
function silo(x: number, z: number, radius: number, height: number, props: Solid[]): void {
  const wide = (extra: number): number => (radius + extra) * 2
  props.push(
    model('silo-base', [wide(0.4), 0.5, wide(0.4)], [x, 0.25, z], KERB),
    model('silo', [wide(0), height, wide(0)], [x, 0.5 + height / 2, z], '#8d8f8c'),
    model('silo-cupola', [wide(0.2), 1, wide(0.2)], [x, 1 + height, z], '#7c7f7d')
  )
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
      const c0 = props.length
      lowrise(x, z, 6.3, 2.6, h, random, props, huts, footprints.length)
      footprints.push({ x, z, w: 6.3, d: 2.6, h, yaw: 0, kind: 'prop', parts: { block, props: [c0, props.length] } })
    }
  }
  for (let k = 0; k < 2; k += 1) props.push(crater(bx + (random() - 0.5) * 30, bz, 1.2 + random() * 2))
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

/**
 * Riempie ciò che la pianta lascia vuoto: rimesse, container impilati, alberi spogli, postazioni di
 * sacchi e cavalli di Frisia negli isolati; lampioni, pali con i cavi e barriere lungo i marciapiedi.
 * Ogni isolato ha il suo caso, così i palazzi, i depositi e i bersagli restano dove sono sempre stati.
 */
function furnish(map: MapId, blocks: BlockGeometry[], footprints: Footprint[], obstacles: Obstacle[], huts: Hut[], targets: TargetSpot[], spawns: Array<[number, number]>): void {
  blocks.forEach((block, index) => {
    const { x: bx, z: bz, kind, props } = block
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
    const amount = FURNITURE[kind]
    const industrial = map === 'industrial' ? 2 : 1

    for (let k = 0; k < amount.sheds; k += 1) {
      const [w, d] = random() < 0.5 ? [4.4, 2.2] : [2.2, 4.4]
      const at = spot(w / 2 + 0.8, d / 2 + 0.8)
      if (!at) continue
      const h = 1.2 + random() * 1.4
      const p0 = props.length
      lowrise(at[0], at[1], w, d, h, random, props, huts, footprints.length)
      footprints.push({ x: at[0], z: at[1], w, d, h, yaw: 0, kind: 'prop', parts: { block: index, props: [p0, props.length] } })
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
        for (let level = 0; level < levels; level += 1) props.push(model(long ? 'container-lungo' : 'container-corto', [long ? 3.7 : 1.85, 0.79, 0.79], [x, (level + 0.5) * 0.79, z], pick(random, RUST), [0, along ? 0 : Math.PI / 2, 0]))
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
        props.push(model('sacchi', [2.2, 0.36, 0.26], [px, 0.18, pz], '#ffffff', [0, (alongX ? 0 : Math.PI / 2) + (way > 0 ? 0 : Math.PI), 0]))
      }
    }
    for (let k = 0; k < amount.hedgehogs; k += 1) {
      // Cavalli di Frisia in fila: tre travi saldate a croce, un metro e mezzo l'uno.
      const at = spot(2.6, 0.5)
      if (!at) continue
      for (let n = -2; n <= 2; n += 1) {
        const x = at[0] + n * 1.05
        const yaw = random() * Math.PI
        props.push(model('riccio', [0.44, 0.42, 0.44], [x, 0.21, at[1]], '#ffffff', [0, yaw, 0]))
        obstacles.push({ kind: 'rubble', x, z: at[1], w: 0.44, d: 0.44, h: 0.42, yaw, mech: false })
      }
    }
    for (let k = 0; k < amount.trees; k += 1) {
      const at = spot(0.45, 0.45)
      if (!at) continue
      const height = 1.5 + random() * 1.7
      // Il tronco segue l'altezza, come nel modello: 55 centimetri ogni sette metri.
      const trunk = height * 0.0786
      const yaw = random() * Math.PI * 2
      props.push(model(variantAt('albero', 4, ...at), [trunk, height, trunk], [at[0], height / 2, at[1]], '#ffffff', [0, yaw, 0]))
      obstacles.push({ kind: 'mast', x: at[0], z: at[1], w: trunk, d: trunk, h: height, yaw, mech: false })
    }

    // Marciapiedi: lampioni a sud e a est, pali della luce con i cavi a ovest, barriere qua e là.
    const kerb = BLOCK_SIZE / 2 + 1
    for (let k = -1; k <= 1; k += 1) {
      for (const south of [true, false]) {
        const [x, z] = south ? [bx + k * 15 + 4, bz + kerb] : [bx + kerb, bz + k * 15 + 4]
        const broken = random()
        if (broken < 0.2 || !free(x, z, 0.2, 0.2)) continue
        // Quelli colpiti sono piegati a mezza altezza.
        props.push(model(broken < 0.45 ? variantAt('lampione-piegato', 2, x, z) : 'lampione', [0.16, 2.65, 0.16], [x, 1.325, z], '#ffffff', [0, south ? 0 : Math.PI / 2, 0]))
        obstacles.push({ kind: 'mast', x, z, w: 0.16, d: 0.16, h: 2.65, yaw: 0, mech: false })
      }
    }
    let last: number | null = null
    for (let k = 0; k < 4; k += 1) {
      const x = bx - kerb
      const z = bz - 21 + k * 14
      if (random() < 0.12 || !free(x, z, 0.2, 0.2)) {
        last = null
        continue
      }
      props.push(model(variantAt('palo', 2, x, z), [0.18, 2.9, 0.18], [x, 1.45, z]))
      obstacles.push({ kind: 'mast', x, z, w: 0.18, d: 0.18, h: 2.9, yaw: 0, mech: false })
      // I tre cavi fino al palo di prima, dagli isolatori: fanno la pancia a metà campata.
      if (last !== null) props.push(model('cavi', [0.96, 0.4, z - last], [x + 0.03, 2.62, (last + z) / 2]))
      last = z
    }
    for (let k = 0; k < 3; k += 1) {
      const south = random() < 0.5
      const start = (random() - 0.5) * 30
      for (let n = 0; n < 4; n += 1) {
        const l = start + n * 1.02
        const [x, z] = south ? [bx + l, bz + kerb + 0.7] : [bx + kerb + 0.7, bz + l]
        if (!free(x, z, south ? 0.5 : 0.12, south ? 0.12 : 0.5)) continue
        const turn = (random() - 0.5) * 0.2
        const barrier = model('jersey', [0.95, 0.3, 0.22], [x, 0.15, z], '#a19d92', [0, turn + (south ? 0 : Math.PI / 2), 0])
        props.push(barrier)
        // La ferma il pilota a piedi, ma un mech la calpesta.
        const stop = boxObstacle(barrier, 'rubble', false, RUBBLE_MIN_TOP)
        if (stop) obstacles.push(stop)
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
      kerbs(bx, bz, props)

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
        for (let k = 0; k < 3; k += 1) props.push(crater(bx + (random() - 0.5) * 14, bz + (random() - 0.5) * 14, 1.2 + random() * 2))
      } else if (kind === 'plaza') {
        for (let k = 0; k < 5; k += 1) props.push(crater(bx + (random() - 0.5) * 36, bz + (random() - 0.5) * 36, 1.5 + random() * 3))
        const p0 = props.length
        lowrise(bx - 8, bz + 6, 4.4, 4.4, 1.6, random, props, huts, footprints.length)
        footprints.push({ x: bx - 8, z: bz + 6, w: 4.4, d: 4.4, h: 1.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [p0, props.length] } })
      } else if (kind === 'depot') {
        depotProps(bx, bz, random, props, obstacles, huts)
        depots.push({ id: depots.length, x: bx, z: bz })
        footprints.push({ x: bx - 8, z: bz - 6, w: 6.3, d: 2.6, h: 1.5, yaw: 0 }, { x: bx - 8, z: bz + 6, w: 6.3, d: 2.6, h: 1.5, yaw: 0 })
        // Un carro armato a cuscino d'aria parcheggiato dietro il serbatoio, con il muso verso la strada.
        const tank = { x: bx + 14, z: bz - 2, yaw: (depots.length % 2) * Math.PI }
        tanks.push(tank)
        footprints.push({ x: tank.x, z: tank.z, ...TANK_FOOTPRINT, yaw: 0 })
      } else if (kind === 'range') {
        // Poligono: un'area sgomberata, con i tralicci ai lati e bersagli a più distanze.
        props.push(pylon(bx - 20, bz, 8), pylon(bx + 20, bz, 8))
        obstacles.push(pylonObstacle(bx - 20, bz, 8), pylonObstacle(bx + 20, bz, 8))
        targets.push({ id: targets.length, x: bx - 10, z: bz + 4 }, { id: targets.length + 1, x: bx + 12, z: bz - 6 })
        targets.push({ id: targets.length, x: bx, z: bz + 8, rail: { axis: 'x', amplitude: 14, speed: 0.35 } })
      } else {
        // Piazzola di sgancio: base avanzata con la torre di controllo e i suoi alloggi.
        const p0 = props.length
        lowrise(17, 2, 2.6, 6.3, 2.2, random, props, huts, footprints.length)
        const p1 = props.length
        // La torre di controllo della base: venti metri di cemento, buona come riparo e per orientarsi.
        facades.push(box([2.6, 6.2, 2.6], [-16, 3.1, -14], PLASTER[2]))
        props.push(model('torre-cima', [3.4, 0.7, 3.4], [-16, 6.55, -14], PLASTER[4]))
        const p2 = props.length
        props.push(pylon(16, -16, 8), pylon(-18, 16, 8))
        obstacles.push(pylonObstacle(16, -16, 8), pylonObstacle(-18, 16, 8))
        footprints.push(
          { x: 17, z: 2, w: 2.6, d: 6.3, h: 2.2, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [p0, p1] } },
          { x: -16, z: -14, w: 3.4, d: 3.4, h: 6.9, yaw: 0, kind: 'prop', parts: { block: blocks.length, facades: [facades.length - 1, facades.length], props: [p1, p2] }, plan: towerPlan(-16, -14, 2.6, 6.2) }
        )
        props.push(model('piazzola-sgancio', [18.48, 0.012, 18.48], [0, 0.012, 0]))
      }

      // Sui viali: un isolato rimasto in mezzo, i tralicci, le voragini.
      if (!isDrop) {
        if (random() < 0.5) {
          const side = random() < 0.5 ? -1 : 1
          const cx = bx + side * (BLOCK_PITCH / 2)
          const cz = bz + (random() - 0.5) * 30
          const p0 = props.length
          lowrise(cx, cz, 2, 4.4, 1.3, random, props, huts, footprints.length)
          footprints.push({ x: cx, z: cz, w: 2.0, d: 4.4, h: 1.3, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [p0, props.length] } })
        }
        if (random() < 0.6) {
          const px = bx - BLOCK_SIZE / 2 - 1.2
          const pz = bz + (random() - 0.5) * 40
          props.push(pylon(px, pz))
          obstacles.push(pylonObstacle(px, pz, 6))
        }
        if (random() < 0.4) props.push(crater(bx + BLOCK_PITCH / 2, bz + (random() - 0.5) * 30, 1 + random() * 2.5))
        if (random() < 0.25) props.push(model('rattoppo', [STREET_WIDTH - 2, 0.012, 6 + random() * 8], [bx + BLOCK_PITCH / 2, 0.009, bz + (random() - 0.5) * 20], ASPHALT_PATCH))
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

/** Unità per ripetizione della texture: otto finestre per quattro piani, un piano per unità. */
export const FACADE_TILE: [number, number] = [8, 4]
/** Da lontano finestre e muri si mescolano in un grigio scuro: si schiarisce, come farebbe la luce riflessa dei vetri. */
export const FACADE_LIGHT = new THREE.Color(1.45, 1.47, 1.52)
/** Punto della texture con solo muro liscio: lo usano tetti, solai e spallette. */
export const PLAIN_UV: [number, number] = [0.015, 0.985]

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

export type WindowKind = 'glass' | 'broken' | 'burnt' | 'boarded' | 'curtain'

/** Le finestre della texture, piano per piano dal basso; `+`: con il balcone. La legge anche `tools/modelli/blender/facciate.py`: cambiata qui, la texture va rifatta. */
const FACADE_ROWS = [
  'broken curtain+ boarded boarded glass curtain broken boarded',
  'glass burnt glass+ burnt curtain+ glass boarded glass+',
  'boarded boarded glass burnt broken glass+ curtain broken',
  'curtain burnt glass curtain glass+ boarded glass broken+'
]

/** Che finestra ha la texture nella colonna `cell` del piano `row`: da vicino l'infisso è quello. */
export function facadeCell(row: number, cell: number): { kind: WindowKind; balcony: boolean } {
  const wrap = (n: number, size: number) => ((Math.floor(n) % size) + size) % size
  const name = FACADE_ROWS[wrap(row, FACADE_TILE[1])].split(' ')[wrap(cell, FACADE_TILE[0])]
  return { kind: name.replace('+', '') as WindowKind, balcony: name.endsWith('+') }
}
