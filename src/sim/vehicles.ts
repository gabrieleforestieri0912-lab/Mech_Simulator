import * as THREE from 'three'
import { GRAVITY } from './suspension'

/* ============================================================================
 * Fisica dei mezzi che si guidano
 * Forze vere in unità SI: fuoristrada (due assi, gomme con cerchio d'attrito,
 * motore a potenza costante, trasferimento di carico), carro (due cingoli,
 * aderenza, resistenza a girare, torre brandeggiata) e caccia (corpo rigido con
 * portanza, stallo, resistenza indotta, spinta e carrello a molle).
 * Assi del corpo come nei modelli: x a sinistra di chi guida, y in alto, z
 * avanti; imbardata positiva = si gira a sinistra. Nessuna dipendenza dalla
 * mappa né da React: si prova con `npm test`.
 * ========================================================================== */

export type VehicleKind = 'car' | 'tank' | 'jet'

/** Comandi di chi guida: -1..1, più lo sguardo (direzione nel mondo) che muove torre e muso dell'aereo. */
export interface Helm {
  /** Gas (o avanti e indietro). */
  drive: number
  /** Sterzo: positivo a sinistra. Sul caccia è il rollio a mano. */
  steer: number
  /** Freno a mano, freni delle ruote, aerofreni. */
  brake: boolean
  aim: THREE.Vector3
}
export const blankHelm = (): Helm => ({ drive: 0, steer: 0, brake: false, aim: new THREE.Vector3(0, 0, 1) })

/** Stato fisico di un mezzo. Posizione, velocità e quota in metri. */
export interface Body {
  kind: VehicleKind
  at: THREE.Vector3
  velocity: THREE.Vector3
  /** Assetto completo; per auto e carro nasce da `heading` più il molleggio. */
  attitude: THREE.Quaternion
  heading: number
  /** Velocità angolare: auto e carro usano solo `y`; il caccia tutte e tre, negli assi del corpo. */
  spin: THREE.Vector3
  /** Molleggio della cassa: beccheggio (muso giù positivo) e rollio, radianti, con le loro velocità. */
  sway: { pitch: number; roll: number; pitchRate: number; rollRate: number }
  /** Angolo delle ruote sterzanti, giri delle ruote (radianti), corsa dei due cingoli (metri: sinistro, destro). */
  steer: number
  wheel: number
  tracks: [number, number]
  /** Torre (o mitragliatrice) rispetto allo scafo, e alzo del cannone, radianti. */
  turret: number
  elevation: number
  /** Solo caccia: manetta 0-1, incidenza, fattore di carico, stallo, ruote a terra, carrello 0-1 (1 = fuori), comandi dati alle superfici. */
  throttle: number
  alpha: number
  load: number
  stalled: boolean
  grounded: boolean
  gear: number
  surfaces: { pitch: number; roll: number; yaw: number }
  /** Quanto slittano le gomme, 0-1: per il fumo e lo stridio. */
  slip: number
}

