import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'
import { box, cylinder, floorPatch, floorRing, rod, type Solid } from '../staticGeometry'

/* ============================================================================
 * Campo di prova in città
 * Un quartiere semidistrutto in cui è stato sgomberato un viale per farne un
 * poligono: palazzi sventrati ai lati e sul fondo, macerie, auto bruciate, e
 * l'allestimento militare del campo (sacchi di sabbia, barriere in cemento,
 * container, torre di osservazione, fari, filo spinato, cartelli di distanza).
 * Tutto è descritto nel riferimento della baia in collaudo: il mecha sta
 * nell'origine e spara lungo +Z verso il bersaglio a `range` metri.
 * ========================================================================== */

const CONCRETE = ['#8b8880', '#7f7c74', '#918d84', '#75726b']
const BURNT = '#3f3b37'
const SOOT = '#2c2a28'
const REBAR = '#4a3b30'
const SAND = '#8a7a59'
const SAND_DARK = '#76684b'
const BARRIER = '#9a978e'
const CONTAINER = ['#5d6650', '#6e4a33', '#4c5a66', '#7a6a45']
const STEEL = '#3b3f42'
const WOOD = '#6e5a3f'
const PAINT_WHITE = '#c9c6bc'
const PAINT_YELLOW = '#a98d42'
/** Colore verso cui sbiadisce ciò che è lontano: la foschia di una città bombardata. */
export const HAZE = new THREE.Color('#aeb1ad')
const FLOOR_HEIGHT = 3.2

export type Random = () => number

