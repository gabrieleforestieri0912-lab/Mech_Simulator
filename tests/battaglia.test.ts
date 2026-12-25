import assert from 'node:assert/strict'
import './localStorage'
import * as THREE from 'three'
import { enemyFrom, enemyWeapons, spawnEnemies } from '@/components/3d/field/enemyRoster'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { damagePlayer, strikeEnemy } from '@/field/damage'
import { damageAt, destruction, resetDestruction } from '@/field/destruction'
import { SPECIAL_FOES } from '@/data/mechCatalog'
import { SPIDER, field, fieldLayout, useFieldStore, type EnemySource } from '@/field/fieldState'
import { outcomeOf, type BattleTally } from '@/field/mission'
import { enemyCount } from '@/field/missions'
import { carry, hanging, landingSpots } from '@/field/delivery'
import { activePilots, choosePilot, marksFrom, type FieldPilot } from '@/field/squad'
import { hurtUnit, spawnUnits } from '@/field/units'
import { applyClaim, applyWorld, moveWorld, resetBattle, writeWorld } from '@/net/battle'
import { acceptClaims, acknowledged, claim, confirmClaims, pendingClaims, resetClaims } from '@/net/claims'
import { watchNext, watched, watching } from '@/field/spectator'
import { logMission } from '@/lib/missionLog'
import { collect, mates, musterMates, squadReport } from '@/net/mates'
import { parsePacket, type Claim, type WorldState } from '@/net/packet'
import type { RoomPilot } from '@/net/protocol'
import { useRoomStore } from '@/store/useRoomStore'

/* Battaglia in comune: richieste, stato, danni, scelta del bersaglio, esito. `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const pilot = (seat: number, name: string): RoomPilot => ({ seat, host: seat === 1, name, callsign: 'X', ready: true, busy: false, loadout: null })
/** Il ruolo di questo computer: da solo, chi ospita (1) o un compagno (2). */
const play = (you: 0 | 1 | 2) => useRoomStore.setState(you === 0 ? { status: 'off', room: null } : { status: 'open', room: { t: 'room', code: 'K7M4QX', you, pilots: [pilot(1, 'Vega'), pilot(2, 'Falco')], setup: null, started: true } })
const wire = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** Una battaglia di chi ospita, con la mappa centrata in `x`. */
function setTheField(x: number, enemies = 3): void {
  resetClaims()
  resetBattle()
  field.centre.set(x, 0, 0)
  field.player.position.set(x, 0, 0)
  field.time = 50
  field.messages = []
  field.smoke = []
  field.objectives = [2, 4]
  field.depotUses = [2, 1]
  field.outcome = null
  field.abandoned = false
  field.downed = 0
  field.tally = {}
  field.stats.damageDealt = 0
  useFieldStore.setState({ mode: 'skirmish', difficulty: 'normal', wave: 0, phase: 'combat' })
  resetDestruction()
  field.enemies = landed(spawnEnemies([DEFAULT_LOADOUTS[3]], enemies))
  field.units = spawnUnits()
}
function emptyField(x: number): void {
  setTheField(x)
  field.enemies = []
  field.units = []
  field.objectives = []
  field.depotUses = []
}
const received = (world: WorldState) => parsePacket(wire({ ...collect(1), world }), true)!.world!

/** Gli ostili già a terra, sganciati dagli elicotteri. */
function landed(enemies: EnemyState[]): EnemyState[] {
  for (const enemy of enemies) {
    enemy.arrives = field.time
    carry(enemy)
  }
  return enemies
}

test('una richiesta ripetuta si applica una volta sola, e si ripete finché non è confermata', () => {
  resetClaims()
  for (let k = 0; k < 4; k += 1) claim({ k: 'unit', id: k, damage: 1 })
  const all = [...pendingClaims()]
  const done: number[] = []
  const apply = (entry: Claim) => done.push(entry.n)
  acceptClaims(2, all.slice(0, 3), apply)
  acceptClaims(2, all.slice(0, 3), apply)
  acceptClaims(2, all.slice(2), apply)
  assert.deepEqual(done, [1, 2, 3, 4])
  assert.deepEqual(acknowledged(), [[2, 4]])
  confirmClaims(3)
  assert.deepEqual(pendingClaims().map((entry) => entry.n), [4])
})

