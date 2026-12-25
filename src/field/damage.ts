import { blastBus } from '@/lib/events'
import { claim } from '@/net/claims'
import { leading, ownSeat, pilotName } from '@/net/role'
import { addFire } from './effects'
import { blastReaches } from './sight'
import * as THREE from 'three'
import type { MechRig } from '@/sim/rig'
import type { MountId } from '@/types/mecha'
import { EJECT_THRESHOLD, ZONE_LABEL, field, pushMessage, useFieldStore, type EnemyState, type WeaponState, type Zone } from './fieldState'

/* ============================================================================
 * Danni per zona
 * Un colpo che arriva su un mecha viene localizzato nel sistema del suo
 * scafo: sotto il ventre sono le gambe, sui portelli del vano motore il nucleo, la
 * parte bassa posteriore è il serbatoio, vicino a un pilone è l'arma che ci
 * sta sopra, il resto è struttura. Ogni zona ha la sua quota d'integrità e il
 * suo effetto sul combattimento.
 * ========================================================================== */

/** Moltiplicatore del danno strutturale per zona colpita. */
const ZONE_DAMAGE: Record<Zone, number> = { core: 1.35, tank: 1.1, legs: 0.8, arms: 0.7, structure: 1 }
/** Aggettivi concordati con il nome della zona: danneggiata/o, distrutta/o. */
const ZONE_STATE: Record<Zone, [string, string]> = {
  core: ['danneggiato', 'distrutto'],
  tank: ['danneggiato', 'squarciato'],
  legs: ['danneggiate', 'distrutte'],
  arms: ['danneggiate', 'distrutte'],
  structure: ['danneggiata', 'distrutta']
}

/** Quota dell'integrità totale che ogni zona può assorbire prima di essere distrutta. */
export const ZONE_SHARE: Record<Zone, number> = { core: 0.14, tank: 0.12, legs: 0.28, arms: 0.16, structure: 0.6 }
/** Perdita del serbatoio perforato a zona distrutta, frazione d'integrità al secondo. */
export const MAX_LEAK = 0.0045

export interface HitLocation {
  zone: Zone
  mount: MountId | null
}

const DORSAL: MountId[] = ['leftShoulder', 'rightShoulder']

/** Zona di un punto espresso nel sistema dello scafo, in metri. */
export function locateHullHit(local: THREE.Vector3, rig: MechRig): HitLocation {
  const { hull } = rig
  if (local.y < hull.bottomY - 0.15) return { zone: 'legs', mount: null }
  for (const mount of DORSAL) {
    const at = rig.mounts[mount]
    if (!at.available) continue
    const [x, y, z] = at.position
    if (Math.hypot(local.x - x, local.y - y, local.z - z) < 1.1 * rig.scale) return { zone: 'structure', mount }
  }
  // Il reattore sta dentro: lo si raggiunge solo dai portelli posteriori.
  const [rx, ry] = rig.reactor
  if (local.z < -hull.depth * 0.35 && Math.hypot(local.x - rx, local.y - ry) < 0.62 * rig.scale) return { zone: 'core', mount: null }
  if (local.z < -hull.depth * 0.15 && local.y < hull.centerY) return { zone: 'tank', mount: null }
  return { zone: 'structure', mount: null }
}

/** Effetti dei danni sul mecha del pilota, letti da marcia e fuoco. */
export function playerEffects(): { speed: number; power: number; spread: number } {
  const z = field.player.zones
  return {
    speed: (0.35 + 0.65 * z.legs) * (0.5 + 0.5 * z.core),
    power: 0.4 + 0.6 * z.core,
    spread: 2 - z.arms
  }
}

function zoneDrop(zones: Record<Zone, number>, zone: Zone, damage: number, maxHp: number): number {
  const before = zones[zone]
  zones[zone] = Math.max(0, before - damage / (maxHp * ZONE_SHARE[zone]))
  return before
}

/** Un colpo preso dall'arma stessa: perde salute e, a zero, si avvisa il pilota. */
function damageWeapon(state: WeaponState, damage: number): void {
  if (state.health <= 0) return
  field.player.hitAt[state.mount] = field.time
  field.player.lastHit = { at: field.time, label: state.weapon.name }
  state.health = Math.max(0, state.health - damage / Math.max(200, state.weapon.armor * 2))
  if (state.health <= 0) pushMessage(`${state.weapon.name} distrutta`, 'critical')
}

/** Metà dell'arco coperto da uno scudo davanti allo scafo, radianti. */
const SHIELD_ARC = 1.15

/**
 * Lo scudo prende il colpo se arriva dal davanti: assorbe quanto può dei suoi punti
 * (moltiplicati per il bonus dell'arma contro gli scudi) e lascia passare il resto.
 * @returns il danno che arriva allo scafo.
 */
