import * as THREE from 'three'
import { fireBus } from '@/lib/events'
import { computeBuildStats } from '@/lib/stats'
import { mates } from '@/net/mates'
import { inSquad, leading, ownSeat } from '@/net/role'
import type { Vec3 } from '@/types/mecha'
import { spawnPuffs } from './effects'
import { field, pushMessage, useFieldStore, type AirFlight } from './fieldState'
import { battleOn } from './mission'
import type { Difficulty } from './missions'
import { activePilots } from './squad'

/* ============================================================================
 * Passaggi dei caccia
 * Ogni tanto, a battaglia in corso, una pattuglia attraversa il campo a bassa
 * quota: tre macchine in fila, una dietro l'altra, con la scia scura dei
 * motori. Se è alleata lascia i razzi sugli ostili; se è ostile li lascia dove
 * sta il pilota quando sgancia, e chi si è mosso li vede cadere alle spalle.
 * Lo stato è puro, senza React: `Jets` disegna ciò che trova in `field.air`.
 * ========================================================================== */

export const JETS = 3
/** Unità di scena al secondo: circa 690 km/h. */
export const JET_SPEED = 58
/** Distanza fra una macchina e quella che la segue. */
const SPACING = 17
/** Dal punto di ingresso al punto battuto, e altrettanto per uscire. */
const RUN = 430
/** I razzi partono a questa distanza dal punto battuto. */
const RELEASE = 105
const ROCKETS_EACH = 2
const ROCKET_GAP = 13
/** Velocità di crociera di un razzo, unità al secondo; parte a un terzo, come ogni missile. */
const ROCKET_CRUISE = 130
const LAUNCH_FRACTION = 0.3
const ALLY_DAMAGE = 190
const ALLY_BLAST = 4.5
const HOSTILE_BLAST = 5
/** Quota di corazza che un razzo ostile toglie a chi sta nel punto d'impatto, per difficoltà. */
const HOSTILE_SHARE: Record<Difficulty, number> = { easy: 0.035, normal: 0.055, hard: 0.075 }
const HOSTILE_CHANCE: Record<Difficulty, number> = { easy: 0.2, normal: 0.35, hard: 0.5 }
const SCATTER = 5.5
/** Un ostile entra fra i bersagli se è entro questa distanza dal punto battuto. */
const REACH = 150
const FIRST_PASS: [number, number] = [32, 58]
const BETWEEN: [number, number] = [60, 105]
/** Uno sbuffo di scia ogni tanti metri di volo. */
const TRAIL_STEP = 2.1

const CARDINALS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest']

const between = ([low, high]: [number, number]): number => low + Math.random() * (high - low)

/** Alla partenza della missione: quando passerà la prima pattuglia. Al poligono non ne passano. */
export function armAir(): void {
  field.air.flight = null
  field.air.nextAt = useFieldStore.getState().mode === 'range' ? Infinity : between(FIRST_PASS)
}

/**
 * Dove sta il caccia `index` all'istante `time`. Scende verso il punto battuto e risale dopo,
 * e ognuno vola un poco di lato e un poco più alto di chi lo precede.
 */
export function jetPosition(flight: AirFlight, index: number, time: number, out: THREE.Vector3): THREE.Vector3 {
  const along = (time - flight.startedAt) * JET_SPEED - index * SPACING
  const side = (index % 2 === 0 ? -1 : 1) * 1.8 + Math.sin(time * 0.9 + index * 2.1) * 0.35
  const away = Math.min(1, Math.abs(along - RUN) / 240)
  const height = 23 + index * 1.4 + 13 * away * away * (3 - 2 * away) + Math.sin(time * 1.3 + index * 1.7) * 0.25
  return out.set(flight.origin.x + flight.direction.x * along + flight.direction.z * side, height, flight.origin.z + flight.direction.z * along - flight.direction.x * side)
}

/** Metri già percorsi dal caccia `index` dal punto di ingresso. */
function travelled(flight: AirFlight, index: number, time: number): number {
  return (time - flight.startedAt) * JET_SPEED - index * SPACING
}

const focus = new THREE.Vector3()
const jet = new THREE.Vector3()
const aim = new THREE.Vector3()
const muzzle = new THREE.Vector3()

function launch(): void {
  const store = useFieldStore.getState()
  const side = Math.random() < HOSTILE_CHANCE[store.difficulty] ? 'hostile' : 'ally'
  // Un pilota a caso fra quelli nel mech: da soli è sempre lo stesso.
  const pilots = activePilots().filter((pilot) => !pilot.onFoot)
  const marked = pilots.length > 1 ? pilots[Math.floor(Math.random() * pilots.length)] : pilots[0]
  const seat = marked?.seat ?? ownSeat()
  const player = { position: marked?.at ?? field.player.position }
  const alive = field.enemies.filter((enemy) => enemy.alive)
  if (side === 'ally' && alive.length > 0) {
    // Il punto battuto è l'ostile più vicino al pilota: è lì che si combatte.
    const nearest = alive.reduce((best, enemy) => (enemy.position.distanceToSquared(player.position) < best.position.distanceToSquared(player.position) ? enemy : best))
    focus.copy(nearest.position)
  } else {
    focus.copy(player.position).setY(0)
  }
  const angle = Math.random() * Math.PI * 2
  const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
  const targets =
    side === 'ally'
      ? alive
          .filter((enemy) => enemy.position.distanceToSquared(focus) < REACH * REACH)
          .sort((a, b) => a.position.distanceToSquared(focus) - b.position.distanceToSquared(focus))
          .map((enemy) => enemy.id)
      : []
  field.air.flight = {
    side,
    origin: new THREE.Vector3(focus.x - direction.x * RUN, 0, focus.z - direction.z * RUN),
    direction,
    startedAt: field.time,
    released: Array.from({ length: JETS }, () => 0),
    targets,
    trail: Array.from({ length: JETS }, () => 0),
    seat
  }
  // Da dove arrivano, con il nord della mappa lungo +Z come sulla bussola della plancia.
  const from = CARDINALS[Math.round((((Math.atan2(direction.x, -direction.z) * 180) / Math.PI + 360) % 360) / 45) % 8]
  if (side === 'hostile') pushMessage(`Caccia ostili in arrivo da ${from}: spostati, sganciano sulla tua posizione`, 'critical')
  else pushMessage(targets.length > 0 ? `Pattuglia alleata in arrivo da ${from}: razzi sugli ostili` : `Pattuglia alleata in transito da ${from}`, 'info')
}

