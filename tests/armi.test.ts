import './localStorage'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { enemyFrom } from '@/components/3d/field/enemyRoster'
import { damagePlayer, locateHullHit, strikeEnemy } from '@/field/damage'
import { field, loadoutWeapons, resetRuntime, useFieldStore } from '@/field/fieldState'
import { disarmed, enemyArms, weaponAt, weaponBox, weaponFate } from '@/field/weaponLoss'
import { chosenWeapons, flightTime } from '@/field/visor'
import { computeMechRig } from '@/sim/rig'
import { ALL_MOUNTS, getWeapon } from '@/data/partsCatalog'
import type { WeaponPart } from '@/types/mecha'

/* Armi colpite, perse e scelte: le regole di `field/weaponLoss.ts` e quelle del mirino. */

const prova = (nome: string, corpo: () => void) => {
  corpo()
  console.log(`ok  ${nome}`)
}
const conCaso = (valore: number, corpo: () => void) => {
  const vero = Math.random
  Math.random = () => valore
  try { corpo() } finally { Math.random = vero }
}

resetRuntime()
useFieldStore.setState({ phase: 'combat', mode: 'skirmish' })
const loadout = DEFAULT_LOADOUTS[1]
const rig = computeMechRig(loadout)
const armi = Object.fromEntries(ALL_MOUNTS.map((mount) => [mount, getWeapon(loadout.weapons[mount]) ?? null]))
const montate = ALL_MOUNTS.filter((mount) => armi[mount] && rig.mounts[mount].available)

prova('un colpo sull’arma prende quell’arma, uno sullo scafo no', () => {
  assert.ok(montate.length >= 2)
  for (const mount of montate) {
    const { center } = weaponBox(mount, armi[mount] as WeaponPart, rig)
    assert.equal(weaponAt(new THREE.Vector3(...center), rig, armi), mount)
    assert.equal(locateHullHit(new THREE.Vector3(...center), rig, armi).mount, mount)
    assert.equal(locateHullHit(new THREE.Vector3(...center), rig, { ...armi, [mount]: null }).mount, null, 'staccata non si colpisce più')
  }
  assert.equal(locateHullHit(new THREE.Vector3(0, rig.hull.centerY, 0), rig, armi).mount, null)
  // Un colpo dal davanti si ferma sulla scatola dello scafo: conta l'arma che ha dietro di sé, a quell'altezza.
  const spalla = weaponBox('leftShoulder', armi.leftShoulder as WeaponPart, rig).center
  const muso = rig.hull.depth / 2 + rig.hull.prowLength
  const indietro = new THREE.Vector3(0, 0, -1)
  assert.equal(locateHullHit(new THREE.Vector3(spalla[0], spalla[1], muso), rig, armi, indietro).mount, 'leftShoulder')
  assert.equal(locateHullHit(new THREE.Vector3(spalla[0], rig.hull.bottomY + 0.3, muso), rig, armi, indietro).mount, null)
})

prova('un’arma colpita molto probabilmente salta o si rompe', () => {
  const raffica = getWeapon('wpn-raffica-l12') as WeaponPart
  const guasti = (danno: number, colpi: number) => {
    let persi = 0
    for (let k = 0; k < 4000; k += 1) if (Array.from({ length: colpi }, () => weaponFate(raffica, danno)).some(Boolean)) persi += 1
    return persi / 4000
  }
  assert.ok(guasti(620, 1) > 0.88, 'un cannone la prende quasi sempre')
  assert.ok(guasti(42, 4) > 0.55, 'una raffica di quattro colpi più spesso che no')
  assert.ok(guasti(42, 1) < 0.35, 'un colpo leggero da solo di solito no')
  assert.equal(weaponFate(getWeapon('wpn-egida') as WeaponPart, 5000, 0), null, 'lo scudo non salta')
})

prova('l’arma strappata al pilota porta via peso e munizioni, e la scelta torna a tutte', () => {
  field.playerRig = rig
  field.player.maxHp = field.player.hp = 1e6
  field.player.weapons = loadoutWeapons(loadout, 1)
  field.player.massKg = 30000
  const [prima, seconda] = field.player.weapons
  field.selection = prima.mount
  assert.deepEqual(chosenWeapons(), [prima], 'spara solo quella scelta')
  assert.ok(flightTime(100) > 0)
  conCaso(0, () => damagePlayer({ zone: 'arms', mount: prima.mount }, 300))
  assert.ok(prima.ejected && prima.ammo === 0 && prima.health === 0)
  assert.equal(field.player.massKg, 30000 - prima.weapon.weight)
  assert.equal(field.selection, 'all')
  assert.ok(!chosenWeapons().includes(prima))
  // Sul limite della probabilità si rompe senza staccarsi.
  const soglia = Math.min(0.92, 100 / seconda.weapon.armor)
  if (seconda.weapon.weaponClass !== 'shield') {
    conCaso(soglia * 0.8, () => damagePlayer({ zone: 'arms', mount: seconda.mount }, 100))
    assert.ok(!seconda.ejected && seconda.health === 0)
  }
})

prova('un ostile perde le armi colpite e, senza più nulla, è disarmato', () => {
  const ostile = enemyFrom(0, 1)
  field.enemies = [ostile]
  ostile.hp = ostile.maxHp = 1e7
  ostile.shield = 0
  assert.ok(!disarmed(ostile))
  for (const mount of montate) conCaso(0, () => strikeEnemy(ostile, { zone: 'arms', mount }, 400))
  assert.equal(Object.values(ostile.lost).every((fate) => fate === 'off'), true)
  assert.ok(disarmed(ostile))
  assert.ok(Object.values(enemyArms(ostile)).every((weapon) => weapon.weaponClass === 'shield'))
})
