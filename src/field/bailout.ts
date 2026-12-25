import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { shakeBus } from '@/lib/events'
import { WORLD_SCALE } from '@/lib/scale'
import { cockpitFrame } from '@/sim/rig'
import { landingHurt, stepChute, touchdown, windAt } from '@/sim/parachute'
import { useDestruction } from './destruction'
import { spawnPuffs } from './effects'
import { EYE_HEIGHT, launchPilot } from './ejection'
import { field, fieldLayout, pushMessage, useFieldStore } from './fieldState'
import { HARD_LANDING } from './footMotion'
import { boardOrHijack } from './hijack'
import { hurtFoot } from './infantry'
import { WALK_LIMIT, fieldSolids, groundAt, moveWalker } from './solids'

/* ============================================================================
 * Lancio e ritorno a bordo
 * Il pilota lascia il mech al pilota automatico e si lancia: il seggiolino lo
 * porta in alto, la vela si apre e da lì la guida lui fino a terra, dove resta
 * a piedi mentre il mech continua a combattere. Il volo è quello di
 * `sim/parachute.ts`; qui ci sono i palazzi, il suolo e la presa di terra.
 * ========================================================================== */

const seat = new THREE.Vector3()
const wind = new THREE.Vector3()
const moved = { x: 0, z: 0 }
/** Oltre questa quota una superficie è un tetto: pericolante, ci si scivola sopra senza fermarsi. Unità. */
const ROOF = 2
/** Quanto spazio serve attorno a chi pende, unità. */
const BODY = 0.3

