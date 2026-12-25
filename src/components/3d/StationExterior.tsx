import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getFloorSurface, getWeatheringTexture } from '@/lib/surfaces'
import { useHangarStore } from '@/store/useHangarStore'
import type { Vec3 } from '@/types/mecha'
import { BACK, DOOR_HALF, DOOR_HEIGHT, FRONT, HALF_WIDTH as HW, HEIGHT, behindBackWall } from './hangarShell'
import { box, cone, cylinder, floorPatch, floorRing, mergeSolids, rod, type Solid } from './staticGeometry'

/* ============================================================================
 * Stazione Mech Simulator
 * Fuori dal capannone c'è la base che gli sta attorno: un piazzale di cemento
 * con le vie di rullaggio, le piattaforme d'atterraggio con le navette da
 * sbarco, la torre di controllo con il radar, due hangar gemelli, i portali di
 * montaggio, l'arena di prova, la centrale a fusione con le torri di
 * raffreddamento, la monorotaia sopraelevata, il muro di cinta e le montagne.
 * Si vede dal portone del Titan, aperto.
 *
 * Tutto è luce cotta nel colore per vertice (la stessa di `BAKED_LIGHT`, il sole
 * delle missioni): dentro l'hangar le lampade non illuminano il fuori, e fuori
 * non servono ombre calcolate. Il costo è qualche draw call, nessuna luce.
 * ========================================================================== */


const PANEL = '#c3c8ca'
const PANEL_DARK = '#4d555b'
const FRAME = '#2c3237'
const TEAL = '#2f8597'
const ORANGE = '#cf7a2c'
const GLASS = '#1f3b4a'
const CONCRETE = '#8e908b'
const LINE_YELLOW = '#c9a436'
const LINE_WHITE = '#d6d6cf'
const STEEL = '#59626a'
/** Le montagne sono lontane: il colore della roccia è già mescolato alla foschia. */
const ROCK = '#8f9aa1'
const SNOW = '#e3e8eb'
const SOLAR = '#1d2d3f'

/** Posizioni della base, metri: il portone del Titan guarda verso −z. */
const PAD_MAIN: Vec3 = [0, 0, -78]
const PAD_SIDES: Vec3[] = [[-52, 0, -112], [52, 0, -112]]
const TOWER: Vec3 = [-74, 0, -150]
const ARENA: Vec3 = [96, 0, -176]
const PLANT: Vec3 = [-168, 0, -66]
const TWIN_HANGARS = [-112, 112]
const RAIL_LOOP = { x: 150, zNear: 80, zFar: -240, y: 9 }
const PERIMETER = 300

/**
 * Luce cotta del fuori: lo stesso sole delle missioni, ma con il contrasto di una
 * giornata limpida (cielo più debole, sole più forte), perché qui non ci sono ombre
 * calcolate a separare i volumi.
 */
const SUN = new THREE.Vector3(18, 34, 24).normalize()
const SKY_LIGHT = new THREE.Color('#c9d6e2')
const GROUND_LIGHT = new THREE.Color('#4d4943')
const SUN_LIGHT = new THREE.Color('#fff1de')

function outdoorLight(normal: THREE.Vector3, target: THREE.Color): THREE.Color {
  const w = 0.5 + 0.5 * normal.y
  target.copy(GROUND_LIGHT).lerp(SKY_LIGHT, w).multiplyScalar(0.62)
  const direct = Math.max(0, normal.dot(SUN)) * 2.6
  target.r += SUN_LIGHT.r * direct
  target.g += SUN_LIGHT.g * direct
  target.b += SUN_LIGHT.b * direct
  return target.multiplyScalar(1 / Math.PI)
}

function bakeOutdoor(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const normal = geometry.attributes.normal
  const color = geometry.attributes.color
  const n = new THREE.Vector3()
  const light = new THREE.Color()
  for (let i = 0; i < color.count; i += 1) {
    outdoorLight(n.fromBufferAttribute(normal, i), light)
    color.setXYZ(i, color.getX(i) * light.r, color.getY(i) * light.g, color.getZ(i) * light.b)
  }
  color.needsUpdate = true
  return geometry
}

