import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { enemyFrom } from '@/components/3d/field/enemyRoster'
import { downEnemy, strikeEnemy } from '@/field/damage'
import { damageAt, destruction, matchStructures } from '@/field/destruction'
import { field, fieldLayout, pushMessage, useFieldStore } from '@/field/fieldState'
import { WAVES, WAVE_BREAK, missionOf } from '@/field/missions'
import { launchSmoke, showCloud } from '@/field/smoke'
import { hurtUnit } from '@/field/units'
import { loseEnemyWeapon } from '@/field/weaponLoss'
import { ALL_MOUNTS } from '@/data/partsCatalog'
import type { MountId, Vec3 } from '@/types/mecha'
import { acknowledged, confirmClaims, pendingClaims } from './claims'
import type { Claim, WorldState } from './packet'
import { ownSeat } from './role'

/* ============================================================================
 * La battaglia in rete
 * Chi ospita la scrive intera in ogni pacchetto; gli altri la copiano nel loro
 * stato, così tutto ciò che disegna ostili, reparti ed edifici non sa da dove
 * vengano. Le coordinate viaggiano rispetto al centro della mappa.
 * ========================================================================== */

const round = (value: number) => Math.round(value * 100) / 100
const alongX = (x: number) => round(x - field.centre.x)
const alongZ = (z: number) => round(z - field.centre.z)
const toWorld = ([x, y, z]: Vec3) => new THREE.Vector3(x + field.centre.x, y, z + field.centre.z)

export function writeWorld(flashes: WorldState['flashes'] = []): WorldState {
  const { flight } = field.air
  const fallen: number[] = []
  const crumbled: WorldState['crumbled'] = []
  destruction.structures.forEach((state, index) => {
    if (state.down) fallen.push(index)
    else if (state.stage > 0) crumbled.push([index, state.stage])
  })
  return {
    acks: acknowledged(),
    wave: useFieldStore.getState().wave,
    nextWaveAt: round(field.nextWaveAt),
    objectives: field.objectives,
    depots: field.depotUses,
    enemies: field.enemies.map((enemy) => ({
      id: enemy.id,
      source: enemy.source,
      up: round(enemy.position.y),
      at: [alongX(enemy.position.x), alongZ(enemy.position.z), round(enemy.heading)],
      aim: [alongX(enemy.aimPoint.x), round(enemy.aimPoint.y), alongZ(enemy.aimPoint.z)],
      hp: Math.round((enemy.hp / enemy.maxHp) * 1e4) / 1e4,
      shield: Math.round(enemy.shield),
      lost: ALL_MOUNTS.flatMap((mount) => (enemy.lost[mount] ? [[mount, enemy.lost[mount] === 'off'] as [MountId, boolean]] : [])),
      alive: enemy.alive,
      seen: field.time - enemy.spottedAt < 1,
      by: enemy.by
    })),
    units: field.units.map(({ id, kind, team, model, position, heading, hp, moving, shotAt }) => ({ id, kind, team, model, at: [alongX(position.x), alongZ(position.z), round(heading)], hp: round(hp), moving, shotAt: round(shotAt) })),
    fallen,
    crumbled,
    smoke: field.smoke.map((cloud) => [alongX(cloud.centre.x), alongZ(cloud.centre.z), round(cloud.born)]),
    flight: flight && { side: flight.side, origin: [alongX(flight.origin.x), 0, alongZ(flight.origin.z)], direction: flight.direction.toArray(), startedAt: round(flight.startedAt) },
    flashes,
    outcome: field.outcome
  }
}

/** Ostili e reparti ricevuti, per interpolarne la posizione. */
let history: Array<{ sent: number; world: WorldState }> = []
let shown = ''

export function resetBattle(): void {
  history = []
  shown = ''
}

/** Chi c'è in campo: se cambia, arrivano mech nuovi e non si eredita nulla dai vecchi. */
function rosterOf(world: WorldState): string {
  return `${world.wave}:${world.enemies.map((enemy) => `${enemy.id}/${enemy.source}`).join()}:${world.units.map((unit) => unit.id).join()}`
}

function muster(world: WorldState): void {
  const store = useFieldStore.getState()
  if (world.wave > store.wave) field.downed += field.enemies.length
  field.enemyRigs.clear()
  field.enemies = world.enemies.map((entry) => {
    const enemy = enemyFrom(entry.id, entry.source)
    enemy.position.set(entry.at[0] + field.centre.x, entry.up, entry.at[1] + field.centre.z)
    enemy.heading = entry.at[2]
    enemy.hp = entry.hp * enemy.maxHp
    enemy.alive = entry.alive
    return enemy
  })
  field.units = world.units.map(({ id, kind, team, model, at, hp, moving, shotAt }) => ({ id, kind, team, model, position: new THREE.Vector3(at[0] + field.centre.x, 0, at[1] + field.centre.z), heading: at[2], hp, alive: hp > 0, moving, nextShot: Infinity, shotAt, diedAt: -1 }))
  field.player.lock = null
  field.player.marked = { id: -1, at: -100 }
  if (field.enemies.length > 0) pushMessage(world.wave > 0 ? `Ondata ${world.wave + 1} di ${WAVES.length}: ${field.enemies.length} mech ostili` : `${missionOf(store.mode).label}: ${field.enemies.length} mech ostili in arrivo`, world.wave > 0 ? 'warning' : 'info')
  useFieldStore.setState({ wave: world.wave, roster: store.roster + 1 })
}