test('la battaglia arriva uguale su un computer con la mappa in un altro punto', () => {
  play(1)
  setTheField(10)
  strikeEnemy(field.enemies[1], { zone: 'legs', mount: null }, 400)
  destruction.structures[7].hp = 0
  damageAt(new THREE.Vector3(field.centre.x + fieldLayout().footprints[7].x, 1, field.centre.z + fieldLayout().footprints[7].z), 1)
  const kinds = field.enemies.map((enemy) => [enemy.source, enemy.loadout.chassisId])
  const before = writeWorld()
  assert.ok(before.fallen.includes(7))
  const world = received(before)
  assert.deepEqual(world, wire(before))
  play(2)
  emptyField(-6)
  applyWorld({ ...world, objectives: [...world.objectives, 99999] }, 1)
  moveWorld(1)
  assert.deepEqual(wire(writeWorld()), { ...wire(before), acks: [] })
  assert.ok(destruction.structures[7].down)
  assert.deepEqual(field.enemies.map((enemy) => [enemy.source, enemy.loadout.chassisId]), kinds, 'gli stessi mech, ragno compreso')
  const said = field.messages.length
  applyWorld(received(before), 1.1)
  assert.equal(field.messages.length, said, 'lo stesso stato non dice niente di nuovo')
})

test('fra due stati gli ostili scorrono', () => {
  const world = writeWorld()
  const next = wire(world)
  next.enemies[0].at[0] += 4
  applyWorld(world, 2)
  applyWorld(next, 2.1)
  moveWorld(2.05)
  assert.ok(Math.abs(field.enemies[0].position.x - field.centre.x - world.enemies[0].at[0] - 2) < 0.02)
})

test('chi non ospita segnala i colpi, chi ospita li applica una volta', () => {
  play(2)
  const enemy = field.enemies[0]
  const { hp } = enemy
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 300, [field.centre.x + 5, 2, 9])
  hurtUnit(field.units[0], 40)
  const wall = destruction.structures[3].hp
  damageAt(new THREE.Vector3(field.centre.x + fieldLayout().footprints[3].x, 1, field.centre.z + fieldLayout().footprints[3].z), 500)
  assert.equal(destruction.structures[3].hp, wall, 'gli edifici li danneggia chi ospita')
  assert.equal(enemy.hp, hp)
  assert.equal(field.units[0].hp, 1)
  assert.equal(field.player.marked.id, enemy.id)
  assert.ok(field.stats.damageDealt > 0)
  const { claims } = parsePacket(wire({ ...collect(1) }))!
  assert.deepEqual(claims.map((entry) => entry.k), ['enemy', 'unit'])
  assert.equal(claims[0].k === 'enemy' && claims[0].from?.[0], 5)

  play(1)
  const dealt = field.stats.damageDealt
  acceptClaims(2, claims, applyClaim)
  acceptClaims(2, claims, applyClaim)
  assert.equal(Math.round(hp - enemy.hp), 300)
  assert.ok(field.units[0].hp < 1)
  assert.equal(field.stats.damageDealt, dealt, 'il danno del compagno non è nel mio rapporto')
})

test('un ostile lo abbatte uno solo, e ognuno lo legge a modo suo', () => {
  play(1)
  setTheField(0)
  const [enemy] = field.enemies
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 1e6, undefined, undefined, 2)
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 1e6)
  assert.equal(enemy.by, 2)
  assert.equal(field.messages.filter((message) => message.text.includes('fuori combattimento')).length, 1)
  assert.equal(field.messages[0].text, 'Falco ha messo fuori combattimento un ostile, ne restano 2')
  const world = received(writeWorld())
  play(2)
  field.enemies[0].alive = true
  field.messages = []
  emptyField(0)
  applyWorld({ ...world, enemies: world.enemies.map((entry) => ({ ...entry, alive: true, by: 0 })) }, 1)
  applyWorld(world, 1.1)
  assert.equal(field.messages[0].text, 'Nemico fuori combattimento, ne restano 2')
  assert.equal(field.player.strike.kill, true)
})

test("un'ondata nuova non eredita nulla, e i colpi in ritardo contro la vecchia non contano", () => {
  play(1)
  setTheField(0, 1)
  const old: Claim = { n: 1, k: 'enemy', id: 0, wave: 0, zone: 'core', mount: null, damage: 500, from: null }
  useFieldStore.setState({ wave: 1 })
  field.enemies = landed(spawnEnemies([DEFAULT_LOADOUTS[3]], 2))
  applyClaim(old, 2)
  assert.equal(field.enemies[0].hp, field.enemies[0].maxHp)
  const world = received(writeWorld())
  play(2)
  setTheField(0, 1)
  field.enemies[0].hp = 1
  field.player.lock = { id: 0, since: 0 }
  applyWorld(world, 1)
  assert.equal(field.enemies.length, 2)
  assert.ok(field.enemies.every((enemy) => enemy.hp === enemy.maxHp && enemy.alive))
  assert.equal(field.player.lock, null)
  assert.equal(field.downed, 1)
})

