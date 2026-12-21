import * as THREE from 'three'
import type { ChassisStyle, Vec3 } from '@/types/mecha'
import { getPrismGeometry, type PrismSpec } from '../parts/Armor'
import type { PilotProfile } from '@/data/crew'
import { paintFigure, pilotPalette } from '../figures'
import { box, cylinder, mergeSolids, rod, type Solid } from '../staticGeometry'

/* ============================================================================
 * Abitacolo
 * L'interno della cabina attorno agli occhi del pilota, che sono l'origine.
 * +Z è avanti, +Y in alto; guardando avanti la destra del pilota è −X. È
 * grande quanto una cabina vera su qualunque mech, Titan compreso: dentro c'è
 * sempre una persona. La luce è cotta nei vertici: entra dal parabrezza e
 * dagli schermi, e non costa nulla a ogni fotogramma.
 * ========================================================================== */

const SHELL = '#454c50'
const PANEL = '#2b3034'
const DARK = '#171a1d'
const RUBBER = '#0d0f10'
const METAL = '#8d949a'
const YELLOW = '#b8923a'
const RED = '#9c3128'
const SUIT = '#3b4238'
const STRAP = '#6b6348'

export interface ScreenFrame {
  position: Vec3
  yaw: number
  /** Inclinazione verso l'alto, radianti. */
  tilt: number
  size: [number, number]
}

/** Un riquadro spostato di lato e in alto rispetto a un altro, sullo stesso piano: `x` positivo verso la destra del pilota. */
function beside({ position, yaw, tilt }: ScreenFrame, x: number, y: number, size: [number, number]): ScreenFrame {
  const shift = new THREE.Vector3(x, y, 0).applyEuler(screenRotation({ position, yaw, tilt, size }))
  return { position: shift.add(new THREE.Vector3(...position)).toArray() as Vec3, yaw, tilt, size }
}

/**
 * Schermi in cima ai braccioli, sotto la linea dello sguardo: a sinistra del pilota (+X)
 * integrità e mappa, a destra le armi. Davanti non c'è nulla.
 */
export const SCREENS: Record<'condition' | 'navigation' | 'armament', ScreenFrame> = {
  condition: { position: [0.7, -0.325, 0.78], yaw: 0.72, tilt: 0.36, size: [0.3, 0.208] },
  navigation: { position: [0.385, -0.355, 0.92], yaw: 0.4, tilt: 0.36, size: [0.26, 0.18] },
  armament: { position: [-0.7, -0.325, 0.78], yaw: -0.72, tilt: 0.36, size: [0.3, 0.208] }
}
/** Le sei spie, tre per lato, sotto gli schermi esterni. */
export const CAUTION_FRAMES: [ScreenFrame, ScreenFrame] = [beside(SCREENS.condition, 0, -0.148, [0.3, 0.034]), beside(SCREENS.armament, 0, -0.148, [0.3, 0.034])]
/** Pannello dei quadranti, simmetrico alla mappa. */
const DIAL_PANEL: ScreenFrame = { position: [-0.425, -0.355, 0.91], yaw: -0.43, tilt: 0.36, size: [0.2, 0.18] }
/** Quadranti analogici: si leggono anche con gli schermi spenti. */
export const DIALS: Array<{ id: 'speed' | 'heat' | 'fuel' | 'battery'; frame: ScreenFrame }> = [
  { id: 'fuel', frame: beside(DIAL_PANEL, -0.049, 0.045, [0.078, 0.078]) },
  { id: 'battery', frame: beside(DIAL_PANEL, 0.049, 0.045, [0.078, 0.078]) },
  { id: 'heat', frame: beside(DIAL_PANEL, -0.049, -0.045, [0.078, 0.078]) },
  { id: 'speed', frame: beside(DIAL_PANEL, 0.049, -0.045, [0.078, 0.078]) }
]
/** Quadretto delle armi e dei fumogeni, a destra, e orologio di missione, a sinistra: sotto le spie. */
export const SIDE_FRAMES: Record<'stores' | 'clock', ScreenFrame> = {
  stores: beside(SCREENS.armament, 0, -0.22, [0.19, 0.075]),
  clock: beside(SCREENS.condition, 0, -0.22, [0.19, 0.075])
}
/** Ventilatore orientabile a destra, dietro il montante: fuori dal vetro. */
export const FAN: ScreenFrame = { position: [-0.72, 0.34, 0.06], yaw: -1.3, tilt: -0.25, size: [0.1, 0.1] }

/** Base delle due cloche, in punta ai braccioli: la sinistra guida, la destra mira e spara. */
export const STICK_BASE: Vec3 = [0.42, -0.6, 0.62]

/** Orientamento di uno schermo: il piano guarda il pilota. */
export function screenRotation({ yaw, tilt }: ScreenFrame): THREE.Euler {
  return new THREE.Euler(-tilt, Math.PI + yaw, 0, 'YXZ')
}

function prism(spec: PrismSpec, position: Vec3, color: string, rotation?: Vec3): Solid {
  return { geometry: getPrismGeometry(spec).clone(), position, rotation, color }
}

/** Montante a sezione rettangolare steso fra due punti. */
function beam(from: Vec3, to: Vec3, width: number, depth: number, color: string): Solid {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const direction = new THREE.Vector3().subVectors(b, a)
  const geometry = getPrismGeometry({ bottom: [width, depth], top: [width, depth], height: direction.length() }).clone()
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()))
  return { geometry, position: a.add(b).multiplyScalar(0.5).toArray() as Vec3, color }
}

/** Fonde i solidi dopo averli resi compatibili: i prismi non hanno indici, le primitive sì. */
function merge(solids: Solid[]): THREE.BufferGeometry {
  return mergeSolids(solids.map((solid) => (solid.geometry.index ? { ...solid, geometry: solid.geometry.toNonIndexed() } : solid)))
}

/** Luce del giorno dal parabrezza, un poco dai lati, il chiarore azzurro degli schermi. */
export function light(geometry: THREE.BufferGeometry, offset: Vec3 = [0, 0, 0]): THREE.BufferGeometry {
  const { position, normal, color } = geometry.attributes
  const lamps: Array<{ at: THREE.Vector3; tint: THREE.Color; power: number; reach: number }> = [
    { at: new THREE.Vector3(0, 0.35, 1.5), tint: new THREE.Color('#e6ecef'), power: 4.6, reach: 1.1 },
    { at: new THREE.Vector3(1.3, 0.4, 0.5), tint: new THREE.Color('#dfe6ea'), power: 2, reach: 0.8 },
    { at: new THREE.Vector3(-1.3, 0.4, 0.5), tint: new THREE.Color('#dfe6ea'), power: 2, reach: 0.8 },
    { at: new THREE.Vector3(0, -0.3, 0.5), tint: new THREE.Color('#63cdf0'), power: 0.6, reach: 0.35 }
  ]
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  const ray = new THREE.Vector3()
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i).add(ray.set(...offset))
    n.fromBufferAttribute(normal, i)
    // In basso e dietro la luce non arriva quasi.
    const depth = THREE.MathUtils.clamp(0.55 + p.y * 0.35 + p.z * 0.25, 0.22, 1)
    const sum = [0.42 * depth, 0.44 * depth, 0.47 * depth]
    for (const { at, tint, power, reach } of lamps) {
      ray.subVectors(at, p)
      const distance = ray.length()
      const facing = Math.max(0, n.dot(ray.divideScalar(distance)))
      const amount = (facing * power * depth) / (1 + (distance / reach) ** 2)
      sum[0] += tint.r * amount
      sum[1] += tint.g * amount
      sum[2] += tint.b * amount
    }
    color.setXYZ(i, color.getX(i) * sum[0], color.getY(i) * sum[1], color.getZ(i) * sum[2])
  }
  return geometry
}