/** Corazza del mech di quel posto: il razzo toglie una quota della sua. */
function armorOf(seat: number): number {
  const mate = mates.get(seat)
  return mate ? computeBuildStats(mate.loadout).totalArmor : field.player.maxHp
}

/** Un razzo dal caccia `index`: a ricerca sull'ostile se la pattuglia è alleata, sul punto se è ostile. */
function release(flight: AirFlight, index: number, shot: number): void {
  const wing = shot % 2 === 0 ? -1 : 1
  muzzle.copy(jet).addScaledVector(flight.direction, 1.5)
  muzzle.x += flight.direction.z * wing * 1.4
  muzzle.z -= flight.direction.x * wing * 1.4
  muzzle.y -= 0.5
  const spot = activePilots().find((pilot) => pilot.seat === flight.seat && !pilot.onFoot)?.at ?? field.player.position
  let homingId: number | undefined
  if (flight.side === 'ally') {
    const alive = flight.targets.filter((id) => field.enemies.some((enemy) => enemy.id === id && enemy.alive))
    if (alive.length === 0) return
    homingId = alive[(index * ROCKETS_EACH + shot) % alive.length]
    const enemy = field.enemies.find((entry) => entry.id === homingId)
    if (!enemy) return
    aim.copy(enemy.position).setY(enemy.position.y + 2)
  } else {
    const angle = Math.random() * Math.PI * 2
    const miss = Math.sqrt(Math.random()) * SCATTER
    aim.set(spot.x + Math.cos(angle) * miss, 0.2, spot.z + Math.sin(angle) * miss)
  }
  const target = aim.toArray() as Vec3
  const share = HOSTILE_SHARE[useFieldStore.getState().difficulty]
  fireBus.emit({
    bayId: 1,
    origin: muzzle.toArray() as Vec3,
    velocity: aim.sub(muzzle).normalize().lerp(flight.direction, 0.35).normalize().multiplyScalar(ROCKET_CRUISE * LAUNCH_FRACTION).toArray() as Vec3,
    gravityScale: 0,
    damage: flight.side === 'ally' ? ALLY_DAMAGE : Math.max(40, armorOf(flight.seat) * share),
    momentum: 5200,
    color: '#ffb46a',
    size: 0.42,
    kind: 'missile',
    owner: flight.side === 'ally' ? 'player' : 'enemy',
    target,
    homingId,
    blast: flight.side === 'ally' ? ALLY_BLAST : HOSTILE_BLAST,
    life: 8,
    support: flight.side === 'ally',
    ally: flight.side === 'ally',
    splashPlayer: flight.side === 'hostile'
  })
}

/** Fa volare la pattuglia in corso, o ne chiama una quando è il momento. */
export function stepAir(): void {
  const air = field.air
  const flight = air.flight
  if (!flight) {
    // Da soli niente caccia se il mech è fuori combattimento e il pilota è rimasto a piedi.
    if (leading() && battleOn() && field.time >= air.nextAt && (inSquad() || field.player.hp > 0)) launch()
    return
  }
  // Chi segue la battaglia vede passare i caccia; i razzi arrivano da chi la conduce.
  const fighting = leading() && battleOn()
  for (let index = 0; index < JETS; index += 1) {
    const along = travelled(flight, index, field.time)
    if (along < 0) continue
    jetPosition(flight, index, field.time, jet)
    // La scia: fumo scuro dei due motori, che resta sospeso e si allarga.
    while (flight.trail[index] + TRAIL_STEP <= along) {
      flight.trail[index] += TRAIL_STEP
      const back = along - flight.trail[index] + 3
      muzzle.copy(jet).addScaledVector(flight.direction, -back)
      // Compare subito, attaccata agli ugelli: non a mezzo chilometro dalla coda.
      spawnPuffs('smoke', muzzle, 1, { radius: 0.3, size: 3, rise: 0.12, life: 7, alpha: 0.62, shade: 0.3 + Math.random() * 0.1, fadeIn: 90 })
    }
    if (!fighting) continue
    while (flight.released[index] < ROCKETS_EACH && along >= RUN - RELEASE + flight.released[index] * ROCKET_GAP) {
      release(flight, index, flight.released[index])
      flight.released[index] += 1
    }
  }
  if (leading() && travelled(flight, JETS - 1, field.time) > RUN * 2) {
    air.flight = null
    air.nextAt = field.time + between(BETWEEN)
  }
}
