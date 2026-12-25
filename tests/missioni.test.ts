import assert from 'node:assert/strict'
import './localStorage'
import * as THREE from 'three'
import { autopilotCourse, newCourse, stepAutopilot } from '@/field/autopilot'
import { creditOf, splashEnemies, splashPlayer, strikeEnemy } from '@/field/damage'
import { stepDepot, needsResupply, FRESH_STAY } from '@/field/depot'
import { damageFromShot, destruction, resetDestruction } from '@/field/destruction'
import { field, fieldLayout, isLoss, loadoutWeapons, missionBus, resetRuntime, useFieldStore, type EnemyState, type FieldResult, type MissionReport } from '@/field/fieldState'
import { blastFoot, createFoot } from '@/field/infantry'
import { abandonResult, playerKills, stranded } from '@/field/outcomes'
import { canPause, missionHeld, openPause, retreat } from '@/field/pause'
import { missionXp } from '@/data/crew'
import { useBootStore } from '@/store/useBootStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'
import { usePauseStore } from '@/store/usePauseStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { blastReaches } from '@/field/sight'
import { blastUnits, type UnitState } from '@/field/units'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { computeMechRig } from '@/sim/rig'
import { fieldSolids, nearbySolids, signedDistance } from '@/field/solids'

/* Difetti di missione: azzeramenti, fuoco alleato, scoppi dietro i muri, obiettivi, depositi. `npm test` */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const rig = computeMechRig(DEFAULT_LOADOUTS[1])

function enemyAt(id: number, x: number, z: number): EnemyState {
  field.enemyRigs.set(id, rig)
  return { id, loadout: DEFAULT_LOADOUTS[1], position: at(x, 0, z), heading: 0, hp: 1000, maxHp: 1000, lost: {}, zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, alive: true, spottedAt: -100, aimPoint: at(0, 0, 0), route: [], nextShot: {}, state: 'patrol', jolt: 0, shield: 0, source: 1, by: 0 }
}

const soldier = (x: number, z: number): UnitState => ({ id: 1, kind: 'soldier', team: 'enemy', model: 0, position: at(x, 0, z), heading: 0, hp: 1, alive: true, moving: false, nextShot: 0, shotAt: -1, diedAt: -1 })

test('il pilota automatico riparte da zero a ogni missione', () => {
  resetRuntime()
  field.player.position.set(0, 0, 0)
  field.enemies = [enemyAt(1, 200, 0)]
  // Due passi lontani nel tempo senza muoversi: scatta il passo di lato.
  field.time = 30
  stepAutopilot()
  field.time = 33
  stepAutopilot()
  assert.notDeepEqual(autopilotCourse(), newCourse(), 'la missione precedente ha sporcato la guida')
  resetRuntime()
  assert.deepEqual(autopilotCourse(), newCourse())
})

test('i colpi degli alleati non contano per il pilota: danni, conferme e abbattimenti', () => {
  resetRuntime()
  const enemy = enemyAt(1, 20, 0)
  field.enemies = [enemy]
  assert.equal(creditOf({ ally: true }), 0)
  assert.equal(creditOf({}), undefined)
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 100, undefined, undefined, creditOf({ ally: true }))
  assert.ok(enemy.hp < 1000, 'il danno all ostile resta')
  assert.equal(field.stats.damageDealt, 0)
  assert.equal(field.player.strike.at, -100)
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 5000, undefined, undefined, creditOf({ ally: true }))
  assert.equal(enemy.alive, false)
  assert.equal(field.player.strike.at, -100, 'nessuna conferma di abbattimento')
  assert.equal(playerKills(), 0)
  const mine = enemyAt(2, 20, 0)
  field.enemies.push(mine)
  strikeEnemy(mine, { zone: 'structure', mount: null }, 5000)
  assert.equal(playerKills(), 1)
  assert.ok(field.stats.damageDealt > 0)
})

/** Un palazzo della mappa, non ruotato: di qua e di là dal suo spessore. */
function wall() {
  // Il lato «aperto» deve essere sgombro: niente auto, chioschi o altri palazzi fra lo scoppio e il bersaglio.
  const solids = fieldSolids(fieldLayout())
  const clear = (x: number, z: number) => nearbySolids(solids, x, z, 6).every((solid) => signedDistance(solid, x, z) > 1)
  const print = fieldLayout().footprints.find((entry) => entry.kind === 'building' && entry.yaw === 0 && entry.h > 8 && entry.w > 4 && [0.5, 1.5, 2.5, 4].every((gap) => clear(entry.x - entry.w / 2 - gap - 0.6, entry.z)))!
  assert.ok(print, 'serve un palazzo di prova')
  const blast = at(print.x - print.w / 2 - 0.5, 1, print.z)
  const behind = at(print.x + print.w / 2 + 2, 1, print.z)
  const open = at(print.x - print.w / 2 - 4, 1, print.z)
  return { blast, behind, open, radius: print.w + 8 }
}