export function seeded(seed: number): Random {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(random: Random, list: T[]): T {
  return list[Math.floor(random() * list.length)] ?? list[0]
}

/** Schiarisce verso la foschia quello che sta lontano dal mecha: profondità senza nebbia. */
export function hazeSolids(solids: Solid[], start = 30, end = 140, strength = 0.7): Solid[] {
  const colour = new THREE.Color()
  return solids.map((solid) => {
    const distance = Math.hypot(solid.position[0], solid.position[2])
    const k = Math.min(strength, Math.max(0, (distance - start) / (end - start)) * strength)
    if (k <= 0) return solid
    colour.set(solid.color).lerp(HAZE, k)
    return { ...solid, color: `#${colour.getHexString()}` }
  })
}

/* -------------------------------------------------------------------------- */
/* Palazzi in rovina                                                          */
/* -------------------------------------------------------------------------- */

interface RuinSpec {
  /** Centro della pianta a terra. */
  x: number
  z: number
  width: number
  depth: number
  floors: number
  /** Rotazione della pianta attorno alla verticale. */
  yaw: number
  /** 0 intatto, 1 crollato fino al primo piano sul lato più colpito. */
  damage: number
}

/** Ruota un punto della pianta del palazzo nel riferimento della scena. */
function place(spec: RuinSpec, x: number, y: number, z: number): Vec3 {
  const c = Math.cos(spec.yaw)
  const s = Math.sin(spec.yaw)
  return [spec.x + x * c + z * s, y, spec.z - x * s + z * c]
}

/**
 * Un palazzo in calcestruzzo armato colpito dall'artiglieria: telaio di
 * pilastri e solai, tamponamenti con le finestre, interi riquadri saltati,
 * il lato più colpito crollato a scalare, solai spezzati che pendono, ferri
 * d'armatura scoperti e un cumulo di macerie alla base.
 */
export function ruin(spec: RuinSpec, random: Random): Solid[] {
  const solids: Solid[] = []
  const r: Vec3 = [0, spec.yaw, 0]
  const bays = Math.max(2, Math.round(spec.width / 4))
  const bayWidth = spec.width / bays
  const depthBays = Math.max(1, Math.round(spec.depth / 4))
  const depthWidth = spec.depth / depthBays
  const tone = pick(random, CONCRETE)
  // Piani ancora in piedi sopra ogni pilastro: il crollo scende verso un lato.
  const collapseSide = random() < 0.5 ? -1 : 1
  const standing = (column: number): number => {
    const t = column / bays
    const toward = collapseSide === 1 ? t : 1 - t
    const lost = Math.floor(spec.damage * toward * spec.floors * (0.7 + random() * 0.5))
    return Math.max(1, spec.floors - lost)
  }
  const heights = Array.from({ length: bays + 1 }, (_, column) => standing(column))

  for (let column = 0; column <= bays; column += 1) {
    const x = -spec.width / 2 + column * bayWidth
    for (const z of [-spec.depth / 2, spec.depth / 2]) {
      const top = heights[column] * FLOOR_HEIGHT - (random() < 0.3 ? random() * 1.5 : 0)
      solids.push(box([0.45, top, 0.45], place(spec, x, top / 2, z), tone, r))
      // Ferri scoperti in cima ai pilastri spezzati.
      if (heights[column] < spec.floors) {
        for (let k = 0; k < 3; k += 1) {
          const base = place(spec, x + (random() - 0.5) * 0.3, top, z + (random() - 0.5) * 0.3)
          solids.push(rod(base, [base[0] + (random() - 0.5) * 0.6, top + 0.5 + random() * 0.8, base[2] + (random() - 0.5) * 0.6], 0.025, REBAR, 4))
        }
      }
    }
  }

  for (let floor = 1; floor <= spec.floors; floor += 1) {
    const y = floor * FLOOR_HEIGHT
    for (let column = 0; column < bays; column += 1) {
      const present = heights[column] >= floor && heights[column + 1] >= floor
      const x = -spec.width / 2 + (column + 0.5) * bayWidth
      if (present) {
        solids.push(box([bayWidth + 0.1, 0.28, spec.depth], place(spec, x, y - 0.14, 0), floor === spec.floors ? BURNT : tone, r))
      } else if (heights[column] >= floor || heights[column + 1] >= floor) {
        // Solaio spezzato: resta appeso al pilastro ancora in piedi, inclinato.
        const hinge = heights[column] >= floor ? -1 : 1
        const tilt = (0.35 + random() * 0.5) * hinge
        solids.push(box([bayWidth * 0.9, 0.26, spec.depth * 0.9], place(spec, x + hinge * bayWidth * 0.1, y - 0.6 - random(), 0), tone, [0, spec.yaw, tilt]))
      }
    }
  }

  // Tamponamenti: davanzale e architrave per ogni riquadro, con la finestra in mezzo.
  for (let floor = 0; floor < spec.floors; floor += 1) {
    const y = floor * FLOOR_HEIGHT
    for (const face of [-1, 1]) {
      for (let column = 0; column < bays; column += 1) {
        if (heights[column] <= floor || heights[column + 1] <= floor) continue
        if (random() < 0.22) continue
        const x = -spec.width / 2 + (column + 0.5) * bayWidth
        const z = face * spec.depth / 2
        const wall = random() < 0.15 ? SOOT : tone
        solids.push(box([bayWidth - 0.45, 1.0, 0.22], place(spec, x, y + 0.5, z), wall, r))
        solids.push(box([bayWidth - 0.45, 0.6, 0.22], place(spec, x, y + FLOOR_HEIGHT - 0.6, z), wall, r))
        // Montante della finestra, a volte divelto.
        if (random() < 0.6) solids.push(box([0.12, 1.6, 0.16], place(spec, x, y + 1.8, z), STEEL, r))
      }
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < depthBays; k += 1) {
        const column = side === -1 ? 0 : bays
        if (heights[column] <= floor || random() < 0.25) continue
        const z = -spec.depth / 2 + (k + 0.5) * depthWidth
        solids.push(box([0.22, FLOOR_HEIGHT - 0.3, depthWidth - 0.45], place(spec, side * spec.width / 2, y + FLOOR_HEIGHT / 2, z), tone, r))
      }
    }
  }

  // Macerie alla base, dal lato del crollo.
  const pileX = (collapseSide * spec.width) / 2
  for (let k = 0; k < 10 + spec.damage * 18; k += 1) {
    const size = 0.4 + random() * 1.6
    const px = pileX * (0.4 + random() * 0.8) + (random() - 0.5) * 3
    const pz = (random() - 0.5) * (spec.depth + 4)
    solids.push(box([size, size * (0.3 + random() * 0.5), size * (0.6 + random() * 0.8)], place(spec, px, size * 0.18, pz), random() < 0.3 ? BURNT : pick(random, CONCRETE), [random() * 0.6, random() * Math.PI, random() * 0.6]))
  }
  return solids
}

/* -------------------------------------------------------------------------- */
/* Allestimento del campo                                                     */
/* -------------------------------------------------------------------------- */

/** Muretto di sacchi di sabbia a file sfalsate, lungo `length` metri, orientato con `yaw`. */
export function sandbags(x: number, z: number, length: number, rows: number, yaw: number, random: Random): Solid[] {
  const solids: Solid[] = []
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const bag = 0.62
  for (let row = 0; row < rows; row += 1) {
    const count = Math.floor(length / bag) - (row % 2)
    for (let k = 0; k < count; k += 1) {
      const along = -length / 2 + bag / 2 + k * bag + (row % 2) * bag * 0.5
      const position: Vec3 = [x + along * c, 0.12 + row * 0.22, z - along * s]
      solids.push(box([bag * 0.96, 0.24, 0.38], position, random() < 0.5 ? SAND : SAND_DARK, [0, yaw + (random() - 0.5) * 0.08, (random() - 0.5) * 0.05]))
    }
  }
  return solids
}