/** File di pannelli solari su un tetto piano, centrato in (x, z) a quota y. */
function solarRoof(x: number, z: number, y: number, width: number, depth: number): Solid[] {
  const out: Solid[] = []
  for (let px = -width / 2 + 2; px < width / 2 - 1; px += 4.2) {
    for (let pz = -depth / 2 + 2; pz < depth / 2 - 1; pz += 3.2) {
      out.push(box([3.8, 0.12, 2.6], [x + px, y + 0.35, z + pz], SOLAR, [-0.25, 0, 0]))
    }
  }
  return out
}

function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Il tetto del capannone visto da fuori: tre falde e i pannelli solari. Nella vista della stazione si toglie, per far vedere le baie. */
function hangarRoof(): Solid[] {
  const wallH = HEIGHT + 0.6
  const depth = FRONT - BACK
  const midZ = (FRONT + BACK) / 2
  const out: Solid[] = []
  // Tetto a botte ribassata: tre falde.
  out.push(box([HW * 2 + 2, 0.5, depth + 2], [0, wallH + 0.25, midZ], PANEL_DARK))
  out.push(box([HW * 1.2, 0.8, depth + 1.6], [0, wallH + 0.8, midZ], PANEL_DARK))
  out.push(box([HW * 0.5, 0.6, depth + 1.2], [0, wallH + 1.4, midZ], PANEL_DARK))
  for (const side of [-1, 1]) out.push(...solarRoof(side * HW * 0.78, midZ, wallH + 0.5, HW * 0.36, depth - 6))
  return out
}

/** Il guscio del capannone visto da fuori: lamiera chiara, nervature, fascia color petrolio. */
function hangarShell(): Solid[] {
  const t = 0.4
  const wallH = HEIGHT + 0.6
  const depth = FRONT - BACK
  const midZ = (FRONT + BACK) / 2
  const out: Solid[] = []
  // Parete di fondo con il vano del portone.
  const sideWidth = HW - DOOR_HALF
  for (const side of [-1, 1]) {
    out.push(box([sideWidth + t, wallH, t], [side * (DOOR_HALF + sideWidth / 2 + t / 2), wallH / 2, BACK - t / 2 - 0.05], PANEL))
  }
  out.push(box([DOOR_HALF * 2, wallH - DOOR_HEIGHT, t], [0, DOOR_HEIGHT + (wallH - DOOR_HEIGHT) / 2, BACK - t / 2 - 0.05], PANEL))
  // Fianchi e facciata.
  for (const side of [-1, 1]) out.push(box([t, wallH, depth + t * 2], [side * (HW + t / 2 + 0.05), wallH / 2, midZ], PANEL))
  out.push(box([HW * 2 + t * 2, wallH, t], [0, wallH / 2, FRONT + t / 2 + 0.05], PANEL))
  // Fascia petrolio e zoccolo scuro tutt'intorno.
  for (const side of [-1, 1]) {
    out.push(box([0.12, 1.4, depth + 1], [side * (HW + t + 0.1), wallH - 2.4, midZ], TEAL))
    out.push(box([0.12, 1.2, depth + 1], [side * (HW + t + 0.1), 0.6, midZ], FRAME))
    // Nervature verticali ogni 8 m.
    for (let z = BACK + 4; z < FRONT; z += 8) out.push(box([0.3, wallH, 0.5], [side * (HW + t + 0.15), wallH / 2, z], FRAME))
  }
  out.push(box([HW * 2 + 1, 1.4, 0.12], [0, wallH - 2.4, BACK - t - 0.12], TEAL))
  out.push(box([HW * 2 + 1, 1.4, 0.12], [0, wallH - 2.4, FRONT + t + 0.12], TEAL))
  // Il portone del Titan arrotolato sopra il vano, con le guide e il pericolo sugli stipiti.
  out.push(cylinder(1.1, DOOR_HALF * 2 + 1.2, [0, DOOR_HEIGHT + 1.3, BACK - 1.0], FRAME, 18, [0, 0, Math.PI / 2]))
  for (const side of [-1, 1]) {
    out.push(box([0.6, DOOR_HEIGHT + 1, 0.6], [side * (DOOR_HALF + 0.3), (DOOR_HEIGHT + 1) / 2, BACK - 0.5], FRAME))
    out.push(box([0.62, 2.2, 0.62], [side * (DOOR_HALF + 0.3), 1.1, BACK - 0.5], ORANGE))
  }
  return out
}

