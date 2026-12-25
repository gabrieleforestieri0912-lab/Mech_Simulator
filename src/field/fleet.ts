import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { blastBus, fireBus, shakeBus } from '@/lib/events'
import { WORLD_SCALE } from '@/lib/scale'
import { inSquad } from '@/net/role'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'
import { CAR, JET, JET_HULL, TANK, aimTurret, blankHelm, boreOf, createBody, groundSpeed, recoil, stepBody, type Body, type Helm, type VehicleKind } from '@/sim/vehicles'
import { BOARD_SECONDS, boardingPose, standOf, withTurret, type BoardingPose, SIDE_VIEW } from './boarding'
import { crushAt, useDestruction } from './destruction'
import { addFire, spawnPuffs } from './effects'
import { EYE_HEIGHT, launchPilot } from './ejection'
import { DEPOT_RADIUS, field, fieldLayout, pushMessage, useFieldStore } from './fieldState'
import { hurtFoot } from './infantry'
import { fieldSolids, groundAt, indexSolids, moveWalker, nearbySolids, signedDistance, type FieldSolids, type SolidBox } from './solids'
import { lockedFoe } from './visor'
import { hurtUnit, type UnitState } from './units'

/* ============================================================================
 * I mezzi sul campo: fuoristrada, carri e caccia da guidare
 * La fisica sta in `sim/vehicles.ts` (metri, forze vere); qui ci sono la mappa e
 * la missione: dove si trovano i mezzi, salire e scendere, gli urti, le armi con
 * le loro munizioni, i danni e la distruzione. Mentre si guida il pilota resta
 * «a piedi» per il resto del programma (`field.foot.active`): la sua posizione è
 * quella del mezzo, e i colpi diretti a lui li prende il mezzo.
 * shortcut: in squadra i mezzi non ci sono, la rete non ne trasmette la posa; da
 * aggiungere al pacchetto `foot` di `net/mates.ts` se servono anche lì.
 * ========================================================================== */

export interface GunSpec {
  name: string
  damage: number
  /** Colpi al secondo. */
  rate: number
  /** Velocità, unità al secondo. */
  speed: number
  spread: number
  blast: number
  size: number
  color: string
  ammo: number
  momentum: number
  /** Spinta indietro sul mezzo, N·s. */
  kick: number
}

export interface VehicleSpec {
  label: string
  hp: number
  /** Raggio in pianta dei cerchi d'ingombro e dove stanno lungo il mezzo, metri. */
  radius: number
  circles: number[]
  /** Mezza altezza e mezza lunghezza per i colpi, metri. */
  height: number
  length: number
  mass: number
  inertia: number
  /** Gradino che sale, unità: un carro passa sopra a un'auto. */
  step: number
  /** Dove sta la testa del pilota (metri, assi del mezzo) e da che lato si sale. */
  seat: [number, number, number]
  door: [number, number, number]
  /** Volata dell'arma: perno (assi del mezzo) e lunghezza della canna. */
  pivot: [number, number, number]
  barrel: number
  main: GunSpec
  second?: GunSpec
}

export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  car: {
    label: 'Fuoristrada', hp: 420, radius: 1.12, circles: [-1.6, 0, 1.6], height: 1.1, length: 2.6, mass: CAR.mass, inertia: CAR.inertia, step: 0.12,
    seat: [0.46, 1.68, -0.12], door: [1.9, 0, 0.3], pivot: [0, 2.42, -0.35], barrel: 1.5,
    main: { name: 'Mitragliatrice 12,7', damage: 15, rate: 9, speed: 240, spread: 0.006, blast: 0, size: 0.16, color: '#ffd28a', ammo: 400, momentum: 40, kick: 60 }
  },
  tank: {
    label: 'Carro armato', hp: 2400, radius: 1.8, circles: [-1.9, 0, 1.9], height: 1.5, length: 3.7, mass: TANK.mass, inertia: TANK.inertia, step: 0.36,
    seat: [-0.55, 2.95, -0.45], door: [2.9, 0, -0.6], pivot: [0, 2.06, 1.55], barrel: 5.35,
    main: { name: 'Cannone 120 mm', damage: 420, rate: 1 / 5.5, speed: 330, spread: 0.0012, blast: 2.6, size: 0.55, color: '#ffc27a', ammo: 36, momentum: 5200, kick: 21000 },
    second: { name: 'Mitragliatrice coassiale', damage: 9, rate: 11, speed: 230, spread: 0.006, blast: 0, size: 0.12, color: '#ffe0a3', ammo: 1200, momentum: 14, kick: 0 }
  },
  jet: {
    label: 'Caccia', hp: 620, radius: 1.5, circles: [-2.5, 1.5, 5.5], height: 1.6, length: 8, mass: JET.mass, inertia: JET.inertia.y, step: 0.02,
    seat: [0, 1.02, 4.75], door: [2.4, 0, 5.2], pivot: [-0.62, 0.3, 7.4], barrel: 0.6,
    main: { name: 'Cannone 27 mm', damage: 34, rate: 14, speed: 380, spread: 0.0035, blast: 0.6, size: 0.22, color: '#ffe08a', ammo: 480, momentum: 220, kick: 0 },
    second: { name: 'Missile', damage: 760, rate: 0.7, speed: 90, spread: 0, blast: 3.2, size: 0.35, color: '#ffd6a0', ammo: 6, momentum: 1800, kick: 0 }
  }
}

export interface Vehicle {
  id: number
  kind: VehicleKind
  body: Body
  hp: number
  alive: boolean
  /** Quota di chi poggia a terra: marciapiedi, macerie, auto sotto i cingoli (unità) e l'inclinazione che ne viene. */
  ground: number
  tilt: number
  ammo: { main: number; second: number }
  nextMain: number
  nextSecond: number
  shotAt: number
  hitAt: number
  /** Ultimo urto che ha fatto danno: uno schianto conta una volta, non a ogni passo che dura. */
  crashAt: number
  /** Il caccia è stato in volo: solo allora toccare terra è un atterraggio. */
  flown: boolean
}