function throughShield(shield: { points: number }, position: THREE.Vector3, heading: number, from: readonly [number, number, number] | undefined, damage: number, bonus = 1): number {
  if (!from || shield.points <= 0) return damage
  const bearing = Math.atan2(from[0] - position.x, from[2] - position.z)
  if (Math.abs(Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading))) > SHIELD_ARC) return damage
  const hit = damage * bonus
  const absorbed = Math.min(shield.points, hit)
  shield.points -= absorbed
  return (hit - absorbed) / bonus
}

/** Danneggia il mecha del pilota. */
export function damagePlayer(location: HitLocation, damage: number, from?: readonly [number, number, number], shieldBonus?: number): void {
  const player = field.player
  if (player.hp <= 0) return
  if (from) player.incoming = [{ at: field.time, x: from[0], z: from[2] }, ...player.incoming].slice(0, 4)
  const guard = player.weapons.find((state) => state.shield > 0 && !state.ejected)
  if (guard) {
    const cover = { points: guard.shield }
    damage = throughShield(cover, player.position, player.heading, from, damage, shieldBonus)
    guard.shield = cover.points
    guard.health = guard.shield / Math.max(1, guard.shieldMax)
    player.hitAt[guard.mount] = field.time
    if (guard.shield <= 0) pushMessage(`${guard.weapon.name} distrutto`, 'critical')
    if (damage <= 0) return
  }
  const effective = damage * ZONE_DAMAGE[location.zone]
  field.stats.damageTaken += Math.min(player.hp, effective)
  player.hp = Math.max(0, player.hp - effective)
  const before = zoneDrop(player.zones, location.zone, effective, player.maxHp)
  const after = player.zones[location.zone]
  player.hitAt[location.zone] = field.time
  player.lastHit = { at: field.time, label: ZONE_LABEL[location.zone] }
  if (location.zone === 'tank') player.leak = (1 - after) * MAX_LEAK
  if (before > 0.5 && after <= 0.5) pushMessage(`${ZONE_LABEL[location.zone]} ${ZONE_STATE[location.zone][0]}`, 'warning')
  if (before > 0 && after <= 0) pushMessage(`${ZONE_LABEL[location.zone]} ${ZONE_STATE[location.zone][1]}`, 'critical')
  if (location.zone === 'tank' && before === 1) pushMessage('Serbatoio perforato: perdita in corso', 'critical')

  if (location.mount) {
    const state = player.weapons.find((entry) => entry.mount === location.mount)
    if (state) damageWeapon(state, damage)
  }
  if (location.zone === 'arms') {
    // Un colpo al braccio può prendere l'arma che regge.
    for (const state of player.weapons) {
      if ((state.mount === 'leftHand' || state.mount === 'rightHand') && Math.random() < 0.5) {
        damageWeapon(state, damage)
      }
    }
  }
}

/** Il centro e la cima dello scafo: basta che uno scoppio veda uno dei due. */
function hullPoints(position: THREE.Vector3, rig: MechRig | null | undefined): THREE.Vector3[] {
  const centre = rig ? rig.hull.centerY : 3
  const top = rig ? rig.hull.bottomY + rig.hull.height : 4
  return [position.clone().setY(position.y + centre), position.clone().setY(position.y + top)]
}

/** A chi va il danno di un colpo: quelli dei reparti e dei caccia alleati a nessuno (posto 0), gli altri al pilota di qui. */
export function creditOf(projectile: { ally?: boolean }): number | undefined {
  return projectile.ally ? 0 : undefined
}

/** Onda d'urto di un razzo d'aereo sul pilota: piena al centro, un terzo al bordo. */
export function splashPlayer(point: THREE.Vector3, damage: number, radius: number, from?: readonly [number, number, number]): void {
  const player = field.player
  const rig = field.playerRig
  const gap = Math.max(0, Math.hypot(point.x - player.position.x, point.z - player.position.z) - (rig?.hull.width ?? 2) / 2)
  if (gap >= radius || !blastReaches(point, ...hullPoints(player.position, rig))) return
  const low = point.y < player.position.y + (rig?.hull.bottomY ?? 1)
  damagePlayer({ zone: low ? 'legs' : 'structure', mount: null }, damage * (1 - (gap / radius) * 0.7), from)
}

/** Integrità del pilota, 0-1. */
export function playerIntegrity(): number {
  return field.player.maxHp > 0 ? field.player.hp / field.player.maxHp : 0
}