/** Piazzale: vie di rullaggio dipinte, piattaforme d'atterraggio con la H e i cerchi. */
function apronPaint(): Solid[] {
  const out: Solid[] = []
  const y = 0.03
  // Asse dal portone alla piattaforma principale e oltre.
  for (let z = BACK - 4; z > -260; z -= 7) out.push(floorPatch([0.5, 4], [0, y, z], LINE_YELLOW))
  out.push(floorPatch([0.4, 230], [-DOOR_HALF - 2, y, BACK - 115], LINE_WHITE))
  out.push(floorPatch([0.4, 230], [DOOR_HALF + 2, y, BACK - 115], LINE_WHITE))
  // Raccordi verso le piattaforme laterali e gli hangar gemelli.
  out.push(floorPatch([220, 0.5], [0, y, -112], LINE_YELLOW))
  out.push(floorPatch([220, 0.5], [0, y, -6], LINE_YELLOW))
  for (const pad of [PAD_MAIN, ...PAD_SIDES]) {
    const radius = pad === PAD_MAIN ? 18 : 13
    out.push(floorRing(0, radius, [pad[0], y - 0.01, pad[2]], '#5f6264', 48))
    out.push(floorRing(radius - 1.1, radius - 0.5, [pad[0], y, pad[2]], LINE_WHITE, 48))
    out.push(floorRing(radius * 0.55, radius * 0.55 + 0.4, [pad[0], y, pad[2]], LINE_YELLOW, 40))
    const h = radius * 0.5
    out.push(floorPatch([1.2, h], [pad[0] - h * 0.3, y + 0.005, pad[2]], LINE_WHITE))
    out.push(floorPatch([1.2, h], [pad[0] + h * 0.3, y + 0.005, pad[2]], LINE_WHITE))
    out.push(floorPatch([h * 0.6, 1.2], [pad[0], y + 0.005, pad[2]], LINE_WHITE))
  }
  // Stalli dei mech davanti agli hangar gemelli.
  for (const x of TWIN_HANGARS) {
    for (let k = -2; k <= 2; k += 1) out.push(floorPatch([0.35, 16], [x + k * 9, y, -2], LINE_WHITE))
  }
  return out
}

/** Navetta da sbarco a decollo verticale: fusoliera, cabina, quattro gondole dei motori, gambe. */
function dropship(at: Vec3, yaw: number, scale = 1): Solid[] {
  const s = scale
  const out: Solid[] = []
  const place = (local: Vec3): Vec3 => {
    const c = Math.cos(yaw)
    const n = Math.sin(yaw)
    return [at[0] + (local[0] * c + local[2] * n) * s, at[1] + local[1] * s, at[2] + (-local[0] * n + local[2] * c) * s]
  }
  out.push(box([5.4 * s, 3.4 * s, 16 * s], place([0, 4.2, 0]), PANEL, [0, yaw, 0]))
  out.push(box([4.6 * s, 2.6 * s, 4 * s], place([0, 4.4, 9.4]), PANEL, [0.18, yaw, 0]))
  out.push(box([3.8 * s, 1.1 * s, 2.4 * s], place([0, 5.4, 10.4]), GLASS, [0.32, yaw, 0]))
  out.push(box([5.6 * s, 0.6 * s, 14 * s], place([0, 2.6, -0.5]), PANEL_DARK, [0, yaw, 0]))
  out.push(box([5.5 * s, 0.4 * s, 16.2 * s], place([0, 5.2, 0]), TEAL, [0, yaw, 0]))
  // Ali corte e gondole orientabili.
  out.push(box([16 * s, 0.5 * s, 4 * s], place([0, 4.8, -2]), PANEL_DARK, [0, yaw, 0]))
  for (const x of [-7.4, 7.4]) {
    for (const z of [-3.5, 3.5]) {
      out.push(cylinder(1.3 * s, 3.2 * s, place([x, 4.6, z * 0.6 - 1.5]), FRAME, 14))
      out.push(cylinder(1.0 * s, 0.3 * s, place([x, 2.9, z * 0.6 - 1.5]), '#1a1d20', 14))
    }
  }
  // Pinne di coda e rampa posteriore abbassata.
  out.push(box([0.4 * s, 3 * s, 3 * s], place([0, 7.1, -6.6]), PANEL, [0, yaw, 0]))
  out.push(box([4.6 * s, 0.3 * s, 5 * s], place([0, 1.2, -9.6]), PANEL_DARK, [-0.45, yaw, 0]))
  for (const x of [-2.2, 2.2]) for (const z of [-5, 5]) out.push(rod(place([x, 2.6, z]), place([x * 1.2, 0, z * 1.05]), 0.18 * s, FRAME, 6))
  out.push(box([0.8 * s, 0.4 * s, 3 * s], place([2.75, 4.2, 3]), ORANGE, [0, yaw, 0]))
  return out
}