/** Cornice di uno schermo con i tasti sui lati, nel sistema dello schermo. */
function bezel(frame: ScreenFrame): Solid[] {
  const [w, h] = frame.size
  const solids: Solid[] = [
    box([w + 0.07, h + 0.07, 0.03], [0, 0, -0.022], DARK),
    box([w + 0.07, 0.03, 0.03], [0, h / 2 + 0.018, 0.002], PANEL),
    box([w + 0.07, 0.03, 0.03], [0, -h / 2 - 0.018, 0.002], PANEL),
    box([0.03, h + 0.07, 0.03], [w / 2 + 0.018, 0, 0.002], PANEL),
    box([0.03, h + 0.07, 0.03], [-w / 2 - 0.018, 0, 0.002], PANEL)
  ]
  for (let k = 0; k < 5; k += 1) {
    const x = (k - 2) * w * 0.19
    solids.push(box([0.026, 0.013, 0.012], [x, -h / 2 - 0.018, 0.02], METAL), box([0.026, 0.013, 0.012], [x, h / 2 + 0.018, 0.02], METAL))
  }
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...frame.position), new THREE.Quaternion().setFromEuler(screenRotation(frame)), new THREE.Vector3(1, 1, 1))
  for (const solid of solids) {
    solid.geometry.translate(...solid.position).applyMatrix4(matrix)
    solid.position = [0, 0, 0]
  }
  return solids
}

/** Porta al suo posto un gruppo descritto nel sistema di uno schermo: +X è la destra del pilota, +Z verso di lui. */
function mounted(frame: ScreenFrame, solids: Solid[]): Solid[] {
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...frame.position), new THREE.Quaternion().setFromEuler(screenRotation(frame)), new THREE.Vector3(1, 1, 1))
  for (const solid of solids) {
    const [rx, ry, rz] = solid.rotation ?? [0, 0, 0]
    solid.geometry.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))).translate(...solid.position).applyMatrix4(matrix)
    solid.position = [0, 0, 0]
    solid.rotation = undefined
  }
  return solids
}

/** Tubo corrugato: una curva con gli anelli. */
function hose(points: Vec3[], radius: number, color: string): Solid[] {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
  const solids: Solid[] = [{ geometry: new THREE.TubeGeometry(curve, 28, radius, 10), position: [0, 0, 0], color }]
  const rings = Math.round(curve.getLength() / (radius * 1.5))
  for (let k = 0; k <= rings; k += 1) {
    const at = curve.getPointAt(k / rings)
    const geometry = new THREE.TorusGeometry(radius, radius * 0.2, 5, 12)
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(k / rings)))
    solids.push({ geometry, position: at.toArray() as Vec3, color })
  }
  return solids
}

/**
 * Le cose di chi ci lavora: strumenti di riserva, estintore, quadro dei
 * fusibili, tubo dell'aria, tazza, lista dei controlli, cavi sotto la plancia.
 * Ogni oggetto sta dove una mano lo raggiungerebbe.
 */