/** Chi sale o scende: il corpo del pilota si muove fra il suolo e il posto di guida. */
export interface Boarding {
  vehicle: Vehicle
  leaving: boolean
  at: number
  until: number
  /** Il punto a terra da cui si parte salendo, o dove si arriva scendendo. */
  ground: THREE.Vector3
  side: 1 | -1
  /** La posa di adesso (`boarding.ts`) e la direzione del corpo nel mondo. */
  pose: BoardingPose
  yaw: number
  /** Dove guardava il pilota all'inizio: la camera ci arriva da lì. */
  look: number
}

/** Un mech lasciato parcheggiato, per gli urti. Li fornisce `hijack.ts`, che importa questo file: qui non si può importarlo. */
interface ParkedSolid {
  position: THREE.Vector3
  rig: { scale: number } | null
}

export const fleet: { list: Vehicle[]; ride: Vehicle | null; boarding: Boarding | null; helm: Helm; second: boolean; runway: Runway | null; parked: () => ParkedSolid[] } = {
  list: [], ride: null, boarding: null, helm: blankHelm(), second: false, runway: null, parked: () => []
}

/** Oltre questa distanza dal centro il computer di bordo del caccia lo riporta sul campo, metri. */
const AIRSPACE = { radius: 2300, top: 2200 }

let sequence = 0
function vehicle(kind: VehicleKind, x: number, z: number, heading: number): Vehicle {
  const spec = VEHICLES[kind]
  sequence += 1
  return {
    id: sequence, kind, body: createBody(kind, (field.centre.x + x) * WORLD_SCALE, (field.centre.z + z) * WORLD_SCALE, heading), hp: spec.hp, alive: true, ground: 0, tilt: 0,
    ammo: { main: spec.main.ammo, second: spec.second?.ammo ?? 0 }, nextMain: 0, nextSecond: 0, shotAt: -100, hitAt: -100, crashAt: -100, flown: false
  }
}

export function resetFleet(): void {
  fleet.list = []
  fleet.ride = null
  fleet.boarding = null
  fleet.helm = blankHelm()
  fleet.second = false
}

/* -------------------------------------------------------------------------- */
/* Dove stanno                                                                */
/* -------------------------------------------------------------------------- */

/** Quanto spazio c'è attorno a un punto della mappa, fino a `reach` unità. */
function clearance(solids: FieldSolids, x: number, z: number, reach: number): number {
  let room = reach
  for (const solid of nearbySolids(solids, x, z, reach)) if (solid.top > 0.05) room = Math.min(room, signedDistance(solid, x, z))
  return room
}

/** Il posto libero più vicino a (`x`, `z`), a spirale: coordinate della mappa. */
function freeSpot(solids: FieldSolids, x: number, z: number, room: number, taken: Array<[number, number]>): [number, number] {
  for (let ring = 0; ring < 40; ring += 1) {
    for (let k = 0; k < Math.max(1, ring * 6); k += 1) {
      const angle = (k / Math.max(1, ring * 6)) * Math.PI * 2
      const px = x + Math.sin(angle) * ring * 1.5
      const pz = z + Math.cos(angle) * ring * 1.5
      if (clearance(solids, px, pz, room) >= room && taken.every(([a, b]) => Math.hypot(a - px, b - pz) > room * 2)) return [px, pz]
    }
  }
  return [x, z]
}

/** Una striscia libera lunga e diritta sul perimetro: la pista. Coordinate della mappa. */
export interface Runway {
  x: number
  z: number
  heading: number
  length: number
  width: number
}

/** Mezza larghezza della pista: l'apertura alare del caccia più un margine, unità. */
const RUNWAY_HALF = 3.3
/** La striscia libera più lunga fra quelle che corrono lungo x: si prova ogni quota del perimetro. */
export function findRunway(solids: FieldSolids, half: number): Runway | null {
  let best: Runway | null = null
  for (let z = half - 28; z <= half - 12; z += 1) {
    for (const side of [1, -1]) {
      let start = -half + 6
      for (let x = start; x <= half - 6; x += 2) {
        if (x < half - 6 && clearance(solids, x, z * side, RUNWAY_HALF + 1.5) >= RUNWAY_HALF) continue
        const length = x - 2 - start
        if (length > (best?.length ?? 0)) best = { x: start + length / 2, z: z * side, heading: Math.PI / 2, length, width: RUNWAY_HALF * 2 }
        start = x + 2
      }
    }
  }
  return best
}
const runways = new Map<object, Runway | null>()
export function fieldRunway(): Runway | null {
  const layout = fieldLayout()
  if (!runways.has(layout)) runways.set(layout, findRunway(fieldSolids(layout), 235))
  return runways.get(layout)!
}

/** Schiera i mezzi: un fuoristrada e un carro vicino alla piazzola, altri ai depositi, il caccia in testa alla pista. */
export function spawnFleet(): void {
  resetFleet()
  fleet.runway = fieldRunway()
  if (inSquad()) return
  const solids = fieldSolids(fieldLayout())
  const { player, centre } = field
  const taken: Array<[number, number]> = []
  const place = (kind: VehicleKind, x: number, z: number, heading: number) => {
    const spot = freeSpot(solids, x, z, kind === 'tank' ? 1.8 : 1.3, taken)
    taken.push(spot)
    fleet.list.push(vehicle(kind, spot[0], spot[1], heading))
  }
  const px = player.position.x - centre.x
  const pz = player.position.z - centre.z
  const yaw = player.heading
  place('car', px + Math.cos(yaw) * 9 + Math.sin(yaw) * 6, pz - Math.sin(yaw) * 9 + Math.cos(yaw) * 6, yaw)
  place('tank', px - Math.cos(yaw) * 11 + Math.sin(yaw) * 4, pz + Math.sin(yaw) * 11 + Math.cos(yaw) * 4, yaw)
  fieldLayout().depots.forEach((depot, index) => place(index % 2 === 0 ? 'car' : 'tank', depot.x + 7, depot.z + 6, index * 1.7))
  const strip = fleet.runway
  // Servono almeno 260 unità (850 m) per il decollo con margine.
  if (strip && strip.length > 260) fleet.list.push(vehicle('jet', strip.x - Math.sin(strip.heading) * (strip.length / 2 - 6), strip.z - Math.cos(strip.heading) * (strip.length / 2 - 6), strip.heading))
}

