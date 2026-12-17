import { useMemo } from 'react'
import * as THREE from 'three'
import { BAY_LAYOUTS, bayLabel, getBayLayout } from '@/data/bays'
import { getCladdingTexture, getFloorSurface, getWeatheringTexture } from '@/lib/surfaces'
import { getStencilTexture } from '@/lib/textures'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayLayout, Vec3 } from '@/types/mecha'
import { BACK, DOOR_HALF, DOOR_HEIGHT, FRONT, HALF_WIDTH, HEIGHT } from './hangarShell'
import { StationExterior } from './StationExterior'
import { bakeLighting, bakedIrradiance, box, cone, cylinder, floorPatch, mergeSolids, rod, type Solid } from './staticGeometry'

/* ============================================================================
 * Hangar di manutenzione
 * Un capannone di 64 × 80 m, alto 17: pareti in lamiera grecata, capriate,
 * un carroponte, edifici, piazzali di container e torri di servizio accanto
 * alle baie. Un'unità vale 50 metri: il capannone è lungo quattro chilometri. Tutto ciò che non si muove è descritto come elenco di solidi e
 * fuso in poche geometrie con il colore per vertice; una texture di sporco
 * per faccia (`getWeatheringTexture`) scurisce bordi e basi di ogni oggetto.
 * ========================================================================== */

const DEPTH = FRONT - BACK
const MID_Z = (FRONT + BACK) / 2

const CLADDING = '#7d8388'
const PLINTH = '#5b5d5c'
const STEEL = '#3b4044'
const STEEL_DARK = '#25292c'
const CEILING = '#1d2124'
const DOOR = '#50565a'
const SAFETY = '#9c7f2c'
const CRANE = '#8a7230'
const WHITE = '#c9c6bc'
const RED = '#73291f'
const RUBBER = '#141617'
const LAMP = '#fff4e2'

/** Ascisse dei pilastri della parete di fondo: gli stipiti del portone e due campate per lato. */
const BACK_COLUMNS = [-24, -16, -8.6, 8.6, 16, 24]
const SIDE_COLUMN_STEP = 8
const TRUSS_Z = [-20, -12, -4, 4, 12, 20, 28, 36, 44, 52]
/** Quota dei proiettori. */
const LAMP_Y = 13.6
const CRANE_Z = -13.4
const DUCT_END = 30
/** Lunghezza del braccio delle torri ombelicali: arriva sopra il dorso del mecha. */
const BOOM_LENGTH = 4.8
const CRANE_Y = 13.3
const TROLLEY_X = -9

/** Generatore pseudo-casuale deterministico: l'hangar è sempre lo stesso. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Pilastro a doppio T: anima e due ali. `along` è l'asse delle ali. */
function iColumn(x: number, z: number, height: number, along: 'x' | 'z', color = STEEL): Solid[] {
  const flange: Vec3 = along === 'x' ? [0.5, height, 0.06] : [0.06, height, 0.5]
  const web: Vec3 = along === 'x' ? [0.06, height, 0.42] : [0.42, height, 0.06]
  const off = 0.21
  return [
    box(web, [x, height / 2, z], color),
    box(flange, along === 'x' ? [x, height / 2, z - off] : [x - off, height / 2, z], color),
    box(flange, along === 'x' ? [x, height / 2, z + off] : [x + off, height / 2, z], color),
    box([0.7, 0.04, 0.7], [x, 0.02, z], STEEL_DARK)
  ]
}

/* -------------------------------------------------------------------------- */
/* Guscio                                                                     */
/* -------------------------------------------------------------------------- */