function furnishings(): Solid[] {
  const solids: Solid[] = []
  const add = (...items: Solid[]) => solids.push(...items)
  const across: Vec3 = [Math.PI / 2, 0, 0]

  // Alloggi dei quadranti, con la ghiera e quattro viti.
  for (const { frame } of DIALS) {
    const r = frame.size[0] / 2
    add(
      ...mounted(frame, [
        cylinder(r + 0.008, 0.05, [0, 0, -0.029], DARK, 22, across),
        { geometry: new THREE.TorusGeometry(r + 0.003, 0.0045, 8, 28), position: [0, 0, 0.002], color: METAL },
        ...[0, 1, 2, 3].map((k) => cylinder(0.0035, 0.004, [Math.cos(k * 1.571 + 0.785) * (r + 0.006), Math.sin(k * 1.571 + 0.785) * (r + 0.006), 0.004], '#5d6367', 6, across))
      ])
    )
  }
  add(...mounted(DIAL_PANEL, [box([0.21, 0.2, 0.03], [0, 0, -0.03], DARK), box([0.2, 0.19, 0.006], [0, 0, -0.013], PANEL)]))
  for (const s of [-1, 1]) {
    // Viti sui bordi delle ali e dei pannelli laterali.
    for (let k = 0; k < 7; k += 1) add(cylinder(0.005, 0.004, [s * 0.862, -0.36, -0.7 + k * 0.26], METAL, 6, [0, 0, Math.PI / 2]), cylinder(0.005, 0.004, [s * 0.862, -1.05, -0.7 + k * 0.26], METAL, 6, [0, 0, Math.PI / 2]))
    // Gomito e braccio del pilota, fino alla spalla.
    add(
      { geometry: new THREE.SphereGeometry(0.058, 18, 12), position: [s * 0.4, -0.685, 0.115], color: SUIT },
      rod([s * 0.4, -0.685, 0.115], [s * 0.27, -0.27, -0.26], 0.06, SUIT, 18),
      { geometry: new THREE.SphereGeometry(0.085, 18, 12), position: [s * 0.25, -0.25, -0.28], color: SUIT },
      box([0.1, 0.07, 0.012], [s * 0.35, -0.45, 0], STRAP, [-0.6, s * 0.3, 0])
    )
    // Pareti: due canaline con i collari, la scatola di derivazione, la rete portaoggetti.
    for (const y of [-0.33, -0.375]) {
      add(rod([s * 0.852, y, 0.7], [s * 0.852, y, -0.8], 0.011, y < -0.35 ? '#5b4630' : RUBBER, 8))
      for (let k = 0; k < 6; k += 1) add(box([0.03, 0.03, 0.014], [s * 0.852, y, 0.62 - k * 0.26], METAL))
    }
    add(prism({ bottom: [0.05, 0.16], top: [0.04, 0.14], height: 0.12 }, [s * 0.85, -0.46, 0.52], SHELL), rod([s * 0.845, -0.4, 0.52], [s * 0.852, -0.375, 0.52], 0.009, RUBBER, 6))
    for (const dz of [-0.06, 0.06]) for (const dy of [-0.045, 0.045]) add(cylinder(0.005, 0.006, [s * 0.822, -0.46 + dy, 0.52 + dz], METAL, 6, [0, 0, Math.PI / 2]))
    for (let k = 0; k < 7; k += 1) add(rod([s * 0.842, -0.5, 0.3 - k * 0.055], [s * 0.835, -0.64, 0.27 - k * 0.055], 0.0025, STRAP, 4), rod([s * 0.842, -0.5, 0.27 - k * 0.055], [s * 0.835, -0.64, 0.3 - k * 0.055], 0.0025, STRAP, 4))
    add(rod([s * 0.842, -0.5, 0.32], [s * 0.842, -0.5, -0.08], 0.005, STRAP, 6), rod([s * 0.835, -0.64, 0.32], [s * 0.835, -0.64, -0.08], 0.005, STRAP, 6))
    // Spallacci dell'imbracatura.
    add(beam([s * 0.11, -0.12, -0.52], [s * 0.13, -0.46, -0.2], 0.045, 0.008, STRAP), box([0.052, 0.034, 0.014], [s * 0.12, -0.34, -0.3], METAL, [-0.75, 0, 0]))
  }

  // Sinistra: quadranti delle manette, tazza nel suo anello, quadro dei fusibili.
  add(
    prism({ bottom: [0.12, 0.2], top: [0.1, 0.16], height: 0.05 }, [0.71, -0.55, -0.16], DARK),
    ...[0, 1].flatMap((k) => [rod([0.685 + k * 0.05, -0.53, -0.16], [0.685 + k * 0.05, -0.42, -0.11 + k * 0.02], 0.006, METAL, 8), cylinder(0.014, 0.036, [0.685 + k * 0.05, -0.415, -0.108 + k * 0.02], k ? RED : YELLOW, 12, [0, 0, Math.PI / 2])]),
    { geometry: new THREE.TorusGeometry(0.04, 0.005, 6, 18), position: [0.79, -0.53, 0.34], rotation: [Math.PI / 2, 0, 0], color: METAL },
    cylinder(0.034, 0.085, [0.79, -0.525, 0.34], '#8e9488', 18),
    cylinder(0.03, 0.004, [0.79, -0.487, 0.34], '#2a1a12', 16),
    { geometry: new THREE.TorusGeometry(0.02, 0.005, 6, 12, Math.PI), position: [0.79, -0.525, 0.302], rotation: [0, Math.PI / 2, -Math.PI / 2], color: '#8e9488' }
  )
  for (let row = 0; row < 5; row += 1) for (let k = 0; k < 9; k += 1) add(cylinder(0.009, 0.014, [0.81 - (0.17 + row * 0.055) * 0.21 + 0.004, 0.03 + row * 0.055, -0.2 - k * 0.055], (row * 9 + k) % 13 === 4 ? RED : DARK, 8, [0, 0, Math.PI / 2 + 0.21]))

  // Carte arrotolate nella rete di sinistra, cassetta del pronto soccorso a destra.
  add(
    rod([0.825, -0.46, 0.22], [0.82, -0.63, 0.16], 0.019, '#b9b39d', 12),
    rod([0.826, -0.45, 0.17], [0.822, -0.63, 0.2], 0.015, '#8f9aa0', 12),
    box([0.05, 0.13, 0.18], [-0.848, -0.46, 0.4], '#4c5b40'),
    box([0.004, 0.07, 0.024], [-0.821, -0.46, 0.4], '#d9d6c8'),
    box([0.004, 0.024, 0.07], [-0.821, -0.46, 0.4], '#d9d6c8')
  )

  // Destra: estintore nella sua staffa, tastierino radio, torcia.
  add(
    cylinder(0.05, 0.27, [-0.8, -0.4, 0.12], RED, 18),
    { geometry: new THREE.SphereGeometry(0.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), position: [-0.8, -0.265, 0.12], color: RED },
    cylinder(0.013, 0.05, [-0.8, -0.2, 0.12], METAL, 10),
    box([0.026, 0.012, 0.1], [-0.8, -0.175, 0.14], DARK, [0.2, 0, 0]),
    box([0.115, 0.022, 0.115], [-0.8, -0.34, 0.12], METAL),
    box([0.115, 0.022, 0.115], [-0.8, -0.48, 0.12], METAL),
    prism({ bottom: [0.13, 0.17], top: [0.12, 0.15], height: 0.035 }, [-0.71, -0.56, -0.12], DARK),
    rod([-0.66, 0.3, -0.08], [-0.62, 0.43, -0.08], 0.016, DARK, 12)
  )
  for (let row = 0; row < 4; row += 1) for (let k = 0; k < 3; k += 1) add(box([0.024, 0.01, 0.022], [-0.745 + k * 0.035, -0.538, -0.155 + row * 0.034], row === 3 ? YELLOW : '#7c8388'))

  // Tubo dell'aria dalla parete alla tuta, e il ventilatore senza le pale, che girano.
  add(...hose([[0.84, -0.2, -0.35], [0.66, -0.36, -0.2], [0.42, -0.46, -0.08], [0.2, -0.4, -0.16]], 0.021, '#33383a'))
  add(
    ...mounted(FAN, [
      { geometry: new THREE.TorusGeometry(0.05, 0.003, 6, 26), position: [0, 0, 0.012], color: METAL },
      { geometry: new THREE.TorusGeometry(0.03, 0.002, 5, 20), position: [0, 0, 0.018], color: METAL },
      ...[0, 1, 2, 3].map((k) => box([0.1, 0.0025, 0.0025], [0, 0, 0.017], METAL, [0, 0, (k * Math.PI) / 4])),
      cylinder(0.018, 0.045, [0, 0, -0.03], DARK, 14, across),
      rod([0, 0, -0.05], [0, 0.08, -0.08], 0.007, DARK, 8)
    ])
  )
  for (const frame of Object.values(SIDE_FRAMES)) add(...mounted(frame, [box([frame.size[0] + 0.03, frame.size[1] + 0.03, 0.03], [0, 0, -0.018], DARK), box([frame.size[0] + 0.03, 0.012, 0.03], [0, frame.size[1] / 2 + 0.01, -0.004], PANEL), box([frame.size[0] + 0.03, 0.012, 0.03], [0, -frame.size[1] / 2 - 0.01, -0.004], PANEL)]))
  return solids
}

/** Fila di interruttori a levetta su un piano orizzontale. */
function toggles(x: number, y: number, z: number, count: number, up: boolean): Solid[] {
  const s = up ? 1 : -1
  return Array.from({ length: count }, (_, k) => k).flatMap((k) => [
    cylinder(0.012, 0.01, [x + k * 0.045, y, z], METAL, 8),
    rod([x + k * 0.045, y, z], [x + k * 0.045, y + s * 0.03, z + (k % 3 === 0 ? -0.014 : 0.014)], 0.004, METAL, 5)
  ])
}

/** Il vetro finisce qui: spigoli della cornice sul lato sinistro del pilota, dall'alto ai piedi. */
const RIM = { top: [0.8, 0.6, 0.56], waist: [0.92, -0.27, 0.78], knee: [0.9, -0.8, 0.86], toe: [0.5, -1.18, 1.08] } satisfies Record<string, Vec3>

/**
 * Cornice del vetro unico: gira attorno al pilota, dalla traversa sopra la testa ai piedi,
 * e davanti non ha montanti. Ogni scafo la porta con il suo spessore e i suoi rinforzi.
 */
