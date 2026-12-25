import * as THREE from 'three'

/* ============================================================================
 * Paracadute a profilo alare
 * Metri, secondi, newton. Il pilota esce con il razzo del seggiolino, frena in
 * caduta, poi la vela si gonfia in un secondo e mezzo e vola: portanza e
 * resistenza sull'aria che la investe, vento compreso. I comandi sono quelli
 * veri: un freno solo la inclina e la fa virare, tutti e due la rallentano (e
 * tirati all'ultimo spianano la discesa), le bretelle davanti la fanno scendere
 * in fretta. Freni tenuti a fondo troppo a lungo: la vela stalla.
 * ========================================================================== */

export const CHUTE = {
  /** Pilota, equipaggiamento e vela. */
  mass: 112,
  /** Superficie della vela e lunghezza del fascio funicolare. */
  area: 23,
  lines: 7.2,
  /** Il razzo: spinta per massa e durata. */
  rocket: 140,
  burn: 0.32,
  /** Resistenza del corpo e del freno del seggiolino, m². */
  body: 0.7,
  drogue: 1.1,
  /** Quanto ci mette a gonfiarsi, e sotto quale velocità si può aprire senza strapparla. */
  inflate: 1.6,
  opening: 70
} as const

const AIR = 1.225
const GRAVITY = 9.81

export interface ChuteInput {
  /** −1 a destra … 1 a sinistra: quale freno si tira. */
  steer: number
  /** Tutti e due i freni, 0-1. */
  flare: number
  /** Bretelle davanti, 0-1. */
  dive: number
}

export interface ChuteState {
  /** Gli occhi del pilota, metri, e la sua velocità. */
  at: THREE.Vector3
  velocity: THREE.Vector3
  /** Dove punta la vela, e quanto è inclinata. */
  heading: number
  bank: number
  /** 0 nel sacco, 1 gonfia. */
  open: number
  age: number
  /** I due freni, 0-1 (sinistro, destro), con la corsa delle braccia. */
  brakes: [number, number]
  dive: number
  /** Da quanto i freni sono a fondo; oltre tre secondi si stalla. */
  held: number
  stalled: boolean
  /** Verso della vela visto dal pilota: le funicelle seguono la forza, e il corpo ci dondola sotto. */
  up: THREE.Vector3
  swing: THREE.Vector3
  /** Accelerazione sentita, in g: lo strappo dell'apertura. */
  load: number
  /** Punti salute persi contro i muri durante la discesa: si pagano a terra. */
  bruises: number
}

export function launchChute(at: THREE.Vector3, velocity: THREE.Vector3, heading: number): ChuteState {
  return { at: at.clone(), velocity: velocity.clone(), heading, bank: 0, open: 0, age: 0, brakes: [0, 0], dive: 0, held: 0, stalled: false, up: new THREE.Vector3(0, 1, 0), swing: new THREE.Vector3(), load: 1, bruises: 0 }
}

/** Vento al suolo, con le raffiche: più forte in quota. */
export function windAt(height: number, time: number, out: THREE.Vector3): THREE.Vector3 {
  const strength = 1.6 + 1.8 * Math.min(1, Math.max(0, height) / 120) + 0.7 * Math.sin(time * 0.53) * Math.sin(time * 0.19 + 1)
  const from = 0.9 + 0.12 * Math.sin(time * 0.11)
  return out.set(Math.sin(from) * strength, 0, Math.cos(from) * strength)
}

const air = new THREE.Vector3()
const flow = new THREE.Vector3()
const lift = new THREE.Vector3()
const force = new THREE.Vector3()
const ahead = new THREE.Vector3()
const side = new THREE.Vector3()
const wish = new THREE.Vector3()
const STEP = 1 / 240

const approach = (value: number, goal: number, step: number) => value + THREE.MathUtils.clamp(goal - value, -step, step)

