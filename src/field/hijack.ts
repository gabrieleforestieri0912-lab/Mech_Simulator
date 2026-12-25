import * as THREE from 'three'
import { create } from 'zustand'
import { sound } from '@/audio/engine'
import { resolveLoadout } from '@/data/partsCatalog'
import { fireBus } from '@/lib/events'
import { computeBuildStats } from '@/lib/stats'
import { cockpitFrame, computeMechRig, type MechRig } from '@/sim/rig'
import { inSquad } from '@/net/role'
import type { Loadout } from '@/types/mecha'
import { playerIntegrity } from './damage'
import { EYE_HEIGHT } from './ejection'
import {
  BARE_SENSORS,
  EJECT_THRESHOLD,
  FUEL_CAPACITY,
  ammoMassOf,
  cargoMassOf,
  field,
  fieldLayout,
  loadoutWeapons,
  pushMessage,
  useFieldStore,
  type EnemyState,
  type FieldRuntime
} from './fieldState'
import { addMeleeSource, creditFoot, footCentre, hurtFoot, standDown } from './infantry'
import { VEHICLES, boardVehicle, fleet, leaveVehicle, nearestVehicle } from './fleet'
import { DIFFICULTIES } from './missions'
import { makeLoot, type InventorySlot } from './pilotKit'
import { blastReaches } from './sight'
import { hurtUnit } from './units'

/* ============================================================================
 * Abbordaggio: rubare un mech nemico
 * A piedi, sotto un mech ostile, il pilota può tentare l'abbordaggio. Il mech
 * si ferma e il suo pilota scende a difenderlo: pistola, coltello, e la paura
 * di restare a piedi. Chi vince il duello sale. Se il rivale cade, il mech è
 * libero: si sale in cabina e lo si guida come il proprio, con i suoi danni e
 * le sue armi; il mech lasciato resta parcheggiato dov'era e si può riprendere.
 * Se il pilota si allontana troppo, il rivale torna a bordo e il mech riparte.
 * Distanze in unità della scena (1 = 3,3 m).
 * ========================================================================== */

/** Da quanto vicino ai piedi di un mech si tenta l'abbordaggio o si sale, unità per unità di scala del mech. */
export const BOARD_REACH = 6
/** Secondi per arrampicarsi fino al portello: sul proprio mech, su uno parcheggiato, su uno appena conquistato. */
const CLIMB = { own: 1.6, parked: 1.8, captured: 2.6 }
/** Il rivale: salute, protezione, passo, distanze di combattimento, pistola e coltello. */
const RIVAL = {
  hp: 90,
  armor: 25,
  speed: 1.15,
  turn: 7,
  near: 2.2,
  far: 5.5,
  give: 22,
  giveSeconds: 8,
  pistol: { every: 0.6, magazine: 12, reload: 1.8, damage: 11, speed: 200, spread: 0.028 },
  knife: { reach: 0.55, every: 1.1, damage: 32 },
  jump: 1.4
}
const LETHAL_DAMAGE = 120

/** Il pilota nemico sceso a difendere il suo mech. */
export interface RivalState {
  enemy: EnemyState
  position: THREE.Vector3
  heading: number
  hp: number
  maxHp: number
  armor: number
  stage: 'jumping' | 'fighting' | 'returning' | 'down'
  /** Da dove salta (il portello) e dove atterra. */
  from: THREE.Vector3
  to: THREE.Vector3
  startedAt: number
  speed: number
  stride: { along: number; across: number }
  nextShot: number
  shotAt: number
  clip: number
  reloadUntil: number
  meleeAt: number
  strafe: number
  turnAt: number
  hitAt: number
  diedAt: number
  /** Da quando il pilota dell'utente è troppo lontano. */
  awayFrom: number
}

/** Ciò che serve per rimettere in moto un mech lasciato: tutto lo stato di bordo del pilota. */
export type Snapshot = Pick<
  FieldRuntime['player'],
  'hp' | 'maxHp' | 'zones' | 'leak' | 'weapons' | 'ammoMass' | 'massKg' | 'sensors' | 'fuel' | 'fuelCapacity' | 'battery' | 'plates' | 'bolts' | 'cargoMass' | 'smokeCharges'
>

