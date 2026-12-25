import './localStorage'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { stepTorso } from '@/components/3d/parts/motion'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { damagePlayer, splashPlayer, strikeEnemy } from '@/field/damage'
import { EJECT_THRESHOLD, ammoCapacity, chambered, currentRate, field, loadoutWeapons, spendRounds, useFieldStore, type EnemyState } from '@/field/fieldState'
import { fitsMount, getWeapon, normalizeLoadout } from '@/data/partsCatalog'
import type { MountId } from '@/types/mecha'
import { launchSmoke, smokeBlocks, type SmokeCloud } from '@/field/smoke'
import { EJECTION, WINCH_DROP, createEjection, ejectionPose } from '@/field/ejection'
import { armAir, jetPosition, stepAir } from '@/field/airstrike'
import { effects } from '@/field/effects'
import { fireBus } from '@/lib/events'
import type { ProjectileEvent } from '@/types/mecha'
import { ALARM_PERIOD, alarmGlow, isCritical } from '@/field/alarm'
import { RIFLE, blastFoot, createFoot, equipFoot, hurtFoot, pickUp, reloadRifle, splinterFoot, stepFoot, strikesFoot, useItem } from '@/field/infantry'
import { countOf, makeLoot } from '@/field/pilotKit'
import { boardOrHijack, boardingHint, hijack, homeSnapshot, hurtRival, isHeld, resetHijack, setHomeLoadout, stepHijack, useRideStore } from '@/field/hijack'
import { playerIntegrity } from '@/field/damage'
import { computeMechRig } from '@/sim/rig'
import { UNIT_SPEC, blastUnits, hurtUnit, stepUnits, unitStruck, type UnitState } from '@/field/units'