function advance(c: ChuteState, input: ChuteInput, wind: THREE.Vector3, dt: number): void {
  c.age += dt
  const steer = THREE.MathUtils.clamp(input.steer, -1, 1)
  const flare = THREE.MathUtils.clamp(input.flare, 0, 1)
  c.brakes[0] = approach(c.brakes[0], Math.min(1, flare + Math.max(0, steer) * 0.8), dt * 3.2)
  c.brakes[1] = approach(c.brakes[1], Math.min(1, flare + Math.max(0, -steer) * 0.8), dt * 3.2)
  c.dive = approach(c.dive, input.dive * (1 - flare), dt * 2)
  const both = Math.min(c.brakes[0], c.brakes[1])

  air.copy(c.velocity).sub(wind)
  const speed = Math.max(0.1, air.length())
  flow.copy(air).divideScalar(speed)
  const pressure = 0.5 * AIR * speed * speed

  // Apertura: passato il culmine (o comunque presto, vicino a terra), e mai troppo veloci.
  if (c.open > 0 || (c.age > 1.3 && speed < CHUTE.opening && (c.velocity.y < 6 || c.age > 3))) c.open = Math.min(1, c.open + dt / CHUTE.inflate)
  const filled = c.open * c.open

  // Resistenza del corpo, e del freno del seggiolino finché la vela non c'è.
  force.copy(flow).multiplyScalar(-pressure * (CHUTE.body + (c.age > 0.5 ? CHUTE.drogue * (1 - filled) : 0)))
  if (c.age < CHUTE.burn) force.y += CHUTE.mass * CHUTE.rocket

  c.held = both > 0.92 ? c.held + dt : Math.max(0, c.held - dt * 2)
  if (c.held > 3) c.stalled = true
  else if (both < 0.6) c.stalled = false

  if (filled > 0) {
    // Mezza gonfia frena soltanto: la portanza arriva quando i cassoni sono pieni.
    const cl = c.open ** 4 * (c.stalled ? 0.22 : THREE.MathUtils.lerp(0.55, 1.02, both) - 0.2 * c.dive)
    const cd = (c.stalled ? 0.95 : THREE.MathUtils.lerp(0.18, 0.4, both) + 0.1 * Math.abs(c.brakes[0] - c.brakes[1])) * filled
    c.bank += ((c.brakes[0] - c.brakes[1]) * 0.95 - c.bank) * Math.min(1, dt * 1.7)
    ahead.set(Math.sin(c.heading), 0, Math.cos(c.heading))
    side.set(Math.cos(c.heading), 0, -Math.sin(c.heading))
    // Il verso della vela: su, un poco in avanti, inclinata nella virata; la portanza ne è la parte di traverso all'aria.
    lift.set(0, Math.cos(c.bank), 0).addScaledVector(side, Math.sin(c.bank)).addScaledVector(ahead, 0.14)
    lift.addScaledVector(flow, -lift.dot(flow))
    if (lift.lengthSq() > 1e-6) force.addScaledVector(lift.normalize(), pressure * CHUTE.area * cl)
    force.addScaledVector(flow, -pressure * CHUTE.area * cd)
    // La vela si gira nel vento relativo, come una banderuola.
    if (Math.hypot(air.x, air.z) > 1.5) {
      const course = Math.atan2(air.x, air.z)
      c.heading += Math.atan2(Math.sin(course - c.heading), Math.cos(course - c.heading)) * Math.min(1, dt * 2.6) * filled
    }
  }

  force.divideScalar(CHUTE.mass)
  c.load = force.length() / GRAVITY
  // Il corpo pende lungo la forza che lo regge, da pendolo smorzato.
  if (filled > 0.02) {
    wish.copy(force).normalize()
    if (wish.y < 0.6) wish.setY(0).setLength(0.8).setY(0.6)
    const pull = (GRAVITY / CHUTE.lines) * 2.2
    c.swing.addScaledVector(side.subVectors(wish, c.up), pull * dt).multiplyScalar(Math.exp(-dt * 1.1))
    c.up.addScaledVector(c.swing, dt).normalize()
  }
  force.y -= GRAVITY
  c.velocity.addScaledVector(force, dt)
  c.at.addScaledVector(c.velocity, dt)
}

/** Avanza il volo di `delta` secondi, a passi fissi: lo strappo dell'apertura non esplode. */
export function stepChute(c: ChuteState, input: ChuteInput, wind: THREE.Vector3, delta: number): void {
  const steps = Math.max(1, Math.ceil(delta / STEP))
  for (let k = 0; k < steps; k += 1) advance(c, input, wind, delta / steps)
}

/** Quanto è dura la presa di terra, m/s: la discesa piena, la corsa solo in parte. */
export const touchdown = (velocity: THREE.Vector3): number => Math.hypot(Math.min(0, velocity.y), Math.hypot(velocity.x, velocity.z) * 0.3)
/** Punti salute (su cento) persi toccando terra a `speed`: fino a 4,6 m/s le gambe reggono. */
export const landingHurt = (speed: number): number => Math.max(0, speed - 4.6) * 9