/* -------------------------------------------------------------------------- */
/* Salire e scendere                                                          */
/* -------------------------------------------------------------------------- */

const spot = new THREE.Vector3()
const tilted = new THREE.Quaternion()
/** Un punto del mezzo (metri, assi del corpo) nel mondo, in unità della scena. */
export function pointOf(v: Vehicle, point: readonly [number, number, number], out: THREE.Vector3): THREE.Vector3 {
  out.set(point[0], point[1], point[2])
  if (v.kind === 'jet') out.z += 1.2
  if (v.tilt !== 0) out.applyQuaternion(tilted.setFromAxisAngle(AXIS_X, v.tilt))
  out.applyQuaternion(v.body.attitude).add(v.body.at).divideScalar(WORLD_SCALE)
  out.y += v.ground
  return out
}
const AXIS_X = new THREE.Vector3(1, 0, 0)

/** Quanto è aperto il mezzo, 0-1: portiera, portello, tettuccio. Il capocarro guida affacciato, con il portello alzato. */
export function openingOf(v: Vehicle): number {
  if (fleet.boarding?.vehicle === v) return fleet.boarding.pose.door
  return v.kind === 'tank' && v === fleet.ride ? 1 : 0
}

/** Un punto della torre nel mondo. */
export function turretPoint(v: Vehicle, point: readonly [number, number, number], out: THREE.Vector3): THREE.Vector3 {
  return pointOf(v, withTurret(point, v.body.turret), out)
}

/** Il mezzo vicino al pilota a piedi su cui può salire. */
export function nearestVehicle(): Vehicle | null {
  const { foot } = field
  if (!foot.active || foot.hp <= 0 || fleet.ride || fleet.boarding) return null
  let best: Vehicle | null = null
  let distance = 1.7
  for (const v of fleet.list) {
    if (!v.alive || v.body.velocity.length() > 3 || v.body.at.y > 6) continue
    // Dal bordo del mezzo, non dal centro: un caccia è lungo venti metri.
    const { circles, radius } = VEHICLES[v.kind]
    for (const z of [...circles, v.kind === 'jet' ? 7 : 0]) {
      pointOf(v, [0, 0, z], spot)
      const d = Math.hypot(spot.x - foot.position.x, spot.z - foot.position.z) - radius / WORLD_SCALE
      if (d < distance) {
        distance = d
        best = v
      }
    }
  }
  return best
}

/** Comincia la manovra: da qui il corpo segue `boarding.ts`, e chi guida non comanda più niente. */
function startBoarding(v: Vehicle, leaving: boolean, ground: THREE.Vector3): void {
  const { foot } = field
  const seconds = BOARD_SECONDS[v.kind] * (leaving ? 0.8 : 1)
  spot.copy(ground).sub(pointOf(v, [0, 0, 0], new THREE.Vector3()))
  // Il fuoristrada si guida a sinistra e la scaletta del caccia sta a sinistra; sul carro si sale da dove ci si trova.
  const side = v.kind === 'tank' && spot.x * Math.cos(v.body.heading) - spot.z * Math.sin(v.body.heading) < 0 ? -1 : 1
  foot.heading += field.look.yaw
  field.look.yaw = 0
  fleet.boarding = {
    vehicle: v, leaving, at: field.time, until: field.time + seconds, ground, side,
    pose: boardingPose(v.kind, side, VEHICLES[v.kind].seat, leaving ? 1 : 0, v.body.turret), yaw: v.body.heading, look: foot.heading
  }
  foot.action = { kind: 'climb', at: field.time, until: field.time + seconds }
  foot.trigger = false
  foot.aiming = false
  foot.reloadUntil = 0
  foot.crouch = false
}

export function boardVehicle(v: Vehicle): void {
  const { foot } = field
  startBoarding(v, false, foot.position.clone().setY(0))
  sound.climb([foot.position.x, 0.4, foot.position.z])
}

/** Il tasto di bordo mentre si guida: si scende, o ci si lancia se si è in volo. */
export function leaveVehicle(): void {
  const v = fleet.ride
  if (!v || fleet.boarding) return
  const { foot, eject } = field
  if (v.kind === 'jet' && !v.body.grounded) {
    fleet.ride = null
    foot.active = false
    foot.aiming = false
    foot.trigger = false
    // Il seggiolino parte con la velocità dell'aereo.
    launchPilot(eject, pointOf(v, VEHICLES.jet.seat, new THREE.Vector3()), v.body.velocity.clone(), v.body.heading, field.time)
    field.look.yaw = 0
    blastBus.emit({ position: eject.origin.toArray() as [number, number, number], power: 0.4, rubble: false, sound: 'explosion' })
    pushMessage('Lancio dal caccia! La vela si apre appena rallenti', 'warning')
    return
  }
  if (v.body.velocity.length() > 6) return pushMessage('Troppo veloce per scendere: frena', 'warning')
  fleet.ride = null
  startBoarding(v, true, exitSpot(v))
  sound.hatch([foot.position.x, foot.position.y + EYE_HEIGHT, foot.position.z])
}

/** Dove si mettono i piedi scendendo: il lato della portiera, o l'altro se c'è un muro. */
function exitSpot(v: Vehicle): THREE.Vector3 {
  const solids = fieldSolids(fieldLayout())
  const [x, , z] = standOf(v.kind, 1, VEHICLES[v.kind].seat)
  for (const [a, b] of [[x, z], [-x, z], [0, -VEHICLES[v.kind].length - 1.6], [0, VEHICLES[v.kind].length + 1.6]] as const) {
    pointOf(v, [a, 0, b], spot)
    if (clearance(solids, spot.x - field.centre.x, spot.z - field.centre.z, 1) > 0.25) break
  }
  return spot.clone().setY(0)
}