/** Torre di controllo: fusto, terrazza vetrata inclinata, tetto, antenne. Il radar gira a parte. */
function controlTower(): Solid[] {
  const [x, , z] = TOWER
  const out: Solid[] = [
    cylinder(5.5, 2, [x, 1, z], FRAME, 24),
    cone(3.2, 4.6, 40, [x, 21, z], PANEL, 24),
    box([0.6, 38, 1.4], [x + 3.6, 20, z], TEAL),
    cone(9.5, 6.5, 3, [x, 42.5, z], PANEL_DARK, 28),
    cone(10.5, 9.5, 5, [x, 46.5, z], GLASS, 28),
    cone(8, 10.8, 1.2, [x, 49.6, z], PANEL, 28),
    cylinder(4, 2.2, [x, 51.3, z], PANEL_DARK, 20),
    rod([x + 2, 52, z], [x + 2, 62, z], 0.18, STEEL, 6),
    rod([x - 2, 52, z + 1], [x - 2, 58, z + 1], 0.14, STEEL, 6)
  ]
  // Montanti della terrazza.
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2
    out.push(rod([x + Math.cos(a) * 9.6, 44, z + Math.sin(a) * 9.6], [x + Math.cos(a) * 10.5, 49, z + Math.sin(a) * 10.5], 0.18, FRAME, 4))
  }
  // Edificio basso dei servizi ai piedi della torre.
  out.push(box([26, 7, 14], [x + 10, 3.5, z + 14], PANEL))
  out.push(box([26.4, 1.2, 14.4], [x + 10, 7.4, z + 14], PANEL_DARK))
  out.push(box([22, 2, 0.2], [x + 10, 4.5, z + 21.1], GLASS))
  return out
}

/** Due hangar gemelli ai lati, con il portone chiuso e il numero di baia a strisce. */
function twinHangars(): Solid[] {
  const out: Solid[] = []
  for (const x of TWIN_HANGARS) {
    const z = -40
    out.push(box([52, 18, 60], [x, 9, z], PANEL))
    out.push(box([54, 0.8, 62], [x, 18.4, z], PANEL_DARK))
    out.push(box([30, 1.2, 62], [x, 19.2, z], PANEL_DARK))
    out.push(...solarRoof(x, z, 19.8, 28, 56))
    out.push(box([22, 14, 0.4], [x, 7, z + 30.2], FRAME))
    for (let y = 1; y < 14; y += 1.4) out.push(box([21.6, 0.18, 0.2], [x, y, z + 30.45], STEEL))
    out.push(box([52.4, 1.4, 60.4], [x, 15.4, z], TEAL))
    for (const side of [-1, 1]) out.push(box([0.6, 15, 0.6], [x + side * 11.6, 7.5, z + 30.3], ORANGE))
    // Torri di servizio dei mech davanti al portone.
    for (const side of [-1, 1]) {
      const tx = x + side * 18
      out.push(box([1.2, 14, 1.2], [tx, 7, z + 38], FRAME))
      out.push(box([4, 0.3, 4], [tx, 9, z + 38], STEEL))
      out.push(box([4, 0.3, 4], [tx, 13, z + 38], STEEL))
      out.push(rod([tx, 13.5, z + 38], [tx - side * 4, 11, z + 38], 0.12, '#1b1e21', 6))
    }
  }
  return out
}