/** Ciò che sta sulla parete di fondo: l'unica parte del guscio su cui cadono ombre. */
function buildBackWall(): Solid[] {
  const z = BACK
  const solids: Solid[] = [
    // Zoccolo in calcestruzzo, sotto la lamiera, ai due lati del portone.
    box([HALF_WIDTH - DOOR_HALF, 1.2, 0.3], [-(HALF_WIDTH + DOOR_HALF) / 2, 0.6, z + 0.15], PLINTH),
    box([HALF_WIDTH - DOOR_HALF, 1.2, 0.3], [(HALF_WIDTH + DOOR_HALF) / 2, 0.6, z + 0.15], PLINTH),
    // Portone del Titan aperto: le ante sono arrotolate nel cassone sopra il vano, e fuori c'è la base.
    box([DOOR_HALF * 2 + 1.6, 1.6, 1.2], [0, DOOR_HEIGHT + 0.8, z + 0.5], DOOR),
    box([DOOR_HALF * 2 + 1.6, 0.9, 0.9], [0, DOOR_HEIGHT + 0.45, z + 0.45], STEEL_DARK),
    box([DOOR_HALF * 2 + 1.6, 0.12, 0.5], [0, 0.06, z + 0.6], STEEL_DARK),
    // Strisce di pericolo sugli stipiti.
    box([0.5, 2, 0.04], [-DOOR_HALF - 0.6, 1, z + 0.9], SAFETY),
    box([0.5, 2, 0.04], [DOOR_HALF + 0.6, 1, z + 0.9], SAFETY)
  ]
  // Guide verticali delle ante ai due stipiti.
  for (const side of [-1, 1]) solids.push(box([0.3, DOOR_HEIGHT, 0.5], [side * (DOOR_HALF + 0.15), DOOR_HEIGHT / 2, z + 0.3], STEEL_DARK))

  for (const x of BACK_COLUMNS) solids.push(...iColumn(x, z + 0.55, HEIGHT, 'x'))

  // Tubazioni lungo la parete: antincendio rossa e aria compressa grigia.
  for (const side of [-1, 1]) {
    const from = side * (DOOR_HALF + 1.2)
    const to = side * (HALF_WIDTH - 0.4)
    solids.push(rod([from, 9.2, z + 0.4], [to, 9.2, z + 0.4], 0.11, RED, 10))
    solids.push(rod([from, 8.7, z + 0.35], [to, 8.7, z + 0.35], 0.06, '#6f7579', 8))
    for (let x = from; side * x < side * to; x += side * 3) {
      solids.push(box([0.06, 0.6, 0.06], [x, 9.0, z + 0.25], STEEL_DARK))
    }
    // Calata verso un attacco a terra.
    solids.push(rod([side * 13, 9.2, z + 0.4], [side * 13, 1.2, z + 0.4], 0.11, RED, 10))
    solids.push(box([0.5, 0.5, 0.3], [side * 13, 1.0, z + 0.45], RED))
  }

  // Griglie di ventilazione in alto.
  for (const x of [-20, 20]) {
    solids.push(box([3, 1.8, 0.2], [x, 14.4, z + 0.15], STEEL_DARK))
    for (let y = 13.65; y < 15.2; y += 0.25) solids.push(box([2.8, 0.05, 0.14], [x, y, z + 0.3], STEEL))
  }
  return solids
}

/**
 * Soffitto, capriate, condotte e lampade a campana. Stanno tra le luci e la
 * scena: con le ombre VSM tutto ciò che riceve ombra la proietta anche,
 * quindi questa parte resta fuori dalle mappe o metterebbe al buio l'hangar.
 */
