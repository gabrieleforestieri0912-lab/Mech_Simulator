import assert from 'node:assert/strict'
import * as THREE from 'three'
import { stepTorso } from '@/components/3d/parts/motion'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { damagePlayer, strikeEnemy } from '@/field/damage'
import { ammoCapacity, chambered, currentRate, field, loadoutWeapons, spendRounds, useFieldStore, type EnemyState } from '@/field/fieldState'
import { fitsMount, getWeapon, normalizeLoadout } from '@/data/partsCatalog'
import type { MountId } from '@/types/mecha'
import { launchSmoke, smokeBlocks, type SmokeCloud } from '@/field/smoke'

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
  const enemy = { id: 4, loadout: DEFAULT_LOADOUTS[1], position: at(0, 0, 30), hp: 1000, maxHp: 1000, zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }, alive: true, spottedAt: -100, jolt: 0 } as EnemyState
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