/** Portali di montaggio: telai a ponte gialli sopra due stalli all'aperto. */
function gantries(): Solid[] {
  const out: Solid[] = []
  for (const x of [-46, 46]) {
    const z = -58
    for (const side of [-1, 1]) {
      out.push(box([1.2, 22, 1.2], [x + side * 8, 11, z - 6], ORANGE))
      out.push(box([1.2, 22, 1.2], [x + side * 8, 11, z + 6], ORANGE))
      out.push(box([1, 1, 12], [x + side * 8, 21.5, z], ORANGE))
      for (let y = 4; y < 21; y += 5) out.push(rod([x + side * 8, y, z - 6], [x + side * 8, y + 5, z + 6], 0.12, FRAME, 4))
    }
    out.push(box([18, 1.6, 1.6], [x, 22.5, z], ORANGE))
    out.push(box([2.4, 1.6, 3], [x - 2, 21.4, z], FRAME))
    out.push(rod([x - 2, 20.6, z], [x - 2, 12, z], 0.06, '#1b1e21', 4))
    out.push(floorPatch([16, 12], [x, 0.04, z], '#6a6c6b'))
  }
  return out
}

/** Arena di prova: anello di muri antiscoppio, gradinate di osservazione, bunker di controllo. */
function arena(): Solid[] {
  const [x, , z] = ARENA
  const out: Solid[] = []
  const segments = 28
  for (let k = 0; k < segments; k += 1) {
    if (k === 0 || k === 1) continue // varco d'ingresso verso il piazzale
    const a = (k / segments) * Math.PI * 2
    const r = 46
    out.push(box([10.6, 8, 2.2], [x + Math.cos(a) * r, 4, z + Math.sin(a) * r], k % 2 ? PANEL : PANEL_DARK, [0, -a + Math.PI / 2, 0]))
    out.push(box([10.6, 0.6, 2.6], [x + Math.cos(a) * r, 8.3, z + Math.sin(a) * r], ORANGE, [0, -a + Math.PI / 2, 0]))
  }
  out.push(floorRing(0, 45, [x, 0.035, z], '#7d7563', 48))
  for (let ring = 12; ring < 45; ring += 11) out.push(floorRing(ring, ring + 0.4, [x, 0.04, z], LINE_WHITE, 48))
  // Ripari e sagome di bersaglio dentro l'arena.
  const random = seeded(7)
  for (let k = 0; k < 9; k += 1) {
    const a = random() * Math.PI * 2
    const r = 8 + random() * 30
    out.push(box([4 + random() * 4, 2.4 + random() * 2, 1.4], [x + Math.cos(a) * r, 1.6, z + Math.sin(a) * r], k % 3 ? '#8a8577' : '#5b5f62', [0, random() * Math.PI, 0]))
  }
  // Bunker con le feritoie e la gradinata coperta sul lato verso la base.
  out.push(box([18, 6, 8], [x - 30, 3, z + 44], FRAME))
  out.push(box([16, 1.2, 0.2], [x - 30, 4.4, z + 48.1], GLASS))
  out.push(box([40, 10, 10], [x + 8, 5, z + 58], PANEL))
  out.push(box([40, 2.6, 0.3], [x + 8, 7, z + 52.9], GLASS))
  out.push(box([42, 0.8, 13], [x + 8, 10.4, z + 57], PANEL_DARK))
  return out
}