function stepBoarding(): void {
  const { boarding } = fleet
  if (!boarding) return
  const { foot } = field
  if (!foot.active || foot.hp <= 0) {
    fleet.boarding = null
    foot.position.y = 0
    return
  }
  const t = Math.min(1, (field.time - boarding.at) / (boarding.until - boarding.at))
  const { vehicle: v, ground, leaving, side } = boarding
  const { heading, turret } = v.body
  const before = boarding.pose
  const pose = (boarding.pose = boardingPose(v.kind, side, VEHICLES[v.kind].seat, leaving ? 1 - t : t, turret))
  // La manovra passa dal punto a terra: per il primo tratto i piedi vengono da lì.
  if (pose.ground > 0) pointOf(v, standOf(v.kind, side, VEHICLES[v.kind].seat), foot.position).lerp(ground, pose.ground)
  else pointOf(v, pose.at, foot.position)
  boarding.yaw = heading + pose.yaw
  // Dai suoi occhi si guarda ciò che si sta facendo; da fuori la camera sta dalla sua parte, e a bordo torna dietro al mezzo.
  const toward = (from: number, goal: number, ease: number) => from + Math.atan2(Math.sin(goal - from), Math.cos(goal - from)) * ease
  if (field.view === 'cockpit') foot.heading = toward(boarding.look, boarding.yaw, THREE.MathUtils.smoothstep(t, 0, 0.18))
  else {
    foot.heading = toward(boarding.look, heading - side * SIDE_VIEW[v.kind], THREE.MathUtils.smoothstep(t, 0, 0.28))
    if (!leaving) foot.heading = toward(foot.heading, heading, THREE.MathUtils.smoothstep(t, 0.8, 1))
  }
  const here: [number, number, number] = [foot.position.x, foot.position.y + 0.3, foot.position.z]
  if (before.door < 0.02 !== pose.door < 0.02 || before.door > 0.98 !== pose.door > 0.98) sound.hatch(here)
  if (pose.gait !== before.gait && pose.gait === 'climb') sound.climb(here)
  if (t < 1) return
  fleet.boarding = null
  foot.action = { kind: 'none', at: field.time, until: field.time }
  if (leaving) {
    foot.position.copy(ground)
    foot.vy = 0
    foot.grounded = true
    return
  }
  if (!v.alive) return
  fleet.ride = v
  fleet.second = false
  // Lo sguardo riparte dritto davanti al mezzo.
  foot.heading = v.body.heading
  field.look.yaw = 0
  field.look.pitch = 0
  sound.hatch([foot.position.x, 0.6, foot.position.z])
  pushMessage(v.kind === 'jet' ? 'A bordo del caccia: W manetta, tira su il muso oltre i 240 km/h' : `Alla guida: ${VEHICLES[v.kind].label.toLowerCase()}`, 'info')
}

/* -------------------------------------------------------------------------- */
/* Danni                                                                      */
/* -------------------------------------------------------------------------- */

/** Il fuoco di un mezzo distrutto, sul pilota che ci resta dentro: punti di salute al secondo. */
const BURN = 6

/**
 * Danno al mezzo, in unità dei mech. Distrutto, esplode e si ferma, ma nessuno viene buttato fuori: chi guida
 * resta al suo posto fra le fiamme finché non decide di scendere, o di lanciarsi se è in volo.
 */
export function hurtVehicle(v: Vehicle, damage: number): void {
  if (!v.alive || damage <= 0) return
  v.hp = Math.max(0, v.hp - damage)
  v.hitAt = field.time
  if (v === fleet.ride) shakeBus.emit(Math.min(1, 0.25 + damage / 300))
  if (v.hp > 0) return
  v.alive = false
  const at = pointOf(v, [0, 1, 0], new THREE.Vector3())
  blastBus.emit({ position: at.toArray() as [number, number, number], power: v.kind === 'car' ? 1 : 1.6, rubble: false, sound: 'explosion' })
  if (v.kind !== 'jet' || v.body.at.y < 8) addFire(at, 60, v.kind === 'car' ? 0.8 : 1.3)
  if (v !== fleet.ride) return
  const key = keyName(useSettingsStore.getState().bindings.bailout)
  pushMessage(v.kind === 'jet' && !v.body.grounded ? `Caccia abbattuto: ${key} per lanciarti prima dell'impatto` : `${VEHICLES[v.kind].label} in fiamme: ${key} per uscire`, 'critical')
}

/** Lo schianto del caccia a piena velocità: chi è a bordo non sopravvive. */
function perish(v: Vehicle): void {
  const mine = v === fleet.ride
  if (mine) fleet.ride = null
  hurtVehicle(v, 1e6)
  if (!mine) return
  field.foot.hp = 0
  field.foot.diedAt = field.time
  pushMessage('Il caccia si è schiantato con il pilota a bordo', 'critical')
}

const segment = new THREE.Line3()
const near = new THREE.Vector3()
/** Un colpo che nel suo passo da `from` a `to` prende il mezzo guidato: 1 o 0. */
export function strikesRide(from: THREE.Vector3, to: THREE.Vector3): number {
  const v = fleet.ride
  if (!v) return 0
  const spec = VEHICLES[v.kind]
  segment.set(from, to)
  for (const z of spec.circles) {
    pointOf(v, [0, v.kind === 'jet' ? 0 : spec.height, z], spot)
    segment.closestPointToPoint(spot, true, near)
    if (Math.hypot(near.x - spot.x, near.z - spot.z) < (spec.radius * 1.15) / WORLD_SCALE && Math.abs(near.y - spot.y) < (spec.height * 1.1) / WORLD_SCALE) return 1
  }
  return 0
}

/** Uno scoppio vicino al mezzo guidato: conta la distanza dalla sua corazza. */
export function blastRide(point: THREE.Vector3, damage: number, radius: number): void {
  const v = fleet.ride
  if (!v) return
  const spec = VEHICLES[v.kind]
  let distance = Infinity
  for (const z of spec.circles) distance = Math.min(distance, point.distanceTo(pointOf(v, [0, v.kind === 'jet' ? 0 : spec.height, z], spot)) - spec.radius / WORLD_SCALE)
  if (distance < radius) hurtVehicle(v, damage * (1 - 0.6 * Math.max(0, distance / radius)))
}