/** Barriera in calcestruzzo tipo New Jersey: base larga, fusto rastremato, staffa d'aggancio. */
export function barrier(x: number, z: number, yaw: number): Solid[] {
  const r: Vec3 = [0, yaw, 0]
  return [
    box([3.0, 0.3, 0.62], [x, 0.15, z], BARRIER, r),
    box([3.0, 0.5, 0.42], [x, 0.55, z], BARRIER, r),
    box([3.0, 0.3, 0.26], [x, 0.95, z], BARRIER, r),
    box([0.08, 0.12, 0.3], [x + 1.45 * Math.cos(yaw), 0.95, z - 1.45 * Math.sin(yaw)], STEEL, r)
  ]
}

/** Container marittimo da 6 m con nervature, porte e piedini d'angolo. */
export function container(x: number, z: number, yaw: number, y: number, random: Random): Solid[] {
  const colour = pick(random, CONTAINER)
  const r: Vec3 = [0, yaw, 0]
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (along: number, height: number, across: number): Vec3 => [x + along * c + across * s, y + height, z - along * s + across * c]
  const solids: Solid[] = [box([6.06, 2.59, 2.44], at(0, 1.3, 0), colour, r)]
  for (let k = -2.8; k <= 2.8; k += 0.4) {
    for (const side of [-1, 1]) solids.push(box([0.12, 2.4, 0.05], at(k, 1.3, side * 1.24), colour, r))
  }
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) solids.push(box([0.18, 2.6, 0.18], at(end * 2.96, 1.3, side * 1.14), STEEL, r))
  }
  return solids
}

/** Carcassa d'auto bruciata: scocca, abitacolo sfondato, cerchioni senza gomme. */
export function carHulk(x: number, z: number, yaw: number, random: Random): Solid[] {
  const r: Vec3 = [0, yaw, random() * 0.1]
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (along: number, height: number, across: number): Vec3 => [x + along * c + across * s, height, z - along * s + across * c]
  const solids: Solid[] = [
    box([4.2, 0.6, 1.75], at(0, 0.5, 0), random() < 0.5 ? BURNT : '#5a4636', r),
    box([2.0, 0.55, 1.6], at(-0.2, 1.05, 0), SOOT, [0, yaw, 0.08]),
    box([1.0, 0.08, 1.5], at(1.4, 0.84, 0), SOOT, [0, yaw, -0.25])
  ]
  for (const along of [-1.35, 1.35]) {
    for (const across of [-0.85, 0.85]) solids.push(cylinder(0.3, 0.18, at(along, 0.26, across), STEEL, 10, [Math.PI / 2, yaw, 0]))
  }
  return solids
}

/** Pila di pneumatici usata come riparo. */
export function tyres(x: number, z: number, count: number): Solid[] {
  return Array.from({ length: count }, (_, k) => torus(0.36, 0.14, [x + (k % 2) * 0.1, 0.14 + k * 0.26, z], '#1c1d1e'))
}

export function torus(radius: number, tube: number, position: Vec3, color: string, rotation: Vec3 = [Math.PI / 2, 0, 0]): Solid {
  return { geometry: new THREE.TorusGeometry(radius, tube, 6, 14), position, rotation, color }
}

/** Rotolo di filo spinato a fisarmonica tra due punti, a terra. */
export function concertina(from: [number, number], to: [number, number]): Solid[] {
  const solids: Solid[] = []
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const yaw = Math.atan2(to[0] - from[0], to[1] - from[1])
  const coils = Math.floor(length / 0.45)
  for (let k = 0; k <= coils; k += 1) {
    const t = k / coils
    solids.push(torus(0.42, 0.012, [from[0] + (to[0] - from[0]) * t, 0.42, from[1] + (to[1] - from[1]) * t], '#555a5c', [0, yaw, 0]))
  }
  return solids
}