/** Centrale a fusione: cupola del reattore, due torri di raffreddamento, condotte. */
function powerPlant(): Solid[] {
  const [x, , z] = PLANT
  const out: Solid[] = []
  const dome = new THREE.SphereGeometry(20, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)
  out.push({ geometry: dome, position: [x, 6, z], color: PANEL })
  out.push(cylinder(20.4, 6, [x, 3, z], PANEL_DARK, 28))
  out.push(cylinder(20.6, 1.2, [x, 6.4, z], TEAL, 28))
  for (const dz of [-38, 38]) {
    out.push(cone(9, 13, 30, [x - 10, 15, z + dz], '#b9bcbb', 24))
    out.push(cone(10, 9, 6, [x - 10, 33, z + dz], '#aeb1b0', 24))
    out.push(rod([x, 4, z + dz * 0.45], [x - 10, 4, z + dz * 0.75], 1.2, STEEL, 10))
  }
  out.push(box([24, 10, 18], [x + 30, 5, z], PANEL))
  out.push(box([24.4, 1, 18.4], [x + 30, 10.5, z], PANEL_DARK))
  // Linea elettrica verso la base: tralicci.
  for (let k = 0; k < 4; k += 1) {
    const tx = x + 48 + k * 22
    out.push(box([0.8, 24, 0.8], [tx, 12, z + 30], STEEL))
    out.push(box([10, 0.5, 0.5], [tx, 23, z + 30], STEEL))
  }
  return out
}

/** Monorotaia sopraelevata attorno alla base, sui suoi piloni. */
function monorail(): Solid[] {
  const { x, zNear, zFar, y } = RAIL_LOOP
  const out: Solid[] = []
  const corners: Vec3[] = [[-x, y, zNear], [x, y, zNear], [x, y, zFar], [-x, y, zFar]]
  for (let k = 0; k < 4; k += 1) {
    const a = corners[k]
    const b = corners[(k + 1) % 4]
    const length = Math.hypot(b[0] - a[0], b[2] - a[2])
    const mid: Vec3 = [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2]
    const along = Math.atan2(b[0] - a[0], b[2] - a[2])
    out.push(box([1.6, 1.4, length + 1.6], mid, PANEL_DARK, [0, along, 0]))
    out.push(box([0.5, 0.5, length], [mid[0], y + 0.9, mid[2]], STEEL, [0, along, 0]))
    const steps = Math.floor(length / 24)
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps
      const px = a[0] + (b[0] - a[0]) * t
      const pz = a[2] + (b[2] - a[2]) * t
      out.push(box([1.1, y - 0.7, 1.1], [px, (y - 0.7) / 2, pz], PANEL))
      out.push(box([3.2, 0.6, 1.6], [px, y - 0.9, pz], PANEL_DARK, [0, along, 0]))
    }
  }
  // Stazione della monorotaia davanti alla torre.
  out.push(box([30, 0.8, 10], [-x + 0.5, y - 1.4, -60], PANEL))
  out.push(box([30, 0.4, 11], [-x + 0.5, y + 4.4, -60], PANEL_DARK))
  for (const dz of [-13, 13]) out.push(box([0.5, 5.8, 0.5], [-x + 4.5, y + 1.5, -60 + dz], FRAME))
  return out
}

/** Muro di cinta a lastre inclinate con le torrette di guardia e i fari. */
function perimeter(): Solid[] {
  const out: Solid[] = []
  const segments = 64
  for (let k = 0; k < segments; k += 1) {
    const a = (k / segments) * Math.PI * 2
    const cx = Math.cos(a) * PERIMETER
    const cz = Math.sin(a) * PERIMETER - 80
    out.push(box([30, 7, 2], [cx, 3.5, cz], k % 2 ? '#a8aaa5' : '#9b9d98', [0.08, -a + Math.PI / 2, 0]))
    if (k % 8 === 0) {
      out.push(box([5, 12, 5], [cx, 6, cz], PANEL))
      out.push(box([6, 2, 6], [cx, 12.6, cz], GLASS))
      out.push(box([6.4, 0.6, 6.4], [cx, 13.9, cz], PANEL_DARK))
    }
  }
  return out
}