test('un deposito usato e non ancora confermato resta scalato', () => {
  play(2)
  emptyField(0)
  play(1)
  field.depotUses = [2, 2]
  const world = received(writeWorld())
  play(2)
  claim({ k: 'depot', index: 1 })
  applyWorld(world, 1)
  assert.deepEqual(field.depotUses, [2, 1])
})

test('i colpi ostili e la battaglia si accettano solo da chi ospita', () => {
  play(1)
  setTheField(0)
  const shot = { bayId: 1, origin: [0, 5, 0], velocity: [0, 0, 100], gravityScale: 0, damage: 10, momentum: 10, color: '#fff', size: 1, kind: 'ballistic', owner: 'enemy', homingSeat: 2, splashPlayer: true, falloff: [30, 120], longRange: { from: 90, factor: 1.25 }, shieldBonus: 1.6 }
  const raw = wire({ ...collect(1), shots: [shot], world: writeWorld() })
  assert.equal(parsePacket(raw)!.world, null)
  assert.equal(parsePacket(raw)!.shots[0].owner, 'player')
  assert.equal(parsePacket(raw, true)!.shots[0].owner, 'enemy')
  const heard = parsePacket(raw, true)!.shots[0]
  assert.deepEqual([heard.homingSeat, heard.falloff, heard.longRange, heard.shieldBonus, heard.splashPlayer], [2, [30, 120], { from: 90, factor: 1.25 }, 1.6, true])
  assert.equal(parsePacket(raw)!.shots[0].splashPlayer, undefined, 'un compagno non può ferire con gli scoppi')
  assert.equal(parsePacket(wire({ ...raw, world: { wave: 'x' } }), true)!.world, null, 'una battaglia rotta non butta il pacchetto')
  assert.equal(parsePacket(wire({ ...raw, claims: [{ k: 'enemy', n: 1, id: 0, wave: 0, zone: 'core', damage: -5 }, { k: 'unit', n: 2, id: 0.5, damage: 1 }] }))!.claims.length, 0)
  const full = { ...raw, shots: Array(64).fill({ ...shot, target: [1, 2, 3], blast: 3 }), claims: Array.from({ length: 50 }, (_, n) => ({ k: 'enemy', n: n + 1, id: 1, wave: 0, zone: 'structure', mount: 'leftShoulder', damage: 123.456, from: [100.123, 5.123, 100.123], shieldBonus: 1.5 })), world: { ...raw.world!, units: Array(24).fill(raw.world!.units[0]), fallen: Array.from({ length: 100 }, (_, k) => k) } }
  assert.ok(JSON.stringify(full).length < 65536, `${JSON.stringify(full).length}`)
})

const at = (seat: number, z: number, onFoot = false): FieldPilot => ({ seat, at: new THREE.Vector3(0, 3, z), onFoot, ecm: 0, manned: true })
const eye = new THREE.Vector3(0, 3, 0)

test("l'ostile mira al pilota visibile più vicino, senza oscillare", () => {
  const pick = (current: number | null, pilots: FieldPilot[], hidden: number[] = []) => {
    const found = choosePilot(eye, current, pilots, (entry) => !hidden.includes(entry.seat))
    return found && found.seat
  }
  assert.equal(pick(null, [at(1, 100), at(2, 60)]), 2)
  assert.equal(pick(1, [at(1, 100), at(2, 80)]), 1)
  assert.equal(pick(1, [at(1, 100), at(2, 74)]), 2)
  assert.equal(pick(1, [at(2, 80), at(3, 90)]), 2, 'chi mirava a uno che non c’è più ne sceglie un altro')
  assert.equal(pick(1, [at(1, 50), at(2, 80)], [1]), 2)
  assert.equal(pick(1, [at(1, 50)], [1]), null)
})

test('da soli i bersagli sono quelli di sempre: il mech, o il pilota a terra', () => {
  play(0)
  field.foot.active = false
  const marks = (from: THREE.Vector3) => marksFrom(from).map((entry) => (entry.onFoot ? 'pilota' : 'mech'))
  field.player.position.set(0, 0, 0)
  field.foot.position.set(0, 0, 40)
  assert.equal(activePilots().length, 1)
  field.foot.active = true
  field.foot.hp = field.foot.stats.maxHp
  field.autopilot = false
  assert.deepEqual(marks(at(1, -50).at), ['pilota'], 'il mech fermo non conta')
  field.autopilot = true
  assert.deepEqual(marks(at(1, -50).at), ['mech'], 'il più vicino dei due')
  assert.deepEqual(marks(at(1, 90).at), ['pilota'])
  field.foot.active = false
  field.autopilot = false
})