function windscreen(style: ChassisStyle): Solid[] {
  const solids: Solid[] = []
  const heavy = { bastion: 0.1, stiletto: 0.05, colossus: 0.12, citadel: 0.085 }[style as string] ?? 0.075
  for (const s of [-1, 1]) {
    const at = ([x, y, z]: Vec3): Vec3 => [s * x, y, z]
    solids.push(
      beam(at(RIM.waist), at(RIM.top), heavy, 0.1, SHELL),
      beam(at(RIM.waist), at(RIM.knee), heavy * 0.8, 0.07, SHELL),
      beam(at(RIM.knee), at(RIM.toe), heavy * 0.8, 0.07, SHELL),
      // Guarnizione di gomma fra cornice e vetro.
      beam([s * (RIM.waist[0] - heavy * 0.5), RIM.waist[1], RIM.waist[2]], [s * (RIM.top[0] - heavy * 0.5), RIM.top[1], RIM.top[2]], 0.018, 0.05, RUBBER)
    )
    if (style === 'colossus') solids.push(rod([s * 0.9, -0.2, 0.7], [s * 0.78, 0.55, 0.48], 0.022, METAL, 10))
    if (style === 'citadel') solids.push(beam([s * 0.87, -0.24, 0.76], [s * 0.755, 0.56, 0.55], 0.012, 0.03, METAL))
  }
  solids.push(beam([-RIM.top[0], RIM.top[1], RIM.top[2]], RIM.top, 0.09, 0.1, SHELL), beam([-RIM.toe[0], RIM.toe[1], RIM.toe[2]], RIM.toe, 0.07, 0.07, SHELL))
  if (style === 'bastion') solids.push(prism({ bottom: [1.5, 0.05], top: [1.4, 0.06], height: 0.12 }, [0, 0.62, 0.62], SHELL, [0.45, 0, 0]))
  return solids
}

/** Strisce rosse d'emergenza lungo la cornice e sopra i braccioli: le accende l'allarme (`CockpitInterior`). */
export function getAlarmLamps(): THREE.BufferGeometry {
  alarmLamps ??= merge(
    [-1, 1].flatMap((s) => [
      beam([s * 0.845, -0.2, 0.745], [s * 0.775, 0.32, 0.62], 0.012, 0.012, '#ffffff'),
      beam([s * 0.53, -0.615, 0.62], [s * 0.53, -0.7, 0.1], 0.014, 0.014, '#ffffff'),
      box([0.16, 0.02, 0.03], [s * 0.4, 0.55, 0.54], '#ffffff')
    ])
  )
  return alarmLamps
}
let alarmLamps: THREE.BufferGeometry | null = null

/* -------------------------------------------------------------------------- */
/* Pareti di strumenti                                                        */
/* -------------------------------------------------------------------------- */

/** Colori che si accendono: schermi, spie e tastiere retroilluminate. Non prendono la luce cotta. */
const GLOW = { screen: '#2f8fd8', scope: '#38c8e6', text: '#5fe3d0', led: '#46f0c8', amber: '#f0a640', red: '#ff4a38' }

/** Generatore pseudo-casuale deterministico: le pareti sono sempre le stesse. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Wiring {
  solids: Solid[]
  glow: Solid[]
}

/**
 * Un modulo di strumenti, nel sistema di uno schermo (+Z verso il pilota):
 * scatola, frontalino e un contenuto scelto a caso fra schermo, quadranti,
 * levette, tastierino e spie.
 */
function instrument(width: number, height: number, random: () => number, out: Wiring): void {
  const depth = 0.04 + random() * 0.04
  out.solids.push(box([width, height, depth], [0, 0, -depth / 2], DARK), box([width - 0.008, height - 0.008, 0.006], [0, 0, 0.002], PANEL))
  // Viti agli angoli del frontalino.
  for (const x of [-1, 1]) for (const y of [-1, 1]) out.solids.push(box([0.006, 0.006, 0.004], [(x * (width - 0.02)) / 2, (y * (height - 0.02)) / 2, 0.006], METAL))
  const kind = random()
  if (kind < 0.34) {
    // Schermo con la cornice, e una fila di tasti sotto.
    const screenW = width * 0.72
    const screenH = height * 0.58
    out.solids.push(box([screenW + 0.014, screenH + 0.014, 0.008], [0, height * 0.08, 0.006], RUBBER))
    out.glow.push(box([screenW, screenH, 0.004], [0, height * 0.08, 0.011], random() < 0.5 ? GLOW.screen : GLOW.scope))
    for (let k = 0; k < 4; k += 1) out.solids.push(box([width * 0.12, 0.012, 0.008], [(k - 1.5) * width * 0.19, -height * 0.36, 0.008], METAL))
  } else if (kind < 0.55) {
    // Due o tre manopole con l'indice.
    const count = width > 0.14 ? 3 : 2
    const r = Math.min(height * 0.22, width / (count * 2.6))
    for (let k = 0; k < count; k += 1) {
      const x = (k - (count - 1) / 2) * r * 2.5
      out.solids.push(cylinder(r, 0.016, [x, height * 0.06, 0.012], METAL, 14, [Math.PI / 2, 0, 0]), box([r * 1.6, r * 0.32, 0.006], [x, height * 0.06, 0.022], DARK, [0, 0, random() * Math.PI]))
    }
    out.glow.push(box([width * 0.3, 0.012, 0.004], [-width * 0.2, -height * 0.34, 0.008], GLOW.text))
  } else if (kind < 0.72) {
    // Levette con le loro spie.
    const count = Math.max(2, Math.floor(width / 0.035))
    for (let k = 0; k < count; k += 1) {
      const x = (k - (count - 1) / 2) * 0.034
      out.solids.push(cylinder(0.008, 0.008, [x, -height * 0.05, 0.01], METAL, 8, [Math.PI / 2, 0, 0]), rod([x, -height * 0.05, 0.012], [x, -height * 0.05 + (k % 2 ? 0.024 : -0.024), 0.03], 0.003, METAL, 5))
      out.glow.push(box([0.008, 0.008, 0.004], [x, height * 0.3, 0.008], k % 3 === 0 ? GLOW.amber : GLOW.led))
    }
  } else if (kind < 0.86) {
    // Tastierino retroilluminato accanto a un piccolo schermo.
    for (let row = 0; row < 3; row += 1) for (let col = 0; col < 3; col += 1) out.solids.push(box([0.016, 0.014, 0.008], [-width * 0.22 + col * 0.022, height * 0.22 - row * 0.022, 0.008], METAL))
    out.glow.push(box([width * 0.34, height * 0.5, 0.004], [width * 0.22, height * 0.05, 0.008], GLOW.text))
  } else {
    // Griglia di spie e due prese.
    for (let k = 0; k < 6; k += 1) out.glow.push(box([0.01, 0.01, 0.004], [(k - 2.5) * width * 0.14, height * 0.25, 0.008], [GLOW.led, GLOW.led, GLOW.amber, GLOW.red][Math.floor(random() * 4)]))
    out.solids.push(cylinder(0.014, 0.012, [-width * 0.2, -height * 0.15, 0.01], RUBBER, 12, [Math.PI / 2, 0, 0]), cylinder(0.014, 0.012, [width * 0.2, -height * 0.15, 0.01], RUBBER, 12, [Math.PI / 2, 0, 0]))
  }
}

/**
 * Riempie un pannello piano di moduli, fila per fila. `origin` è l'angolo in basso
 * a sinistra visto dal pilota, `along` e `up` i due lati del pannello; i moduli
 * guardano verso `facing`.
 */