/* -------------------------------------------------------------------------- */
/* Urti                                                                       */
/* -------------------------------------------------------------------------- */

const moved = { x: 0, z: 0 }

/** Quanto è largo un mezzo per chi gli va contro, metri: del caccia la fusoliera, sotto l'ala si passa. */
const WIDE = { car: 1.12, tank: 1.8, jet: 0.95 }

/** Un mezzo, o un carro dei reparti, come solido della mappa. */
function boxOf(kind: VehicleKind, x: number, z: number, yaw: number): SolidBox {
  const { length, height } = VEHICLES[kind]
  return { source: 'car', x: x - field.centre.x, z: z - field.centre.z, w: (WIDE[kind] * 2) / WORLD_SCALE, d: (length * 2) / WORLD_SCALE, yaw, bottom: 0, top: (height * 2) / WORLD_SCALE, round: false, mech: true }
}

/** Un solido che si muove, e di chi è. */
export interface Moving {
  solid: SolidBox
  vehicle?: Vehicle
  unit?: UnitState
}

/** Mezzi e carri dei reparti, relitti compresi: non si attraversano, come i palazzi. Coordinate della mappa. */
export function movingSolids(): Moving[] {
  const list: Moving[] = []
  for (const v of fleet.list) {
    if (v.body.at.y > 6) continue
    pointOf(v, [0, 0, 0], spot)
    list.push({ solid: boxOf(v.kind, spot.x, spot.z, v.body.heading), vehicle: v })
  }
  for (const unit of field.units) if (unit.kind === 'tank') list.push({ solid: boxOf('tank', unit.position.x, unit.position.z, unit.heading), unit })
  return list
}

/** Raggio del pilota contro i mezzi, unità: più stretto che contro i muri, perché ci deve salire. */
const BESIDE = 0.15

/** Toglie chi è a piedi da dentro i mezzi: ci scivola attorno, e un carro che arriva lo spinge via. Coordinate della mappa. */
export function clearOfVehicles(at: { x: number; z: number; y: number }): void {
  const close = movingSolids().filter(({ solid }) => Math.hypot(solid.x - at.x, solid.z - at.z) < 4).map(({ solid }) => solid)
  if (close.length === 0) return
  moveWalker(indexSolids(close), at.x, at.z, 0, 0, at.y, moved, BESIDE)
  at.x = moved.x
  at.z = moved.z
}

/** Sotto questa velocità d'urto la carrozzeria non si rovina, m/s; e secondi fra un danno e il successivo. */
const BUMP = { free: 5, every: 0.6 }

/**
 * Spinta di un urto: toglie la velocità verso l'ostacolo, fa girare il mezzo, e danneggia secondo l'energia.
 * `other`: il mezzo contro cui si va, che riceve la sua parte.
 */
function strike(v: Vehicle, rx: number, rz: number, nx: number, nz: number, other?: Vehicle): void {
  const { body } = v
  const spec = VEHICLES[v.kind]
  const vx = body.velocity.x + body.spin.y * rz - (other?.body.velocity.x ?? 0)
  const vz = body.velocity.z - body.spin.y * rx - (other?.body.velocity.z ?? 0)
  const into = vx * nx + vz * nz
  if (into >= 0) return
  // Braccio dell'urto attorno all'asse verticale: r × n.
  const lever = rz * nx - rx * nz
  const mass = other ? VEHICLES[other.kind].mass : Infinity
  const impulse = (-(1 + 0.12) * into) / (1 / spec.mass + 1 / mass + (lever * lever) / spec.inertia)
  body.velocity.x += (nx * impulse) / spec.mass
  body.velocity.z += (nz * impulse) / spec.mass
  body.spin.y += (lever * impulse) / spec.inertia
  if (other) {
    other.body.velocity.x -= (nx * impulse) / mass
    other.body.velocity.z -= (nz * impulse) / mass
  }
  const speed = -into
  if (speed < 2.5 || field.time - v.crashAt < BUMP.every) return
  v.crashAt = field.time
  const at = pointOf(v, [0, 0.6, 0], new THREE.Vector3())
  sound.crush(at.toArray() as [number, number, number], Math.min(1, speed / 15))
  if (v === fleet.ride) shakeBus.emit(Math.min(1, speed / 14))
  // La carrozzeria assorbe: a 50 km/h un'auto perde un ottavo, a 110 metà. Un urto da solo la riduce male ma non la distrugge.
  hurtVehicle(v, Math.min((v.kind === 'tank' ? 0.3 : 0.5) * Math.max(0, speed - BUMP.free) ** 2, v.hp - spec.hp * 0.05))
  if (other) hurtVehicle(other, 0.5 * Math.max(0, speed - BUMP.free) ** 2 * Math.min(1, spec.mass / mass))
}