/** Un mech fermo, senza pilota: quello lasciato per rubarne un altro. */
export interface ParkedMech {
  key: number
  loadout: Loadout
  rig: MechRig
  position: THREE.Vector3
  heading: number
  /** È il mech della baia, quello con cui si è partiti. */
  home: boolean
  snapshot: Snapshot
}

/** Il mech guidato adesso, se non è quello partito dalla piazzola. */
export interface Ride {
  key: number
  loadout: Loadout
  x: number
  z: number
  yaw: number
  home: boolean
}

/** Chi guida cosa: lo legge il mech simulato per rimontarsi con un altro equipaggiamento. */
export const useRideStore = create<{ ride: Ride | null; parked: number }>(() => ({ ride: null, parked: 0 }))

export interface HijackState {
  rival: RivalState | null
  /** Mech conteso: si è fermato e il suo pilota combatte. */
  contested: EnemyState | null
  /** Mech senza più pilota: si può salire. */
  freed: EnemyState | null
  climb: { kind: 'own' | 'parked' | 'captured'; at: number; until: number; from: THREE.Vector3; to: THREE.Vector3; parked?: ParkedMech; enemy?: EnemyState } | null
  parked: ParkedMech[]
  /** Si guida il mech della baia. */
  home: boolean
  captured: number
}

export const hijack: HijackState = { rival: null, contested: null, freed: null, climb: null, parked: [], home: true, captured: 0 }
fleet.parked = () => hijack.parked

let rideSequence = 0

/** A inizio missione: nessun duello, nessun mech parcheggiato, si guida quello della baia. */
export function resetHijack(): void {
  searched.clear()
  hijack.rival = null
  hijack.contested = null
  hijack.freed = null
  hijack.climb = null
  hijack.parked = []
  hijack.home = true
  hijack.captured = 0
  useRideStore.setState({ ride: null, parked: 0 })
}

/** Un mech ostile è fermo perché è conteso o già senza pilota. */
export function isHeld(enemy: EnemyState): boolean {
  return enemy === hijack.contested || enemy === hijack.freed || enemy === hijack.climb?.enemy
}

/* -------------------------------------------------------------------------- */
/* Tasto di abbordaggio                                                        */
/* -------------------------------------------------------------------------- */

function distanceTo(x: number, z: number): number {
  return Math.hypot(field.foot.position.x - x, field.foot.position.z - z)
}

function reachOf(rig: MechRig | null | undefined): number {
  return BOARD_REACH * Math.max(1, rig?.scale ?? 1)
}

const portal = new THREE.Vector3()

/** Il portello della cabina nel mondo: dove si sale e da dove salta fuori il rivale. */
function hatchOf(rig: MechRig | undefined | null, x: number, z: number, heading: number, out: THREE.Vector3): THREE.Vector3 {
  if (!rig) return out.set(x, 4, z)
  const frame = cockpitFrame(rig.hull)
  return out.set(frame.position[0], frame.position[1] + frame.rise * 0.6, frame.position[2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading).add(new THREE.Vector3(x, 0, z))
}

/** Cosa c'è da abbordare vicino al pilota a piedi, per la plancia. */
export function boardingHint(): { kind: 'own' | 'parked' | 'freed' | 'enemy' | 'vehicle'; label: string } | null {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0 || hijack.climb || fleet.ride || fleet.boarding) return null
  // Un mezzo si raggiunge da molto più vicino di un mech: se c'è, si intende lui.
  const vehicle = nearestVehicle()
  if (vehicle) return { kind: 'vehicle', label: `sali: ${VEHICLES[vehicle.kind].label.toLowerCase()}` }
  const player = field.player
  if (distanceTo(player.position.x, player.position.z) < reachOf(field.playerRig)) return { kind: 'own', label: 'risali sul tuo mech' }
  for (const parked of hijack.parked) if (distanceTo(parked.position.x, parked.position.z) < reachOf(parked.rig)) return { kind: 'parked', label: `sali su ${parked.loadout.callsign || 'il mech parcheggiato'}` }
  if (hijack.freed && distanceTo(hijack.freed.position.x, hijack.freed.position.z) < reachOf(field.enemyRigs.get(hijack.freed.id))) return { kind: 'freed', label: `sali su ${hijack.freed.loadout.callsign}: è senza pilota` }
  if (hijack.rival && hijack.rival.stage !== 'down') return null
  const enemy = nearestEnemy()
  return enemy ? { kind: 'enemy', label: `abborda ${enemy.loadout.callsign}` } : null
}

