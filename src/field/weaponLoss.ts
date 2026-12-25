import * as THREE from 'three'
import { ALL_MOUNTS, getWeapon } from '@/data/partsCatalog'
import { ejectBus, sparkBus } from '@/lib/events'
import { weaponSlotName } from '@/lib/names'
import type { MechRig } from '@/sim/rig'
import type { MountId, Vec3, WeaponPart } from '@/types/mecha'
import { ammoMassOf, field, pushMessage, type EnemyState, type WeaponState } from './fieldState'

/* ============================================================================
 * Armi colpite
 * Un'arma è un bersaglio a sé: chi la prende in pieno molto probabilmente la
 * stacca dall'attacco o la mette fuori uso. Vale per il pilota e per gli
 * ostili, che senza armi si ritirano. Il pezzo che cade lo disegna
 * `components/3d/field/FallenWeapons.tsx`.
 * ========================================================================== */

/** Persa: staccata e caduta a terra. Rotta: è ancora al suo posto ma non spara più. */
export type WeaponFate = 'off' | 'broken'

/** Numero di baia finto da cui partono quelle degli ostili: vedi `net/mates.ts`. */
const ENEMY_SLOT = 100

/** Mezza larghezza della sagoma di un'arma, e quanto arretra rispetto al perno, alla scala di progetto. */
const GIRTH = 0.34
const BREECH = 0.25

/** Ingombro di un'arma montata, nel sistema dello scafo: lo stesso per i collider degli ostili e per localizzare i colpi. */
export function weaponBox(mount: MountId, weapon: WeaponPart, rig: MechRig): { center: Vec3; half: Vec3 } {
  const [x, y, z] = rig.mounts[mount].position
  const s = rig.scale
  const length = (0.6 + weapon.barrelLength) * s
  return { center: [x, y, z + length / 2 - BREECH * s], half: [GIRTH * s, GIRTH * s, length / 2] }
}

const box = new THREE.Box3()
const line = new THREE.Ray()
const entry = new THREE.Vector3()

/**
 * L'arma colpita in un punto dello scafo, o nessuna. L'ingombro dello scafo è una scatola che contiene in parte
 * anche le armi sulle spalle: con la direzione del colpo si guarda se, proseguendo, ne trova una.
 */
export function weaponAt(local: THREE.Vector3, rig: MechRig, weapons: Partial<Record<MountId, WeaponPart | null>>, towards?: THREE.Vector3): MountId | null {
  let found: MountId | null = null
  let nearest = rig.hull.depth + rig.hull.prowLength
  for (const mount of ALL_MOUNTS) {
    const weapon = weapons[mount]
    if (!weapon || !rig.mounts[mount].available) continue
    const { center, half } = weaponBox(mount, weapon, rig)
    box.min.set(center[0] - half[0], center[1] - half[1], center[2] - half[2])
    box.max.set(center[0] + half[0], center[1] + half[1], center[2] + half[2])
    box.expandByScalar(0.08 * rig.scale)
    if (box.containsPoint(local)) return mount
    if (!towards || !line.set(local, towards).intersectBox(box, entry)) continue
    const distance = entry.distanceTo(local)
    if (distance < nearest) {
      nearest = distance
      found = mount
    }
  }
  return found
}

/** Le armi che un ostile ha ancora attaccate, rotte comprese. */
export function enemyArms(enemy: EnemyState): Partial<Record<MountId, WeaponPart>> {
  return Object.fromEntries(ALL_MOUNTS.flatMap((mount) => {
    const weapon = getWeapon(enemy.loadout.weapons[mount])
    return weapon && enemy.lost[mount] !== 'off' ? [[mount, weapon]] : []
  }))
}

/**
 * Che fine fa un'arma presa in pieno. Una raffica leggera la mette fuori uso in tre o quattro colpi,
 * un cannone quasi sempre al primo: conta il danno rispetto alla sua corazza.
 */
export function weaponFate(weapon: WeaponPart, damage: number, roll = Math.random()): WeaponFate | null {
  // Lo scudo è fatto per prenderle: cede solo quando finisce i suoi punti.
  if (weapon.weaponClass === 'shield') return null
  const breaks = Math.min(0.92, damage / Math.max(1, weapon.armor))
  return roll >= breaks ? null : roll < breaks * 0.6 ? 'off' : 'broken'
}