test('gli ostili crescono con i piloti, fino a sei; da soli sono quelli di prima', () => {
  const alone = (['skirmish', 'raid'] as const).map((mode) => (['easy', 'normal', 'hard'] as const).map((difficulty) => enemyCount(mode, difficulty, 0)))
  assert.deepEqual(alone, [[2, 3, 4], [1, 2, 3]])
  assert.deepEqual([0, 1, 2].map((wave) => enemyCount('waves', 'normal', wave)), [1, 2, 3])
  assert.equal(enemyCount('skirmish', 'normal', 0, 4), 6)
  assert.equal(enemyCount('waves', 'hard', 2, 4), 6)
  assert.equal(enemyCount('waves', 'easy', 0, 2), 2)
  assert.equal(enemyCount('range', 'hard', 0, 4), 2, 'in collaudo sempre due mech da addestramento')
  assert.equal(spawnEnemies([DEFAULT_LOADOUTS[1]], 6).length, 6)
  assert.equal(new Set(spawnEnemies([DEFAULT_LOADOUTS[1]], 6).map((enemy) => enemy.landing.join('/'))).size, 6, 'nessuno parte dentro un altro')
  assert.equal(enemyFrom(5, 2).loadout.callsign, 'OSTILE FOXTROT')
  // Gli ultimi due del gruppo (uno, se sono in due) sono mech speciali, diversi fra loro; il primo è sempre di serie.
  for (const count of [1, 2, 3, 6]) {
    const sources = spawnEnemies([DEFAULT_LOADOUTS[1]], count).map((enemy) => enemy.source)
    const specials = sources.filter((source) => source >= SPIDER)
    assert.equal(specials.length, Math.min(2, count - 1))
    assert.equal(new Set(specials).size, specials.length)
    assert.ok(sources[0] < SPIDER)
  }
  // Ognuno nasce armato e con le sue zampe: sono in rete con questo numero, quindi l'ordine non cambia.
  const legs = SPECIAL_FOES.map((_, index) => {
    const enemy = enemyFrom(0, (SPIDER + index) as EnemySource)
    assert.ok(enemyWeapons(enemy).length >= 2, enemy.loadout.callsign)
    return field.enemyRigs.get(0)!.legs.length
  })
  assert.deepEqual(legs, [4, 2, 4, 2, 2, 4, 2])
})

test('i mech ostili arrivano appesi agli elicotteri: da lontano e in quota, poi a terra nel loro incrocio', () => {
  const [enemy] = spawnEnemies([DEFAULT_LOADOUTS[1]], 1)
  assert.ok(hanging(enemy) && enemy.position.y > 20, 'parte appeso, in quota')
  const from = Math.hypot(enemy.position.x - enemy.landing[0], enemy.position.z - enemy.landing[1])
  assert.ok(from > 200, `parte da lontano (${from.toFixed(0)})`)
  landed([enemy])
  assert.ok(!hanging(enemy) && enemy.position.y < 0.01, 'a terra')
  assert.ok(Math.hypot(enemy.position.x - field.centre.x - enemy.landing[0], enemy.position.z - field.centre.z - enemy.landing[1]) < 0.01 || Math.hypot(enemy.position.x - enemy.landing[0], enemy.position.z - enemy.landing[1]) < 0.01, 'nel suo incrocio')
  assert.equal(new Set(landingSpots(6, false).map(String)).size, 6)
})

test("l'esito: vince la squadra anche con chi ospita a terra, perde quando non resta nessuno", () => {
  const tally = (extra: Partial<BattleTally>): BattleTally => ({ mode: 'skirmish', wave: 0, targets: [], enemies: [], objectives: [], pilots: [true], ...extra })
  assert.equal(outcomeOf(tally({ enemies: [false, true] })), null)
  assert.equal(outcomeOf(tally({ enemies: [false, false], pilots: [false, true] })), 'won')
  assert.equal(outcomeOf(tally({ enemies: [false, false], pilots: [false, false] })), 'won')
  assert.equal(outcomeOf(tally({ enemies: [true], pilots: [false, false] })), 'lost')
  assert.equal(outcomeOf(tally({ mode: 'waves', enemies: [false] })), 'next-wave')
  assert.equal(outcomeOf(tally({ mode: 'waves', wave: 2, enemies: [false] })), 'won')
  assert.equal(outcomeOf(tally({ mode: 'raid', objectives: [false, false], enemies: [true] })), 'won')
  assert.equal(outcomeOf(tally({ mode: 'range', targets: [false, true] })), null)
  assert.equal(outcomeOf(tally({ mode: 'range', targets: [false, false] })), 'won')
  assert.equal(outcomeOf(tally({})), null, 'finché gli ostili non sono arrivati non si vince')
})