/** Danneggia un nemico. Restituisce true se è appena uscito di combattimento. */
function damageEnemy(enemy: EnemyState, location: HitLocation, damage: number, mine: boolean): boolean {
  if (!enemy.alive) return false
  const effective = damage * ZONE_DAMAGE[location.zone]
  if (mine) field.stats.damageDealt += Math.min(enemy.hp, effective)
  enemy.hp = Math.max(0, enemy.hp - effective)
  zoneDrop(enemy.zones, location.zone, effective, enemy.maxHp)
  enemy.spottedAt = field.time
  // Un colpo pesante lo fa vacillare: il cannone d'assedio si vede, la mitragliatrice appena.
  enemy.jolt = Math.min(0.16, enemy.jolt + (effective / enemy.maxHp) * 0.9)
  return enemy.hp / enemy.maxHp <= EJECT_THRESHOLD
}

/** Un ostile esce di combattimento, per mano del pilota di quel posto. */
export function downEnemy(enemy: EnemyState, seat: number): void {
  enemy.alive = false
  enemy.by = seat
  field.tally[seat] = (field.tally[seat] ?? 0) + 1
  // Il relitto esplode e brucia a lungo.
  const wreck = enemy.position.clone()
  wreck.y += 1.5
  blastBus.emit({ position: wreck.toArray() as [number, number, number], power: 1.1, rubble: false, sound: 'explosion' })
  addFire(wreck, 60, 1.1)
  const mine = seat === ownSeat()
  if (mine) {
    field.player.strike = { at: field.time, kill: true }
    field.player.marked = { id: enemy.id, at: field.time }
  }
  const left = field.enemies.filter((entry) => entry.alive).length
  if (left === 0) pushMessage('Tutti i nemici fuori combattimento')
  else pushMessage(mine || seat === 0 ? `Nemico fuori combattimento, ne restano ${left}` : `${pilotName(seat)} ha messo fuori combattimento un ostile, ne restano ${left}`)
}

/** Colpo del pilota su un ostile, con l'avviso quando lo mette fuori combattimento. Lo scudo prende i colpi dal davanti. */
export function strikeEnemy(enemy: EnemyState, location: HitLocation, damage: number, from?: readonly [number, number, number], shieldBonus?: number, seat = ownSeat()): void {
  if (!enemy.alive) return
  const mine = seat === ownSeat()
  if (mine) {
    field.player.strike = { at: field.time, kill: false }
    field.player.marked = { id: enemy.id, at: field.time }
  }
  const cover = { points: enemy.shield }
  const through = enemy.shield > 0 ? throughShield(cover, enemy.position, enemy.heading, from, damage, shieldBonus) : damage
  if (!leading()) {
    // Il danno lo applica chi conduce la battaglia; qui si conta e si vede subito il colpo.
    const { centre } = field
    claim({ k: 'enemy', id: enemy.id, wave: useFieldStore.getState().wave, zone: location.zone, mount: location.mount, damage, from: from ? [from[0] - centre.x, from[1], from[2] - centre.z] : null, shieldBonus })
    field.stats.damageDealt += Math.min(enemy.hp, through * ZONE_DAMAGE[location.zone])
    enemy.spottedAt = field.time
    return
  }
  enemy.shield = cover.points
  if (through > 0 && damageEnemy(enemy, location, through, mine)) downEnemy(enemy, seat)
}

/** Metri fra un punto del mondo e lo scafo o le gambe di un ostile; zero se lo tocca. */
export function enemyGap(enemy: EnemyState, point: THREE.Vector3): number {
  const rig = field.enemyRigs.get(enemy.id)
  if (!rig) return Infinity
  const flat = Math.max(0, Math.hypot(point.x - enemy.position.x, point.z - enemy.position.z) - rig.hull.width / 2)
  const above = Math.max(0, point.y - (rig.hull.bottomY + rig.hull.height))
  return Math.hypot(flat, above)
}

/**
 * Onda d'urto di un colpo del pilota sugli ostili vicini, `direct` escluso: decresce come
 * sugli edifici. Quelle degli ostili non toccano il pilota: il loro fuoco è tarato così.
 */
export function splashEnemies(point: THREE.Vector3, damage: number, radius: number, direct?: number, seat?: number): void {
  for (const enemy of field.enemies) {
    if (!enemy.alive || enemy.id === direct) continue
    const gap = enemyGap(enemy, point)
    const bottom = field.enemyRigs.get(enemy.id)?.hull.bottomY ?? 0
    if (gap < radius && blastReaches(point, ...hullPoints(enemy.position, field.enemyRigs.get(enemy.id)))) strikeEnemy(enemy, { zone: point.y < bottom ? 'legs' : 'structure', mount: null }, damage * (1 - (gap / radius) * 0.7), undefined, undefined, seat)
  }
}