function nearestEnemy(): EnemyState | null {
  let best: EnemyState | null = null
  let distance = Infinity
  // In squadra i mech ostili non si rubano: li conduce il computer di chi ospita.
  for (const enemy of inSquad() ? [] : field.enemies) {
    if (!enemy.alive || enemy.captured || enemy.position.y > 0) continue
    const d = distanceTo(enemy.position.x, enemy.position.z)
    if (d < reachOf(field.enemyRigs.get(enemy.id)) && d < distance) {
      distance = d
      best = enemy
    }
  }
  return best
}

/**
 * Il tasto di bordo a piedi: si risale sul proprio mech, si sale su uno parcheggiato o
 * conquistato, o si tenta l'abbordaggio del mech ostile più vicino.
 * @param ownCanFight il mech guidato finora è ancora in grado di combattere.
 */
export function boardOrHijack(ownCanFight: boolean): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0 || hijack.climb || fleet.boarding) return
  if (fleet.ride) return leaveVehicle()
  const hint = boardingHint()
  if (!hint) {
    pushMessage(hijack.rival ? 'Prima il pilota nemico: ti sta sparando' : 'Nessun mech a portata: avvicinati ai suoi piedi', 'warning')
    return
  }
  if (hint.kind === 'vehicle') return boardVehicle(nearestVehicle()!)
  if (hint.kind === 'own') {
    if (!ownCanFight) return pushMessage('Il mech è fuori combattimento: non si può risalire', 'warning')
    return startClimb('own', field.player.position, field.player.heading, field.playerRig)
  }
  if (hint.kind === 'parked') {
    const parked = hijack.parked.find((entry) => distanceTo(entry.position.x, entry.position.z) < reachOf(entry.rig))!
    if (parked.snapshot.maxHp > 0 && parked.snapshot.hp / parked.snapshot.maxHp <= EJECT_THRESHOLD) return pushMessage('Quel mech è fuori combattimento', 'warning')
    return startClimb('parked', parked.position, parked.heading, parked.rig, { parked })
  }
  if (hint.kind === 'freed' && hijack.freed) {
    const enemy = hijack.freed
    return startClimb('captured', enemy.position, enemy.heading, field.enemyRigs.get(enemy.id), { enemy })
  }
  const enemy = nearestEnemy()
  if (enemy) startDuel(enemy)
}

function startClimb(kind: 'own' | 'parked' | 'captured', position: THREE.Vector3, heading: number, rig: MechRig | null | undefined, extra: { parked?: ParkedMech; enemy?: EnemyState } = {}): void {
  const foot = field.foot
  const seconds = CLIMB[kind]
  const to = hatchOf(rig, position.x, position.z, heading, new THREE.Vector3())
  hijack.climb = { kind, at: field.time, until: field.time + seconds, from: foot.position.clone(), to, ...extra }
  foot.action = { kind: 'climb', at: field.time, until: field.time + seconds }
  foot.trigger = false
  foot.aiming = false
  foot.reloadUntil = 0
  sound.climb([to.x, to.y, to.z])
  pushMessage(kind === 'captured' ? `Sali sul ${extra.enemy?.loadout.callsign ?? 'mech'}: apri il portello` : 'Sali a bordo')
}

/** Comincia il duello: il mech ostile si ferma e il suo pilota salta giù. */
function startDuel(enemy: EnemyState): void {
  const rig = field.enemyRigs.get(enemy.id)
  const from = hatchOf(rig, enemy.position.x, enemy.position.z, enemy.heading, new THREE.Vector3())
  // Atterra fra il suo mech e il pilota, un po' di lato.
  const foot = field.foot.position
  const angle = Math.atan2(foot.x - enemy.position.x, foot.z - enemy.position.z) + (Math.random() - 0.5)
  const radius = Math.min(reachOf(rig) * 0.5, Math.max(1.5, distanceTo(enemy.position.x, enemy.position.z) - 2.5))
  const to = new THREE.Vector3(enemy.position.x + Math.sin(angle) * radius, 0, enemy.position.z + Math.cos(angle) * radius)
  const { armor } = DIFFICULTIES[useFieldStore.getState().difficulty]
  const maxHp = RIVAL.hp * Math.max(0.7, armor)
  hijack.contested = enemy
  hijack.rival = {
    enemy,
    position: from.clone(),
    heading: angle + Math.PI,
    hp: maxHp,
    maxHp,
    armor: RIVAL.armor,
    stage: 'jumping',
    from,
    to,
    startedAt: field.time,
    speed: 0,
    stride: { along: 0, across: 0 },
    nextShot: field.time + RIVAL.jump + 0.6,
    shotAt: -100,
    clip: RIVAL.pistol.magazine,
    reloadUntil: 0,
    meleeAt: -100,
    strafe: Math.random() < 0.5 ? -1 : 1,
    turnAt: field.time + 2,
    hitAt: -100,
    diedAt: -1,
    awayFrom: -1
  }
  enemy.route.length = 0
  sound.climb([from.x, from.y, from.z])
  pushMessage(`Abbordaggio: il pilota di ${enemy.loadout.callsign} scende a difendere il mech`, 'warning')
}