function buildRoof(): Solid[] {
  const top = HEIGHT
  const lower = HEIGHT - 2.6
  const solids: Solid[] = [box([HALF_WIDTH * 2 + 2, 0.4, DEPTH], [0, top + 0.2, MID_Z], CEILING)]

  // Pilastri delle pareti laterali e travi della via di corsa del carroponte.
  for (const side of [-1, 1]) {
    const x = side * (HALF_WIDTH - 0.3)
    for (let z = BACK + SIDE_COLUMN_STEP; z < FRONT; z += SIDE_COLUMN_STEP) {
      solids.push(...iColumn(x, z, HEIGHT, 'z'))
      solids.push(box([0.9, 0.5, 0.5], [x - side * 0.5, 12.0, z], STEEL_DARK))
    }
    solids.push(box([0.5, 0.9, DEPTH], [side * (HALF_WIDTH - 0.9), 12.7, MID_Z], STEEL_DARK))
    solids.push(box([0.12, 0.12, DEPTH], [side * (HALF_WIDTH - 0.9), 13.2, MID_Z], '#5c6166'))
    // Passerella tecnica e canalina dei cavi lungo la parete.
    solids.push(box([0.5, 0.1, DEPTH], [side * (HALF_WIDTH - 0.5), 7.5, MID_Z], STEEL_DARK))
    solids.push(rod([side * (HALF_WIDTH - 0.2), 4.6, BACK], [side * (HALF_WIDTH - 0.2), 4.6, FRONT], 0.09, '#6f7579', 8))
    solids.push(rod([side * (HALF_WIDTH - 0.25), 5.0, BACK], [side * (HALF_WIDTH - 0.25), 5.0, FRONT], 0.12, RED, 10))
  }

  // Capriate reticolari: corrente superiore e inferiore, montanti e diagonali.
  for (const z of TRUSS_Z) {
    solids.push(box([HALF_WIDTH * 2, 0.3, 0.3], [0, top - 0.3, z], STEEL_DARK))
    solids.push(box([HALF_WIDTH * 2, 0.3, 0.3], [0, lower, z], STEEL_DARK))
    for (let x = -HALF_WIDTH + 2; x < HALF_WIDTH; x += 4) {
      solids.push(box([0.16, top - lower, 0.16], [x, (top + lower) / 2, z], STEEL_DARK))
      solids.push(rod([x, lower, z], [x + 2, top - 0.3, z], 0.07, STEEL_DARK, 5))
      solids.push(rod([x + 2, top - 0.3, z], [x + 4, lower, z], 0.07, STEEL_DARK, 5))
    }
  }
  // Arcarecci fra le capriate.
  for (let x = -HALF_WIDTH + 4; x < HALF_WIDTH; x += 8) {
    solids.push(box([0.2, 0.3, DEPTH], [x, top - 0.15, MID_Z], STEEL_DARK))
  }

  // Condotte dell'aria e canaline dei cavi appese alle capriate.
  for (const side of [-1, 1]) {
    // Le condotte finiscono prima della panoramica: sopra la camera sarebbero due travi nere in primo piano.
    solids.push(rod([side * 13, lower - 0.6, BACK + 1], [side * 13, lower - 0.6, DUCT_END], 0.45, '#8a9196', 16))
    solids.push(cylinder(0.47, 0.05, [side * 13, lower - 0.6, DUCT_END], STEEL_DARK, 16, [Math.PI / 2, 0, 0]))
    for (const z of TRUSS_Z.filter((value) => value < DUCT_END)) solids.push(rod([side * 13, lower - 0.15, z], [side * 13, lower, z], 0.04, STEEL_DARK, 4))
    for (let z = BACK + 4; z < DUCT_END; z += 6) solids.push(box([1.05, 0.06, 0.12], [side * 13, lower - 1.08, z], STEEL_DARK))
    solids.push(box([0.45, 0.08, DEPTH], [side * 6, lower - 0.4, MID_Z], STEEL))
  }

  return solids
}

/** Ciò che fa luce: una griglia di proiettori sotto le capriate e le finestre degli edifici. */
function buildLamps(): Solid[] {
  const solids = indoorBlocks().windows
  for (let x = -30; x <= 30; x += 2) {
    for (let z = BACK + 2; z < FRONT - 6; z += 2) solids.push(box([0.34, 0.03, 0.1], [x, LAMP_Y, z], LAMP))
  }
  return solids
}

/* -------------------------------------------------------------------------- */
/* Arredi                                                                     */
/* -------------------------------------------------------------------------- */

/** Torre di servizio a traliccio con due ballatoi, accanto al Titan. */
function serviceTower(x: number, z: number): Solid[] {
  const solids: Solid[] = []
  const half = 1.6
  const height = 12
  for (const dx of [-half, half]) {
    for (const dz of [-half, half]) solids.push(box([0.3, height, 0.3], [x + dx, height / 2, z + dz], STEEL))
  }
  for (let y = 3; y <= height; y += 3) {
    for (const d of [-half, half]) {
      solids.push(box([half * 2, 0.18, 0.18], [x, y, z + d], STEEL))
      solids.push(box([0.18, 0.18, half * 2], [x + d, y, z], STEEL))
      solids.push(rod([x - half, y - 3, z + d], [x + half, y, z + d], 0.06, STEEL, 5))
    }
  }
  for (const y of [5, 10]) {
    solids.push(box([half * 2 + 1.2, 0.12, half * 2 + 1.2], [x, y + 0.1, z], STEEL_DARK))
    for (const d of [-1, 1]) {
      solids.push(box([half * 2 + 1.2, 0.06, 0.06], [x, y + 1.15, z + d * (half + 0.56)], SAFETY))
      solids.push(box([0.06, 0.06, half * 2 + 1.2], [x + d * (half + 0.56), y + 1.15, z], SAFETY))
      for (const e of [-1, 1]) {
        solids.push(box([0.06, 1.1, 0.06], [x + d * (half + 0.56), y + 0.65, z + e * (half + 0.56)], SAFETY))
      }
    }
  }
  return solids
}