test('uno scoppio non passa i muri, ma arriva a chi è dalla sua parte', () => {
  resetRuntime()
  resetDestruction()
  field.centre.set(0, 0, 0)
  const { blast, behind, open, radius } = wall()
  assert.equal(blastReaches(blast, behind), false)
  assert.equal(blastReaches(blast, open), true)
  // Il punto dell'impatto sta sulla faccia del muro: chi è fuori da quel lato lo prende.
  assert.equal(blastReaches(blast.clone().setX(blast.x + 0.5), open), true)

  for (const [spot, hurt] of [[behind, false], [open, true]] as const) {
    field.player.position.set(spot.x, 0, spot.z)
    field.player.maxHp = field.player.hp = 10_000
    field.playerRig = null
    splashPlayer(blast, 500, radius)
    assert.equal(field.player.hp < 10_000, hurt, 'mech del pilota')

    field.foot = createFoot()
    field.foot.active = true
    field.foot.position.set(spot.x, 0, spot.z)
    blastFoot(blast, 100, radius)
    assert.equal(field.foot.hp < field.foot.stats.maxHp, hurt, 'pilota a piedi')

    field.units = [soldier(spot.x, spot.z)]
    blastUnits(blast, 60, radius)
    assert.equal(field.units[0].hp < 1, hurt, 'soldato')

    const enemy = enemyAt(3, spot.x, spot.z)
    field.enemies = [enemy]
    splashEnemies(blast, 200, radius + 3)
    assert.equal(enemy.hp < 1000, hurt, 'ostile')
  }
})

test('nell incursione i colpi nemici non demoliscono gli obiettivi', () => {
  resetRuntime()
  resetDestruction()
  field.centre.set(0, 0, 0)
  const prints = fieldLayout().footprints
  const index = prints.findIndex((entry) => entry.kind === 'building' && entry.parts)
  const print = prints[index]
  field.objectives = [index]
  const point = at(print.x, 1, print.z)
  const hp = () => destruction.structures[index].hp
  const full = hp()
  damageFromShot({ owner: 'enemy', damage: 100, blast: 2 }, point)
  assert.equal(hp(), full, 'il fuoco ostile non tocca l obiettivo')
  damageFromShot({ owner: 'player', ally: true, damage: 100 }, point)
  assert.ok(hp() < full, 'quello alleato sì')
  const after = hp()
  damageFromShot({ owner: 'player', damage: 100 }, point)
  assert.ok(hp() < after)
  // Fuori dall'incursione i palazzi li rompe chiunque.
  field.objectives = []
  const before = hp()
  damageFromShot({ owner: 'enemy', damage: 100 }, point)
  assert.ok(hp() < before)
})

test('il deposito serve una volta per sosta, e solo se manca qualcosa', () => {
  let stay = FRESH_STAY()
  let served = 0
  const run = (seconds: number, near: number, still: boolean, needed: boolean) => {
    for (let k = 0; k < seconds * 10; k += 1) {
      const step = stepDepot(stay, near, still, needed, 0.1, 3)
      stay = step.stay
      if (step.serve) served += 1
    }
  }
  run(10, 0, true, false)
  assert.equal(served, 0, 'niente da rimettere: il rifornimento non si consuma')
  run(10, 0, true, true)
  assert.equal(served, 1, 'fermi a lungo si serve una volta sola')
  run(10, 0, false, true)
  run(10, 0, true, true)
  assert.equal(served, 1, 'muoversi dentro l area non riapre il conto')
  run(1, -1, false, true)
  run(10, 0, true, true)
  assert.equal(served, 2, 'usciti e rientrati si serve di nuovo')

  resetRuntime()
  field.player.weapons = loadoutWeapons(DEFAULT_LOADOUTS[1], 1)
  field.player.fuel = 1
  field.player.plates = 4
  field.player.bolts = 48
  assert.equal(needsResupply(field.player, 1, 2), false)
  field.player.fuel = 0.5
  assert.equal(needsResupply(field.player, 1, 2), true)
  field.player.fuel = 1
  field.player.bolts = 8
  assert.equal(needsResupply(field.player, 1, 2), true)
  field.player.bolts = 48
  const gun = field.player.weapons.find((state) => Number.isFinite(state.capacity))!
  gun.ammo -= 1
  assert.equal(needsResupply(field.player, 1, 2), true)
  gun.ejected = true
  assert.equal(needsResupply(field.player, 1, 2), false, 'un arma sganciata non si ricarica')
})