function collide(v: Vehicle, solids: FieldSolids, down: ReadonlySet<number>, delta: number): void {
  const { body } = v
  const spec = VEHICLES[v.kind]
  const sin = Math.sin(body.heading)
  const cos = Math.cos(body.heading)
  const radius = spec.radius / WORLD_SCALE
  for (const offset of spec.circles) {
    const rx = sin * offset
    const rz = cos * offset
    const x = (body.at.x + rx) / WORLD_SCALE - field.centre.x
    const z = (body.at.z + rz) / WORLD_SCALE - field.centre.z
    moveWalker(solids, x, z, 0, 0, Math.max(0, v.ground) + spec.step, moved, radius, down)
    const dx = moved.x - x
    const dz = moved.z - z
    const depth = Math.hypot(dx, dz)
    if (depth < 1e-5) continue
    body.at.x += dx * WORLD_SCALE
    body.at.z += dz * WORLD_SCALE
    // Un carro che spinge contro un muro lo sfonda, come fa un mech.
    if (v.kind === 'tank') crushAt(spot.set(x + field.centre.x, 0, z + field.centre.z), radius + 0.15, TANK.mass / 1000, body.velocity.length() / WORLD_SCALE, delta)
    strike(v, rx, rz, dx / depth, dz / depth)
  }
  // I mech non si spostano: si viene spinti via, e chi ci va contro forte si fa male.
  const meet = (px: number, pz: number, reach: number) => {
    const dx = body.at.x / WORLD_SCALE - px
    const dz = body.at.z / WORLD_SCALE - pz
    const distance = Math.hypot(dx, dz)
    const gap = reach + spec.length / WORLD_SCALE - distance
    if (gap <= 0 || distance < 1e-3) return
    body.at.x += (dx / distance) * gap * WORLD_SCALE
    body.at.z += (dz / distance) * gap * WORLD_SCALE
    strike(v, 0, 0, dx / distance, dz / distance)
  }
  if (field.player.position.y < 20) meet(field.player.position.x, field.player.position.z, 1.4 * (field.playerRig?.scale ?? 1))
  for (const enemy of field.enemies) if (enemy.alive && enemy.position.y < 2) meet(enemy.position.x, enemy.position.z, 1.4 * (field.enemyRigs.get(enemy.id)?.scale ?? 1))
  // Un mezzo in corsa travolge gli uomini; contro un carro nemico è un urto vero.
  const pace = body.velocity.length()
  for (const unit of field.units) {
    if (!unit.alive || unit.kind === 'tank') continue
    if (pace > 4 && Math.hypot(unit.position.x - body.at.x / WORLD_SCALE, unit.position.z - body.at.z / WORLD_SCALE) < (spec.length * 0.8) / WORLD_SCALE) {
      hurtUnit(unit, 1000)
      sound.bodyFall([unit.position.x, 0, unit.position.z])
    }
  }
  for (const parked of fleet.parked()) meet(parked.position.x, parked.position.z, 1.4 * (parked.rig?.scale ?? 1))
  // Gli altri mezzi e i carri dei reparti, sagoma contro sagoma: chi pesa meno cede il posto.
  for (const { solid, vehicle: other, unit } of movingSolids()) {
    if (other === v || Math.hypot(solid.x + field.centre.x - body.at.x / WORLD_SCALE, solid.z + field.centre.z - body.at.z / WORLD_SCALE) > 7) continue
    const alone = indexSolids([solid])
    for (const offset of spec.circles) {
      const rx = sin * offset
      const rz = cos * offset
      const x = (body.at.x + rx) / WORLD_SCALE - field.centre.x
      const z = (body.at.z + rz) / WORLD_SCALE - field.centre.z
      moveWalker(alone, x, z, 0, 0, 0, moved, radius)
      const dx = (moved.x - x) * WORLD_SCALE
      const dz = (moved.z - z) * WORLD_SCALE
      const depth = Math.hypot(dx, dz)
      if (depth < 1e-5) continue
      const mass = other ? VEHICLES[other.kind].mass : Infinity
      const yields = other ? mass / (mass + spec.mass) : 1
      body.at.x += dx * yields
      body.at.z += dz * yields
      if (other) {
        other.body.at.x -= dx * (1 - yields)
        other.body.at.z -= dz * (1 - yields)
      }
      if (unit && v.kind === 'tank' && pace > 5 && field.time - v.crashAt > BUMP.every) hurtUnit(unit, 2 * pace * pace)
      strike(v, rx, rz, dx / depth, dz / depth, other)
    }
  }
}

/** L'asse davanti e quello dietro poggiano dove c'è qualcosa: il mezzo sale e si inclina. */
function settle(v: Vehicle, solids: FieldSolids, down: ReadonlySet<number>, delta: number): void {
  const { body } = v
  const half = v.kind === 'tank' ? 2.4 : 1.62
  const ahead = (half / WORLD_SCALE) * Math.sin(body.heading)
  const along = (half / WORLD_SCALE) * Math.cos(body.heading)
  const x = body.at.x / WORLD_SCALE - field.centre.x
  const z = body.at.z / WORLD_SCALE - field.centre.z
  const reach = VEHICLES[v.kind].step + v.ground
  const front = groundAt(solids, x + ahead, z + along, reach, down)
  const back = groundAt(solids, x - ahead, z - along, reach, down)
  const ease = 1 - Math.exp(-delta * 9)
  v.ground += ((front + back) / 2 - v.ground) * ease
  v.tilt += (-Math.atan2((front - back) * WORLD_SCALE, half * 2) - v.tilt) * ease
}

/** Il caccia tocca qualcosa che non sono le ruote: a bassa velocità striscia, altrimenti si distrugge. */
function crashed(v: Vehicle, solids: FieldSolids, down: ReadonlySet<number>): boolean {
  const { body } = v
  for (const point of JET_HULL) {
    spot.copy(point).applyQuaternion(body.attitude).add(body.at).divideScalar(WORLD_SCALE)
    if (spot.y < 0) {
      // Uno striscio lieve gratta la lamiera; un tuffo no.
      if (body.velocity.y < -5 || spot.y * WORLD_SCALE < -0.7) return true
      hurtVehicle(v, 2)
      continue
    }
    if (spot.y > 90) continue
    const x = spot.x - field.centre.x
    const z = spot.z - field.centre.z
    for (const solid of nearbySolids(solids, x, z, 0.5)) {
      if (solid.footprint !== undefined && down.has(solid.footprint)) continue
      if (spot.y > solid.bottom && spot.y < solid.top && signedDistance(solid, x, z) < 0) return true
    }
  }
  return false
}

/* -------------------------------------------------------------------------- */
/* Armi                                                                       */
/* -------------------------------------------------------------------------- */

const bore = new THREE.Vector3()
const muzzle = new THREE.Vector3()

/** La volata nel mondo: il perno dell'arma più la canna lungo la sua direzione. */
export function muzzleOf(v: Vehicle, out: THREE.Vector3): THREE.Vector3 {
  const spec = VEHICLES[v.kind]
  const [x, y, z] = spec.pivot
  if (v.kind === 'tank') {
    // Il cannone gira con la torre, che ha il suo asse poco dietro il centro.
    const a = v.body.turret
    pointOf(v, [Math.sin(a) * (z + 0.1), y, Math.cos(a) * (z + 0.1) - 0.1], out)
  } else pointOf(v, [x, y, z], out)
  return out.addScaledVector(boreOf(v.body, bore), spec.barrel / WORLD_SCALE)
}

