import * as THREE from 'three'
import { LOB_ANGLE, gravityScale, lobSpeed } from '@/sim/ballistics'
import { GRAVITY } from '@/sim/suspension'
import { WORLD_SCALE } from '@/lib/scale'
import { useDestruction } from './destruction'
import { emplacements, pivotOf } from './emplacements'
import { detected, field, fieldLayout, pushMessage, useFieldStore, type WeaponState } from './fieldState'
import { VEHICLES, fleet, type Vehicle } from './fleet'
import { fieldSolids, segmentBlocked } from './solids'

/* ============================================================================
 * Visiera di puntamento
 * Riconosce tutto ciò che è ostile (mech, carri, soldati, postazioni, bersagli
 * del collaudo) e tiene l'aggancio, uguale nel mech, alla guida di un mezzo e a
 * piedi. La disegna `components/ui/Visor.tsx`; qui stanno le regole.
 * ========================================================================== */

export type FoeKind = 'mech' | 'tank' | 'soldier' | 'gun' | 'target'

export interface Foe {
  /** I mech tengono il loro numero; gli altri partono dalle basi di `BASE`, così uno solo basta all'aggancio. */
  id: number
  kind: FoeKind
  name: string
  /** Centro della sagoma, nel mondo, e metà altezza, unità. */
  at: THREE.Vector3
  half: number
  /** Salute, 0-1. */
  hp: number
  /** Coperto da un palazzo, all'ultima occhiata. */
  hidden: boolean
}

const BASE = { unit: 1000, gun: 2_000_000, target: 3_000_000 }
/** Fin dove la visiera distingue ogni sagoma, unità: i mech li dà il radar. */
const SIGHT: Record<Exclude<FoeKind, 'mech'>, number> = { tank: 190, soldier: 75, gun: 130, target: 260 }
/** Dal caccia in volo si guarda lontano. */
const FROM_JET = 3

const known = new Map<number, Foe>()
/** Quando una sagoma è stata guardata l'ultima volta, e come si muove, unità al secondo. */
const looks = new Map<number, number>()
const motion = new Map<number, { x: number; z: number; time: number; velocity: THREE.Vector3 }>()

/** L'ora dell'ultima occhiata: se torna indietro è cominciata un'altra missione, e i ricordi non valgono più. */
let clock = 0

/** Chi porta la visiera: il mech, il mezzo o il pilota. */
export const wearer = (): THREE.Vector3 => (field.foot.active ? field.foot.position : field.player.position)

function entry(id: number, kind: FoeKind, name: string, half: number, hp: number): Foe {
  let foe = known.get(id)
  if (!foe) known.set(id, (foe = { id, kind, name, at: new THREE.Vector3(), half, hp, hidden: false }))
  foe.name = name
  foe.half = half
  foe.hp = hp
  return foe
}

/** L'ostile con questo numero, se è ancora in campo. */
export function foeOf(id: number): Foe | null {
  if (id >= BASE.target) {
    const target = field.targets.find((other) => other.id === id - BASE.target)
    if (!target?.alive) return null
    const foe = entry(id, 'target', 'Bersaglio', 0.8, 1)
    foe.at.copy(target.position).setY(target.position.y + 2.4)
    return foe
  }
  if (id >= BASE.gun) {
    const gun = emplacements.list[id - BASE.gun]
    if (!gun?.alive || !gun.manned) return null
    const foe = entry(id, 'gun', gun.spot.kind === 'cannon' ? 'Cannone' : 'Mitragliatrice', 0.45, gun.hp)
    pivotOf(gun, foe.at)
    return foe
  }
  if (id >= BASE.unit) {
    const unit = field.units.find((other) => other.id === id - BASE.unit)
    if (!unit?.alive || unit.team !== 'enemy') return null
    const tank = unit.kind === 'tank'
    const foe = entry(id, unit.kind, tank ? 'Carro' : 'Soldato', tank ? 0.5 : 0.3, unit.hp)
    foe.at.copy(unit.position).y += foe.half
    return foe
  }
  const enemy = field.enemies.find((other) => other.id === id)
  if (!enemy?.alive) return null
  const rig = field.enemyRigs.get(id)
  const foe = entry(id, 'mech', enemy.loadout.callsign, (rig?.height ?? 6) / 2, enemy.hp / enemy.maxHp)
  foe.at.copy(enemy.position).setY(enemy.position.y + (rig ? rig.hull.centerY : 3))
  return foe
}