/** Carroponte sopra la baia Titan: trave a cassone, carrelli di testata, paranco e gancio. */
function bridgeCrane(): Solid[] {
  const solids: Solid[] = []
  const span = HALF_WIDTH * 2 - 1.8
  for (const dz of [-0.65, 0.65]) solids.push(box([span, 1.1, 0.55], [0, CRANE_Y, CRANE_Z + dz], CRANE))
  for (const side of [-1, 1]) {
    solids.push(box([0.9, 0.8, 3.2], [side * (HALF_WIDTH - 1.1), CRANE_Y - 0.1, CRANE_Z], CRANE))
    for (const dz of [-1.2, 1.2]) solids.push(cylinder(0.22, 0.18, [side * (HALF_WIDTH - 0.9), 13.35, CRANE_Z + dz], STEEL_DARK, 10, [0, 0, Math.PI / 2]))
  }
  // Strisce di pericolo sulle testate e cartello di portata.
  for (const x of [-4, 4]) solids.push(box([1.4, 0.45, 0.02], [x, CRANE_Y, CRANE_Z + 0.94], '#bdb9ad'))
  // Carrello e paranco.
  solids.push(box([2.6, 0.7, 2.2], [TROLLEY_X, CRANE_Y + 0.9, CRANE_Z], '#3e4347'))
  solids.push(cylinder(0.45, 1.6, [TROLLEY_X, CRANE_Y + 0.2, CRANE_Z], STEEL_DARK, 14, [0, 0, Math.PI / 2]))
  solids.push(box([0.7, 0.6, 0.6], [TROLLEY_X + 1.1, CRANE_Y + 0.2, CRANE_Z], '#3e4347'))
  const hookY = 9.4
  for (const dx of [-0.18, 0.18]) solids.push(rod([TROLLEY_X + dx, CRANE_Y - 0.2, CRANE_Z], [TROLLEY_X + dx, hookY + 0.45, CRANE_Z], 0.025, '#1c1d1e', 5))
  solids.push(box([0.6, 0.8, 0.36], [TROLLEY_X, hookY, CRANE_Z], CRANE))
  solids.push(cylinder(0.14, 0.4, [TROLLEY_X, hookY - 0.55, CRANE_Z], STEEL_DARK, 8))
  solids.push(box([0.12, 0.45, 0.12], [TROLLEY_X + 0.12, hookY - 0.92, CRANE_Z], STEEL_DARK, [0, 0, 0.6]))
  return solids
}

/** Sposta solidi descritti nel sistema di una baia nel sistema del mondo. */
function inBay(layout: BayLayout, solids: Solid[]): Solid[] {
  const c = Math.cos(layout.yaw)
  const s = Math.sin(layout.yaw)
  return solids.map((solid) => {
    const [x, y, z] = solid.position
    const [rx, ry, rz] = solid.rotation ?? [0, 0, 0]
    if (solid.rotation === undefined) solid.geometry.rotateY(layout.yaw)
    return {
      ...solid,
      position: [layout.position[0] + x * c + z * s, y, layout.position[2] - x * s + z * c],
      rotation: solid.rotation === undefined ? undefined : [rx, ry + layout.yaw, rz]
    }
  })
}

/**
 * Torre ombelicale di una baia standard: traliccio, braccio con i fasci di
 * cavi e il faro di lavoro, armadio elettrico e avvolgitubo alla base.
 * Sta dietro il mecha, sul lato del corridoio centrale: la regia di collaudo
 * guarda dal lato esterno e non la incontra.
 */