function rack(origin: Vec3, along: Vec3, up: Vec3, frame: Pick<ScreenFrame, 'yaw' | 'tilt'>, random: () => number, out: Wiring): void {
  const a = new THREE.Vector3(...along)
  const u = new THREE.Vector3(...up)
  const width = a.length()
  const height = u.length()
  a.normalize()
  u.normalize()
  let v = 0.01
  while (v < height - 0.07) {
    const rowH = Math.min(height - v - 0.01, 0.075 + random() * 0.09)
    let x = 0.01
    while (x < width - 0.06) {
      const w = Math.min(width - x - 0.01, 0.08 + random() * 0.13)
      const centre = new THREE.Vector3(...origin).addScaledVector(a, x + w / 2).addScaledVector(u, v + rowH / 2)
      const module: Wiring = { solids: [], glow: [] }
      instrument(w - 0.008, rowH - 0.008, random, module)
      const placed: ScreenFrame = { position: centre.toArray() as Vec3, yaw: frame.yaw, tilt: frame.tilt, size: [0, 0] }
      out.solids.push(...mounted(placed, module.solids))
      out.glow.push(...mounted(placed, module.glow))
      x += w
    }
    v += rowH
  }
}

/** Braccio articolato del telaio: tubi con lo snodo a ogni gomito e un martinetto accanto al primo tratto. */
function strut(points: Vec3[], radius: number): Solid[] {
  const solids: Solid[] = []
  for (let k = 1; k < points.length; k += 1) solids.push(rod(points[k - 1], points[k], radius * (1 - (k - 1) * 0.12), SHELL, 10))
  for (const [k, point] of points.entries()) {
    if (k === 0 || k === points.length - 1) continue
    solids.push({ geometry: new THREE.SphereGeometry(radius * 1.7, 12, 8), position: point, color: DARK }, cylinder(radius * 1.15, radius * 4.2, point, METAL, 10, [0, 0, Math.PI / 2]))
  }
  const [a, b] = points
  const lift: Vec3 = [0, -radius * 2.6, 0]
  solids.push(rod([a[0] + lift[0], a[1] + lift[1] + 0.06, a[2]], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift[1], (a[2] + b[2]) / 2], radius * 0.62, METAL, 8), rod([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift[1], (a[2] + b[2]) / 2], [b[0], b[1] + lift[1] * 0.5, b[2]], radius * 0.36, '#c9ced2', 8))
  return solids
}

/**
 * Cabina a telaio aperto: niente pareti alte né tetto pieno. Da dietro le spalle due bracci
 * articolati per parte salgono, si piegano e vanno a prendere la traversa del vetro, e fra un
 * braccio e l'altro si vede fuori. In basso, lungo le pareti, le rastrelliere di strumenti.
 */
function instrumentWalls(): Wiring {
  const out: Wiring = { solids: [], glow: [] }
  const random = seeded(41)
  for (const s of [-1, 1]) {
    // Braccio esterno e braccio interno, dal montante dietro la spalla alla traversa.
    out.solids.push(
      ...strut([[s * 0.86, -0.2, -0.78], [s * 0.98, 0.5, -0.42], [s * 0.86, 0.74, 0.2], [s * 0.78, 0.6, 0.55]], 0.034),
      ...strut([[s * 0.5, -0.1, -0.84], [s * 0.56, 0.68, -0.5], [s * 0.4, 0.8, 0.16], [s * 0.3, 0.6, 0.56]], 0.026),
      // Traversine fra i due bracci, e i cavi che li seguono.
      rod([s * 0.98, 0.5, -0.42], [s * 0.56, 0.68, -0.5], 0.014, METAL, 6),
      rod([s * 0.86, 0.72, 0.22], [s * 0.4, 0.8, 0.16], 0.014, METAL, 6),
      rod([s * 0.9, -0.16, -0.76], [s * 1.0, 0.46, -0.4], 0.008, RUBBER, 5),
      rod([s * 1.0, 0.46, -0.4], [s * 0.89, 0.68, 0.2], 0.008, RUBBER, 5)
    )
    // Moduli bassi lungo la parete.
    rack([s * 0.855, -0.62, -0.1], [0, 0, 0.74], [0, 0.34, 0], { yaw: s * (Math.PI / 2), tilt: 0 }, random, out)
  }
  // Paratia dietro la testa: due file di moduli ai lati del poggiatesta.
  for (const s of [-1, 1]) rack([s * 0.22, -0.3, -0.84], [s * 0.56, 0, 0], [0, 0.7, 0], { yaw: Math.PI, tilt: 0 }, random, out)
  // Fascio di cavi ad arco fra i due bracci interni, con le fascette.
  for (const [dx, color] of [[-0.012, RED], [0.012, '#d9d6c8']] as const) {
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.4, 0.8, 0.16 + dx), new THREE.Vector3(-0.2, 0.7, 0.2 + dx), new THREE.Vector3(0, 0.63, 0.22 + dx), new THREE.Vector3(0.2, 0.7, 0.2 + dx), new THREE.Vector3(0.4, 0.8, 0.16 + dx)])
    out.solids.push({ geometry: new THREE.TubeGeometry(curve, 30, 0.009, 6), position: [0, 0, 0], color })
  }
  return out
}