/* Cortine fumogene, inerzia del busto, conferme di colpo, scelta della vista: `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

test('la cortina copre davanti, non dietro, e svanisce', () => {
  const clouds: SmokeCloud[] = []
  const me = at(0, 4, 0)
  launchSmoke(clouds, me, 0, 10)
  assert.equal(smokeBlocks(clouds, me, at(0, 4, 60), 10), false, 'appena lanciata non è ancora aperta')
  assert.equal(smokeBlocks(clouds, me, at(0, 4, 60), 12), true)
  assert.equal(smokeBlocks(clouds, at(0, 4, 60), me, 12), true, 'vale nei due sensi')
  assert.equal(smokeBlocks(clouds, me, at(0, 4, -60), 12), false)
  assert.equal(smokeBlocks(clouds, me, at(0, 4, 3), 12), false, 'un ostile prima della cortina si vede')
  assert.equal(smokeBlocks(clouds, me, at(0, 4, 60), 22), false)
  launchSmoke(clouds, me, 0, 40)
  assert.equal(clouds.length, 3, 'le nuvole vecchie escono dall elenco')
})

test('l allarme parte prima dell espulsione, non trema sulla soglia e cessa con la riparazione', () => {
  let on = false
  const step = (integrity: number) => (on = isCritical(on, integrity))
  assert.equal(step(0.32), false, 'in calo, sopra la soglia tace')
  assert.equal(step(0.3), true)
  assert.equal(step(0.33), true, 'una riparazione piccola non basta')
  assert.equal(step(0.36), false, 'riparato, cessa')
  assert.equal(step(0.33), false, 'e non riparte subito')
  assert.ok(isCritical(false, EJECT_THRESHOLD + 0.1), 'suona ben prima dell espulsione')
  // Meno di tre lampi al secondo, il limite per chi è fotosensibile; fissa per chi chiede meno movimento.
  assert.ok(1 / ALARM_PERIOD < 3)
  assert.equal(alarmGlow(0.3, true), alarmGlow(1.1, true))
  assert.ok(alarmGlow(ALARM_PERIOD / 2, false) > alarmGlow(0, false))
})

test('il busto parte dopo il bacino, lo supera e si assesta', () => {
  const torso = { yaw: 0, lean: 0, yawRate: 0, leanRate: 0 }
  // Mezzo secondo di virata a 0,6 rad/s, poi fermo.
  for (let k = 0; k < 30; k += 1) stepTorso(torso, 0.01, 0, 0.1, 1 / 60)
  assert.ok(torso.yaw < -0.02 && torso.yaw >= -0.1, `in ritardo, entro il limite: ${torso.yaw}`)
  let overshoot = 0
  for (let k = 0; k < 360; k += 1) {
    stepTorso(torso, 0, 0, 0.1, 1 / 60)
    overshoot = Math.max(overshoot, torso.yaw)
  }
  assert.ok(overshoot > 0.003, 'rimbalza dall altra parte')
  assert.ok(Math.abs(torso.yaw) < 1e-3, 'alla fine è fermo')
})

test('un fotogramma lungo non fa esplodere la molla', () => {
  const torso = { yaw: 0, lean: 0, yawRate: 0, leanRate: 0 }
  for (let k = 0; k < 200; k += 1) stepTorso(torso, k % 2 ? 1 : -1, k % 3 ? 40 : -40, 0.1, 0.05)
  assert.ok(Math.abs(torso.yaw) < 0.5 && Math.abs(torso.lean) < 0.2)
})

test('colpo a segno, abbattimento e direzione del fuoco in arrivo', () => {
  const enemy = { id: 4, loadout: DEFAULT_LOADOUTS[1], position: at(0, 0, 30), hp: 1000, maxHp: 1000, lost: {}, zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, alive: true, spottedAt: -100, jolt: 0 } as EnemyState
  field.enemies = [enemy]
  field.time = 5
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 100)
  assert.deepEqual(field.player.strike, { at: 5, kill: false })
  assert.equal(field.player.marked.id, 4)
  assert.ok(enemy.jolt > 0)
  field.time = 6
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 900)
  assert.deepEqual(field.player.strike, { at: 6, kill: true })
  field.time = 7
  strikeEnemy(enemy, { zone: 'structure', mount: null }, 900)
  assert.equal(field.player.strike.at, 6, 'sparare a un relitto non conta')
  field.player.hp = field.player.maxHp = 1000
  for (let k = 0; k < 6; k += 1) damagePlayer({ zone: 'legs', mount: null }, 1, [k, 2, 9])
  assert.equal(field.player.incoming.length, 4)
  assert.equal(field.player.incoming[0].x, 5)
})

test('la vista si cambia dallo store e il campo la legge', () => {
  assert.equal(field.view, 'cockpit')
  useFieldStore.getState().toggleView()
  assert.equal(field.view, 'chase')
  useFieldStore.getState().toggleView()
  assert.equal(field.view, 'cockpit')
})

test('caricatore, ricarica e accelerazione della mitragliatrice', () => {
  const [state] = loadoutWeapons({ ...DEFAULT_LOADOUTS[4], weapons: { leftShoulder: 'wpn-raffica-l12' } }, 1)
  const weapon = state.weapon
  assert.equal(state.clip, weapon.magazine)
  assert.equal(state.ammo, ammoCapacity(weapon))
  // A grilletto premuto per più di tre secondi la cadenza sale di metà.
  assert.equal(currentRate(state, 0), weapon.rateOfFire)
  for (let t = 0.1; t < 3.05; t += 0.1) currentRate(state, t)
  assert.equal(currentRate(state, 3.1), weapon.rateOfFire * 1.5)
  assert.equal(currentRate(state, 4), weapon.rateOfFire, 'lasciato il grilletto si riparte da capo')
  // Si svuota il caricatore: parte la ricarica e finché dura non si spara.
  assert.equal(chambered(state, 10), true)
  assert.equal(spendRounds(state, 1000, 10), weapon.magazine)
  assert.equal(state.reloadUntil, 10 + (weapon.reload ?? 0))
  assert.equal(chambered(state, 15), false)
  assert.equal(chambered(state, 20.1), true)
  assert.equal(state.clip, weapon.magazine)
  assert.equal(state.ammo, ammoCapacity(weapon) - (weapon.magazine ?? 0))
})

test('lo scudo prende i colpi dal davanti e lascia passare quelli da dietro', () => {
  field.player.weapons = loadoutWeapons({ ...DEFAULT_LOADOUTS[2] }, 1)
  const shield = field.player.weapons.find((state) => state.weapon.weaponClass === 'shield')
  assert.ok(shield && shield.shield > 0, 'il WRAITH di fabbrica ha lo scudo')
  field.player.position.set(0, 0, 0)
  field.player.heading = 0
  field.player.hp = field.player.maxHp = 10000
  damagePlayer({ zone: 'structure', mount: null }, 500, [0, 3, 100])
  assert.equal(field.player.hp, 10000, 'davanti paga lo scudo')
  assert.equal(shield.shield, shield.shieldMax - 500)
  damagePlayer({ zone: 'structure', mount: null }, 500, [0, 3, -100])
  assert.equal(field.player.hp, 9500, 'da dietro arriva tutto allo scafo')
  // Il bonus contro gli scudi della mitragliatrice a raffica li consuma prima.
  const before = shield.shield
  damagePlayer({ zone: 'structure', mount: null }, 100, [0, 3, 100], 1.6)
  assert.equal(before - shield.shield, 160)
})

test('le armi di prima diventano quelle nuove e stanno nei loro attacchi', () => {
  const old = normalizeLoadout({
    ...DEFAULT_LOADOUTS[2],
    weapons: { rightShoulder: 'wpn-helios-l2', rightHand: 'wpn-railgun-mk9', leftHand: 'wpn-reaper-blade' }
  })
  assert.equal(old.weapons.rightShoulder, 'wpn-falco-l20')
  // Il cannone di precisione è pesante: nelle braccia leggere scende fino alla mitragliatrice leggera.
  assert.equal(old.weapons.rightHand, 'wpn-falco-l20')
  assert.equal(old.weapons.leftHand, 'wpn-raffica-l12')
  for (const loadout of Object.values(DEFAULT_LOADOUTS)) {
    for (const [mount, id] of Object.entries(loadout.weapons)) {
      const weapon = getWeapon(id)
      assert.ok(weapon, `${loadout.callsign}: ${id} non esiste`)
      assert.ok(fitsMount(loadout, mount as MountId, weapon), `${loadout.callsign}: ${weapon.name} non ci sta su ${mount}`)
    }
  }
})

test("l'espulsione porta il pilota in alto, sotto il paracadute e poi a bordo dell'elicottero", () => {
  const eject = createEjection()
  eject.origin.set(10, 4, -20)
  eject.heading = 0.7
  const before = new THREE.Vector3()
  let jump = 0
  let top = 0
  for (let step = 0; step <= 60 * 16; step += 1) {
    const t = step / 60
    before.copy(eject.pilot)
    ejectionPose(t, eject)
    // Nessuno scatto da un fotogramma all'altro, neanche al cambio di fase.
    if (step > 0) jump = Math.max(jump, eject.pilot.distanceTo(before))
    top = Math.max(top, eject.pilot.y)
    if (Math.abs(t - EJECTION.rocket) < 1e-6) {
      assert.equal(eject.stage, 'chute')
      assert.ok(eject.pilot.y - eject.origin.y > 25, 'il razzo lo porta ben sopra il mech')
    }
    if (Math.abs(t - 5) < 1e-6) {
      assert.equal(eject.chute, 1, 'a metà discesa il paracadute è aperto')
      assert.ok(eject.pilot.y < top, 'sotto il paracadute si scende')
    }
    if (Math.abs(t - EJECTION.heliArrives) < 1e-6) {
      assert.ok(Math.hypot(eject.heli.x - eject.pilot.x, eject.heli.z - eject.pilot.z) < 3, "l'elicottero si ferma sopra il pilota")
      assert.ok(eject.heli.y > eject.pilot.y + 4)
    }
  }
  assert.ok(jump < 0.9, `il pilota fa uno scatto di ${jump.toFixed(2)}`)
  assert.equal(eject.stage, 'carried')
  assert.equal(eject.chute, 0, 'a bordo il paracadute è sganciato')
  assert.ok(Math.abs(eject.heli.y - WINCH_DROP - eject.pilot.y) < 1e-6, "il pilota è appeso sotto l'elicottero")
  assert.ok(eject.heli.y > eject.origin.y + 40, "l'elicottero se ne va prendendo quota")
})

test('i caccia passano in fila, lasciano la scia e sganciano due razzi a testa', () => {
  const shots: ProjectileEvent[] = []
  const off = fireBus.on((event) => shots.push(event))
  const random = Math.random
  const smoke = (): number => effects.puffs.filter((puff) => puff.active).length
  const pass = (side: 'ally' | 'hostile'): { shots: ProjectileEvent[]; warned: boolean; gap: number; puffs: number } => {
    shots.length = 0
    field.messages.length = 0
    field.time = 100
    field.player.position.set(0, 0, 0)
    field.player.hp = field.player.maxHp = 8000
    field.enemies = [
      { id: 1, loadout: DEFAULT_LOADOUTS[1], position: at(40, 0, 20), hp: 1000, maxHp: 1000, lost: {}, zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, alive: true, spottedAt: -100, jolt: 0 } as EnemyState,
      { id: 2, loadout: DEFAULT_LOADOUTS[2], position: at(60, 0, -10), hp: 1000, maxHp: 1000, lost: {}, zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, alive: true, spottedAt: -100, jolt: 0 } as EnemyState
    ]
    useFieldStore.setState({ phase: 'combat', mode: 'skirmish', difficulty: 'normal' })
    armAir()
    field.air.nextAt = field.time
    // Il primo sorteggio decide da che parte sta la pattuglia.
    let first = true
    Math.random = () => {
      if (!first) return random()
      first = false
      return side === 'hostile' ? 0 : 0.99
    }
    const before = smoke()
    const a = at(0, 0, 0)
    const b = at(0, 0, 0)
    let gap = 0
    for (let step = 0; step < 60 * 20 && (step === 0 || field.air.flight); step += 1) {
      field.time += 1 / 60
      stepAir()
      const flight = field.air.flight
      if (flight && step === 60 * 4) gap = jetPosition(flight, 0, field.time, a).distanceTo(jetPosition(flight, 1, field.time, b))
    }
    Math.random = random
    assert.equal(field.air.flight, null, 'la pattuglia se ne va')
    assert.ok(field.air.nextAt > field.time + 50, 'la prossima non arriva subito')
    return { shots: [...shots], warned: field.messages.some((message) => message.level === 'critical'), gap, puffs: smoke() - before }
  }

  const ally = pass('ally')
  assert.equal(ally.shots.length, 6, 'tre caccia, due razzi a testa')
  assert.ok(ally.shots.every((shot) => shot.owner === 'player' && shot.support && shot.homingId !== undefined && !shot.splashPlayer), 'razzi alleati a ricerca, fuori dalle statistiche di tiro')
  assert.ok(new Set(ally.shots.map((shot) => shot.homingId)).size === 2, 'si dividono fra gli ostili')
  assert.equal(ally.warned, false)
  assert.ok(ally.gap > 10 && ally.gap < 25, `in fila, a ${ally.gap.toFixed(1)} uno dall'altro`)
  assert.ok(ally.puffs > 100, `la scia: ${ally.puffs} sbuffi`)

  const hostile = pass('hostile')
  assert.equal(hostile.shots.length, 6)
  assert.ok(hostile.warned, 'la plancia avvisa')
  assert.ok(hostile.shots.every((shot) => shot.owner === 'enemy' && shot.splashPlayer && shot.homingId === undefined), 'razzi ostili sul punto, non a ricerca')
  assert.ok(hostile.shots.every((shot) => Math.hypot(shot.target![0], shot.target![2]) < 8), 'cadono attorno a dove stava il pilota')
  assert.ok(hostile.shots.every((shot) => shot.damage > 300 && shot.damage < 600), 'ognuno toglie qualche punto percentuale, non mezza vita')

  // Lo scoppio a terra di un razzo ostile arriva anche al pilota, meno forte al bordo.
  field.player.hp = 8000
  splashPlayer(at(1, 0, 0), 440, 5)
  const near = 8000 - field.player.hp
  field.player.hp = 8000
  splashPlayer(at(4.5, 0, 0), 440, 5)
  const far = 8000 - field.player.hp
  field.player.hp = 8000
  splashPlayer(at(9, 0, 0), 440, 5)
  assert.ok(near > far && far > 0, `vicino ${near.toFixed(0)}, al bordo ${far.toFixed(0)}`)
  assert.equal(field.player.hp, 8000, 'fuori dal raggio niente')

  // Al poligono non passano.
  useFieldStore.setState({ mode: 'range' })
  armAir()
  assert.equal(field.air.nextAt, Infinity)
  useFieldStore.setState({ phase: 'idle', mode: 'skirmish' })
  field.enemies = []
  off()
})

test('il pilota a piedi: colpo pieno, di striscio, schegge e scoppio', () => {
  field.foot = createFoot()
  field.foot.active = true
  field.foot.position.set(10, 0, 0)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  // Un proiettile che passa sul busto lo prende in pieno, uno a un metro e mezzo di striscio, uno lontano no.
  assert.equal(strikesFoot(v(10, 0.3, -5), v(10, 0.3, 5)), 1)
  const graze = strikesFoot(v(10.45, 0.3, -5), v(10.45, 0.3, 5))
  assert.ok(graze > 0 && graze < 1, `di striscio ${graze}`)
  assert.equal(strikesFoot(v(13, 0.3, -5), v(13, 0.3, 5)), 0)
  // Un colpo leggero ferisce: il giubbotto ne prende una parte e si consuma.
  const full = field.foot.stats.maxHp
  hurtFoot(42)
  assert.ok(field.foot.hp > full * 0.6 && field.foot.hp < full * 0.95, `salute ${field.foot.hp}`)
  assert.ok(field.foot.armor < field.foot.stats.maxArmor, 'il giubbotto ha assorbito')
  const before = field.foot.hp
  splinterFoot(v(10.3, 0.05, 0), 42)
  assert.ok(field.foot.hp < before, 'le schegge feriscono')
  splinterFoot(v(14, 0.05, 0), 42)
  // Uno scoppio vicino è fatale, giubbotto o no; lontano non arriva.
  field.foot.hp = full
  blastFoot(v(16, 0, 0), 150, 5)
  assert.equal(field.foot.hp, full)
  blastFoot(v(11, 0, 0), 150, 5)
  assert.equal(field.foot.hp, 0)
  // Carabina: il cambio di caricatore richiede il suo tempo e prende dalla riserva.
  field.foot = createFoot()
  field.foot.active = true
  field.foot.inventory.loaded.carbine = 3
  const reserve = field.foot.inventory.ammo.rifle
  field.time = 100
  reloadRifle()
  stepFoot(0.1)
  assert.equal(field.foot.inventory.loaded.carbine, 3, 'non ancora')
  field.time = 100 + RIFLE.reload + 0.01
  stepFoot(0.1)
  assert.equal(field.foot.inventory.loaded.carbine, RIFLE.magazine)
  assert.equal(field.foot.inventory.ammo.rifle, reserve - (RIFLE.magazine - 3))
  field.foot = createFoot()
  field.time = 0
})

test('il pilota a piedi: zaino, kit medico e bottino', () => {
  field.foot = createFoot()
  field.foot.active = true
  field.time = 0
  const foot = field.foot
  // Le armi si impugnano dallo zaino; un'arma che non si ha no.
  equipFoot('pistol')
  assert.equal(foot.weapon, 'pistol')
  equipFoot('shotgun')
  assert.equal(foot.weapon, 'pistol', 'il fucile a pompa non è nello zaino')
  // Il kit medico cura dopo i suoi secondi e si consuma.
  foot.action = { kind: 'none', at: 0, until: 0 }
  foot.hp = 30
  const kits = countOf(foot.inventory, 'medkit')
  useItem('medkit')
  assert.equal(countOf(foot.inventory, 'medkit'), kits - 1)
  field.time = 5
  stepFoot(0.1)
  assert.ok(foot.hp >= 74, `curato a ${foot.hp}`)
  // Un bottino a portata si raccoglie: arma nuova e munizioni.
  foot.loot.push(makeLoot(foot.position.x + 0.3, foot.position.z, 'cassa', [{ item: 'shotgun', count: 1 }], { shells: 14 }))
  assert.ok(pickUp())
  assert.ok(countOf(foot.inventory, 'shotgun') === 1 && foot.inventory.ammo.shells === 14)
  field.foot = createFoot()
  field.time = 0
})

test('soldati e carri: si cercano, sparano e si feriscono', () => {
  const unit = (id: number, kind: UnitState['kind'], team: UnitState['team'], x: number, z: number): UnitState => ({
    id, kind, team, model: 0, position: new THREE.Vector3(x, 0, z), heading: 0, hp: 1, alive: true, moving: false, nextShot: 0, shotAt: -1, diedAt: -1
  })
  const ally = unit(1, 'soldier', 'ally', 0, 0)
  const enemy = unit(2, 'soldier', 'enemy', 0, 60)
  const tank = unit(3, 'tank', 'enemy', 40, 60)
  field.units = [ally, enemy, tank]
  field.enemies = []
  field.time = 10
  const shots: ProjectileEvent[] = []
  const stop = fireBus.on((event) => shots.push(event))
  // Il soldato nemico guarda già l'alleato a 60: è a tiro e spara, alla parte nemica.
  enemy.heading = Math.PI
  stepUnits(0.05)
  stop()
  const fromEnemy = shots.find((shot) => shot.owner === 'enemy' && Math.abs(shot.origin[2] - 60) < 1)
  assert.ok(fromEnemy, 'il soldato nemico apre il fuoco')
  assert.ok(fromEnemy.velocity[2] < 0, 'verso l alleato')
  // Un colpo dell'alleato che passa sul nemico lo prende; uno nemico non ferisce i suoi.
  assert.equal(unitStruck(new THREE.Vector3(-5, 0.3, 60), new THREE.Vector3(5, 0.3, 60), false)?.self, enemy)
  assert.equal(unitStruck(new THREE.Vector3(-5, 0.3, 60), new THREE.Vector3(5, 0.3, 60), true), null)
  assert.equal(unitStruck(new THREE.Vector3(-5, 0.3, 0), new THREE.Vector3(5, 0.3, 0), true)?.self, ally)
  // Un soldato cade con il danno di un colpo pesante; un carro regge più colpi di mech.
  hurtUnit(enemy, UNIT_SPEC.soldier.lethal)
  assert.equal(enemy.alive, false)
  hurtUnit(tank, 140)
  assert.ok(tank.alive && tank.hp < 1, `carro ${tank.hp}`)
  // Uno scoppio vicino investe, lontano no.
  blastUnits(new THREE.Vector3(0, 0, 4), 150, 4)
  assert.ok(ally.alive && ally.hp < 1, 'a una dozzina di metri ferisce')
  blastUnits(new THREE.Vector3(0, 0, 1), 150, 4)
  assert.equal(ally.alive, false, 'a tre metri uccide')
  const hp = tank.hp
  blastUnits(new THREE.Vector3(0, 0, 1), 150, 4)
  assert.equal(tank.hp, hp)
  field.units = []
  field.time = 0
})

test('abbordaggio: il pilota nemico scende, cade, e il mech diventa del pilota', () => {
  field.time = 0
  field.units = []
  field.centre.set(0, 0, 0)
  setHomeLoadout(DEFAULT_LOADOUTS[1])
  resetHijack()
  const loadout = { ...DEFAULT_LOADOUTS[2], callsign: 'OSTILE ALFA' }
  const enemy = { id: 7, loadout, position: at(500, 0, 500), heading: 0, hp: 600, maxHp: 1000, lost: {}, zones: { core: 1, tank: 1, legs: 0.5, arms: 1, structure: 1 }, alive: true, spottedAt: -100, jolt: 0, route: [], aimPoint: at(0, 0, 0), nextShot: {}, state: 'patrol', shield: 0 } as unknown as EnemyState
  field.enemies = [enemy]
  field.enemyRigs.set(7, computeMechRig(loadout))
  field.playerRig = computeMechRig(DEFAULT_LOADOUTS[1])
  field.player.position.set(-300, 0, -300)
  field.player.hp = field.player.maxHp = 900
  field.foot = createFoot()
  field.foot.active = true
  field.foot.position.set(503, 0, 500)
  // Ai piedi del mech nemico il tasto di bordo comincia il duello: il mech si ferma, il pilota salta giù.
  assert.equal(boardingHint()?.kind, 'enemy')
  boardOrHijack(true)
  assert.ok(hijack.rival && hijack.rival.stage === 'jumping')
  assert.ok(isHeld(enemy), 'il mech conteso è fermo')
  for (let k = 0; k < 20; k += 1) {
    field.time += 0.1
    stepHijack(0.1)
  }
  assert.equal(hijack.rival?.stage, 'fighting', 'atterrato, combatte')
  // Il rivale si abbatte: lascia il bottino e il mech senza pilota.
  while (hijack.rival && hijack.rival.stage !== 'down') hurtRival(30)
  assert.equal(hijack.freed, enemy)
  assert.ok(field.foot.loot.length > 0, 'lascia quello che aveva')
  // Si sale: l'arrampicata dura qualche secondo, poi il mech è del pilota, con i suoi danni.
  field.foot.position.set(503, 0, 500)
  assert.equal(boardingHint()?.kind, 'freed')
  boardOrHijack(true)
  assert.ok(hijack.climb, 'si arrampica')
  for (let k = 0; k < 40 && hijack.climb; k += 1) {
    field.time += 0.1
    stepHijack(0.1)
  }
  assert.equal(field.foot.active, false, 'è in cabina')
  assert.ok(enemy.captured && !enemy.alive, 'fuori dalle file nemiche')
  const ride = useRideStore.getState().ride
  assert.ok(ride && ride.loadout.chassisId === loadout.chassisId && !ride.home)
  assert.ok(Math.abs(playerIntegrity() - 0.6) < 0.01, `integrità ${playerIntegrity()}`)
  assert.equal(field.player.zones.legs, 0.5)
  // Il mech di partenza resta parcheggiato e il rapporto parla di lui.
  assert.equal(hijack.parked.length, 1)
  assert.ok(hijack.parked[0].home)
  assert.equal(homeSnapshot()?.maxHp, 900)
  resetHijack()
  field.enemies = []
  field.enemyRigs.clear()
  field.foot = createFoot()
  field.time = 0
})