function umbilicalTower(inner: number): Solid[] {
  const x = inner * 3.7
  const z = -7
  const height = 8.6
  const half = 0.4
  const solids: Solid[] = []
  for (const dx of [-half, half]) {
    for (const dz of [-half, half]) solids.push(box([0.12, height, 0.12], [x + dx, height / 2, z + dz], STEEL))
  }
  for (let y = 1; y < height; y += 1) {
    solids.push(rod([x - half, y - 1, z + half], [x + half, y, z + half], 0.03, STEEL, 4))
    solids.push(rod([x + half, y - 1, z - half], [x - half, y, z - half], 0.03, STEEL, 4))
    solids.push(rod([x - half, y - 1, z - half], [x - half, y, z + half], 0.03, STEEL, 4))
    solids.push(rod([x + half, y, z - half], [x + half, y - 1, z + half], 0.03, STEEL, 4))
  }
  // Braccio puntato sullo scafo, con i fasci di cavi che pendono in catenaria.
  const toward = new THREE.Vector2(-x, -z).normalize()
  const tip: Vec3 = [x + toward.x * BOOM_LENGTH, height - 0.6, z + toward.y * BOOM_LENGTH]
  solids.push(rod([x, height - 0.6, z], tip, 0.16, SAFETY, 6))
  solids.push(rod([x, height - 2.4, z], [x + toward.x * BOOM_LENGTH * 0.55, height - 0.7, z + toward.y * BOOM_LENGTH * 0.55], 0.05, SAFETY, 5))
  for (const offset of [-0.12, 0.12]) {
    const ox = -toward.y * offset
    const oz = toward.x * offset
    let previous: Vec3 = [x + ox, height - 0.9, z + oz]
    for (let k = 1; k <= 6; k += 1) {
      const t = k / 6
      const point: Vec3 = [x + ox + (tip[0] - x) * t, height - 0.9 - Math.sin(t * Math.PI) * 0.7 - t * 0.2, z + oz + (tip[2] - z) * t]
      solids.push(rod(previous, point, 0.06, RUBBER, 6))
      previous = point
    }
    solids.push(rod(previous, [previous[0], previous[1] - 0.9, previous[2]], 0.06, RUBBER, 6))
  }
  // Faro di lavoro sotto la punta del braccio.
  solids.push(box([0.4, 0.25, 0.3], [tip[0], height - 0.95, tip[2]], STEEL_DARK))
  return solids
}

/**
 * Torri ombelicali delle baie standard, escluso la 03 che ha il Titan alle
 * spalle. `nearTitan` sceglie la coppia accanto al Titan (02 e 04), che sta
 * sulla linea della regia del collaudo del Titan e della baia 03.
 */
function buildTowers(nearTitan: boolean): Solid[] {
  const solids: Solid[] = []
  for (const layout of BAY_LAYOUTS) {
    if (layout.mechClass !== 'standard' || layout.position[0] === 0) continue
    if (Math.abs(layout.position[0]) < 12 !== nearTitan) continue
    // Il lato del corridoio centrale, in coordinate della baia: verso il Titan.
    const inner = layout.position[0] < 0 ? 1 : -1
    solids.push(...inBay(layout, umbilicalTower(inner)))
  }
  return solids
}

const CONTAINER_TINTS = ['#7a3b2a', '#2f4a63', '#4d5b3f', '#8a6a2c', '#5c6367', '#6b2f2a', '#39566a']

/** Piazzale di container lungo una parete: pile di scatole da dodici metri, a centinaia. */
function containerYard(side: number, zFrom: number, zTo: number, seed: number): Solid[] {
  const random = seeded(seed)
  const solids: Solid[] = []
  const size: Vec3 = [0.052, 0.054, 0.25]
  for (let z = zFrom; z < zTo; z += 0.3) {
    // Ogni tanto un varco: è una corsia di carico.
    if (Math.floor(z / 2.1) % 3 === 0) continue
    for (let row = 0; row < 7; row += 1) {
      const stack = Math.floor(random() * 6)
      for (let k = 0; k < stack; k += 1) {
        solids.push(box(size, [side * (HALF_WIDTH - 1.1 - row * 0.075), 0.03 + k * 0.056, z], CONTAINER_TINTS[Math.floor(random() * CONTAINER_TINTS.length)]))
      }
    }
  }
  return solids
}

