import * as THREE from 'three'
import { blastBus, fireBus } from '@/lib/events'
import { inSquad } from '@/net/role'
import { destruction } from './destruction'
import { spawnPuffs, addFire } from './effects'
import type { EmplacementSpot } from './fieldMap'
import { field, fieldLayout, pushMessage, useFieldStore } from './fieldState'
import { blastReaches } from './sight'
import { activePilots } from './squad'
import type { UnitState } from './units'

/* ============================================================================
 * Armi appostate nei palazzi
 * Mitragliatrici pesanti alle finestre e cannoni automatici sui tetti. Nelle
 * missioni di combattimento le più vicine alla piazzola hanno un servente: girano
 * verso il pilota entro il loro settore, sparano a raffiche quando lo vedono, e
 * si zittiscono colpendole o tirando giù il palazzo. Nel poligono sono vuote.
 * shortcut: in squadra restano senza servente, finché il loro stato non viaggia nei pacchetti di `net/battle.ts`.
 * ========================================================================== */

export interface Emplacement {
  spot: EmplacementSpot
  /** Salute, 0-1. */
  hp: number
  alive: boolean
  manned: boolean
  /** Dove punta: giro rispetto al mondo, alzo. */
  yaw: number
  pitch: number
  nextShot: number
  /** Colpi che restano nella raffica. */
  burst: number
  shotAt: number
  /** Il servente, da disegnare: non è un reparto, cade con la sua arma. */
  crew: UnitState | null
  /** Se vede il bersaglio, e quando lo ha controllato. */
  sees: boolean
  lookedAt: number
}

/** Altezza del perno sul pavimento e volata, unità; settore, alzo e tiro. */
export const GUN = {
  mg: { pivot: 1.32 / 3.3, barrel: 1.75 / 3.3, arc: 0.55, up: 0.45, down: 0.4, turn: 1.6, range: 85, every: 0.1, burst: 9, pause: 1.9, spread: 0.022, damage: 14, bullet: 240, blast: 0, lethal: 260, size: 0.14, momentum: 30, color: '#fde68a' },
  cannon: { pivot: 1.15 / 3.3, barrel: 3.15 / 3.3, arc: 1.25, up: 0.9, down: 0.42, turn: 0.9, range: 140, every: 0.42, burst: 4, pause: 3.2, spread: 0.014, damage: 55, bullet: 220, blast: 1.2, lethal: 700, size: 0.28, momentum: 400, color: '#fca5a5' }
} as const

/** Quante hanno il servente in una missione, le più vicine alla piazzola oltre una distanza di rispetto. */
const MANNED = { mg: 5, cannon: 3 }
const RESPECT = 38
/** Quanto dietro il perno sta il servente, unità. */
const BEHIND = { mg: 0.3, cannon: 0.42 }
/** Raggio in cui un colpo sul muro o sul tetto prende l'arma, unità. */
const HIT = 0.6

/** I serventi hanno numeri oltre quelli dei reparti. */
export const CREW_ID = 9000

export const emplacements: { list: Emplacement[] } = { list: [] }

export function armEmplacements(): void {
  const fight = useFieldStore.getState().mode !== 'range' && !inSquad()
  const left = { ...MANNED }
  const byDistance = [...fieldLayout().emplacements].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
  emplacements.list = byDistance.map((spot, index) => {
    const manned = fight && Math.hypot(spot.x, spot.z) > RESPECT && left[spot.kind] > 0
    if (manned) left[spot.kind] -= 1
    const crew: UnitState | null = manned ? { id: CREW_ID + index, kind: 'soldier', team: 'enemy', model: 0, position: new THREE.Vector3(), heading: spot.yaw, hp: 1, alive: true, moving: false, nextShot: 0, shotAt: -1, diedAt: -1 } : null
    return { spot, crew, hp: 1, alive: true, manned, yaw: spot.yaw, pitch: 0, nextShot: 4 + Math.random() * 3, burst: 0, shotAt: -10, sees: false, lookedAt: -10 }
  })
}

const pivot = new THREE.Vector3()
const muzzle = new THREE.Vector3()
const aim = new THREE.Vector3()
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const approach = (value: number, goal: number, step: number) => value + THREE.MathUtils.clamp(goal - value, -step, step)

export function pivotOf(gun: Emplacement, out: THREE.Vector3): THREE.Vector3 {
  const { spot } = gun
  return out.set(field.centre.x + spot.x, spot.y + GUN[spot.kind].pivot, field.centre.z + spot.z)
}

/** Dove il colpo esce dall'ingombro del palazzo: il suo corpo fisico è pieno, e fermerebbe il colpo in canna. */
function clearOf(gun: Emplacement, from: THREE.Vector3, direction: THREE.Vector3): number {
  const print = fieldLayout().footprints[gun.spot.footprint]
  const [x, z] = [from.x - field.centre.x - print.x, from.z - field.centre.z - print.z]
  const leave = (at: number, d: number, half: number) => (Math.abs(d) < 1e-6 ? Infinity : (Math.sign(d) * half - at) / d)
  return Math.max(GUN[gun.spot.kind].barrel, Math.min(leave(x, direction.x, print.w / 2), leave(z, direction.z, print.d / 2)) + 0.1)
}