function fire(v: Vehicle, gun: GunSpec, second: boolean): void {
  boreOf(v.body, bore)
  muzzleOf(v, muzzle)
  // Il cannone del caccia ha pochi gradi di gioco: converge sul punto guardato, se è quasi davanti al muso.
  // shortcut: niente telemetro con l'anticipo, se serve la mira calcolata si aggiunge qui.
  if (v.kind === 'jet' && fleet.helm.aim.angleTo(bore) < 0.07) bore.copy(fleet.helm.aim)
  const missile = v.kind === 'jet' && second
  let homingId: number | undefined
  if (missile) {
    homingId = missileTarget(v)?.id
    pointOf(v, [v.ammo.second % 2 === 0 ? 3.6 : -3.6, -0.7, -1], muzzle)
  }
  const spread = gun.spread
  const direction = bore.clone()
  direction.x += (Math.random() - 0.5) * 2 * spread
  direction.y += (Math.random() - 0.5) * 2 * spread
  direction.z += (Math.random() - 0.5) * 2 * spread
  direction.normalize()
  // Il colpo eredita la velocità del mezzo.
  const velocity = direction.multiplyScalar(gun.speed).addScaledVector(v.body.velocity, 1 / WORLD_SCALE)
  fireBus.emit({
    bayId: 1,
    origin: muzzle.toArray() as [number, number, number],
    velocity: velocity.toArray() as [number, number, number],
    gravityScale: missile ? 0 : 1,
    damage: gun.damage,
    momentum: gun.momentum,
    color: gun.color,
    size: gun.size,
    kind: missile ? 'missile' : 'ballistic',
    owner: 'player',
    support: true,
    blast: gun.blast,
    homingId
  })
  v.shotAt = second && v.kind === 'tank' ? v.shotAt : field.time
  if (gun.kick > 0) recoil(v.body, gun.kick)
  if (v.kind === 'tank' && !second) {
    shakeBus.emit(0.8)
    spawnPuffs('smoke', muzzle, 5, { radius: 0.4, size: 1.1, rise: 0.4, life: 1.6, alpha: 0.5, shade: 0.8 })
    spawnPuffs('dust', spot.copy(muzzle).setY(0.1), 6, { radius: 1.2, size: 1.5, rise: 0.3, life: 2.2, alpha: 0.4 })
  }
}

const at0 = new THREE.Vector3()

/** L'ostile più vicino al muso entro il cono del cercatore: lo segue il missile. */
export function missileTarget(v: Vehicle): { id: number; distance: number; at: THREE.Vector3 } | null {
  let best: { id: number; distance: number; at: THREE.Vector3 } | null = null
  let angle = 0.35
  boreOf(v.body, near)
  // Con un aggancio il cercatore guarda lì, anche un po' fuori dal cono; altrimenti sceglie da sé il mech più vicino al muso.
  const locked = lockedFoe()
  if (locked) {
    spot.copy(locked.at).sub(at0.copy(v.body.at).divideScalar(WORLD_SCALE))
    return spot.angleTo(near) < 0.7 && spot.length() < 600 ? { id: locked.id, distance: spot.length(), at: locked.at.clone() } : null
  }
  for (const enemy of field.enemies) {
    if (!enemy.alive) continue
    const at = enemy.position.clone().setY(enemy.position.y + 3)
    spot.copy(v.body.at).divideScalar(WORLD_SCALE)
    const to = at.clone().sub(spot)
    const off = to.angleTo(near)
    if (off < angle && to.length() < 600) {
      angle = off
      best = { id: enemy.id, distance: to.length(), at }
    }
  }
  return best
}

function stepGuns(v: Vehicle): void {
  const { foot } = field
  const spec = VEHICLES[v.kind]
  const second = fleet.second && spec.second !== undefined
  const gun = second ? spec.second! : spec.main
  const slot = second ? 'second' : 'main'
  const next = second ? 'nextSecond' : 'nextMain'
  if (!foot.trigger || field.time < v[next]) return
  if (v.ammo[slot] <= 0) {
    if (!foot.held) sound.dryFire([foot.position.x, foot.position.y + EYE_HEIGHT, foot.position.z])
    foot.held = true
    return
  }
  foot.held = true
  v.ammo[slot] -= 1
  v[next] = field.time + 1 / gun.rate
  fire(v, gun, second)
}

/** Quanto è pronta l'arma principale scelta, 0-1: la ricarica del cannone, a schermo. */
export function gunReady(v: Vehicle): number {
  const spec = VEHICLES[v.kind]
  const second = fleet.second && spec.second !== undefined
  const gun = second ? spec.second! : spec.main
  return Math.min(1, Math.max(0, 1 - ((second ? v.nextSecond : v.nextMain) - field.time) * gun.rate))
}

/* -------------------------------------------------------------------------- */
/* Un passo                                                                   */
/* -------------------------------------------------------------------------- */

const idle = blankHelm()
const nose = new THREE.Vector3()