/** Tutto ciò che nella cabina non si muove. */
function buildCabin(style: ChassisStyle): THREE.BufferGeometry {
  const solids: Solid[] = [...windscreen(style), ...Object.values(SCREENS).flatMap(bezel), ...instrumentWalls().solids]
  const add = (...items: Solid[]) => solids.push(...items)

  // Il cruscotto non c'è: ogni comando sta sui braccioli o ai lati.
  for (const s of [-1, 1]) {
    // Fianchi: parete bassa imbottita, davanzale, pannello cieco dietro la spalla.
    add(
      prism({ bottom: [0.07, 1.62], top: [0.06, 1.62], height: 0.92 }, [s * 0.9, -0.72, -0.05], PANEL),
      beam([s * 0.87, -0.25, 0.78], [s * 0.87, -0.25, -0.85], 0.07, 0.05, SHELL),
      beam([s * 0.87, -0.22, -0.12], [s * 0.7, 0.58, -0.12], 0.07, 0.09, SHELL),
      // Bracciolo: cuscino sotto l'avambraccio, testata con la cloche, due bracci che reggono gli schermi.
      prism({ bottom: [0.16, 0.6], top: [0.18, 0.64], height: 0.05 }, [s * 0.42, -0.77, 0.16], RUBBER),
      prism({ bottom: [0.13, 0.5], top: [0.16, 0.56], height: 0.12 }, [s * 0.42, -0.855, 0.16], PANEL),
      prism({ bottom: [0.2, 0.26], top: [0.19, 0.22], height: 0.14 }, [s * 0.43, -0.68, 0.62], DARK),
      prism({ bottom: [0.12, 0.2], top: [0.17, 0.2], height: 0.26 }, [s * 0.43, -0.86, 0.6], PANEL),
      ...[0, 1, 2].map((k) => cylinder(0.009, 0.012, [s * 0.5, -0.605, 0.56 + k * 0.04], [YELLOW, METAL, METAL][k], 10)),
      rod([s * 0.45, -0.66, 0.7], [s * 0.47, -0.4, 0.94], 0.018, SHELL, 10),
      rod([s * 0.5, -0.66, 0.66], [s * 0.72, -0.37, 0.82], 0.018, SHELL, 10),
      cylinder(0.026, 0.05, [s * 0.47, -0.4, 0.935], METAL, 12, [Math.PI / 2, 0, 0]),
      cylinder(0.026, 0.05, [s * 0.72, -0.37, 0.82], METAL, 12, [Math.PI / 2, s * 0.7, 0]),
      // Console laterale con manopole e leve
      prism({ bottom: [0.3, 0.8], top: [0.26, 0.74], height: 0.2 }, [s * 0.7, -0.68, 0.2], PANEL),
      box([0.22, 0.006, 0.6], [s * 0.7, -0.577, 0.2], DARK),
      ...toggles(s * 0.7 - 0.09, -0.572, 0.02, 5, true),
      ...toggles(s * 0.7 - 0.09, -0.572, 0.12, 5, true),
      cylinder(0.026, 0.03, [s * 0.65, -0.56, 0.26], DARK, 14),
      cylinder(0.026, 0.03, [s * 0.75, -0.56, 0.26], DARK, 14),
      // Cavi lungo il montante e maniglia d'uscita
      rod([s * 0.895, -0.3, 0.7], [s * 0.77, 0.54, 0.46], 0.009, RUBBER, 6),
      rod([s * 0.9, -0.3, 0.67], [s * 0.78, 0.54, 0.43], 0.005, '#5c2a24', 6),
      // La maniglia corre lungo il montante, dal lato del pilota, su due staffe.
      beam([s * 0.735, 0.13, -0.12], [s * 0.695, 0.32, -0.12], 0.022, 0.022, YELLOW),
      box([0.07, 0.02, 0.026], [s * 0.765, 0.15, -0.12], METAL, [0, 0, s * 0.21]),
      box([0.07, 0.02, 0.026], [s * 0.725, 0.3, -0.12], METAL, [0, 0, s * 0.21]),
      // Pedali: le gambe sono quelle del pilota (vedi `getPilotBody`).
      box([0.13, 0.02, 0.2], [s * 0.13, -1.13, 0.66], METAL, [-0.6, 0, 0]),
      rod([s * 0.13, -1.14, 0.7], [s * 0.13, -1.2, 0.95], 0.012, METAL, 6)
    )
  }

  // Tetto con il vetro superiore fra la traversa e il pannello: da lì si vede l'elicottero.
  add(
    beam([0, 0.6, 0.56], [0, 0.62, -0.86], 0.05, 0.06, SHELL),
    // Pannello a soffitto: interruttori, protezioni rosse, maniglia d'espulsione
    prism({ bottom: [0.52, 0.34], top: [0.58, 0.4], height: 0.06 }, [0, 0.565, -0.08], PANEL),
    ...toggles(-0.2, 0.53, -0.18, 10, false),
    ...toggles(-0.2, 0.53, -0.04, 10, false),
    box([0.04, 0.02, 0.05], [0.17, 0.525, 0.04], RED),
    box([0.04, 0.02, 0.05], [-0.17, 0.525, 0.04], RED),
    { geometry: new THREE.TorusGeometry(0.05, 0.009, 6, 14, Math.PI), position: [0, 0.53, 0.07], rotation: [Math.PI, 0, 0], color: YELLOW },
    // Paratia dietro, poggiatesta, pavimento
    box([1.8, 2, 0.06], [0, -0.35, -0.88], PANEL),
    prism({ bottom: [0.36, 0.12], top: [0.3, 0.1], height: 0.3 }, [0, 0.06, -0.72], RUBBER),
    box([1.8, 0.05, 1.75], [0, -1.22, -0.05], DARK),
    // Sedile: seduta, schienale e i due fianchi che tengono il pilota.
    prism({ bottom: [0.5, 0.52], top: [0.46, 0.5], height: 0.1 }, [0, -0.89, 0.02], RUBBER),
    prism({ bottom: [0.46, 0.1], top: [0.4, 0.08], height: 0.8 }, [0, -0.46, -0.3], RUBBER, [-0.1, 0, 0]),
    box([0.44, 0.28, 0.4], [0, -1.07, -0.02], DARK),
    ...[-1, 1].flatMap((s) => [box([0.05, 0.14, 0.44], [s * 0.27, -0.84, 0.02], PANEL), box([0.05, 0.4, 0.1], [s * 0.25, -0.46, -0.27], PANEL, [-0.1, 0, 0])])
  )
  for (let k = 0; k < 6; k += 1) add(box([0.5, 0.012, 0.02], [0, -0.2 - k * 0.1, -0.845], DARK))
  add(...furnishings())
  return light(merge(solids))
}

const bodies = new Map<string, THREE.BufferGeometry>()
/**
 * Busto e gambe del pilota al posto di guida, visti dai suoi occhi: la figura seduta
 * ha l'origine proprio lì. Le braccia non ci sono: sono quelle delle cloche, che si muovono.
 */
export function getPilotBody(seated: THREE.BufferGeometry, pilot?: PilotProfile): THREE.BufferGeometry {
  const key = pilot?.id ?? '-'
  let body = bodies.get(key)
  if (!body) {
    body = light(paintFigure(seated, pilotPalette(pilot), true).toNonIndexed())
    bodies.set(key, body)
  }
  return body
}

let glow: THREE.BufferGeometry | null = null
/** Schermi, spie e tasti accesi delle pareti di strumenti: brillano da soli, senza luce cotta. */
export function getCabinGlow(): THREE.BufferGeometry {
  glow ??= merge(instrumentWalls().glow)
  return glow
}

const cabins = new Map<ChassisStyle, THREE.BufferGeometry>()
export function getCabin(style: ChassisStyle): THREE.BufferGeometry {
  let cabin = cabins.get(style)
  if (!cabin) {
    cabin = buildCabin(style)
    cabins.set(style, cabin)
  }
  return cabin
}

const sticks = new Map<string, THREE.BufferGeometry>()

/**
 * Cloche con la mano guantata e l'avambraccio del pilota, origine nello snodo.
 * `side`: +1 la sinistra del pilota, −1 la destra. Tuta, guanti e fasce sono nei suoi colori.
 */