/** Tutti gli ostili che la visiera riconosce adesso. */
export function foes(): Foe[] {
  if (field.time < clock) for (const memory of [known, looks, motion]) memory.clear()
  clock = field.time
  const eye = wearer()
  const far = fleet.ride?.kind === 'jet' && !fleet.ride.body.grounded ? FROM_JET : 1
  const out: Foe[] = []
  const add = (id: number) => {
    const foe = foeOf(id)
    if (foe && (foe.kind === 'mech' || foe.at.distanceTo(eye) < SIGHT[foe.kind] * far)) out.push(foe)
  }
  for (const enemy of field.enemies) if (detected(enemy)) add(enemy.id)
  for (const unit of field.units) add(BASE.unit + unit.id)
  emplacements.list.forEach((_, index) => add(BASE.gun + index))
  for (const target of field.targets) add(BASE.target + target.id)
  // Quattro occhiate al secondo per sagoma: i palazzi che la coprono si cercano nell'elenco dei solidi.
  const solids = fieldSolids(fieldLayout())
  const down = useDestruction.getState().down
  const { x, z } = field.centre
  for (const foe of out) {
    const last = looks.get(foe.id) ?? -1
    if (field.time - last < 0.25 && field.time >= last) continue
    looks.set(foe.id, field.time - Math.random() * 0.05)
    foe.hidden = foe.kind !== 'gun' && segmentBlocked(solids, eye.x - x, eye.y + 0.5, eye.z - z, foe.at.x - x, foe.at.y, foe.at.z - z, down)
  }
  return out
}

/** Velocità di un ostile, stimata da come si sposta. */
export function velocityOf(foe: Foe): THREE.Vector3 {
  let track = motion.get(foe.id)
  if (!track) motion.set(foe.id, (track = { x: foe.at.x, z: foe.at.z, time: field.time, velocity: new THREE.Vector3() }))
  const step = field.time - track.time
  if (step > 1 || step < 0) track.velocity.set(0, 0, 0)
  else if (step > 1e-3) {
    const ease = Math.min(1, step * 6)
    track.velocity.x += ((foe.at.x - track.x) / step - track.velocity.x) * ease
    track.velocity.z += ((foe.at.z - track.z) / step - track.velocity.z) * ease
  }
  if (step !== 0) {
    track.x = foe.at.x
    track.z = foe.at.z
    track.time = field.time
  }
  return track.velocity
}

/**
 * Dove puntare perché il colpo di un mezzo arrivi sull'ostile: il suo moto, il nostro che il colpo eredita e la
 * caduta. Due giri bastano: il tempo di volo cambia poco fra l'uno e l'altro.
 */
export function leadPoint(foe: Foe, from: THREE.Vector3, v: Vehicle, speed: number, out: THREE.Vector3): THREE.Vector3 {
  const velocity = velocityOf(foe)
  out.copy(foe.at)
  for (let round = 0; round < 2; round += 1) {
    const flight = out.distanceTo(from) / speed
    out.copy(foe.at).addScaledVector(velocity, flight).addScaledVector(v.body.velocity, -flight / WORLD_SCALE)
    out.y += 0.5 * GRAVITY * flight * flight
  }
  return out
}

/** Le armi del mech che il grilletto fa sparare adesso: quella scelta, o tutte. Rotte, perse e scudi non contano. */
export function chosenWeapons(): WeaponState[] {
  return field.player.weapons.filter((state) => state.health > 0 && !state.ejected && !state.melted && state.weapon.weaponClass !== 'shield' && (field.selection === 'all' || state.mount === field.selection))
}

/**
 * Secondi di volo dei colpi delle armi scelte fino a `distance`, per l'anticipo: quelli
 * dell'arma più lenta, che è quella che sbaglia di più. I razzi a parabola volano a lungo.
 */