export function stepEmplacements(delta: number): void {
  let pilots: ReturnType<typeof activePilots> | null = null
  for (const gun of emplacements.list) {
    if (!gun.alive) continue
    const { spot } = gun
    if (destruction.structures[spot.footprint]?.down || (destruction.structures[spot.footprint]?.stage ?? 0) > (spot.place === 'roof' ? 0 : 1)) {
      silence(gun)
      continue
    }
    if (!gun.crew) continue
    gun.crew.heading = gun.yaw
    gun.crew.position.set(field.centre.x + spot.x - Math.sin(gun.yaw) * BEHIND[spot.kind], spot.y, field.centre.z + spot.z - Math.cos(gun.yaw) * BEHIND[spot.kind])
    const spec = GUN[spot.kind]
    pivotOf(gun, pivot)
    pilots ??= activePilots()
    let best: THREE.Vector3 | null = null
    let distance: number = spec.range
    for (const pilot of pilots) {
      if (!pilot.manned) continue
      const d = pilot.at.distanceTo(pivot)
      if (d < distance && Math.abs(wrap(Math.atan2(pilot.at.x - pivot.x, pilot.at.z - pivot.z) - spot.yaw)) < spec.arc) {
        best = pilot.at
        distance = d
      }
    }
    if (!best) {
      gun.burst = 0
      gun.yaw = spot.yaw + approach(wrap(gun.yaw - spot.yaw), Math.sin(field.time * 0.35 + spot.x) * 0.4, spec.turn * 0.3 * delta)
      gun.pitch = approach(gun.pitch, -0.05, spec.turn * 0.3 * delta)
      continue
    }
    aim.subVectors(best, pivot)
    const flat = Math.hypot(aim.x, aim.z)
    const lift = spec.blast > 0 ? Math.atan((9.81 * flat) / (2 * spec.bullet * spec.bullet)) : 0
    const wantYaw = wrap(Math.atan2(aim.x, aim.z) - spot.yaw)
    const wantPitch = THREE.MathUtils.clamp(Math.atan2(aim.y, flat) + lift, -spec.down, spec.up)
    gun.yaw = spot.yaw + approach(wrap(gun.yaw - spot.yaw), wantYaw, spec.turn * delta)
    gun.pitch = approach(gun.pitch, wantPitch, spec.turn * delta)
    const off = Math.abs(wrap(gun.yaw - spot.yaw) - wantYaw) + Math.abs(gun.pitch - (Math.atan2(aim.y, flat) + lift))
    aim.set(Math.sin(gun.yaw) * Math.cos(gun.pitch), Math.sin(gun.pitch), Math.cos(gun.yaw) * Math.cos(gun.pitch))
    muzzle.copy(pivot).addScaledVector(aim, clearOf(gun, pivot, aim))
    if (field.time - gun.lookedAt > 0.5) {
      gun.lookedAt = field.time
      gun.sees = blastReaches(muzzle, best)
    }
    if (field.time < gun.nextShot || !gun.sees || off > 0.05) continue
    if (gun.burst <= 0) gun.burst = spec.burst
    gun.burst -= 1
    gun.nextShot = field.time + (gun.burst > 0 ? spec.every : spec.pause * (0.7 + Math.random() * 0.6))
    gun.shotAt = field.time
    const stray = () => (Math.random() - 0.5) * 2 * spec.spread
    aim.x += stray()
    aim.y += stray()
    aim.z += stray()
    fireBus.emit({
      bayId: 1,
      origin: muzzle.toArray() as [number, number, number],
      velocity: aim.normalize().multiplyScalar(spec.bullet).toArray() as [number, number, number],
      gravityScale: spec.blast > 0 ? 1 : 0,
      damage: spec.damage,
      momentum: spec.momentum,
      color: spec.color,
      size: spec.size,
      kind: 'ballistic',
      owner: 'enemy',
      blast: spec.blast,
      splashPlayer: spec.blast > 0
    })
  }
}

function silence(gun: Emplacement): void {
  gun.alive = false
  if (gun.crew) gun.crew.alive = false
  pivotOf(gun, pivot)
  spawnPuffs('smoke', pivot, 6, { radius: 0.4, size: 1.2, rise: 0.8, life: 5, alpha: 0.4 })
  if (destruction.structures[gun.spot.footprint]?.down) {
    if (gun.crew) gun.crew.position.y = -5
    return
  }
  addFire(pivot, 18, 0.5)
  blastBus.emit({ position: pivot.toArray() as [number, number, number], power: 0.5, rubble: false, sound: 'explosion' })
  if (gun.manned) pushMessage(gun.spot.kind === 'mg' ? 'Mitragliatrice nel palazzo messa a tacere' : 'Cannone sul tetto distrutto')
}

const segment = new THREE.Line3()
const closest = new THREE.Vector3()

/**
 * Un colpo arrivato in `at` venendo lungo `direction`: prende le armi che stanno poco oltre il
 * muro o il bordo del tetto, sulla sua strada, e quelle dentro il raggio dello scoppio.
 */
export function hitEmplacements(at: THREE.Vector3, direction: THREE.Vector3, damage: number, blast: number): void {
  segment.start.copy(at)
  segment.end.copy(at).addScaledVector(direction, 1.6)
  for (const gun of emplacements.list) {
    if (!gun.alive) continue
    pivotOf(gun, pivot)
    if (Math.abs(pivot.x - at.x) > 8 || Math.abs(pivot.z - at.z) > 8) continue
    segment.closestPointToPoint(pivot, true, closest)
    const direct = closest.distanceTo(pivot) < HIT
    const near = pivot.distanceTo(at)
    const share = direct ? 1 : blast > 0 && near < blast + 0.8 ? 1 - 0.6 * (near / (blast + 0.8)) : 0
    if (share <= 0) continue
    gun.hp -= (damage * share) / GUN[gun.spot.kind].lethal
    if (gun.hp <= 0) silence(gun)
  }
}