/** Pali dei fari del piazzale. */
function floodlights(): Solid[] {
  const out: Solid[] = []
  const spots: Array<[number, number]> = [[-28, -40], [28, -40], [-28, -150], [28, -150], [-80, -20], [80, -20], [140, -110], [-140, -130]]
  for (const [x, z] of spots) {
    out.push(cylinder(0.35, 24, [x, 12, z], STEEL, 8))
    out.push(box([3.4, 1.2, 1.2], [x, 24.4, z], FRAME))
    out.push(box([3, 0.9, 0.1], [x, 24.4, z + 0.62], '#dfe3e0'))
  }
  return out
}

/** Fuori dal muro di cinta: prato secco e terra battuta fino alle montagne. */
function outskirts(): Solid[] {
  const out: Solid[] = [floorRing(PERIMETER + 4, 900, [0, -0.01, -80], '#7b7a5c', 64)]
  const random = seeded(11)
  for (let k = 0; k < 40; k += 1) {
    const a = random() * Math.PI * 2
    const r = PERIMETER + 30 + random() * 380
    out.push(floorPatch([30 + random() * 80, 20 + random() * 60], [Math.cos(a) * r, 0.0, Math.sin(a) * r - 80], random() > 0.5 ? '#6d6c50' : '#8a8466', random() * Math.PI))
  }
  // Zone d'asfalto scuro: le vie di rullaggio e il piazzale delle navette.
  out.push(floorPatch([46, 220], [0, 0.01, -140], '#6b6d6c'))
  out.push(floorPatch([260, 30], [0, 0.012, -112], '#6b6d6c'))
  return out
}

/** Montagne all'orizzonte: coni bassi e irregolari, sbiancati dalla distanza, con la neve in cima. */
function mountains(): Solid[] {
  const out: Solid[] = []
  const random = seeded(42)
  for (let k = 0; k < 34; k += 1) {
    const a = (k / 34) * Math.PI * 2 + random() * 0.1
    const r = 520 + random() * 140
    const height = 60 + random() * 120
    const base = height * (1.3 + random() * 0.6)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r - 80
    const geometry = new THREE.ConeGeometry(base, height, 6 + Math.floor(random() * 3), 1)
    out.push({ geometry, position: [x, height / 2 - 2, z], rotation: [0, random() * Math.PI, 0], color: ROCK })
    const cap = new THREE.ConeGeometry(base * 0.28, height * 0.28, 6, 1)
    out.push({ geometry: cap, position: [x, height * 0.86 - 2, z], rotation: [0, random() * Math.PI, 0], color: SNOW })
  }
  return out
}