/** Gli edifici dentro l'hangar: officine, uffici, alloggi. [x, z, larghezza, profondità, altezza]. */
const BLOCKS: Array<[number, number, number, number, number]> = [
  [-29.4, -19, 3.2, 4.4, 6.4], [-29.8, -13.6, 2.4, 3.4, 4.2], [-30, 6.5, 2.2, 5, 3.4], [-29.6, 13.5, 2.8, 3.6, 5.2], [-30, 21, 2.2, 5.6, 2.6],
  [29.4, -18.5, 3.2, 5, 5.4], [29.8, -12, 2.4, 3.6, 3.2], [29.9, -1, 2.2, 5.2, 4.6], [29.5, 8.5, 3, 4, 6], [30, 17.5, 2.2, 6, 3],
  [-12.5, -22.4, 3.4, 2, 3.4], [12.5, -22.4, 3.4, 2, 4.4]
]

/** Corpi degli edifici e le loro file di finestre accese, una ogni tre piani. */
function indoorBlocks(): { bodies: Solid[]; windows: Solid[] } {
  const random = seeded(77)
  const bodies: Solid[] = []
  const windows: Solid[] = []
  for (const [x, z, w, d, h] of BLOCKS) {
    bodies.push(box([w, h, d], [x, h / 2, z], '#4e555a'), box([w * 0.5, 0.35, d * 0.4], [x, h + 0.17, z], '#33393d'))
    for (let y = 0.22; y < h - 0.1; y += 0.2) {
      for (const [length, alongX] of [[w, true], [d, false]] as const) {
        for (let t = -length / 2 + 0.16; t < length / 2 - 0.1; t += 0.26) {
          if (random() < 0.42) continue
          const tone = random() < 0.75 ? '#e8c88c' : '#a9c4cf'
          const facing = alongX ? 1 : -Math.sign(x)
          windows.push(box(alongX ? [0.17, 0.05, 0.01] : [0.01, 0.05, 0.17], alongX ? [x + t, y, z + (d / 2) * facing] : [x + (w / 2) * facing, y, z + t], tone))
        }
      }
    }
  }
  return { bodies, windows }
}

function buildFurniture(): Solid[] {
  return [
    ...serviceTower(-16.5, -19),
    ...serviceTower(16.5, -19),
    ...bridgeCrane(),
    ...indoorBlocks().bodies,
    ...containerYard(-1, -8, 3, 3),
    ...containerYard(-1, 16, 18, 8),
    ...containerYard(1, -9.5, -4, 9),
    ...containerYard(1, 2, 6, 12),
    ...containerYard(1, 11, 14, 15)
  ]
}

/* -------------------------------------------------------------------------- */
/* Segnaletica a terra                                                        */
/* -------------------------------------------------------------------------- */

const PAINT_Y = 0.012
const LINE = 0.05
/** Fascia libera attorno alla piattaforma, prima della segnaletica. */
const BOX_MARGIN = 1.3
/** Passo delle tacche di distanza lungo la corsia di tiro, metri. */
const RANGE_STEP = 2.5
const TRANSIT_NEAR = 19.5
const TRANSIT_FAR = 25

function fromBay(layout: BayLayout, x: number, z: number): Vec3 {
  const c = Math.cos(layout.yaw)
  const s = Math.sin(layout.yaw)
  return [layout.position[0] + x * c + z * s, PAINT_Y, layout.position[2] - x * s + z * c]
}

function insideAnotherBay(point: Vec3, own: BayLayout): boolean {
  return BAY_LAYOUTS.some((other) => {
    if (other.id === own.id) return false
    const reach = other.platformRadius + BOX_MARGIN + 0.4
    return Math.hypot(point[0] - other.position[0], point[2] - other.position[2]) < reach
  })
}