/** Torre di osservazione a traliccio con cabina e tettoia. */
export function watchTower(x: number, z: number): Solid[] {
  const solids: Solid[] = []
  const height = 7
  for (const dx of [-1.3, 1.3]) {
    for (const dz of [-1.3, 1.3]) solids.push(box([0.2, height, 0.2], [x + dx, height / 2, z + dz], STEEL))
  }
  for (let y = 1.5; y < height; y += 1.8) {
    for (const d of [-1.3, 1.3]) {
      solids.push(rod([x - 1.3, y - 1.4, z + d], [x + 1.3, y, z + d], 0.05, STEEL, 4))
      solids.push(rod([x + d, y - 1.4, z - 1.3], [x + d, y, z + 1.3], 0.05, STEEL, 4))
    }
  }
  solids.push(box([3.4, 0.18, 3.4], [x, height, z], STEEL))
  solids.push(box([3.2, 1.1, 0.1], [x, height + 0.6, z + 1.6], WOOD))
  solids.push(box([3.2, 1.1, 0.1], [x, height + 0.6, z - 1.6], WOOD))
  solids.push(box([0.1, 1.1, 3.2], [x + 1.6, height + 0.6, z], WOOD))
  solids.push(box([0.1, 1.1, 3.2], [x - 1.6, height + 0.6, z], WOOD))
  for (const dx of [-1.5, 1.5]) for (const dz of [-1.5, 1.5]) solids.push(box([0.1, 2.0, 0.1], [x + dx, height + 1.1, z + dz], STEEL))
  solids.push(box([3.8, 0.12, 3.8], [x, height + 2.15, z], '#4d5236', [0.06, 0, 0]))
  // Sacchi di sabbia sul parapetto.
  for (let k = -1.2; k <= 1.2; k += 0.6) solids.push(box([0.56, 0.22, 0.34], [x + k, height + 1.27, z + 1.6], SAND))
  return solids
}

/** Palo con faro da cantiere orientato verso il viale. */
export function floodMast(x: number, z: number, yaw: number): Solid[] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [
    box([0.9, 0.2, 0.9], [x, 0.1, z], STEEL),
    rod([x, 0.2, z], [x, 6.5, z], 0.08, STEEL, 8),
    box([1.4, 0.08, 0.08], [x, 6.5, z], STEEL, [0, yaw, 0]),
    ...[-0.5, 0.5].map((k) => box([0.45, 0.35, 0.3], [x + k * c + 0.2 * s, 6.3, z - k * s + 0.2 * c], '#2a2d2f', [0.4, yaw, 0]))
  ]
}

/** Cartello di distanza: palo e pannello; la cifra la mette una texture a parte. */
export function rangeSign(x: number, z: number): Solid[] {
  return [rod([x, 0, z], [x, 1.8, z], 0.04, STEEL, 6), box([0.9, 0.5, 0.04], [x, 1.75, z], PAINT_WHITE)]
}

/** Cratere: anello di terra smossa e fondo scuro. */
export function crater(x: number, z: number, radius: number): Solid[] {
  return [floorRing(radius * 0.7, radius, [x, 0.014, z], '#4b463f', 24), floorRing(0, radius * 0.7, [x, 0.012, z], '#2f2c29', 24)]
}

/** Piazzola di collaudo: lastra di calcestruzzo all'altezza della piattaforma, piastra d'acciaio e bordo verniciato. */
export function testPad(radius: number, top: number): Solid[] {
  const solids: Solid[] = [
    cylinder(radius + 0.6, top - 0.04, [0, (top - 0.04) / 2, 0], '#8a8780', 8),
    cylinder(radius, 0.04, [0, top - 0.02, 0], '#3a3d40', 32)
  ]
  for (let k = 0; k < 24; k += 1) {
    const angle = (k / 24) * Math.PI * 2
    solids.push(box([0.5, 0.012, 0.22], [Math.cos(angle) * (radius + 0.3), top - 0.03, Math.sin(angle) * (radius + 0.3)], k % 2 === 0 ? PAINT_YELLOW : '#1b1b1a', [0, -angle + Math.PI / 2, 0]))
  }
  return solids
}

/** Segnaletica del viale: tratteggio di mezzeria, bordi del poligono e linee di distanza. */
export function laneMarkings(range: number, halfWidth: number): Solid[] {
  const solids: Solid[] = []
  for (let z = 8; z < range - 1; z += 5) solids.push(floorPatch([0.18, 2.2], [0, 0.011, z], PAINT_WHITE))
  for (const side of [-1, 1]) solids.push(floorPatch([0.2, range + 30], [side * halfWidth, 0.011, range / 2], PAINT_YELLOW))
  for (let z = 10; z < range + 6; z += 10) solids.push(floorPatch([halfWidth * 2, 0.16], [0, 0.012, z], PAINT_WHITE))
  return solids
}