/** Avanza tutti i mezzi: quello guidato con i comandi, gli altri fermi col freno tirato (o in caduta, se è un aereo lasciato). */
export function stepFleet(delta: number): void {
  stepBoarding()
  if (fleet.list.length === 0) return
  const solids = fieldSolids(fieldLayout())
  const down = useDestruction.getState().down
  for (const v of fleet.list) {
    const mine = v === fleet.ride
    const { body } = v
    const moving = body.velocity.lengthSq() > 0.01
    if (!mine && !moving && (v.kind !== 'jet' || body.grounded)) continue
    let helm = fleet.helm
    if (!mine || !v.alive) {
      // Senza pilota, o distrutto: freni tirati a terra; in volo i motori restano come sono e nessuno governa.
      helm = idle
      helm.brake = v.kind !== 'jet' || body.grounded
      helm.drive = 0
      nose.set(0, -0.15, 1).applyQuaternion(body.attitude)
      helm.aim.copy(v.kind === 'jet' ? nose : boreOf(body, nose))
    } else if (v.kind === 'jet') homeward(body, helm)
    const wasFlying = v.kind === 'jet' && !body.grounded
    const sink = body.velocity.y
    if (v.alive || v.kind !== 'jet' || body.grounded) stepBody(body, helm, delta)
    else {
      // Un relitto in aria cade e basta.
      body.velocity.y -= 9.81 * delta
      body.at.addScaledVector(body.velocity, delta)
      if (body.at.y < 1) {
        body.at.y = 1
        body.velocity.set(0, 0, 0)
        body.grounded = true
        perish(v)
        blastBus.emit({ position: pointOf(v, [0, 0, 0], new THREE.Vector3()).toArray() as [number, number, number], power: 1.8, rubble: false, sound: 'explosion' })
        addFire(pointOf(v, [0, 0, 0], new THREE.Vector3()), 60, 1.4)
      }
      if (v === fleet.ride) drive(v, delta)
      continue
    }
    if (v.kind === 'jet') {
      if (body.at.y > JET.stance + 4) v.flown = true
      // Atterraggio: le gambe del carrello reggono quattro metri al secondo, oltre cedono.
      if (wasFlying && body.grounded && v.flown && sink < -4.2) hurtVehicle(v, (sink * sink - 14) * 14)
      if (v.alive && body.at.y < 320 && crashed(v, solids, down)) body.velocity.length() > 12 ? perish(v) : hurtVehicle(v, 40)
      if (v.alive && body.grounded) collide(v, solids, down, delta)
    } else {
      if (v.kind === 'car') aimTurret(body, helm.aim, 2.6, 1.8, [-0.25, 0.7], delta)
      collide(v, solids, down, delta)
      settle(v, solids, down, delta)
      smokeTrail(v, delta)
    }
    if (v !== fleet.ride) continue
    drive(v, delta)
  }
}

/** Il pilota viaggia col mezzo: posizione per chi gli spara, armi, rifornimento ai depositi. */
function drive(v: Vehicle, delta: number): void {
  const { foot } = field
  const { body } = v
  pointOf(v, VEHICLES[v.kind].seat, foot.position)
  foot.position.y = Math.max(0, foot.position.y - EYE_HEIGHT)
  foot.speed = 0
  foot.grounded = true
  foot.vy = 0
  // In auto la vista gira col mezzo; torre e caccia hanno la mira stabilizzata.
  if (v.kind === 'car') foot.heading += body.spin.y * delta
  if (!foot.trigger) foot.held = false
  if (!v.alive) {
    // Restare in un mezzo in fiamme è una scelta di chi guida: brucia, un morso al secondo.
    if (Math.floor(field.time) !== Math.floor(field.time - delta)) hurtFoot((BURN * 120) / 100, true)
    return
  }
  stepGuns(v)
  // Ai depositi, da fermi: munizioni e riparazioni.
  if (body.velocity.length() > 1 || !body.grounded && v.kind === 'jet') return
  const near = fieldLayout().depots.some((depot) => Math.hypot(foot.position.x - field.centre.x - depot.x, foot.position.z - field.centre.z - depot.z) < DEPOT_RADIUS * 1.4)
  const strip = fleet.runway
  const parked = v.kind === 'jet' && strip !== null && Math.abs(foot.position.z - field.centre.z - strip.z) < strip.width
  if (!near && !parked) return
  const spec = VEHICLES[v.kind]
  v.hp = Math.min(spec.hp, v.hp + spec.hp * 0.04 * delta)
  if (v.ammo.main === spec.main.ammo && v.ammo.second === (spec.second?.ammo ?? 0)) return
  v.ammo = { main: spec.main.ammo, second: spec.second?.ammo ?? 0 }
  sound.pickup([foot.position.x, 0.4, foot.position.z])
  pushMessage('Munizioni del mezzo al completo')
}

/** Uscito dallo spazio della missione, il computer di bordo riporta il muso verso il campo. */
function homeward(body: Body, helm: Helm): void {
  const dx = body.at.x - field.centre.x * WORLD_SCALE
  const dz = body.at.z - field.centre.z * WORLD_SCALE
  const far = Math.hypot(dx, dz)
  if (far > AIRSPACE.radius) {
    helm.aim.set(-dx / far, THREE.MathUtils.clamp((400 - body.at.y) / 1500, -0.2, 0.2), -dz / far).normalize()
    if (field.time - lastCall > 6) {
      lastCall = field.time
      pushMessage('Fuori dallo spazio della missione: rientro automatico', 'warning')
    }
  } else if (body.at.y > AIRSPACE.top) helm.aim.y = Math.min(helm.aim.y, -0.05)
}
let lastCall = -100

/** Polvere dietro a ruote e cingoli, fumo delle gomme che slittano, fumo nero se il mezzo è malconcio. */
function smokeTrail(v: Vehicle, delta: number): void {
  const { body } = v
  const speed = Math.abs(groundSpeed(body).ahead)
  const back = v.kind === 'tank' ? -3.4 : -1.9
  const wide = v.kind === 'tank' ? 1.4 : 0.9
  if (Math.random() < (speed / 14 + body.slip * 1.6) * 9 * delta) {
    pointOf(v, [Math.random() < 0.5 ? wide : -wide, 0.1, back], spot)
    spawnPuffs('dust', spot, 1, { radius: 0.15, size: 0.5 + speed * 0.03, rise: 0.25, life: 1.8, alpha: 0.16 + body.slip * 0.2, shade: body.slip > 0.5 ? 0.85 : 0.6 })
  }
  if (v.hp < VEHICLES[v.kind].hp * 0.4 && Math.random() < 7 * delta) spawnPuffs('smoke', pointOf(v, [0, 1.6, v.kind === 'tank' ? -2.6 : 1.6], spot), 1, { radius: 0.15, size: 0.8, rise: 1.2, life: 2.4, alpha: 0.5, shade: 0.15 })
}

/** Chi guida può combattere? In missione e non a fine partita. */
export const riding = (): Vehicle | null => (useFieldStore.getState().phase === 'combat' ? fleet.ride : null)
