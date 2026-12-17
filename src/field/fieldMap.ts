import * as THREE from 'three'
import { barrier, carHulk, concertina, container, crater, floodMast, sandbags, seeded, tyres, watchTower, type Random } from '@/components/3d/city/cityGeometry'
import type { MapId } from './missions'
import { box, cylinder, floorPatch, rod, type Solid } from '@/components/3d/staticGeometry'

/* ============================================================================
 * Mappa del campo di prova
 * Un quartiere di 480 × 480 m a isolati, ridotto a macerie e trasformato in
 * campo d'addestramento. Tutto è descritto attorno al centro della mappa, che
 * coincide con la piazzola di sgancio: la mappa si monta lì dove sta la baia
 * del mecha in collaudo.
 *
 * Il generatore restituisce, per ogni isolato, due liste di solidi (facciate
 * da texturizzare e allestimento a colori), le impronte degli edifici per i
 * collider, la rete delle strade per i nemici, i depositi e i bersagli.
 * ========================================================================== */

export const MAP_HALF = 240
/** Passo della griglia degli isolati: 46 m di isolato e 14 di strada. */
export const BLOCK_PITCH = 60
export const STREET_WIDTH = 14
const BLOCK_SIZE = BLOCK_PITCH - STREET_WIDTH
/** Centri degli isolati lungo un asse: 0, ±60, ±120, ±180. */
export const BLOCK_CENTRES = [-180, -120, -60, 0, 60, 120, 180]
/** Assi delle strade: ±30, ±90, ±150, ±210. */
export const STREET_LINES = [-210, -150, -90, -30, 30, 90, 150, 210]
export const FLOOR_HEIGHT = 3.2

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

export interface BlockGeometry {
  x: number
  z: number
  kind: BlockKind
  facades: Solid[]
  props: Solid[]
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
}