export function getStick(side: 1 | -1, pilot?: PilotProfile): THREE.BufferGeometry {
  const key = `${side}|${pilot?.id ?? '-'}`
  const ready = sticks.get(key)
  if (ready) return ready
  const solids: Solid[] = [
    cylinder(0.045, 0.02, [0, 0, 0], DARK, 16),
    cylinder(0.034, 0.05, [0, 0.03, 0], RUBBER, 12),
    rod([0, 0.04, 0], [0, 0.12, 0], 0.013, METAL, 10),
    // Impugnatura inclinata in avanti, con il grilletto e il pulsantino in cima
    rod([0, 0.11, -0.005], [0, 0.25, 0.02], 0.02, RUBBER, 12),
    box([0.044, 0.035, 0.05], [0, 0.262, 0.024], DARK, [0.15, 0, 0]),
    cylinder(0.009, 0.012, [side * 0.008, 0.283, 0.016], RED, 10)
  ]
  const palette = pilotPalette(pilot)
  const [suit, band, glove] = [palette[1], palette[2], palette[6]]
  // Dorso della mano e quattro dita chiuse attorno all'impugnatura, pollice sopra.
  solids.push(
    prism({ bottom: [0.034, 0.07], top: [0.038, 0.076], height: 0.094 }, [side * 0.036, 0.182, -0.006], glove, [0.16, 0, side * -0.06]),
    prism({ bottom: [0.012, 0.05], top: [0.012, 0.052], height: 0.05 }, [side * 0.056, 0.19, -0.004], band, [0.16, 0, side * -0.06])
  )
  for (let k = 0; k < 4; k += 1) {
    const y = 0.145 + k * 0.025
    const z = 0.012 + k * 0.004
    solids.push(
      rod([side * 0.036, y, z + 0.026], [side * -0.006, y + 0.002, z + 0.038], 0.0125, glove, 8),
      rod([side * -0.006, y + 0.002, z + 0.038], [side * -0.027, y, z + 0.012], 0.0115, glove, 8)
    )
  }
  solids.push(rod([side * 0.032, 0.222, -0.012], [side * 0.004, 0.262, -0.008], 0.013, glove, 8))
  // Polso, manica e avambraccio che tornano verso il pilota.
  solids.push(
    rod([side * 0.036, 0.16, -0.03], [side * 0.03, 0.12, -0.11], 0.032, glove, 12),
    cylinder(0.042, 0.03, [side * 0.028, 0.112, -0.125], band, 14, [1.1, 0, 0]),
    rod([side * 0.028, 0.11, -0.13], [side * -0.02, -0.08, -0.5], 0.052, suit, 14)
  )
  const stick = light(merge(solids), [side * STICK_BASE[0], STICK_BASE[1], STICK_BASE[2]])
  sticks.set(key, stick)
  return stick
}

/* -------------------------------------------------------------------------- */
/* Quadranti, targhette e carte                                               */
/* -------------------------------------------------------------------------- */

/** Da sinistra in basso a destra in alto: tre quarti di giro. Restituisce l'angolo della lancetta. */
export function needleAngle(value: number): number {
  return Math.PI * 0.75 - THREE.MathUtils.clamp(value, 0, 1) * Math.PI * 1.5
}

const PAPER = 1024
/** Riquadri del foglio in pixel dall'alto. */
const PAPER_BOXES = {
  fuel: [0, 0, 256, 256],
  battery: [256, 0, 256, 256],
  heat: [512, 0, 256, 256],
  speed: [768, 0, 256, 256],
  checklist: [0, 256, 384, 560],
  photo: [400, 272, 300, 340],
  danger: [400, 640, 560, 120],
  eject: [400, 780, 560, 90],
  breakers: [400, 890, 560, 70]
} as const
type Paper = keyof typeof PAPER_BOXES

let paper: THREE.Texture | null = null