function buildPaint(): Solid[] {
  const solids: Solid[] = []
  for (const layout of BAY_LAYOUTS) {
    const half = layout.platformRadius + BOX_MARGIN
    // Tacche di distanza della corsia di tiro e linea del bersaglio.
    for (let z = half + RANGE_STEP; z < layout.targetDistance - 1; z += RANGE_STEP) {
      for (const side of [-1, 1]) {
        const point = fromBay(layout, side * 2.6, z)
        if (!insideAnotherBay(point, layout)) solids.push(floorPatch([0.9, LINE], point, WHITE, layout.yaw))
      }
    }
    solids.push(floorPatch([5.6, LINE * 1.5], fromBay(layout, 0, layout.targetDistance + 2), WHITE, layout.yaw))
  }

  // Corsia di transito davanti al poligono.
  for (const z of [TRANSIT_NEAR, TRANSIT_FAR]) solids.push(floorPatch([HALF_WIDTH * 2 - 5, LINE * 1.4], [0, PAINT_Y, z], SAFETY))
  for (let x = -HALF_WIDTH + 5; x < HALF_WIDTH - 4; x += 1.6) {
    solids.push(floorPatch([0.8, LINE], [x, PAINT_Y, (TRANSIT_NEAR + TRANSIT_FAR) / 2], WHITE))
  }
  // Camminamenti lungo le scaffalature.
  for (const side of [-1, 1]) {
    const x = side * (HALF_WIDTH - 2.6)
    solids.push(floorPatch([LINE, 46], [x, PAINT_Y, -0.5], SAFETY))
  }
  // Area di manovra davanti al portone: tratteggio diagonale.
  for (let x = -DOOR_HALF + 0.6; x < DOOR_HALF; x += 1.2) {
    solids.push(floorPatch([0.18, 1.6], [x, PAINT_Y, BACK + 1.5], SAFETY, 0.6))
  }
  return solids
}