/** Cielo: cupola a gradiente, chiara all'orizzonte e azzurra allo zenit, che segue la camera. */
function skyGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 32, 16)
  const zenith = new THREE.Color('#6d9cc4')
  const horizon = new THREE.Color('#d8e1e6')
  const ground = new THREE.Color('#a9acaa')
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < geometry.attributes.position.count; i += 1) {
    const y = geometry.attributes.position.getY(i)
    if (y >= 0) c.copy(horizon).lerp(zenith, Math.pow(y, 0.55))
    else c.copy(horizon).lerp(ground, Math.min(1, -y * 4))
    c.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

/**
 * Ordine di disegno: il fuori va dopo l'hangar (che usa 1–3), così dall'interno i
 * pixel coperti dalle pareti vengono scartati dal test di profondità invece di
 * essere colorati due volte. Il cielo per ultimo: riempie solo ciò che resta vuoto.
 */
const OUTSIDE = 4
const SKY = 5

const HANGAR_FAR = 900
/** Nella vista della stazione le pareti del capannone si abbassano a questa frazione: si vede dentro. */
const CUTAWAY = 0.3
const SKY_RADIUS = 0.82

export function StationExterior() {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const sky = useRef<THREE.Mesh>(null)
  const radar = useRef<THREE.Group>(null)
  const walls = useRef<THREE.Mesh>(null)
  const beacon = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff3b2f', fog: false, toneMapped: false }), [])
  const weathering = getWeatheringTexture()
  const station = useHangarStore((state) => state.cameraMode === 'station')

  const geometry = useMemo(
    () =>
      bakeOutdoor(
        mergeSolids([
          ...dropship([PAD_MAIN[0], 0, PAD_MAIN[2]], 0.35),
          ...dropship([PAD_SIDES[0][0], 0, PAD_SIDES[0][2]], -0.6, 0.8),
          ...controlTower(),
          ...twinHangars(),
          ...gantries(),
          ...arena(),
          ...powerPlant(),
          ...monorail(),
          ...perimeter(),
          ...floodlights()
        ])
      ),
    []
  )
  // Pareti e tetto del capannone sono pezzi a parte: nella vista della stazione il tetto si toglie e le pareti si abbassano a mezzo taglio.
  const shell = useMemo(() => bakeOutdoor(mergeSolids(hangarShell())), [])
  const roof = useMemo(() => bakeOutdoor(mergeSolids(hangarRoof())), [])
  const paint = useMemo(() => bakeOutdoor(mergeSolids([...outskirts(), ...apronPaint()])), [])
  const far = useMemo(() => bakeOutdoor(mergeSolids(mountains())), [])
  const skyDome = useMemo(() => skyGeometry(), [])
  const ground = useMemo(() => {
    const map = getFloorSurface().map.clone()
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.set(1400 / 14, 1400 / 14)
    map.needsUpdate = true
    const lit = outdoorLight(new THREE.Vector3(0, 1, 0), new THREE.Color())
    return { map, color: new THREE.Color(CONCRETE).multiply(lit) }
  }, [])
  const beacons = useMemo(() => [[TOWER[0] + 2, 62.3, TOWER[2]], [TOWER[0], 52.6, TOWER[2]], [ARENA[0] - 30, 6.4, ARENA[2] + 44]] as Vec3[], [])

  // Dal portone si vede fino alle prime montagne.
  useEffect(() => {
    const previous = camera.far
    camera.far = HANGAR_FAR
    camera.updateProjectionMatrix()
    return () => {
      camera.far = previous
      camera.updateProjectionMatrix()
    }
  }, [camera])

  useFrame((state, delta) => {
    if (sky.current) {
      sky.current.position.copy(state.camera.position)
      sky.current.scale.setScalar(state.camera.far * SKY_RADIUS)
    }
    if (radar.current) radar.current.rotation.y += delta * 0.9
    if (walls.current) walls.current.visible = !behindBackWall(state.camera)
    const t = state.clock.elapsedTime % 1.6
    beacon.color.set(t < 0.18 ? '#ff3b2f' : '#3a1210')
  })

  return (
    <group name="station">
      <mesh ref={sky} geometry={skyDome} renderOrder={SKY} frustumCulled={false}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, -80]} renderOrder={OUTSIDE}>
        <planeGeometry args={[1400, 1400]} />
        <meshBasicMaterial fog={false} map={ground.map} color={ground.color} />
      </mesh>
      <mesh geometry={paint} renderOrder={OUTSIDE}>
        <meshBasicMaterial fog={false} vertexColors polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh geometry={geometry} renderOrder={OUTSIDE}>
        <meshBasicMaterial fog={false} vertexColors map={weathering} />
      </mesh>
      <mesh ref={walls} geometry={shell} renderOrder={OUTSIDE} scale={[1, station ? CUTAWAY : 1, 1]}>
        <meshBasicMaterial fog={false} vertexColors map={weathering} />
      </mesh>
      <mesh geometry={roof} renderOrder={OUTSIDE} visible={!station}>
        <meshBasicMaterial fog={false} vertexColors map={weathering} />
      </mesh>
      <mesh geometry={far} renderOrder={OUTSIDE}>
        <meshBasicMaterial vertexColors fog={false} />
      </mesh>
      {/* Radar della torre di controllo. */}
      <group ref={radar} position={[TOWER[0] - 2, 58.4, TOWER[2] + 1]}>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[7, 1.6, 0.4]} />
          <meshBasicMaterial fog={false} color={new THREE.Color(PANEL).multiply(outdoorLight(new THREE.Vector3(0, 0, 1), new THREE.Color()))} />
        </mesh>
      </group>
      {beacons.map((position, index) => (
        <mesh key={index} position={position} material={beacon}>
          <sphereGeometry args={[0.45, 10, 8]} />
        </mesh>
      ))}
    </group>
  )
}