function getPaper(): THREE.Texture {
  paper ??= canvasTexture(PAPER, (ctx) => {
    const font = (size: number, weight = 500) => `${weight} ${size}px 'IBM Plex Sans', sans-serif`
    const dial = (x: number, label: string, marks: string[], red: [number, number] | null) => {
      const c = x + 128
      ctx.fillStyle = '#0d1011'
      ctx.beginPath()
      ctx.arc(c, 128, 126, 0, Math.PI * 2)
      ctx.fill()
      if (red) {
        ctx.strokeStyle = '#b8382f'
        ctx.lineWidth = 12
        ctx.beginPath()
        ctx.arc(c, 128, 106, Math.PI * (0.75 + red[0] * 1.5), Math.PI * (0.75 + red[1] * 1.5))
        ctx.stroke()
      }
      ctx.strokeStyle = '#e4e2d6'
      for (let k = 0; k <= 20; k += 1) {
        const a = Math.PI * (0.75 + (k / 20) * 1.5)
        const long = k % 5 === 0
        ctx.lineWidth = long ? 6 : 3
        ctx.beginPath()
        ctx.moveTo(c + Math.cos(a) * 112, 128 + Math.sin(a) * 112)
        ctx.lineTo(c + Math.cos(a) * (long ? 88 : 100), 128 + Math.sin(a) * (long ? 88 : 100))
        ctx.stroke()
      }
      ctx.fillStyle = '#e4e2d6'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = font(30)
      marks.forEach((mark, k) => {
        const a = Math.PI * (0.75 + (k / (marks.length - 1)) * 1.5)
        ctx.fillText(mark, c + Math.cos(a) * 66, 128 + Math.sin(a) * 66)
      })
      ctx.font = font(26)
      ctx.fillStyle = '#b9b7aa'
      ctx.fillText(label, c, 206)
    }
    dial(0, 'carburante', ['0', '½', '1'], [0, 0.15])
    dial(256, 'batteria', ['0', '½', '1'], [0, 0.2])
    dial(512, 'calore armi', ['0', '½', '1'], [0.75, 1])
    dial(768, 'km/h', ['0', '50', '100'], null)

    // Lista dei controlli plastificata, spuntata a matita.
    const [lx, ly, lw, lh] = PAPER_BOXES.checklist
    ctx.fillStyle = '#d9d6c8'
    ctx.fillRect(lx, ly, lw, lh)
    ctx.fillStyle = '#23262a'
    ctx.textAlign = 'left'
    ctx.font = font(34, 600)
    ctx.fillText('Prima dello sgancio', lx + 24, ly + 44)
    ctx.font = font(27)
    const steps = ['Batteria su interno', 'Pressione idraulica', 'Sicure armi inserite', 'Tubo aria collegato', 'Cinture strette', 'Radio sul canale 7', 'Fumogeni armati', 'Cavi: attendere verde', 'Peso sulle gambe', 'Sicure armi tolte']
    steps.forEach((step, k) => {
      const y = ly + 100 + k * 44
      ctx.strokeStyle = '#23262a'
      ctx.lineWidth = 2.5
      ctx.strokeRect(lx + 26, y - 12, 22, 22)
      ctx.fillText(step, lx + 62, y)
      if (k < 8) {
        ctx.strokeStyle = '#2f4f8c'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(lx + 28, y)
        ctx.lineTo(lx + 36, y + 9)
        ctx.lineTo(lx + 54, y - 18)
        ctx.stroke()
      }
    })
    ctx.strokeStyle = 'rgba(60,50,30,0.25)'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(lx + 300, ly + 470, 52, 0, 5.6)
    ctx.stroke()

    // La foto: un mech al tramonto, con due figure davanti.
    const [px, py, pw, ph] = PAPER_BOXES.photo
    ctx.fillStyle = '#e8e5da'
    ctx.fillRect(px, py, pw, ph)
    const sunset = ctx.createLinearGradient(0, py + 16, 0, py + 270)
    sunset.addColorStop(0, '#4d6076')
    sunset.addColorStop(0.65, '#d79a62')
    sunset.addColorStop(1, '#8a5638')
    ctx.fillStyle = sunset
    ctx.fillRect(px + 16, py + 16, pw - 32, 254)
    ctx.fillStyle = '#1d1a1a'
    ctx.fillRect(px + 16, py + 232, pw - 32, 38)
    for (const [x, y, w, h] of [[104, 78, 92, 62], [80, 88, 22, 56], [198, 88, 22, 56], [112, 138, 24, 94], [164, 138, 24, 94], [126, 60, 46, 22]]) ctx.fillRect(px + x, py + y, w, h)
    for (const x of [52, 68]) {
      ctx.fillRect(px + x, py + 214, 7, 22)
      ctx.beginPath()
      ctx.arc(px + x + 3.5, py + 210, 5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#3a3f52'
    ctx.font = "italic 26px 'IBM Plex Sans', sans-serif"
    ctx.fillText('la prima uscita, 2029', px + 28, py + 304)

    const label = (box: Paper, ground: string, ink: string, text: string, size: number) => {
      const [x, y, w, h] = PAPER_BOXES[box]
      ctx.fillStyle = ground
      ctx.fillRect(x, y, w, h)
      ctx.fillStyle = ink
      ctx.textAlign = 'center'
      ctx.font = font(size, 600)
      ctx.fillText(text, x + w / 2, y + h / 2 + 2)
    }
    label('danger', '#c79a26', '#17181a', 'Non toccare con il mech in marcia', 32)
    label('eject', '#8f2b22', '#f0ebe0', 'Espulsione: tirare forte', 38)
    label('breakers', '#1a1d20', '#c9c6ba', 'Fusibili: radar, armi, gambe, luci', 30)
  })
  return paper
}

/** Dove sta ogni carta o targhetta; i quadranti si aggiungono da soli. */
const PAPERS: Array<{ box: Paper; frame: ScreenFrame; turn?: number }> = [
  { box: 'checklist', frame: { position: [-0.17, -0.602, 0.31], yaw: 0, tilt: 1.35, size: [0.13, 0.19] }, turn: -0.06 },
  { box: 'photo', frame: { position: [0.79, 0.1, 0.62], yaw: 0.92, tilt: -0.05, size: [0.062, 0.07] }, turn: 0.09 },
  { box: 'danger', frame: { position: [0.7, -0.572, 0.5], yaw: 0.3, tilt: 1.35, size: [0.12, 0.026] } },
  { box: 'eject', frame: { position: [0, 0.505, 0.105], yaw: 0, tilt: -0.9, size: [0.16, 0.026] } },
  { box: 'breakers', frame: { position: [0.752, 0.335, -0.42], yaw: Math.PI / 2, tilt: -0.2, size: [0.3, 0.036] } }
]

let papers: { geometry: THREE.BufferGeometry; texture: THREE.Texture } | null = null

/** Quadranti, lista, foto e targhette: una mesh sola con una texture sola. */
export function getPapers(): { geometry: THREE.BufferGeometry; texture: THREE.Texture } {
  if (papers) return papers
  const items: typeof PAPERS = [...DIALS.map(({ id, frame }) => ({ box: id as Paper, frame })), ...PAPERS]
  const solids = items.map(({ box: name, frame, turn = 0 }) => {
    const [x, y, w, h] = PAPER_BOXES[name]
    const geometry = name in { fuel: 1, battery: 1, heat: 1, speed: 1 } ? new THREE.CircleGeometry(frame.size[0] / 2, 28) : new THREE.PlaneGeometry(...frame.size)
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (x + uv.getX(i) * w) / PAPER, 1 - (y + (1 - uv.getY(i)) * h) / PAPER)
    return { geometry: geometry.rotateZ(turn), position: [0, 0, 0] as Vec3, color: '#ffffff', frame }
  })
  papers = { geometry: mergeSolids(solids.flatMap((solid) => mounted(solid.frame, [solid]))), texture: getPaper() }
  return papers
}

/* -------------------------------------------------------------------------- */
/* Vetro                                                                      */
/* -------------------------------------------------------------------------- */

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

let smudges: THREE.Texture | null = null

/** Polvere, aloni del panno e graffi: si notano contro il cielo. */
export function getSmudges(): THREE.Texture {
  smudges ??= canvasTexture(512, (ctx) => {
    for (let k = 0; k < 26; k += 1) {
      ctx.strokeStyle = `rgba(230,238,242,${0.02 + Math.random() * 0.03})`
      ctx.lineWidth = 10 + Math.random() * 26
      ctx.beginPath()
      ctx.arc(Math.random() * 512, 560 + Math.random() * 200, 260 + Math.random() * 360, Math.PI * 1.15, Math.PI * 1.85)
      ctx.stroke()
    }
    for (let k = 0; k < 420; k += 1) {
      ctx.fillStyle = `rgba(240,240,232,${0.06 + Math.random() * 0.16})`
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random(), 1 + Math.random())
    }
    for (let k = 0; k < 14; k += 1) {
      const x = Math.random() * 512
      const y = Math.random() * 512
      ctx.strokeStyle = 'rgba(245,250,252,0.16)'
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 40)
      ctx.stroke()
    }
  })
  return smudges
}

let crack: THREE.Texture | null = null

/** Impatto sul vetro blindato: cratere opaco, crepe a raggiera e anelli spezzati. */
export function getCrack(): THREE.Texture {
  crack ??= canvasTexture(512, (ctx) => {
    ctx.translate(256, 256)
    const burst = ctx.createRadialGradient(0, 0, 4, 0, 0, 58)
    burst.addColorStop(0, 'rgba(245,250,252,0.95)')
    burst.addColorStop(0.4, 'rgba(225,236,242,0.45)')
    burst.addColorStop(1, 'rgba(225,236,242,0)')
    ctx.fillStyle = burst
    ctx.fillRect(-60, -60, 120, 120)
    const rays = Array.from({ length: 15 }, (_, k) => (k / 15) * Math.PI * 2 + Math.random() * 0.3)
    ctx.lineCap = 'round'
    for (const angle of rays) {
      let a = angle
      let x = Math.cos(a) * 12
      let y = Math.sin(a) * 12
      const steps = 5 + Math.floor(Math.random() * 7)
      for (let s = 0; s < steps; s += 1) {
        a += (Math.random() - 0.5) * 0.5
        const nx = x + Math.cos(a) * (14 + Math.random() * 16)
        const ny = y + Math.sin(a) * (14 + Math.random() * 16)
        // Ogni crepa ha un filo scuro accanto a quello chiaro: si legge sul cielo e sulla città.
        for (const [shift, tone, width] of [
          [1.6, `rgba(12,18,22,${0.7 - (s / steps) * 0.45})`, 2.2],
          [0, `rgba(240,248,252,${0.95 - (s / steps) * 0.5})`, 2.8]
        ] as const) {
          ctx.strokeStyle = tone
          ctx.lineWidth = width * (1 - s / steps) + 0.7
          ctx.beginPath()
          ctx.moveTo(x + shift, y + shift)
          ctx.lineTo(nx + shift, ny + shift)
          ctx.stroke()
        }
        x = nx
        y = ny
      }
    }
    for (const radius of [38, 66, 104]) {
      for (let k = 0; k < rays.length; k += 1) {
        if (Math.random() < 0.45) continue
        ctx.strokeStyle = 'rgba(235,245,250,0.42)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(0, 0, radius + Math.random() * 6, rays[k], rays[(k + 1) % rays.length] > rays[k] ? rays[(k + 1) % rays.length] : rays[k] + 0.4)
        ctx.stroke()
      }
    }
  })
  return crack
}