/* -------------------------------------------------------------------------- */
/* Il rivale                                                                  */
/* -------------------------------------------------------------------------- */

const scratch = { toward: new THREE.Vector3(), muzzle: new THREE.Vector3(), aim: new THREE.Vector3(), centre: new THREE.Vector3() }

/** Centro del corpo del rivale, nel mondo. */
export function rivalCentre(rival: RivalState, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(rival.position).setY(rival.position.y + EYE_HEIGHT * 0.6)
}

/** Danno al rivale, in unità dei mech. Restituisce true se l'ha messo a terra. */
export function hurtRival(damage: number): boolean {
  const rival = hijack.rival
  if (!rival || rival.stage === 'down' || damage <= 0) return false
  let points = (damage / LETHAL_DAMAGE) * 100
  if (rival.armor > 0) {
    const absorbed = Math.min(rival.armor, points * 0.5)
    rival.armor -= absorbed
    points -= absorbed
  }
  rival.hp = Math.max(0, rival.hp - points)
  rival.hitAt = field.time
  sound.grunt([rival.position.x, rival.position.y + EYE_HEIGHT, rival.position.z])
  if (rival.hp > 0) return false
  rival.stage = 'down'
  rival.diedAt = field.time
  rival.speed = 0
  sound.bodyFall([rival.position.x, 0, rival.position.z])
  hijack.freed = rival.enemy
  hijack.contested = null
  // Quello che aveva addosso resta a terra.
  const ammo = { pistol: 24 + Math.round(Math.random() * 12), shells: Math.random() < 0.5 ? 14 : 0 }
  const items: InventorySlot[] = [{ item: 'medkit', count: 1 }]
  if (ammo.shells > 0) items.push({ item: 'shotgun', count: 1 })
  if (Math.random() < 0.5) items.push({ item: 'plate', count: 1 })
  field.foot.loot.push(makeLoot(rival.position.x, rival.position.z, `Pilota di ${rival.enemy.loadout.callsign}`, items, ammo))
  pushMessage(`Pilota nemico a terra: ${rival.enemy.loadout.callsign} è senza pilota. Avvicinati e sali a bordo`, 'info')
  return true
}

const segment = new THREE.Line3()
const closest = new THREE.Vector3()