test('i colpi presi li conta solo chi li prende', () => {
  play(2)
  field.player.maxHp = 1000
  field.player.hp = 1000
  damagePlayer({ zone: 'structure', mount: null }, 100)
  assert.equal(field.player.hp, 900)
  play(0)
})

/** Quattro piloti: io al posto `you`, gli altri in campo e a schermo. */
function fullSquad(you: number): void {
  useRoomStore.setState({ status: 'open', room: { t: 'room', code: 'K7M4QX', you, pilots: [pilot(1, 'Vega'), pilot(2, 'Falco'), pilot(3, 'Falco'), pilot(4, 'Orso')], setup: null, started: true } })
  musterMates()
  for (const mate of mates.values()) {
    mate.packets.push(parsePacket(wire({ ...collect(1), phase: 'combat', standing: true }))!)
    mate.shown = true
    mate.seen.position.set(mate.seat * 10, 0, 0)
  }
}
const say = (seat: number, extra: object) => mates.get(seat)!.packets.push(parsePacket(wire({ ...collect(2), ...extra }))!)

test('chi è fuori combattimento segue i compagni, uno alla volta', () => {
  setTheField(0)
  fullSquad(1)
  assert.equal(watching(), false, 'finché combatto guardo dal mio mech')
  useFieldStore.setState({ phase: 'over' })
  assert.equal(watching(), true)
  assert.equal(watched()?.seat, 2)
  watchNext(1)
  assert.equal(watched()?.seat, 3)
  say(3, { phase: 'over', standing: false })
  assert.equal(watched()?.seat, 4, 'quello che guardavo è stato espulso')
  watchNext(1)
  assert.equal(watched()?.seat, 2)
  watchNext(-1)
  assert.equal(watched()?.seat, 4)
  mates.get(4)!.seen.foot = { at: [7, 0, 8], heading: 1, weapon: 'carbine', speed: 1, down: false }
  assert.ok(watched()!.onFoot && watched()!.at.x === field.centre.x + 7)
  mates.clear()
  assert.equal(watched(), null)
  field.outcome = 'won'
  assert.equal(watching(), true, "con l'esito si resta lì fino al rientro")
  play(0)
  field.outcome = null
  useFieldStore.setState({ phase: 'idle' })
  watching()
  useFieldStore.setState({ phase: 'over' })
  assert.equal(watching(), false, 'da soli mai')
})

test('il rapporto conta gli abbattimenti di ognuno e chi è rimasto in piedi', () => {
  setTheField(0)
  fullSquad(1)
  const down = (seat: number) => strikeEnemy(field.enemies.find((enemy) => enemy.alive)!, { zone: 'structure', mount: null }, 1e6, undefined, undefined, seat)
  down(2)
  down(1)
  field.enemies = landed(spawnEnemies([DEFAULT_LOADOUTS[1]], 2))
  down(2)
  say(3, { phase: 'over', standing: false })
  mates.delete(4)
  down(0)
  assert.equal(field.messages[0].text, 'Tutti i nemici fuori combattimento')
  const report = squadReport(false)!
  assert.deepEqual(report.map(({ seat, kills, standing }) => [seat, kills, standing]), [[1, 1, false], [2, 2, true], [3, 0, false], [4, 0, false]])
  say(2, { phase: 'over', standing: true })
  assert.equal(squadReport(true)![1].standing, true, 'chi ha vinto resta in piedi anche a missione finita')
  const zones = { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }
  const base = { bayId: 1, result: 'won' as const, mode: 'skirmish' as const, map: 'district' as const, difficulty: 'easy' as const, zones, integrity: 1, weaponHealth: {}, kills: 3, targetsDown: 0, duration: 9, stats: { ...field.stats } }
  const meta = { id: 1, callsign: 'X', time: 0, credits: 0, reputation: 0 }
  assert.deepEqual(wire(logMission([], { ...base, squad: report }, meta))[0].squad, report)
  field.squad = []
  assert.equal(squadReport(true), undefined, 'da soli niente squadra')
  mates.clear()
  play(0)
})