/** Copia la battaglia ricevuta. Le posizioni no: quelle le muove `moveWorld`, con calma. */
export function applyWorld(world: WorldState, sent: number): void {
  confirmClaims(world.acks.find(([seat]) => seat === ownSeat())?.[1] ?? 0)
  const roster = rosterOf(world)
  if (roster !== shown) {
    shown = roster
    history = []
    // Prima gli obiettivi: le bandiere si montano con lo schieramento.
    field.objectives = world.objectives.filter((index) => fieldLayout().footprints[index])
    muster(world)
  }
  history.push({ sent, world })
  if (history.length > 20) history.shift()

  for (const entry of world.enemies) {
    const enemy = field.enemies.find((other) => other.id === entry.id)
    if (!enemy) continue
    const hp = entry.hp * enemy.maxHp
    if (hp < enemy.hp) enemy.jolt = Math.min(0.16, enemy.jolt + ((enemy.hp - hp) / enemy.maxHp) * 0.9)
    enemy.hp = hp
    enemy.shield = entry.shield
    for (const [mount, off] of entry.lost) loseEnemyWeapon(enemy, mount, off ? 'off' : 'broken')
    if (entry.seen) enemy.spottedAt = field.time
    if (enemy.alive && !entry.alive) downEnemy(enemy, entry.by)
  }
  for (const entry of world.units) {
    const unit = field.units.find((other) => other.id === entry.id)
    if (!unit) continue
    unit.hp = entry.hp
    unit.moving = entry.moving
    unit.shotAt = entry.shotAt
    if (unit.alive && entry.hp <= 0) {
      unit.alive = false
      unit.diedAt = field.time
    }
  }
  matchStructures(world.fallen, world.crumbled)
  // Un rifornimento appena fatto e non ancora confermato resta scalato.
  const asked = pendingClaims().flatMap((entry) => (entry.k === 'depot' ? [entry.index] : []))
  field.depotUses = world.depots.map((uses, index) => Math.max(0, uses - asked.filter((other) => other === index).length))
  for (const [x, z, born] of world.smoke) {
    const centre = toWorld([x, 3.2, z])
    if (field.smoke.some((cloud) => Math.abs(cloud.born - born) < 0.02 && cloud.centre.distanceToSquared(centre) < 0.01)) continue
    showCloud(field.smoke, centre, born)
  }
  if (!world.flight) field.air.flight = null
  else if (field.air.flight?.startedAt !== world.flight.startedAt) {
    const { side, origin, direction, startedAt } = world.flight
    field.air.flight = { side, origin: toWorld(origin), direction: new THREE.Vector3(...direction).normalize(), startedAt, released: [0, 0, 0], targets: [], trail: [0, 0, 0], seat: 0 }
    if (side === 'hostile') pushMessage('Caccia ostili in arrivo: spostati', 'critical')
    else pushMessage('Pattuglia alleata in arrivo', 'info')
  }
  if (field.nextWaveAt < 0 && world.nextWaveAt >= 0) pushMessage(`Ondata respinta. La prossima arriva fra ${WAVE_BREAK} secondi`, 'warning')
  field.nextWaveAt = world.nextWaveAt
  field.outcome = world.outcome
}

const turnTowards = (from: number, to: number, t: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t

/** Porta ostili e reparti dove stavano all'istante `at` dell'orologio di chi ospita. */
export function moveWorld(at: number): void {
  if (history.length === 0) return
  let index = history.length - 1
  while (index > 0 && history[index].sent > at) index -= 1
  const a = history[index]
  const b = history[index + 1] ?? a
  const t = b === a ? 0 : THREE.MathUtils.clamp((at - a.sent) / (b.sent - a.sent), 0, 1)
  const place = (self: { id: number; position: THREE.Vector3; heading: number }, from: { at: [number, number, number] } | undefined, to: { at: [number, number, number] } | undefined) => {
    if (!from || !to) return
    self.position.set(from.at[0] + (to.at[0] - from.at[0]) * t + field.centre.x, 0, from.at[1] + (to.at[1] - from.at[1]) * t + field.centre.z)
    self.heading = turnTowards(from.at[2], to.at[2], t)
  }
  for (const enemy of field.enemies) {
    if (!enemy.alive) continue
    const from = a.world.enemies.find((entry) => entry.id === enemy.id)
    const to = b.world.enemies.find((entry) => entry.id === enemy.id)
    place(enemy, from, to)
    if (from && to) enemy.position.y = from.up + (to.up - from.up) * t
    if (from && to) enemy.aimPoint.copy(toWorld(from.aim)).lerp(toWorld(to.aim), t)
  }
  for (const unit of field.units) place(unit, a.world.units.find((entry) => entry.id === unit.id), b.world.units.find((entry) => entry.id === unit.id))
}

/** Chi ospita applica la richiesta di un compagno. */
export function applyClaim(entry: Claim, seat: number): void {
  if (entry.k === 'enemy') {
    // Un colpo partito contro un'ondata già finita non tocca i mech nuovi, che hanno gli stessi numeri.
    const enemy = entry.wave === useFieldStore.getState().wave ? field.enemies.find((other) => other.id === entry.id) : undefined
    if (enemy) strikeEnemy(enemy, { zone: entry.zone, mount: entry.mount }, entry.damage, entry.from ? (toWorld(entry.from).toArray() as Vec3) : undefined, entry.shieldBonus, seat)
  } else if (entry.k === 'unit') {
    const unit = field.units.find((other) => other.id === entry.id)
    if (unit) hurtUnit(unit, entry.damage)
  } else if (entry.k === 'blast') damageAt(toWorld(entry.at), entry.damage, entry.radius, false)
  else if (entry.k === 'smoke') {
    const from = toWorld(entry.at)
    launchSmoke(field.smoke, from, entry.bearing, field.time)
    sound.smoke([from.x, 4, from.z])
  } else if (field.depotUses[entry.index] > 0) field.depotUses[entry.index] -= 1
}