function pick<T>(random: Random, list: T[]): T {
  return list[Math.floor(random() * list.length)] ?? list[0]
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
function shell(x: number, z: number, w: number, d: number, floors: number, damage: number, random: Random, facades: Solid[], props: Solid[]): Footprint {
  const tone = pick(random, PLASTER)
  const full = floors * FLOOR_HEIGHT
  const collapse = random() < 0.5 ? -1 : 1
  const heightAt = (t: number): number => {
    const toward = collapse === 1 ? t : 1 - t
    const lost = Math.floor(damage * toward * floors * (0.6 + random() * 0.6))
    return Math.max(1, floors - lost) * FLOOR_HEIGHT - (random() < 0.35 ? random() * 1.6 : 0)
  }
  let lowest = full
  // Muri lungo X (fronte e retro) e lungo Z (fianchi), a pannelli di circa 4 m.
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
  facades.push(box([w * 0.45, 0.28, d * 0.8], [x + collapse * w * 0.3, lowest - 1.6, z], tone, [0, 0, collapse * 0.45]))
  // Macerie dal lato del crollo, fuori dall'edificio: lì le si vede dalla strada.
  for (let k = 0; k < 6 + damage * 8; k += 1) {
    const size = 0.6 + random() * 1.8
    props.push(
      box(
        [size, size * (0.3 + random() * 0.4), size * (0.6 + random() * 0.7)],
        [x + collapse * (w / 2 + random() * 3), size * 0.15, z + (random() - 0.5) * d],
        random() < 0.3 ? BURNT : pick(random, CONCRETE),
        [random() * 0.5, random() * Math.PI, random() * 0.5]
      )
    )
  }
  return { x, z, w: w + 0.4, d: d + 0.4, h: full, yaw: 0 }
}

/* -------------------------------------------------------------------------- */
/* Arredo di strada e di campo                                                */
/* -------------------------------------------------------------------------- */

/** Marciapiedi attorno all'isolato: cordoli bassi che il mecha scavalca. */
function kerbs(x: number, z: number, facades: Solid[]): void {
  const half = BLOCK_SIZE / 2
  facades.push(box([BLOCK_SIZE, 0.16, 0.4], [x, 0.08, z - half], KERB))
  facades.push(box([BLOCK_SIZE, 0.16, 0.4], [x, 0.08, z + half], KERB))
  facades.push(box([0.4, 0.16, BLOCK_SIZE], [x - half, 0.08, z], KERB))
  facades.push(box([0.4, 0.16, BLOCK_SIZE], [x + half, 0.08, z], KERB))
}

/** Lampione piegato dall'onda d'urto. */
function streetLamp(x: number, z: number, random: Random): Solid[] {
  const lean = (random() - 0.5) * 0.5
  const top: [number, number, number] = [x + Math.sin(lean) * 6, Math.cos(lean) * 6, z]
  return [rod([x, 0, z], top, 0.09, STEEL, 6), box([1.2, 0.12, 0.3], [top[0] + 0.5, top[1], top[2]], STEEL)]
}

/** Deposito di munizioni: container, casse, serbatoio flessibile, pennone e piazzola segnata. */
function depotProps(x: number, z: number, random: Random, props: Solid[], facades: Solid[]): void {
  props.push(...container(x - 8, z - 6, 0, 0, random))
  props.push(...container(x - 8, z + 6, 0.05, 0, random))
  for (let k = 0; k < 8; k += 1) {
    props.push(box([1.1, 0.6, 0.7], [x + 4 + (k % 4) * 1.2, 0.3 + Math.floor(k / 4) * 0.62, z - 8], OLIVE))
  }
  props.push(cylinder(1.6, 1.1, [x + 7, 0.55, z + 7], '#2e3329', 16))
  props.push(rod([x + 10, 0, z - 10], [x + 10, 9, z - 10], 0.06, STEEL, 6))
  props.push(box([1.6, 1.0, 0.04], [x + 10.8, 8.4, z - 10], '#8a2a22'))
  props.push(...sandbags(x, z + 13, 12, 2, 0, random))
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

/** Bersaglio piccolo: piastra d'acciaio quadrata da 1,4 m su un cavalletto. */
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
 * o un piazzale di container. Più aperto di un isolato di palazzi: si combatte da lontano.
 */
function industrialBlock(bx: number, bz: number, block: number, random: Random, facades: Solid[], props: Solid[], footprints: Footprint[]): void {
  const side = random() < 0.5 ? -1 : 1
  const w = 24 + random() * 14
  const d = 13 + random() * 4
  const f0 = facades.length
  const p0 = props.length
  const shed = shell(bx + (random() - 0.5) * 6, bz + side * 12, w, d, 2 + Math.floor(random() * 2), 0.15 + random() * 0.5, random, facades, props)
  footprints.push({ ...shed, kind: 'building', parts: { block, facades: [f0, facades.length], props: [p0, props.length] } })

  if (random() < 0.5) {
    for (let k = -1; k <= 1; k += 1) {
      if (random() < 0.25) continue
      const radius = 3 + random() * 1.2
      const height = 9 + random() * 6
      const x = bx + k * 12
      const z = bz - side * 12
      const s0 = props.length
      silo(x, z, radius, height, props)
      footprints.push({ x, z, w: radius * 1.8, d: radius * 1.8, h: height + 1, yaw: 0, kind: 'building', parts: { block, props: [s0, props.length] } })
    }
  } else {
    for (let k = 0; k < 5; k += 1) {
      const x = bx - 16 + k * 8
      const z = bz - side * (8 + random() * 9)
      const levels = random() < 0.4 ? 2 : 1
      const c0 = props.length
      for (let level = 0; level < levels; level += 1) props.push(...container(x, z, 0, level * 2.6, random))
      footprints.push({ x, z, w: 6.3, d: 2.6, h: 2.6 * levels, yaw: 0, kind: 'prop', parts: { block, props: [c0, props.length] } })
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

  for (const bx of BLOCK_CENTRES) {
    for (const bz of BLOCK_CENTRES) {
      const facades: Solid[] = []
      const props: Solid[] = []
      const isDrop = bx === 0 && bz === 0
      const isDepot = DEPOT_BLOCKS.some(([x, z]) => x === bx && z === bz)
      const isRange = RANGE_BLOCKS.some(([x, z]) => x === bx && z === bz)
      const kind: BlockKind = isDrop ? 'drop' : isDepot ? 'depot' : isRange ? 'range' : random() < spec.plaza ? 'plaza' : 'ruins'
      kerbs(bx, bz, facades)

      if (kind === 'ruins' && map === 'industrial') {
        industrialBlock(bx, bz, blocks.length, random, facades, props, footprints)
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
          const print = shell(x, z, w, d, floors, 0.3 + random() * 0.7, random, facades, props)
          footprints.push({ ...print, kind: 'building', parts: { block: blocks.length, facades: [f0, facades.length], props: [p0, props.length] } })
        }
        for (let k = 0; k < 3; k += 1) props.push(...crater(bx + (random() - 0.5) * 14, bz + (random() - 0.5) * 14, 1.2 + random() * 2))
      } else if (kind === 'plaza') {
        for (let k = 0; k < 5; k += 1) props.push(...crater(bx + (random() - 0.5) * 36, bz + (random() - 0.5) * 36, 1.5 + random() * 3))
        const p0 = props.length
        props.push(...carHulk(bx - 8, bz + 6, random() * Math.PI, random))
        footprints.push({ x: bx - 8, z: bz + 6, w: 4.4, d: 4.4, h: 1.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [p0, props.length] } })
        props.push(...tyres(bx + 10, bz - 9, 5))
      } else if (kind === 'depot') {
        depotProps(bx, bz, random, props, facades)
        depots.push({ id: depots.length, x: bx, z: bz })
        footprints.push({ x: bx - 8, z: bz - 6, w: 6.3, d: 2.6, h: 2.6, yaw: 0 }, { x: bx - 8, z: bz + 6, w: 6.3, d: 2.6, h: 2.6, yaw: 0 })
      } else if (kind === 'range') {
        // Poligono: muretti di sacchi, barriere e bersagli a più distanze.
        props.push(...sandbags(bx, bz - 18, 10, 3, 0, random))
        for (let k = -2; k <= 2; k += 1) props.push(...barrier(bx + k * 6, bz + 16, (random() - 0.5) * 0.1))
        props.push(...floodMast(bx - 20, bz, Math.PI / 2))
        targets.push({ id: targets.length, x: bx - 10, z: bz + 4 }, { id: targets.length + 1, x: bx + 12, z: bz - 6 })
        targets.push({ id: targets.length, x: bx, z: bz + 8, rail: { axis: 'x', amplitude: 14, speed: 0.35 } })
      } else {
        // Piazzola di sgancio: base avanzata con torre, fari, sacchi e filo spinato.
        const tower0 = props.length
        props.push(...watchTower(-16, -14))
        const tower1 = props.length
        props.push(...floodMast(16, -16, -Math.PI / 2))
        props.push(...floodMast(-18, 16, Math.PI / 2))
        props.push(...sandbags(14, 12, 8, 3, Math.PI / 4, random))
        props.push(...concertina([-20, 21], [20, 21]))
        const box0 = props.length
        props.push(...container(17, 2, Math.PI / 2, 0, random))
        footprints.push(
          { x: 17, z: 2, w: 2.6, d: 6.3, h: 2.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [box0, props.length] } },
          { x: -16, z: -14, w: 3.4, d: 3.4, h: 9, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [tower0, tower1] } }
        )
        for (let k = 0; k < 24; k += 1) {
          const angle = (k / 24) * Math.PI * 2
          facades.push(box([0.8, 0.012, 0.3], [Math.cos(angle) * 9, 0.012, Math.sin(angle) * 9], k % 2 === 0 ? PAINT_YELLOW : '#1b1b1a', [0, -angle + Math.PI / 2, 0]))
        }
      }

      // Arredo di strada sul bordo dell'isolato: auto bruciate, lampioni, barricate.
      if (!isDrop) {
        if (random() < 0.5) {
          const side = random() < 0.5 ? -1 : 1
          const cx = bx + side * (BLOCK_PITCH / 2)
          const cz = bz + (random() - 0.5) * 30
          const p0 = props.length
          props.push(...carHulk(cx, cz, Math.PI / 2 + (random() - 0.5) * 0.6, random))
          footprints.push({ x: cx, z: cz, w: 2.0, d: 4.4, h: 1.6, yaw: 0, kind: 'prop', parts: { block: blocks.length, props: [p0, props.length] } })
        }
        if (random() < 0.6) props.push(...streetLamp(bx - BLOCK_SIZE / 2 - 1.2, bz + (random() - 0.5) * 40, random))
        if (random() < 0.3) props.push(...barrier(bx + (random() - 0.5) * 30, bz + BLOCK_PITCH / 2, (random() - 0.5) * 0.4))
        if (random() < 0.4) props.push(...crater(bx + BLOCK_PITCH / 2, bz + (random() - 0.5) * 30, 1 + random() * 2.5))
        if (random() < 0.25) props.push(floorPatch([STREET_WIDTH - 2, 6 + random() * 8], [bx + BLOCK_PITCH / 2, 0.011, bz + (random() - 0.5) * 20], ASPHALT_PATCH))
      }
      blocks.push({ x: bx, z: bz, kind, facades, props })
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

  // Perimetro: una fascia di palazzi alti e macerie che chiude la mappa.
  const edge: BlockGeometry = { x: 0, z: 0, kind: 'ruins', facades: [], props: [] }
  for (const side of [-1, 1]) {
    for (let t = -MAP_HALF; t < MAP_HALF; t += 24) {
      const floors = map === 'industrial' ? 3 + Math.floor(random() * 3) : 5 + Math.floor(random() * 6)
      for (const [x, z, w, d] of [
        [t + 12, side * (MAP_HALF - 8), 22, 12],
        [side * (MAP_HALF - 8), t + 12, 12, 22]
      ] as const) {
        const f0 = edge.facades.length
        const p0 = edge.props.length
        const print = shell(x, z, w, d, floors, 0.4 * random(), random, edge.facades, edge.props)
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

  return { blocks, footprints, depots, targets, nodes, spawns }
}

/* -------------------------------------------------------------------------- */
/* Texture delle facciate                                                     */
/* -------------------------------------------------------------------------- */

/** Metri per ripetizione della texture delle facciate: quattro moduli da 4 m per quattro piani. */
export const FACADE_TILE: [number, number] = [16, FLOOR_HEIGHT * 4]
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