/** Lo stesso numero, bianco, sulla parete di fondo sopra la baia. */
function WallNumber({ layout }: { layout: BayLayout }) {
  const texture = getStencilTexture(bayLabel(layout.id), WHITE)
  // Ogni numero sta al centro di una campata della parete, dal lato della sua baia.
  const outer = Math.abs(layout.position[0]) > 12
  const x = Math.sign(layout.position[0]) * (outer ? 20 : 12.3)
  return (
    <mesh position={[x, 11.2, BACK + 0.03]}>
      <planeGeometry args={[5.6, 1.4]} />
      <meshLambertMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

/** Colore di una parete laterale con la luce cotta: non riceve ombre, quindi non serve illuminarla a ogni pixel. */
function bakedWall(color: string, side: number): THREE.Color {
  const light = bakedIrradiance(new THREE.Vector3(-side, 0, 0), new THREE.Color())
  return new THREE.Color(color).multiply(light)
}

/**
 * Lamiera grecata della parete: una texture ogni 4 m. La parete di fondo
 * riceve le ombre e resta illuminata dalle luci; quelle laterali no, e hanno
 * la luce cotta nel colore.
 */
function Cladding({ width, height, position, rotation, side }: { width: number; height: number; position: Vec3; rotation: Vec3; side?: number }) {
  const texture = useMemo(() => {
    const source = getCladdingTexture()
    const copy = source.clone()
    copy.repeat.set(width / 1.4, height / 2.8)
    copy.needsUpdate = true
    return copy
  }, [width, height])
  return (
    <mesh position={position} rotation={rotation} receiveShadow={side === undefined} renderOrder={BACKDROP}>
      <planeGeometry args={[width, height]} />
      {side === undefined ? <meshLambertMaterial map={texture} color={CLADDING} /> : <meshBasicMaterial map={texture} color={bakedWall(CLADDING, side)} />}
    </mesh>
  )
}

/*
 * Ordine di disegno. Le geometrie fuse hanno tutte l'origine nello stesso
 * punto, quindi three.js non sa quale sta davanti: senza un ordine esplicito
 * il pavimento e le pareti venivano disegnati prima di ciò che li copre, e la
 * scheda video illuminava milioni di pixel poi nascosti. Mecha e arredi vanno
 * per primi, guscio e pavimento per ultimi: i pixel coperti vengono scartati
 * dal test di profondità prima di essere illuminati.
 */
const FURNITURE = 1
const SHELL = 2
const BACKDROP = 3

/** Le torri accanto al Titan si tolgono durante i collaudi che riprendono da dietro di loro, come i mecha sulla corsia. */
function UmbilicalTowers({ weathering }: { weathering: THREE.Texture }) {
  const outer = useMemo(() => mergeSolids(buildTowers(false)), [])
  const inner = useMemo(() => mergeSolids(buildTowers(true)), [])
  // Le regie del Titan e della baia centrale stanno dietro la fila, all'altezza di queste torri.
  const blocking = useHangarStore((state) => state.bays.some((bay) => bay.testMode && getBayLayout(bay.id).position[0] === 0))
  return (
    <>
      <mesh geometry={outer} castShadow receiveShadow renderOrder={FURNITURE}>
        <meshLambertMaterial vertexColors map={weathering} />
      </mesh>
      <mesh geometry={inner} castShadow receiveShadow renderOrder={FURNITURE} visible={!blocking}>
        <meshLambertMaterial vertexColors map={weathering} />
      </mesh>
    </>
  )
}

export function HangarEnvironment() {
  const backWall = useMemo(() => mergeSolids(buildBackWall()), [])
  const roof = useMemo(() => bakeLighting(mergeSolids(buildRoof())), [])
  const furniture = useMemo(() => mergeSolids(buildFurniture()), [])
  const lamps = useMemo(() => mergeSolids(buildLamps()), [])
  const paint = useMemo(() => mergeSolids(buildPaint()), [])
  const weathering = getWeatheringTexture()
  const floor = useMemo(() => {
    const surface = getFloorSurface()
    surface.map.repeat.set((HALF_WIDTH * 2) / 4, DEPTH / 4)
    return surface
  }, [])
  const wallHeight = HEIGHT - 1.2

  return (
    <group name="hangar">
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, MID_Z]} receiveShadow renderOrder={BACKDROP}>
        <planeGeometry args={[HALF_WIDTH * 2 + 2, DEPTH]} />
        <meshLambertMaterial map={floor.map} color="#a4a5a3" />
      </mesh>
      <mesh geometry={paint} receiveShadow renderOrder={BACKDROP}>
        <meshLambertMaterial vertexColors polygonOffset polygonOffsetFactor={-1} />
      </mesh>

      {/* Parete di fondo in tre pezzi attorno al vano del portone aperto. */}
      {[-1, 1].map((side) => (
        <Cladding key={side} width={HALF_WIDTH - DOOR_HALF} height={wallHeight} position={[side * (HALF_WIDTH + DOOR_HALF) / 2, 1.2 + wallHeight / 2, BACK]} rotation={[0, 0, 0]} />
      ))}
      <Cladding width={DOOR_HALF * 2} height={HEIGHT - DOOR_HEIGHT} position={[0, DOOR_HEIGHT + (HEIGHT - DOOR_HEIGHT) / 2, BACK]} rotation={[0, 0, 0]} />
      <StationExterior />
      <Cladding width={DEPTH} height={wallHeight} position={[-HALF_WIDTH, 1.2 + wallHeight / 2, MID_Z]} rotation={[0, Math.PI / 2, 0]} side={-1} />
      <Cladding width={DEPTH} height={wallHeight} position={[HALF_WIDTH, 1.2 + wallHeight / 2, MID_Z]} rotation={[0, -Math.PI / 2, 0]} side={1} />
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * HALF_WIDTH, 0.6, MID_Z]} rotation={[0, -side * (Math.PI / 2), 0]} renderOrder={BACKDROP}>
          <planeGeometry args={[DEPTH, 1.2]} />
          <meshBasicMaterial color={bakedWall(PLINTH, side)} map={weathering} />
        </mesh>
      ))}

      <mesh geometry={backWall} receiveShadow renderOrder={SHELL}>
        <meshLambertMaterial vertexColors map={weathering} />
      </mesh>
      <mesh geometry={roof} renderOrder={SHELL}>
        <meshBasicMaterial vertexColors map={weathering} />
      </mesh>
      <mesh geometry={furniture} castShadow receiveShadow renderOrder={FURNITURE}>
        <meshLambertMaterial vertexColors map={weathering} />
      </mesh>
      <UmbilicalTowers weathering={weathering} />
      <mesh geometry={lamps} renderOrder={SHELL}>
        <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {BAY_LAYOUTS.filter((layout) => layout.mechClass === 'standard' && layout.position[0] !== 0).map((layout) => (
        <WallNumber key={layout.id} layout={layout} />
      ))}
    </group>
  )
}