/** Un colpo dell'utente che nel suo passo da `from` a `to` prende il rivale: punto d'impatto, o null. */
export function rivalStruck(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 | null {
  const rival = hijack.rival
  if (!rival || rival.stage === 'down') return null
  rivalCentre(rival, scratch.centre)
  segment.set(from, to).closestPointToPoint(scratch.centre, true, closest)
  const across = Math.hypot(closest.x - scratch.centre.x, closest.z - scratch.centre.z)
  return across < 0.17 && Math.abs(closest.y - scratch.centre.y) < EYE_HEIGHT * 0.6 ? closest.clone() : null
}

/** Uno scoppio vicino al rivale. */
export function blastRival(point: THREE.Vector3, damage: number, radius: number, mine = true): void {
  const rival = hijack.rival
  if (!rival || rival.stage === 'down' || radius <= 0) return
  const distance = point.distanceTo(rivalCentre(rival, scratch.centre))
  if (distance > radius + 0.2 || !blastReaches(point, scratch.centre)) return
  const dealt = damage * (1 - 0.6 * Math.min(1, distance / radius))
  const killed = hurtRival(dealt)
  if (mine) creditFoot(dealt, killed)
}

// Il coltello del pilota arriva anche al rivale.
addMeleeSource(() => {
  const rival = hijack.rival
  if (!rival || rival.stage === 'down' || rival.stage === 'jumping') return []
  return [{ position: rival.position, hit: (damage) => creditFoot(damage, hurtRival(damage)) }]
})

/** Un passo del rivale: salto, duello, ritorno a bordo. */
function stepRival(delta: number): void {
  const rival = hijack.rival
  if (!rival) return
  const foot = field.foot
  if (rival.stage === 'down') return
  if (!rival.enemy.alive) {
    // Il suo mech è stato distrutto mentre combatteva a terra: resta a piedi e combatte lo stesso.
    hijack.contested = null
  }
  if (rival.stage === 'jumping') {
    const t = Math.min(1, (field.time - rival.startedAt) / RIVAL.jump)
    rival.position.lerpVectors(rival.from, rival.to, t)
    rival.position.y = THREE.MathUtils.lerp(rival.from.y, 0, t * t) + Math.sin(t * Math.PI) * 0.6
    if (t >= 1) {
      rival.position.y = 0
      rival.stage = 'fighting'
      sound.footstepFoot([rival.position.x, 0, rival.position.z], true)
    }
    return
  }

  const target = footCentre(scratch.aim)
  const dx = target.x - rival.position.x
  const dz = target.z - rival.position.z
  const distance = Math.hypot(dx, dz)
  const bearing = Math.atan2(dx, dz)
  rival.speed = 0
  rival.stride.along = 0
  rival.stride.across = 0

  if (rival.stage === 'returning' || !foot.active || foot.hp <= 0) {
    // Torna al portello: chi lo minacciava se n'è andato.
    if (rival.stage !== 'returning') {
      rival.stage = 'returning'
      pushMessage(`Il pilota di ${rival.enemy.loadout.callsign} torna a bordo`, 'warning')
    }
    const home = rival.enemy.position
    const back = Math.hypot(home.x - rival.position.x, home.z - rival.position.z)
    if (back < 1.2 || !rival.enemy.alive) {
      hijack.rival = null
      hijack.contested = null
      return
    }
    walk(rival, Math.atan2(home.x - rival.position.x, home.z - rival.position.z), 1, 0, delta)
    return
  }

  // Il pilota dell'utente se ne va: dopo un po' il rivale lascia perdere.
  if (distance > RIVAL.give) {
    if (rival.awayFrom < 0) rival.awayFrom = field.time
    if (field.time - rival.awayFrom > RIVAL.giveSeconds) rival.stage = 'returning'
  } else rival.awayFrom = -1

  if (field.time > rival.turnAt) {
    rival.turnAt = field.time + 1.5 + Math.random() * 2
    rival.strafe = -rival.strafe
  }
  // Coltello da vicino, pistola a media distanza, sempre di lato per non stare fermo.
  const knifing = distance < RIVAL.near
  const close = distance < RIVAL.knife.reach + 0.1
  if (knifing && !close) walk(rival, bearing, 1, 0, delta)
  else if (distance > RIVAL.far) walk(rival, bearing, 1, rival.strafe * 0.4, delta)
  else if (!knifing) walk(rival, bearing, 0, rival.strafe, delta)
  else turnTo(rival, bearing, delta)

  if (close && field.time - rival.meleeAt > RIVAL.knife.every) {
    rival.meleeAt = field.time
    sound.swing([rival.position.x, EYE_HEIGHT, rival.position.z])
    hurtFoot(RIVAL.knife.damage * DIFFICULTIES[useFieldStore.getState().difficulty].damage)
    sound.punch([foot.position.x, EYE_HEIGHT * 0.7, foot.position.z], true)
    return
  }
  if (knifing) return
  // La pistola: dodici colpi, poi il caricatore.
  if (rival.reloadUntil > 0) {
    if (field.time < rival.reloadUntil) return
    rival.reloadUntil = 0
    rival.clip = RIVAL.pistol.magazine
  }
  const facing = Math.abs(Math.atan2(Math.sin(bearing - rival.heading), Math.cos(bearing - rival.heading)))
  if (field.time < rival.nextShot || facing > 0.35) return
  rival.nextShot = field.time + RIVAL.pistol.every * (0.8 + Math.random() * 0.5)
  rival.shotAt = field.time
  rival.clip -= 1
  if (rival.clip <= 0) {
    rival.reloadUntil = field.time + RIVAL.pistol.reload
    sound.reload([rival.position.x, EYE_HEIGHT, rival.position.z])
  }
  const muzzle = scratch.muzzle.set(rival.position.x + Math.sin(rival.heading) * 0.15, EYE_HEIGHT * 0.85, rival.position.z + Math.cos(rival.heading) * 0.15)
  const aim = scratch.toward.subVectors(target, muzzle).normalize()
  // Mira peggio un bersaglio che corre, e chi è stato appena colpito.
  const spread = RIVAL.pistol.spread * DIFFICULTIES[useFieldStore.getState().difficulty].aim * (foot.speed > 0 ? 1.6 : 1) * (field.time - rival.hitAt < 0.6 ? 2 : 1)
  aim.x += (Math.random() - 0.5) * 2 * spread
  aim.y += (Math.random() - 0.5) * 2 * spread
  aim.z += (Math.random() - 0.5) * 2 * spread
  aim.normalize()
  fireBus.emit({
    bayId: 1,
    origin: muzzle.toArray() as [number, number, number],
    velocity: aim.multiplyScalar(RIVAL.pistol.speed).toArray() as [number, number, number],
    gravityScale: 1,
    damage: RIVAL.pistol.damage * DIFFICULTIES[useFieldStore.getState().difficulty].damage,
    momentum: 8,
    color: '#fecaca',
    size: 0.1,
    kind: 'ballistic',
    owner: 'enemy',
    infantry: 'pistol',
    rival: true
  })
}

function turnTo(rival: RivalState, bearing: number, delta: number): void {
  const turn = Math.atan2(Math.sin(bearing - rival.heading), Math.cos(bearing - rival.heading))
  rival.heading += THREE.MathUtils.clamp(turn, -RIVAL.turn * delta, RIVAL.turn * delta)
}

/** Un passo verso `bearing` (avanti) e di lato, guardando sempre il bersaglio. */
function walk(rival: RivalState, bearing: number, along: number, across: number, delta: number): void {
  turnTo(rival, bearing, delta)
  const length = Math.hypot(along, across)
  if (length < 1e-3) return
  const sin = Math.sin(bearing)
  const cos = Math.cos(bearing)
  const step = RIVAL.speed * delta
  const dx = ((along * sin + across * cos) / length) * step
  const dz = ((along * cos - across * sin) / length) * step
  if (blocked(rival.position.x + dx * 4, rival.position.z + dz * 4)) {
    rival.strafe = -rival.strafe
    return
  }
  rival.position.x += dx
  rival.position.z += dz
  rival.speed = RIVAL.speed
  // La direzione del passo rispetto a dove guarda: serve alle gambe.
  const facing = rival.heading
  rival.stride.along = (dx * Math.sin(facing) + dz * Math.cos(facing)) / step
  rival.stride.across = (dx * Math.cos(facing) - dz * Math.sin(facing)) / step
}

/** Un edificio nel punto, allargato di poco. */
function blocked(x: number, z: number): boolean {
  const mx = x - field.centre.x
  const mz = z - field.centre.z
  for (const print of fieldLayout().footprints) {
    const dx = mx - print.x
    const dz = mz - print.z
    if (Math.abs(dx) > print.w + print.d || Math.abs(dz) > print.w + print.d) continue
    const cos = Math.cos(print.yaw)
    const sin = Math.sin(print.yaw)
    if (Math.abs(dx * cos - dz * sin) < print.w / 2 + 0.2 && Math.abs(dx * sin + dz * cos) < print.d / 2 + 0.2) return true
  }
  return false
}

/* -------------------------------------------------------------------------- */
/* Salire a bordo                                                             */
/* -------------------------------------------------------------------------- */

function snapshotPlayer(): Snapshot {
  const p = field.player
  return {
    hp: p.hp,
    maxHp: p.maxHp,
    zones: { ...p.zones },
    leak: p.leak,
    weapons: p.weapons.map((state) => ({ ...state })),
    ammoMass: p.ammoMass,
    massKg: p.massKg,
    sensors: { ...p.sensors },
    fuel: p.fuel,
    fuelCapacity: p.fuelCapacity,
    battery: p.battery,
    plates: p.plates,
    bolts: p.bolts,
    cargoMass: p.cargoMass,
    smokeCharges: p.smokeCharges
  }
}

function restore(snapshot: Snapshot): void {
  Object.assign(field.player, snapshot)
}

/** Lo stato di bordo di un mech appena conquistato: i suoi danni, metà carburante, le munizioni che ha ancora. */
function capturedState(enemy: EnemyState, rig: MechRig): Snapshot {
  const stats = computeBuildStats(enemy.loadout)
  const share = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1
  const weapons = loadoutWeapons(enemy.loadout, 0.6)
  // Le armi che gli avevano già staccato o rotto restano tali anche per chi se lo prende.
  let gone = 0
  for (const state of weapons) {
    const fate = enemy.lost[state.mount]
    if (!fate) continue
    state.health = 0
    state.ammo = 0
    state.ejected = fate === 'off'
    if (state.ejected) gone += state.weapon.weight
  }
  const electronics = resolveLoadout(enemy.loadout).electronics
  const fuelCapacity = FUEL_CAPACITY[rig.scale > 1 ? 'titan' : 'standard']
  const snapshot: Snapshot = {
    hp: Math.max(1, stats.totalArmor) * share,
    maxHp: Math.max(1, stats.totalArmor),
    zones: { ...enemy.zones },
    leak: 0,
    weapons,
    ammoMass: ammoMassOf(weapons),
    massKg: stats.totalWeight - gone,
    sensors: electronics ? { range: electronics.sensorRange, rangingError: electronics.rangingError, stabilization: electronics.stabilization, ecm: electronics.ecm } : { ...BARE_SENSORS },
    fuel: 0.55,
    fuelCapacity,
    battery: 0.8,
    plates: 0,
    bolts: 0,
    cargoMass: 0,
    smokeCharges: 1
  }
  snapshot.cargoMass = cargoMassOf({ ...field.player, ...snapshot })
  return snapshot
}

/** Il mech guidato fino a ora resta dov'è, fermo, con il suo stato di bordo. */
function parkCurrent(): void {
  const ride = useRideStore.getState().ride
  const loadout = ride?.loadout ?? homeLoadout
  if (!loadout || !field.playerRig) return
  rideSequence += 1
  hijack.parked.push({
    key: rideSequence,
    loadout,
    rig: field.playerRig,
    position: field.player.position.clone().setY(0),
    heading: field.player.heading,
    home: hijack.home,
    snapshot: snapshotPlayer()
  })
}

/** L'equipaggiamento del mech della baia: lo dà la regia a inizio missione. */
let homeLoadout: Loadout | null = null
export function setHomeLoadout(loadout: Loadout): void {
  homeLoadout = loadout
}

/** Monta il pilota sul mech indicato: il modello simulato si rimonta lì, con quell'equipaggiamento. */
function takeSeat(loadout: Loadout, position: THREE.Vector3, heading: number, snapshot: Snapshot, home: boolean): void {
  parkCurrent()
  restore(snapshot)
  field.player.position.set(position.x, 0, position.z)
  field.player.heading = heading
  field.player.velocity.set(0, 0, 0)
  field.player.speed = 0
  field.player.lock = null
  field.player.fallen = false
  field.player.repair = 0
  field.playerRig = computeMechRig(loadout)
  hijack.home = home
  rideSequence += 1
  useRideStore.setState({ ride: { key: rideSequence, loadout, x: position.x, z: position.z, yaw: heading, home }, parked: hijack.parked.length })
  enterCabin()
}

function enterCabin(): void {
  standDown()
  field.autopilot = false
  field.input = { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false }
  field.look.yaw = 0
  field.look.pitch = 0
  field.player.lock = null
  sound.hatch([field.player.position.x, 4, field.player.position.z])
}

/** Finita l'arrampicata: si entra in cabina. */
function finishClimb(): void {
  const climb = hijack.climb
  hijack.climb = null
  if (!climb) return
  if (climb.kind === 'own') {
    enterCabin()
    pushMessage('A bordo: comandi di nuovo al pilota', 'info')
    return
  }
  if (climb.kind === 'parked' && climb.parked) {
    const parked = climb.parked
    hijack.parked = hijack.parked.filter((entry) => entry !== parked)
    takeSeat(parked.loadout, parked.position, parked.heading, parked.snapshot, parked.home)
    pushMessage(parked.home ? 'Di nuovo sul tuo mech' : `A bordo di ${parked.loadout.callsign}`, 'info')
    return
  }
  const enemy = climb.enemy
  if (!enemy) return
  const rig = field.enemyRigs.get(enemy.id) ?? computeMechRig(enemy.loadout)
  const snapshot = capturedState(enemy, rig)
  // Il mech esce dalle file nemiche: conta come abbattuto, ma non resta un relitto.
  enemy.alive = false
  enemy.captured = true
  hijack.freed = null
  hijack.rival = null
  hijack.captured += 1
  const loadout: Loadout = { ...enemy.loadout, callsign: `${enemy.loadout.callsign.replace(/OSTILE|RAGNO/, 'PRESO')}`, pilotId: undefined }
  takeSeat(loadout, enemy.position, enemy.heading, snapshot, false)
  pushMessage(`${enemy.loadout.callsign} è tuo: ${Math.round(playerIntegrity() * 100)}% di integrità, metà serbatoio`, 'info')
}

/** Un passo dell'abbordaggio: il rivale, l'arrampicata, il pilota che sale sul portello. */
export function stepHijack(delta: number): void {
  // Un'ondata nuova toglie di scena i mech di prima, conteso compreso.
  if (hijack.contested && !field.enemies.includes(hijack.contested)) hijack.contested = null
  if (hijack.freed && !field.enemies.includes(hijack.freed)) hijack.freed = null
  if (Math.floor(field.time * 2) !== Math.floor((field.time - delta) * 2)) dropSoldierLoot()
  stepRival(delta)
  const climb = hijack.climb
  if (!climb) return
  const foot = field.foot
  if (!foot.active || foot.hp <= 0) {
    hijack.climb = null
    foot.position.y = 0
    return
  }
  // Prima ai piedi del mech, poi su per le gambe fino al portello.
  const t = Math.min(1, (field.time - climb.at) / Math.max(0.1, climb.until - climb.at))
  const walkIn = Math.min(1, t / 0.3)
  const up = Math.max(0, (t - 0.3) / 0.7)
  foot.position.x = THREE.MathUtils.lerp(climb.from.x, climb.to.x, walkIn * 0.6 + up * 0.4)
  foot.position.z = THREE.MathUtils.lerp(climb.from.z, climb.to.z, walkIn * 0.6 + up * 0.4)
  foot.position.y = Math.max(0, climb.to.y - EYE_HEIGHT) * up * up * (3 - 2 * up)
  foot.heading = Math.atan2(climb.to.x - foot.position.x, climb.to.z - foot.position.z) || foot.heading
  if (Math.floor(field.time * 3) !== Math.floor((field.time - delta) * 3) && up > 0) sound.clank([foot.position.x, foot.position.y, foot.position.z])
  if (t >= 1) {
    foot.position.y = 0
    finishClimb()
  }
}

/** Per il rapporto: lo stato del mech della baia, che sia guidato o parcheggiato. */
export function homeSnapshot(): Snapshot | null {
  if (hijack.home) return null
  return hijack.parked.find((entry) => entry.home)?.snapshot ?? null
}

/* -------------------------------------------------------------------------- */
/* Soldati: corpo a corpo e bottino                                           */
/* -------------------------------------------------------------------------- */

// Il coltello arriva anche ai soldati nemici.
addMeleeSource(() =>
  field.units
    .filter((unit) => unit.alive && unit.team === 'enemy' && unit.kind === 'soldier')
    .map((unit) => ({
      position: unit.position,
      hit: (damage: number) => {
        hurtUnit(unit, damage)
        creditFoot(damage, !unit.alive)
      }
    }))
)

/** Soldati già perquisiti: ognuno lascia il suo zaino una volta sola. */
const searched = new Set<number>()

/** I soldati nemici caduti lasciano munizioni e, a volte, una granata o un kit medico. */
export function dropSoldierLoot(): void {
  for (const unit of field.units) {
    if (unit.alive || unit.team !== 'enemy' || unit.kind !== 'soldier' || searched.has(unit.id)) continue
    searched.add(unit.id)
    const items: InventorySlot[] = []
    if (Math.random() < 0.35) items.push({ item: 'grenade', count: 1 })
    if (Math.random() < 0.25) items.push({ item: 'medkit', count: 1 })
    if (Math.random() < 0.12) items.push({ item: 'plate', count: 1 })
    field.foot.loot.push(makeLoot(unit.position.x + 0.15, unit.position.z, 'Soldato nemico', items, { rifle: 30 + Math.round(Math.random() * 30) }))
  }
}