/** Il seggiolino parte: il mech passa al pilota automatico. */
export function startBailout(): void {
  if (useFieldStore.getState().phase !== 'combat' || field.eject.active || field.foot.active) return
  const { player, eject } = field
  field.autopilot = true
  const origin = player.position.clone()
  const rig = field.playerRig
  if (rig) {
    const frame = cockpitFrame(rig.hull)
    origin.add(seat.set(frame.position[0], frame.position[1] + frame.rise * 0.62, frame.position[2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, player.heading))
  } else origin.y += 4
  launchPilot(eject, origin, new THREE.Vector3(), player.heading, field.time)
  field.look.yaw = 0
  field.look.pitch = 0
  shakeBus.emit(0.7)
  pushMessage('Lancio! Il mech prosegue con il pilota automatico', 'warning')
}

/** Il vento che c'è adesso alla quota del pilota, m/s. */
export function chuteWind(out: THREE.Vector3): THREE.Vector3 {
  return windAt(field.eject.pilot.y * WORLD_SCALE, field.time, out)
}

/** Un passo del volo sotto la vela; a terra il pilota passa a piedi. */
export function stepBailout(delta: number): void {
  const { eject, centre } = field
  const { flight } = eject
  if (!eject.active || !eject.bailout || !flight) return
  const solids = fieldSolids(fieldLayout())
  const down = useDestruction.getState().down
  const wasX = flight.at.x / WORLD_SCALE - centre.x
  const wasZ = flight.at.z / WORLD_SCALE - centre.z
  const input = { ...eject.input }
  // Lanciati fuori dalla mappa, senza comandi la vela torna da sola verso il campo.
  const outside = Math.max(Math.abs(wasX), Math.abs(wasZ)) > WALK_LIMIT - 12
  if (outside && input.steer === 0) {
    const home = Math.atan2(-wasX, -wasZ) - flight.heading
    input.steer = THREE.MathUtils.clamp(Math.atan2(Math.sin(home), Math.cos(home)) * 1.5, -1, 1)
  }
  const load = flight.load
  stepChute(flight, input, chuteWind(wind), delta)
  if (flight.open > 0 && eject.stage === 'rocket') {
    eject.stage = 'chute'
    sound.climb([eject.pilot.x, eject.pilot.y, eject.pilot.z])
    pushMessage('Vela aperta: A e D virano, W scende in fretta, S o spazio frena')
  }
  if (flight.load > 3 && load <= 3 && flight.age > 1) shakeBus.emit(0.5)
  eject.chute = flight.open
  eject.heading = flight.heading

  const x = flight.at.x / WORLD_SCALE - centre.x
  const z = flight.at.z / WORLD_SCALE - centre.z
  const feet = flight.at.y / WORLD_SCALE - EYE_HEIGHT
  if (!outside) {
    // I muri fermano: si scivola lungo la facciata, e chi ci arriva forte si fa male.
    moveWalker(solids, wasX, wasZ, x - wasX, z - wasZ, Math.max(0, feet), moved, BODY, down)
    const off = Math.hypot(moved.x - x, moved.z - z)
    if (off > 1e-4) {
      const nx = (moved.x - x) / off
      const nz = (moved.z - z) / off
      const into = -(flight.velocity.x * nx + flight.velocity.z * nz)
      if (into > 0) {
        flight.velocity.x += nx * into * 1.2
        flight.velocity.z += nz * into * 1.2
        if (into > 4) {
          shakeBus.emit(Math.min(1, into / 12))
          sound.bodyFall([eject.pilot.x, eject.pilot.y, eject.pilot.z])
          flight.bruises += landingHurt(into)
        }
      }
      flight.at.x = (moved.x + centre.x) * WORLD_SCALE
      flight.at.z = (moved.z + centre.z) * WORLD_SCALE
    }
  }
  const ground = outside ? 0 : groundAt(solids, flight.at.x / WORLD_SCALE - centre.x, flight.at.z / WORLD_SCALE - centre.z, Math.max(feet, eject.pilot.y - EYE_HEIGHT), down)
  eject.pilot.copy(flight.at).divideScalar(WORLD_SCALE)
  if (feet > ground || flight.velocity.y > 0) return
  if (ground > ROOF) {
    // Un tetto sventrato non regge: i piedi lo toccano e la vela tira via, nella direzione in cui vola.
    flight.at.y = (ground + EYE_HEIGHT) * WORLD_SCALE
    flight.velocity.set(Math.sin(flight.heading) * 5, 0, Math.cos(flight.heading) * 5)
    return
  }
  land(ground)
}

function land(ground: number): void {
  const { eject, foot, centre } = field
  const flight = eject.flight!
  const speed = touchdown(flight.velocity)
  eject.active = false
  eject.bailout = false
  eject.flight = null
  foot.active = true
  const inside = (value: number, middle: number) => THREE.MathUtils.clamp(value - middle, -WALK_LIMIT, WALK_LIMIT) + middle
  foot.position.set(inside(eject.pilot.x, centre.x), ground, inside(eject.pilot.z, centre.z))
  eject.landed = { at: field.time, position: foot.position.clone(), heading: flight.heading }
  // Lo sguardo resta dov'era.
  foot.heading = flight.heading + field.look.yaw
  field.look.yaw = 0
  foot.speed = 0
  foot.vy = 0
  foot.grounded = true
  foot.impact = HARD_LANDING * Math.min(2, speed / 4.6)
  foot.landedAt = field.time
  shakeBus.emit(Math.min(1, speed / 9))
  sound.footstepFoot([foot.position.x, ground, foot.position.z], true)
  spawnPuffs('dust', foot.position, 5, { radius: 0.4, size: 0.7, rise: 0.25, life: 1.8, alpha: 0.35 })
  const hurt = landingHurt(speed) + flight.bruises
  if (hurt > 0) hurtFoot(hurt * 1.2, true)
  if (foot.hp > 0) pushMessage(hurt > 0 ? `A terra a ${speed.toFixed(1)} m/s, contuso: frena prima di toccare` : 'A terra, atterraggio morbido. Vicino a un mech o a un mezzo si sale a bordo', hurt > 0 ? 'warning' : 'info')
}

/**
 * Il tasto di bordo a piedi: si risale sul proprio mech, su uno parcheggiato o conquistato,
 * oppure si tenta l'abbordaggio di un mech ostile (vedi `hijack.ts`).
 */
export function tryBoard(canFight: boolean): void {
  boardOrHijack(canFight)
}