export function createBody(kind: VehicleKind, x: number, z: number, heading: number): Body {
  const attitude = new THREE.Quaternion().setFromAxisAngle(UP, heading)
  return {
    kind, at: new THREE.Vector3(x, kind === 'jet' ? JET.stance : 0, z), velocity: new THREE.Vector3(), attitude, heading, spin: new THREE.Vector3(),
    sway: { pitch: 0, roll: 0, pitchRate: 0, rollRate: 0 }, steer: 0, wheel: 0, tracks: [0, 0], turret: 0, elevation: 0,
    throttle: 0, alpha: 0, load: 1, stalled: false, grounded: true, gear: 1, surfaces: { pitch: 0, roll: 0, yaw: 0 }, slip: 0
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const AIR = 1.225
const clamp = THREE.MathUtils.clamp
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
/** Passo di integrazione, secondi. */
const DT = 1 / 120

/** Fuoristrada blindato: 4,2 t, 190 kW alle quattro ruote. */
export const CAR = {
  mass: 4200, inertia: 7800, front: 1.62, rear: 1.62, cg: 0.95, power: 190e3, pull: 26e3, top: 36, reverse: 9,
  grip: 0.85, slide: 0.62, stiffness: 9, brake: 0.95, lock: 0.62, steerRate: 2.6, traction: 0.55, drag: 1.9, rolling: 0.016, radius: 0.5
} as const
/** Carro da battaglia: 46 t, 1100 kW; `gauge` è la distanza fra i cingoli, `contact` il tratto a terra. */
export const TANK = {
  mass: 46000, inertia: 230e3, gauge: 2.84, contact: 4.4, power: 1100e3, grip: 0.8, skid: 0.5, rolling: 0.035, top: 19.4, reverse: 8.6, turn: 0.75, lateral: 4.5,
  traverse: 0.75, elevate: 0.45, elevation: [-0.15, 0.35] as const, trunnion: 2.06
} as const
/** Caccia bimotore: 18 t, 200 kN con i postbruciatori. `stance`: quota del baricentro con le ruote a terra. */
export const JET = {
  mass: 18000, thrust: 200e3, wing: 50, lift: 4.1, zero: 0.12, stall: 0.4, drag0: 0.021, induced: 0.115, side: 1.1,
  loadMax: 8.5, rates: new THREE.Vector3(0.95, 0.45, 3.2), agility: new THREE.Vector3(3.4, 1.4, 9), full: 5200, stance: 2.55,
  inertia: new THREE.Vector3(2e5, 2.2e5, 3.4e4), spring: 5.2e5, damper: 7e4, gearUp: 12, gearDown: 45, brake: 0.45
} as const
/** Il baricentro del caccia sta poco davanti al carrello principale: il modello si disegna spostato di tanto lungo z. */
export const JET_CG = -1.2
/** Ruote del caccia rispetto al baricentro: muso e principali. */
const JET_WHEELS = [new THREE.Vector3(0, -JET.stance, 6.5), new THREE.Vector3(1.7, -JET.stance, -0.75), new THREE.Vector3(-1.7, -JET.stance, -0.75)]
/** Punti dello scafo che non devono toccare niente: muso, estremità alari, coda, pancia. */
export const JET_HULL = [new THREE.Vector3(0, -0.2, 10.6), new THREE.Vector3(7.4, -0.2, -2.6), new THREE.Vector3(-7.4, -0.2, -2.6), new THREE.Vector3(1.4, -1.1, -7.8), new THREE.Vector3(-1.4, -1.1, -7.8), new THREE.Vector3(0, -1.3, 1)]

/** Avanza il mezzo di `delta` secondi, a passi fissi piccoli: un fotogramma lungo resta stabile. */
export function stepBody(body: Body, helm: Helm, delta: number): void {
  const steps = Math.max(1, Math.round(delta / DT))
  const dt = delta / steps
  for (let k = 0; k < steps; k += 1) {
    if (body.kind === 'car') stepCar(body, helm, dt)
    else if (body.kind === 'tank') stepTank(body, helm, dt)
    else stepJet(body, helm, dt)
  }
}

/** Velocità in avanti e di lato (sinistra positiva) di un mezzo a terra. */
export function groundSpeed(body: Body): { ahead: number; aside: number } {
  const sin = Math.sin(body.heading)
  const cos = Math.cos(body.heading)
  return { ahead: body.velocity.x * sin + body.velocity.z * cos, aside: body.velocity.x * cos - body.velocity.z * sin }
}

function setGround(body: Body, ahead: number, aside: number, dt: number): void {
  const sin = Math.sin(body.heading)
  const cos = Math.cos(body.heading)
  body.velocity.x = ahead * sin + aside * cos
  body.velocity.z = ahead * cos - aside * sin
  body.at.x += body.velocity.x * dt
  body.at.z += body.velocity.z * dt
  body.heading += body.spin.y * dt
}

/** La cassa sulle molle: l'accelerazione la inclina, le molle la riportano. */
function rock(body: Body, ahead: number, aside: number, dt: number, omega: number, give: number): void {
  const { sway } = body
  sway.pitchRate += (-omega * omega * sway.pitch - 1.1 * omega * sway.pitchRate - ahead * give * omega * omega) * dt
  sway.rollRate += (-omega * omega * sway.roll - 1.1 * omega * sway.rollRate + aside * give * omega * omega) * dt
  sway.pitch += sway.pitchRate * dt
  sway.roll += sway.rollRate * dt
  body.attitude.setFromEuler(euler.set(sway.pitch, body.heading, -sway.roll, 'YXZ'))
}
const euler = new THREE.Euler()

/** Forza laterale di un asse: cresce con la deriva e satura al cerchio d'attrito, da cui è già tolta la forza lungo la ruota. */
function tyre(slipAngle: number, load: number, along: number, grip: number): number {
  const limit = Math.sqrt(Math.max(0, (grip * load) ** 2 - along * along))
  return -limit * Math.tanh((CAR.stiffness * slipAngle * load) / Math.max(1, limit))
}

function stepCar(body: Body, helm: Helm, dt: number): void {
  let { ahead, aside } = groundSpeed(body)
  const speed = Math.abs(ahead)
  // Più si va forte, meno sterzo serve per lo stesso raggio: a fondo corsa le gomme lavorano al loro massimo, non oltre.
  const target = helm.steer * CAR.lock / (1 + (speed / 11) ** 2)
  body.steer += clamp(target - body.steer, -CAR.steerRate * dt, CAR.steerRate * dt)
  const weight = CAR.mass * GRAVITY
  const braking = helm.drive !== 0 && Math.sign(helm.drive) !== Math.sign(ahead) && speed > 0.6
  let drive = 0
  if (!braking && helm.drive !== 0) {
    const top = helm.drive > 0 ? CAR.top : CAR.reverse
    if (speed < top) drive = helm.drive * Math.min(CAR.pull, CAR.power / Math.max(1, speed))
  }
  // Frenando con lo sterzo girato l'antibloccaggio lascia alle gomme di che curvare.
  const stop = braking ? -Math.sign(ahead) * CAR.brake * (1 - 0.35 * Math.abs(helm.steer)) * CAR.grip * weight * Math.abs(helm.drive) : 0
  // Senza gas il motore frena un poco.
  const resist = -Math.sign(ahead) * (CAR.rolling * weight + (helm.drive === 0 ? 1500 : 0)) * Math.min(1, speed / 0.3) - CAR.drag * ahead * speed
  const length = CAR.front + CAR.rear
  const accel = (drive + stop) / CAR.mass
  const loadFront = clamp((weight * CAR.rear - CAR.mass * accel * CAR.cg) / length, weight * 0.15, weight * 0.85)
  const loadRear = weight - loadFront
  // Il controllo di trazione tiene la spinta sotto una quota dell'aderenza di ogni asse, e la dimezza a sterzo pieno:
  // senza, a gas aperto le ruote davanti spendono tutto in avanti e l'auto tira dritto.
  const hold = CAR.traction * CAR.grip * (1 - 0.45 * Math.abs(helm.steer))
  const pull = (load: number) => clamp(drive * (load / weight), -hold * load, hold * load)
  let front = pull(loadFront) + stop * (loadFront / weight)
  let rear = pull(loadRear) + stop * (loadRear / weight)
  const locked = helm.brake && speed > 0.2
  if (helm.brake) rear = -Math.sign(ahead) * CAR.slide * loadRear * Math.min(1, speed / 0.5)
  front = clamp(front, -CAR.grip * loadFront, CAR.grip * loadFront)
  rear = clamp(rear, -CAR.grip * loadRear, CAR.grip * loadRear)
  const spin = body.spin.y
  // La deriva è fra dove punta la ruota e dove va davvero: da ferma non spinge di lato, e vale anche in retromarcia.
  const cos = Math.cos(body.steer)
  const sin = Math.sin(body.steer)
  const across = aside + CAR.front * spin
  const slipFront = Math.atan2(across * cos - ahead * sin, Math.max(2, Math.abs(ahead * cos + across * sin)))
  const slipRear = Math.atan2(aside - CAR.rear * spin, Math.max(2, speed))
  const sideFront = tyre(slipFront, loadFront, front, CAR.grip)
  // Ruote dietro bloccate: strisciano, e di lato non tengono quasi più.
  const sideRear = tyre(slipRear, loadRear, locked ? rear * 0.9 : rear, locked ? CAR.slide : CAR.grip)
  const fx = front * cos - sideFront * sin + rear + resist
  const fy = sideFront * cos + front * sin + sideRear
  const ax = fx / CAR.mass
  const ay = fy / CAR.mass
  // La velocità sta nel mondo (`setGround`): il giro del muso la scompone già, qui non si conta di nuovo.
  ahead += ax * dt
  aside += ay * dt
  body.spin.y += ((CAR.front * (sideFront * cos + front * sin) - CAR.rear * sideRear) / CAR.inertia) * dt
  // Da quasi fermi le gomme rotolano senza deriva: si passa alla geometria dello sterzo.
  const rolling = clamp((3.5 - speed) / 2.5, 0, 1)
  if (rolling > 0 && !locked) {
    const k = 1 - Math.exp(-dt * 14 * rolling)
    body.spin.y += ((ahead * Math.tan(body.steer)) / length - body.spin.y) * k
    aside += (body.spin.y * CAR.rear - aside) * k
  }
  if (helm.drive === 0 && Math.abs(ahead) < 0.12) ahead = 0
  body.slip = clamp(Math.max(Math.abs(slipFront), Math.abs(slipRear), locked ? 0.5 : 0) * 2.4 - 0.35, 0, 1) * Math.min(1, speed / 4)
  if (!locked) body.wheel += (ahead / CAR.radius) * dt
  setGround(body, ahead, aside, dt)
  rock(body, ax, ay, dt, 9, 0.0085)
}

function stepTank(body: Body, helm: Helm, dt: number): void {
  let { ahead, aside } = groundSpeed(body)
  const speed = Math.abs(ahead)
  const weight = TANK.mass * GRAVITY
  const braking = helm.brake || (helm.drive !== 0 && Math.sign(helm.drive) !== Math.sign(ahead) && speed > 0.4)
  const top = helm.drive > 0 ? TANK.top : TANK.reverse
  // Girare mangia potenza: in curva i cingoli ne hanno meno per avanzare.
  let force = 0
  if (braking) force = -Math.sign(ahead) * TANK.grip * 0.75 * weight * Math.min(1, speed / 0.3)
  else if (helm.drive !== 0 && speed < top) force = helm.drive * Math.min(TANK.grip * 0.75 * weight, (TANK.power * (1 - 0.35 * Math.abs(helm.steer))) / Math.max(1.2, speed))
  force -= Math.sign(ahead) * (TANK.rolling + (helm.drive === 0 ? 0.09 : 0)) * weight * Math.min(1, speed / 0.3)
  // Il giro: la differenza fra i cingoli contro l'attrito di chi striscia di lato sul terreno.
  const wanted = helm.steer * Math.min(TANK.turn, TANK.lateral / Math.max(1, speed))
  const most = (TANK.grip * weight * TANK.gauge) / 2
  const skid = (TANK.skid * weight * TANK.contact) / 4
  const torque = clamp((wanted - body.spin.y) * 1.6e6 + Math.sign(wanted) * skid, -most, most)
  const drag = -Math.sign(body.spin.y) * skid * Math.min(1, Math.abs(body.spin.y) / 0.05)
  body.spin.y += ((torque + drag) / TANK.inertia) * dt
  const slide = -Math.sign(aside) * Math.min(TANK.grip * GRAVITY * 0.8, Math.abs(aside) / dt)
  const ax = force / TANK.mass
  ahead += ax * dt
  aside += slide * dt
  if (Math.abs(aside) < 0.02) aside = 0
  if (helm.drive === 0 && Math.abs(ahead) < 0.06) ahead = 0
  const half = (body.spin.y * TANK.gauge) / 2
  // Girando a sinistra corre di più il cingolo destro.
  body.tracks[0] += (ahead - half) * dt
  body.tracks[1] += (ahead + half) * dt
  body.slip = Math.min(1, Math.abs(body.spin.y) * 0.6 + speed / 40)
  setGround(body, ahead, aside, dt)
  rock(body, ax, ahead * body.spin.y, dt, 6.5, 0.007)
  aimTurret(body, helm.aim, TANK.traverse, TANK.elevate, TANK.elevation, dt)
}

/** Porta torre e canna verso `aim`, alla velocità dei motori: la canna arriva dopo lo sguardo. */
export function aimTurret(body: Body, aim: THREE.Vector3, traverse: number, elevate: number, limits: readonly [number, number], dt: number): void {
  const yaw = wrap(Math.atan2(aim.x, aim.z) - body.heading - body.turret)
  body.turret = wrap(body.turret + clamp(yaw, -traverse * dt, traverse * dt))
  const pitch = clamp(Math.asin(clamp(aim.y, -1, 1)), limits[0], limits[1]) - body.elevation
  body.elevation += clamp(pitch, -elevate * dt, elevate * dt)
}

/** Direzione della canna nel mondo. */
export function boreOf(body: Body, out: THREE.Vector3): THREE.Vector3 {
  if (body.kind === 'jet') return out.set(0, 0, 1).applyQuaternion(body.attitude)
  const yaw = body.heading + body.turret
  return out.set(Math.sin(yaw) * Math.cos(body.elevation), Math.sin(body.elevation), Math.cos(yaw) * Math.cos(body.elevation))
}

/** Il colpo spinge indietro lo scafo e lo fa dondolare: `momentum` in N·s. */
export function recoil(body: Body, momentum: number): void {
  const bore = boreOf(body, new THREE.Vector3())
  const mass = body.kind === 'tank' ? TANK.mass : CAR.mass
  body.velocity.x -= (bore.x * momentum) / mass
  body.velocity.z -= (bore.z * momentum) / mass
  const kick = (momentum / mass) * 0.55
  body.sway.pitchRate -= Math.cos(body.turret) * kick
  body.sway.rollRate += Math.sin(body.turret) * kick
}

const inverse = new THREE.Quaternion()
const local = new THREE.Vector3()
const force = new THREE.Vector3()
const moment = new THREE.Vector3()
const airway = new THREE.Vector3()
const axis = new THREE.Vector3()
const arm = new THREE.Vector3()
const pointSpeed = new THREE.Vector3()
const push = new THREE.Vector3()
const turned = new THREE.Quaternion()

/** Coefficiente di portanza: lineare fino allo stallo, poi il filetto si stacca e resta quella di una lastra. */
export function liftCurve(alpha: number, gear: number): number {
  const linear = JET.lift * alpha + JET.zero + gear * 0.22
  const plate = 0.85 * Math.sin(2 * alpha)
  const stalled = THREE.MathUtils.smoothstep(Math.abs(alpha), JET.stall, JET.stall + 0.14)
  return linear * (1 - stalled) + plate * stalled
}

function stepJet(body: Body, helm: Helm, dt: number): void {
  const { attitude, velocity, spin, surfaces } = body
  inverse.copy(attitude).invert()
  local.copy(velocity).applyQuaternion(inverse)
  const speed = velocity.length()
  const density = AIR * Math.exp(-Math.max(0, body.at.y) / 8500)
  const pressure = 0.5 * density * speed * speed
  const alpha = speed > 4 ? Math.atan2(-local.y, local.z) : 0
  const beta = speed > 4 ? Math.atan2(local.x, Math.abs(local.z) + 1e-3) : 0
  body.alpha = alpha
  body.stalled = !body.grounded && Math.abs(alpha) > JET.stall

  // Manetta: W apre, S chiude; i motori salgono di giri in un paio di secondi.
  body.throttle = clamp(body.throttle + helm.drive * 0.55 * dt, 0, 1)
  force.set(0, 0, body.throttle * JET.thrust * Math.min(1, density / AIR + 0.1))

  // Forze dell'aria: portanza perpendicolare alla corrente, resistenza contro, deriva sul fianco.
  if (speed > 1) {
    const cl = liftCurve(alpha, body.gear)
    const cd = JET.drag0 + body.gear * 0.025 + (helm.brake ? 0.07 : 0) + JET.induced * cl * cl + 1.3 * Math.sin(alpha) ** 2 * THREE.MathUtils.smoothstep(Math.abs(alpha), JET.stall, JET.stall + 0.3)
    airway.copy(local).divideScalar(speed)
    const q = pressure * JET.wing
    push.crossVectors(airway, axis.set(1, 0, 0)).normalize().multiplyScalar(cl * q)
    force.add(push).addScaledVector(airway, -cd * q)
    force.x -= JET.side * beta * q
    body.load = (cl * q) / (JET.mass * GRAVITY)
  } else body.load = 1

  // Comandi di volo elettronici: chiedono una velocità di rotazione, le superfici la danno quanto l'aria permette.
  const authority = Math.min(1, pressure / JET.full)
  steerJet(body, helm, speed)
  const pull = Math.min(JET.rates.x, (JET.loadMax * GRAVITY) / Math.max(40, speed))
  // Oltre l'incidenza di sicurezza il computer smette di tirare.
  let limit = clamp((JET.stall * 0.88 - alpha) * 8, -1, 1)
  // Vicino a terra limita anche l'assetto: la coda, otto metri dietro, toccherebbe la pista.
  if (body.at.y < 9) {
    const climb = Math.asin(clamp(axis.set(0, 0, 1).applyQuaternion(attitude).y, -1, 1))
    limit = Math.min(limit, clamp((Math.asin(clamp((body.at.y - 1.4) / 7.8, 0, 1)) - climb) * 8, -1, 1))
  }
  const pitchUp = Math.min(surfaces.pitch, limit) * (surfaces.pitch < 0 ? 0.45 : 1) * pull
  const demand = (wanted: number, now: number, agility: number) => clamp((wanted - now) * 5, -agility, agility) * authority
  moment.x = -demand(pitchUp, -spin.x, JET.agility.x)
  moment.y = demand(surfaces.yaw * JET.rates.y, spin.y, JET.agility.y) + beta * 5 * authority
  moment.z = demand(surfaces.roll * JET.rates.z, spin.z, JET.agility.z)
  // Senza aria sulle superfici il muso cade verso dove si va, come una freccia.
  moment.x += alpha * 0.9 * Math.min(1, pressure / 900) * (body.stalled ? 1 : 0)
  moment.multiply(JET.inertia)

  force.applyQuaternion(attitude)
  force.y -= JET.mass * GRAVITY
  body.grounded = false
  if (body.gear > 0.9 && body.at.y < JET.stance + 3) {
    JET_WHEELS.forEach((wheel, index) => rollWheel(body, wheel, index === 0 ? 0.35 : 1, helm, dt))
  }
  velocity.addScaledVector(force, dt / JET.mass)
  spin.x += (moment.x / JET.inertia.x) * dt
  spin.y += (moment.y / JET.inertia.y) * dt
  spin.z += (moment.z / JET.inertia.z) * dt
  body.at.addScaledVector(velocity, dt)
  const rate = spin.length()
  if (rate > 1e-6) attitude.multiply(turned.setFromAxisAngle(axis.copy(spin).divideScalar(rate), rate * dt)).normalize()
  axis.set(0, 0, 1).applyQuaternion(attitude)
  body.heading = Math.atan2(axis.x, axis.z)
  // Il carrello rientra da solo appena staccati, ed esce in avvicinamento.
  const down = body.at.y < JET.stance + JET.gearUp || (body.at.y < JET.gearDown && speed < 105 && velocity.y < 0)
  body.gear = clamp(body.gear + (down ? dt : -dt) / 2.2, 0, 1)
}

/** Una ruota: molla e ammortizzatore, attrito di lato, freni. Somma la sua spinta a `force` e `moment`. */
function rollWheel(body: Body, wheel: THREE.Vector3, share: number, helm: Helm, dt: number): void {
  arm.copy(wheel).applyQuaternion(body.attitude)
  const depth = -(body.at.y + arm.y)
  if (depth <= 0) return
  body.grounded = true
  // Velocità del punto a terra: quella del baricentro più la rotazione.
  axis.copy(body.spin).applyQuaternion(body.attitude)
  pointSpeed.crossVectors(axis, arm).add(body.velocity)
  const load = Math.max(0, (JET.spring * depth - JET.damper * pointSpeed.y) * share)
  const sin = Math.sin(body.heading)
  const cos = Math.cos(body.heading)
  let ahead = pointSpeed.x * sin + pointSpeed.z * cos
  let aside = pointSpeed.x * cos - pointSpeed.z * sin
  // Il ruotino sterza: a terra è lui che gira l'aereo.
  const steer = share < 1 ? body.surfaces.yaw * 0.7 * Math.min(1, 14 / Math.max(6, Math.abs(ahead))) : 0
  const sinS = Math.sin(steer)
  const cosS = Math.cos(steer)
  const rolling = ahead * cosS + aside * sinS
  const sliding = aside * cosS - ahead * sinS
  const mass = (JET.mass * share) / 2.35
  const stop = (helm.brake && share === 1 ? JET.brake : 0.018) * load
  ahead = -Math.sign(rolling) * Math.min(stop, (Math.abs(rolling) * mass) / dt)
  aside = -Math.sign(sliding) * Math.min(0.75 * load, (Math.abs(sliding) * mass * 0.35) / dt)
  const fx = ahead * cosS - aside * sinS
  const fy = aside * cosS + ahead * sinS
  push.set(fx * sin + fy * cos, load, fx * cos - fy * sin)
  force.add(push)
  moment.add(arm.cross(push).applyQuaternion(inverse))
}

/**
 * Il muso va verso lo sguardo: si rolla finché il bersaglio sta «sopra» la testa e si
 * tira, come fa un pilota. Vicino alla rotta si livellano le ali. `steer` è il rollio a mano.
 */
function steerJet(body: Body, helm: Helm, speed: number): void {
  const { surfaces } = body
  local.copy(helm.aim).applyQuaternion(inverse)
  const off = Math.acos(clamp(local.z, -1, 1))
  const left = clamp(Math.atan2(local.x, Math.max(0.05, local.z)), -1.2, 1.2)
  let up = clamp(Math.atan2(local.y, Math.max(0.05, local.z)), -1.2, 1.2)
  if (body.grounded) {
    // In corsa il muso si alza solo alla velocità di rotazione, e non oltre: la coda toccherebbe.
    surfaces.pitch = speed > 66 ? clamp((Math.min(Math.asin(clamp(helm.aim.y, -1, 1)), 0.2) - Math.asin(clamp(axis.set(0, 0, 1).applyQuaternion(body.attitude).y, -1, 1))) * 3, -0.4, 0.5) : -0.1
    surfaces.yaw = clamp(helm.steer + left * 1.5, -1, 1)
    surfaces.roll = 0
    return
  }
  // Il muso punta sopra la rotta dell'incidenza: è la traiettoria, non il muso, che va dove si guarda.
  axis.set(0, 1, 0).applyQuaternion(body.attitude)
  up += body.alpha * clamp(axis.y, 0, 1)
  surfaces.pitch = clamp(up * 3.2, -1, 1)
  surfaces.yaw = clamp(left * 1.6, -1, 1)
  // Rollio (positivo a destra: ala sinistra su): verso il bersaglio se è lontano, ali livellate se è vicino.
  const level = Math.atan2(axis.set(1, 0, 0).applyQuaternion(body.attitude).y, Math.max(0.05, push.set(0, 1, 0).applyQuaternion(body.attitude).y))
  const bank = Math.atan2(-local.x, Math.max(0, local.y) + 0.06)
  const hard = THREE.MathUtils.smoothstep(off, 0.03, 0.2)
  surfaces.roll = helm.steer !== 0 ? -helm.steer : clamp((-level * (1 - hard) + bank * hard) * 1.1, -1, 1)
}