const UP = new THREE.Vector3(0, 1, 0)

/** Annuncia che un'arma si è staccata: suono, scintille e il pezzo che cade. */
function throwOff(bay: number, mount: MountId, weapon: WeaponPart, rig: MechRig | null | undefined, position: THREE.Vector3, heading: number): void {
  const at = new THREE.Vector3(...(rig?.mounts[mount].position ?? [0, 3, 0])).applyAxisAngle(UP, heading).add(position)
  ejectBus.emit({ position: at.toArray() as Vec3, weapon, scale: rig?.scale ?? 1, heading, slot: weaponSlotName(bay, mount) })
}

function sparks(mount: MountId, rig: MechRig | null | undefined, position: THREE.Vector3, heading: number): void {
  const at = new THREE.Vector3(...(rig?.mounts[mount].position ?? [0, 3, 0])).applyAxisAngle(UP, heading).add(position)
  sparkBus.emit({ position: at.toArray() as Vec3, color: '#ffd27a', size: 0.7 })
}

/** Un'arma del pilota si stacca, sganciata da lui o strappata da un colpo: con lei se ne va il suo peso. */
export function dropPlayerWeapon(state: WeaponState, bay: number): void {
  if (state.ejected) return
  state.ejected = true
  state.health = 0
  state.ammo = 0
  field.player.ammoMass = ammoMassOf(field.player.weapons)
  field.player.massKg = Math.max(0, field.player.massKg - state.weapon.weight)
  if (field.selection === state.mount) field.selection = 'all'
  throwOff(bay, state.mount, state.weapon, field.playerRig, field.player.position, field.player.heading)
}

/** Un colpo preso da un'arma del pilota: perde salute, e può saltare o rompersi subito. */
export function strikePlayerWeapon(state: WeaponState, damage: number, bay: number): void {
  if (state.health <= 0) return
  const { player } = field
  player.hitAt[state.mount] = field.time
  player.lastHit = { at: field.time, label: state.weapon.name }
  state.health = Math.max(0, state.health - damage / Math.max(200, state.weapon.armor * 2))
  const fate = weaponFate(state.weapon, damage)
  if (fate === 'off') {
    dropPlayerWeapon(state, bay)
    pushMessage(`${state.weapon.name} strappata via da un colpo`, 'critical')
  } else if (fate === 'broken' || state.health <= 0) {
    state.health = 0
    if (field.selection === state.mount) field.selection = 'all'
    sparks(state.mount, field.playerRig, player.position, player.heading)
    pushMessage(`${state.weapon.name} fuori uso: non spara più`, 'critical')
  }
}

/** Un ostile perde un'arma, sul computer di chi conduce la battaglia e poi, copiata, su quello degli altri. */
export function loseEnemyWeapon(enemy: EnemyState, mount: MountId, fate: WeaponFate): void {
  const weapon = getWeapon(enemy.loadout.weapons[mount])
  if (!weapon || enemy.lost[mount]) return
  enemy.lost[mount] = fate
  const rig = field.enemyRigs.get(enemy.id)
  if (fate === 'off') throwOff(ENEMY_SLOT + enemy.id, mount, weapon, rig, enemy.position, enemy.heading)
  else sparks(mount, rig, enemy.position, enemy.heading)
  const { callsign } = enemy.loadout
  pushMessage(disarmed(enemy) ? `${callsign} è disarmato e si ritira` : fate === 'off' ? `${callsign} ha perso ${weapon.name}` : `${callsign}: ${weapon.name} fuori uso`)
}

/** Nessuna arma che spari ancora. */
export function disarmed(enemy: EnemyState): boolean {
  return ALL_MOUNTS.every((mount) => {
    const weapon = getWeapon(enemy.loadout.weapons[mount])
    return !weapon || weapon.weaponClass === 'shield' || enemy.lost[mount] !== undefined
  })
}

/** Un colpo che arriva sull'arma di un ostile. */
export function strikeEnemyWeapon(enemy: EnemyState, mount: MountId, damage: number): void {
  const weapon = getWeapon(enemy.loadout.weapons[mount])
  const fate = weapon && !enemy.lost[mount] ? weaponFate(weapon, damage) : null
  if (fate) loseEnemyWeapon(enemy, mount, fate)
}