export function flightTime(distance: number): number {
  const times = chosenWeapons()
    .filter((state) => state.weapon.weaponClass !== 'melee')
    .map(({ weapon }) => {
      if (weapon.arc) return distance / (lobSpeed(distance, 0, GRAVITY * gravityScale(weapon)) * Math.cos(LOB_ANGLE))
      return weapon.projectileSpeed > 0 ? distance / weapon.projectileSpeed : 0
    })
  return Math.min(12, Math.max(0, ...times))
}

/** Dove sarà l'ostile quando arrivano i colpi del mech: alla caduta pensa già il calcolatore di tiro. */
export function mechLead(foe: Foe, from: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(foe.at).addScaledVector(velocityOf(foe), flightTime(foe.at.distanceTo(from)))
}

/** Velocità del colpo scelto sul mezzo, o zero per i missili, che inseguono da soli. */
export function shotSpeed(v: Vehicle): number {
  const spec = VEHICLES[v.kind]
  if (v.kind === 'jet' && fleet.second) return 0
  return (fleet.second && spec.second ? spec.second : spec.main).speed
}

/* -------------------------------------------------------------------------- */
/* Aggancio                                                                   */
/* -------------------------------------------------------------------------- */

/** Cono attorno al centro dello sguardo in cui si aggancia, radianti, e portata, unità. */
const LOCK = { cone: 0.22, range: 700, lost: 910 }

/** L'aggancio di chi porta la visiera: quello del mech lo può tenere anche il pilota automatico. */
export const heldLock = (): { id: number; since: number } | null => (field.foot.active ? field.foot.lock : field.player.lock)

function hold(id: number | null): void {
  const lock = id === null ? null : { id, since: field.time }
  if (field.foot.active) field.foot.lock = lock
  else field.player.lock = lock
}

/** Aggancia l'ostile più vicino al centro dello sguardo, o rilascia quello agganciato. */
export function toggleLock(camera: THREE.Camera): void {
  if (heldLock()) {
    hold(null)
    pushMessage('Aggancio rilasciato', 'info')
    return
  }
  if (useFieldStore.getState().phase !== 'combat') return
  const eye = camera.getWorldPosition(new THREE.Vector3())
  const view = camera.getWorldDirection(new THREE.Vector3())
  const to = new THREE.Vector3()
  let best: Foe | null = null
  let angle = LOCK.cone
  for (const foe of foes()) {
    to.copy(foe.at).sub(eye)
    if (to.length() > LOCK.range) continue
    // Un mech attira l'aggancio più di un soldato lì accanto, e una sagoma in vista più di una coperta.
    const off = to.angleTo(view) + (foe.kind === 'mech' ? 0 : foe.kind === 'soldier' ? 0.05 : 0.02) + (foe.hidden ? 0.04 : 0)
    if (off < angle) {
      angle = off
      best = foe
    }
  }
  if (!best) {
    pushMessage('Nessun ostile nel mirino da agganciare', 'warning')
    return
  }
  hold(best.id)
  if (best.kind === 'mech') field.player.marked = { id: best.id, at: field.time }
  pushMessage(`Agganciato: ${best.name}`, 'info')
}

/** L'ostile agganciato adesso; se è caduto o è troppo lontano l'aggancio si scioglie da sé. */
export function lockedFoe(): Foe | null {
  const lock = heldLock()
  if (!lock) return null
  const foe = foeOf(lock.id)
  const near = foe !== null && foe.at.distanceTo(wearer()) < LOCK.lost
  if (near && useFieldStore.getState().phase === 'combat') return foe
  hold(null)
  if (useFieldStore.getState().phase === 'combat') pushMessage(foe ? 'Aggancio perso: ostile fuori portata' : 'Ostile agganciato fuori combattimento', foe ? 'warning' : 'info')
  return null
}

/** La camera del pilota: la visiera ci proietta sopra i suoi segni. La mette `FieldCamera`. */
export const visor: { camera: THREE.PerspectiveCamera | null } = { camera: null }