test('abbandonare non sconta un esito peggiore: espulsione in volo e mech perduto', () => {
  assert.equal(abandonResult('combat', false), 'aborted')
  assert.equal(abandonResult('drop', false), 'aborted')
  assert.equal(abandonResult('ejecting', false), 'ejected')
  assert.equal(abandonResult('combat', true), 'withdrawn')
  for (const result of ['ejected', 'fallen', 'withdrawn'] as FieldResult[]) assert.ok(isLoss(result), result)
  for (const result of ['won', 'aborted'] as FieldResult[]) assert.equal(isLoss(result), false, result)
  resetRuntime()
  field.player.maxHp = 1000
  field.player.hp = 100
  assert.equal(stranded(), false, 'con il pilota a bordo si espelle, non si ritira')
  field.foot.active = true
  assert.equal(stranded(), true)
  field.player.hp = 900
  assert.equal(stranded(), false)
})

const report = (result: FieldResult): MissionReport => ({ bayId: 1, result, mode: 'skirmish', map: 'district', difficulty: 'normal', zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, integrity: 1, weaponHealth: {}, kills: 1, targetsDown: 0, duration: 60, stats: { shots: 8, hits: 2, damageDealt: 600, damageTaken: 5, distance: 3, topSpeed: 1, buildings: 0, repairs: 0, smoke: 0 } })

test('pilota caduto e ritirata pesano almeno quanto un espulsione', () => {
  const after = (result: FieldResult) => {
    useCompanyStore.setState(useCompanyStore.getInitialState(), true)
    useHangarStore.setState(useHangarStore.getInitialState(), true)
    useHangarStore.getState().toggleTestMode(1)
    missionBus.emit(report(result))
    useHangarStore.getState().toggleTestMode(1)
    const { wear, jobs, tests, clock, credits, debrief, missions } = useCompanyStore.getState()
    const job = jobs.find((entry) => entry.bayId === 1 && entry.kind === 'recovery')
    return { status: wear[1]?.status, hours: job ? job.end - clock : 0, passed: tests[0]?.passed, reason: tests[0]?.reason, credits, logged: missions.find((entry) => entry.id === debrief)?.result }
  }
  const ejected = after('ejected')
  for (const result of ['fallen', 'withdrawn'] as FieldResult[]) {
    const lost = after(result)
    assert.equal(lost.status, 'recovering', result)
    assert.equal(lost.hours, ejected.hours, result)
    assert.equal(lost.passed, false, result)
    assert.equal(lost.credits, ejected.credits, result)
    assert.equal(lost.logged, result)
    assert.notEqual(lost.reason, ejected.reason, 'il registro dice com è andata')
    assert.equal(missionXp(report(result)), missionXp(report('ejected')), result)
  }
})

test('la pausa ferma la missione solo da soli, e mai dietro la schermata della licenza', () => {
  useHangarStore.setState(useHangarStore.getInitialState(), true)
  useHangarStore.setState({ booted: true })
  useBootStore.setState({ stage: 'ready' })
  resetRuntime()
  useFieldStore.setState({ phase: 'combat' })
  assert.equal(canPause(), false, 'in hangar non c è niente da fermare')
  useHangarStore.getState().toggleTestMode(1)
  assert.equal(missionHeld(), false)
  useLicenzaStore.setState({ stato: { tipo: 'scaduta' } })
  assert.equal(openPause(), false)
  assert.equal(usePauseStore.getState().view, null)
  useLicenzaStore.setState({ stato: null })
  assert.equal(openPause('abandon'), true)
  assert.equal(usePauseStore.getState().view, 'abandon')
  assert.equal(missionHeld(), true)
  useRoomStore.setState({ status: 'open', room: { t: 'room', code: 'K7M4QX', you: 1, pilots: [], setup: null, started: true } })
  assert.equal(missionHeld(), false, 'in squadra la missione continua')
  useRoomStore.setState({ status: 'off', room: null })
  usePauseStore.getState().close()
  useSettingsStore.setState({ open: true })
  assert.equal(missionHeld(), true, 'anche le opzioni fermano la missione')
  useSettingsStore.setState({ open: false })
  useFieldStore.setState({ phase: 'over' })
  assert.equal(canPause(), false, 'a missione finita non c è pausa')
  useFieldStore.setState({ phase: 'combat' })
  // La ritirata è offerta solo a chi è a piedi con il mech fuori uso.
  openPause()
  retreat()
  assert.equal(field.retreat, false)
  field.foot.active = true
  field.player.maxHp = 1000
  field.player.hp = 0
  openPause()
  retreat()
  assert.equal(field.retreat, true)
  assert.equal(usePauseStore.getState().view, null)
  resetRuntime()
  assert.equal(field.retreat, false)
})
