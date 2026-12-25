import * as THREE from 'three'
// Il corredo prima dello stato della missione: `field` crea il pilota a piedi già al caricamento.
import { blastReaches } from './sight'
import {
  FOOT_WEAPONS,
  ITEMS,
  reloadSeconds,
  carriedWeight,
  countOf,
  footStats,
  hasItem,
  removeItem,
  startingInventory,
  takeLoot,
  weaponsIn,
  type FootStats,
  type FootWeaponId,
  type Inventory,
  type ItemId,
  type Loot
} from './pilotKit'
import { sound } from '@/audio/engine'
import { fireBus } from '@/lib/events'
import { EYE_HEIGHT } from './ejection'
import { JUMP } from './footMotion'
import { DEPOT_RADIUS, field, fieldLayout, pushMessage } from './fieldState'
import { blastRide, fleet, hurtVehicle, strikesRide } from './fleet'

/* ============================================================================
 * Il pilota a piedi
 * Salute, giubbotto, fiato, armi e zaino. Le armi dei mech sono fatte per i
 * mech: su un uomo un proiettile pesante toglie quasi metà della salute e un
 * missile o un'esplosione vicina non lascia scampo. Le armi del pilota fanno
 * poco ai mech ma bastano contro i soldati e contro un altro pilota.
 * Fermo al riparo la salute torna piano; il giubbotto assorbe una parte di
 * ogni colpo finché ha protezione, poi si cambia la piastra.
 * ========================================================================== */

/** Danno di un colpo di mech che toglie tutta la salute base del pilota (100 punti). */
const LETHAL_DAMAGE = 120
/** Raggio del pilota per i colpi che gli passano vicino, unità (circa 60 cm). */
const BODY_RADIUS = 0.18
/** Secondi senza colpi prima che la salute torni, e quanti punti al secondo. */
const REGEN = { after: 6, perSecond: 4 }
/** Fiato: consumo correndo e recupero, punti al secondo. */
const STAMINA = { sprint: 18, recover: 14 }
/** Corsa, passo normale e accucciato, in quota della velocità di corsa piena. */
export const FOOT_PACE = { run: 4.5 / 3.3, sprint: 1.55, crouch: 0.45, aim: 0.6 }
/** Medicazione: punti curati e secondi. */
const MEDKIT = { heal: 45, seconds: 4 }
const PLATE_SECONDS = 2.2
const STIM_SECONDS = 20
/** Granata: velocità di lancio, alzo, raggio e danno (unità dei mech). */
const GRENADE = { speed: 10, lift: 0.42, blast: 1.8, damage: 150, every: 1.1 }
/** Da quanto vicino si raccoglie un bottino o ci si rifornisce, unità. */
export const PICKUP_RANGE = 1.2

/** La carabina di prima, per chi la cerca con il suo nome. */
export const RIFLE = FOOT_WEAPONS.carbine

export type FootAction = 'none' | 'melee' | 'throw' | 'heal' | 'plate' | 'climb' | 'swap'

export interface FootRecord {
  kills: number
  shots: number
  hits: number
  damageDealt: number
  damageTaken: number
  distance: number
  healed: number
}

export interface FootState {
  active: boolean
  position: THREE.Vector3
  heading: number
  speed: number
  /** Direzione del passo rispetto allo sguardo: avanti e di lato, −1…1. */
  stride: { along: number; across: number }
  /** Salute, punti; zero è a terra. */
  hp: number
  /** Protezione del giubbotto, punti. */
  armor: number
  stamina: number
  hitAt: number
  diedAt: number
  stats: FootStats
  inventory: Inventory
  /** Arma impugnata. */
  weapon: FootWeaponId
  reloadUntil: number
  nextShot: number
  /** Ultimo colpo partito, per la vampa e il rinculo. */
  shotAt: number
  trigger: boolean
  /** Il grilletto era già premuto: le armi semiautomatiche sparano una volta per pressione. */
  held: boolean
  sprint: boolean
  crouch: boolean
  aiming: boolean
  /** Ostile agganciato dalla visiera, a piedi o alla guida: vedi `visor.ts`. */
  lock: { id: number; since: number } | null
  action: { kind: FootAction; at: number; until: number }
  stimUntil: number
  record: FootRecord
  /** Bottini sul campo: nemici caduti e casse. */
  loot: Loot[]
  /** Pannello dello zaino aperto. */
  bagOpen: boolean
  /** Il colpo di un'arma bianca è già andato a segno in questo fendente. */
  struck: boolean
  /** Salto: velocità verticale (unità/s), se i piedi toccano terra, la richiesta del tasto e la velocità dell'ultimo atterraggio. */
  vy: number
  grounded: boolean
  jump: boolean
  impact: number
  /** Orologio del campo all'ultimo salto e all'ultimo atterraggio: chi anima il corpo ne ricava la fase. */
  jumpedAt: number
  landedAt: number
}

function blankRecord(): FootRecord {
  return { kills: 0, shots: 0, hits: 0, damageDealt: 0, damageTaken: 0, distance: 0, healed: 0 }
}

export function createFoot(stats: FootStats = footStats('maran', 1)): FootState {
  return {
    active: false,
    position: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    stride: { along: 0, across: 0 },
    hp: stats.maxHp,
    armor: stats.maxArmor,
    stamina: stats.maxStamina,
    hitAt: -100,
    diedAt: -1,
    stats,
    inventory: startingInventory(),
    weapon: 'carbine',
    reloadUntil: 0,
    nextShot: 0,
    shotAt: -100,
    trigger: false,
    held: false,
    sprint: false,
    crouch: false,
    aiming: false,
    lock: null,
    action: { kind: 'none', at: -100, until: -100 },
    stimUntil: -100,
    record: blankRecord(),
    loot: [],
    bagOpen: false,
    struck: false,
    vy: 0,
    grounded: true,
    jump: false,
    impact: 0,
    jumpedAt: -100,
    landedAt: -100
  }
}

/** Il pilota può staccarsi da terra adesso? Vivo, in piedi o accucciato, non intento a medicarsi, a salire su un mech né a frugare nello zaino, con il fiato che serve. */
export function canJump(foot: FootState = field.foot): boolean {
  if (!foot.active || foot.hp <= 0 || !foot.grounded || foot.bagOpen || foot.stamina < JUMP.stamina) return false
  return foot.action.kind !== 'heal' && foot.action.kind !== 'plate' && foot.action.kind !== 'climb'
}

/**
 * Quanto è avanzata la ricarica, da 0 a 1, o `null` se non si sta ricaricando. Dura quanto il
 * tempo di ricarica dell'arma impugnata (`reloadSeconds`): a 1 il caricatore è pieno e l'arma pronta.
 */
export function reloadProgress(foot: Pick<FootState, 'reloadUntil' | 'weapon' | 'stats'>, time: number): number | null {
  if (foot.reloadUntil <= 0) return null
  const seconds = reloadSeconds(FOOT_WEAPONS[foot.weapon], foot.stats)
  return Math.min(1, Math.max(0, 1 - (foot.reloadUntil - time) / Math.max(0.05, seconds)))
}

/** Salute in quota, 0-1: per chi deve solo sapere se sta bene. */
export function footHealth(): number {
  return field.foot.hp / Math.max(1, field.foot.stats.maxHp)
}

/** Centro del corpo del pilota a piedi, nel mondo. */
export function footCentre(out: THREE.Vector3): THREE.Vector3 {
  return out.copy(field.foot.position).setY(field.foot.position.y + EYE_HEIGHT * (field.foot.crouch ? 0.4 : 0.6))
}

/** Velocità di marcia in questo istante, unità al secondo. */
export function footPace(): number {
  const foot = field.foot
  if (foot.action.kind === 'heal' || foot.action.kind === 'plate' || foot.action.kind === 'climb') return 0
  let pace = FOOT_PACE.run * foot.stats.speed
  if (foot.crouch) pace *= FOOT_PACE.crouch
  else if (foot.aiming) pace *= FOOT_PACE.aim
  else if (foot.sprint && foot.stamina > 0) pace *= FOOT_PACE.sprint
  if (field.time < foot.stimUntil) pace *= 1.15
  // Oltre il carico che regge, ogni chilo rallenta.
  const over = carriedWeight(foot.inventory) - foot.stats.carry
  if (over > 0) pace *= Math.max(0.55, 1 - over * 0.03)
  return pace
}

/** Oltre questo danno (unità dei mech) un colpo non è più un proiettile da fanteria: il giubbotto ne ferma poco. */
const SMALL_ARMS = 40

/**
 * Danno al pilota a piedi, in unità di danno dei mech. `blast`: onda d'urto e schegge
 * di un'esplosione, che il giubbotto non ferma.
 */
export function hurtFoot(damage: number, blast = false): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0 || damage <= 0) return
  // Alla guida di un mezzo il colpo lo prende la corazza, finché ce n'è una.
  if (fleet.ride?.alive) return hurtVehicle(fleet.ride, damage)
  let points = (damage / LETHAL_DAMAGE) * 100
  // Il giubbotto prende la sua parte finché ha protezione: tutta contro le armi leggere, poca contro quelle dei mech.
  if (foot.armor > 0 && !blast) {
    const absorbed = Math.min(foot.armor, points * foot.stats.armorShare * (damage <= SMALL_ARMS ? 1 : 0.25))
    foot.armor -= absorbed
    points -= absorbed
  }
  foot.hp = Math.max(0, foot.hp - points)
  foot.hitAt = field.time
  foot.record.damageTaken += points
  // Un colpo interrompe una medicazione.
  if (foot.action.kind === 'heal' || foot.action.kind === 'plate') foot.action = { kind: 'none', at: field.time, until: field.time }
  sound.grunt([foot.position.x, EYE_HEIGHT, foot.position.z])
  if (foot.hp <= 0) {
    foot.diedAt = field.time
    pushMessage('Pilota a terra, colpito', 'critical')
  } else if (footHealth() < 0.35) pushMessage('Ferito: cerca un riparo e medicati', 'warning')
}

const segment = new THREE.Line3()
const closest = new THREE.Vector3()
const centre = new THREE.Vector3()

/**
 * Un colpo da mech che sfiora un uomo lo ferisce lo stesso: lo spostamento d'aria, le
 * schegge del suolo e dei muri. Entro questo raggio, unità (circa due metri), fa questa
 * quota del suo danno. Senza, i colpi dei mech, che sbagliano di metri, non lo prenderebbero mai.
 */
const GRAZE = { radius: 0.6, share: 0.25 }

/**
 * Quanto un colpo nemico, nel suo passo da `from` a `to`, prende il pilota a piedi:
 * 1 se lo attraversa, la quota di striscio se gli passa vicino, 0 altrimenti.
 */
export function strikesFoot(from: THREE.Vector3, to: THREE.Vector3): number {
  if (!field.foot.active) return 0
  if (fleet.ride) return strikesRide(from, to)
  footCentre(centre)
  segment.set(from, to).closestPointToPoint(centre, true, closest)
  // Il corpo è alto: si confronta in pianta con il raggio, in quota con mezza altezza.
  const half = EYE_HEIGHT * (field.foot.crouch ? 0.4 : 0.6)
  const across = Math.hypot(closest.x - centre.x, closest.z - centre.z)
  const up = Math.abs(closest.y - centre.y)
  if (across < BODY_RADIUS && up < half) return 1
  return Math.hypot(across, Math.max(0, up - half)) < GRAZE.radius ? GRAZE.share : 0
}

/** Un colpo che batte a terra o su un muro vicino al pilota: schegge. */
export function splinterFoot(point: THREE.Vector3, damage: number): void {
  if (!field.foot.active || fleet.ride) return
  if (point.distanceTo(footCentre(centre)) < GRAZE.radius * 1.5) hurtFoot(damage * GRAZE.share * 0.6)
}

/** Un'esplosione vicina al pilota a piedi. */
export function blastFoot(point: THREE.Vector3, damage: number, radius: number): void {
  if (!field.foot.active || radius <= 0) return
  if (fleet.ride) return blastRide(point, damage, radius)
  const distance = point.distanceTo(footCentre(centre))
  if (distance > radius + BODY_RADIUS || !blastReaches(point, footCentre(centre))) return
  hurtFoot(damage * (1 - 0.6 * Math.min(1, distance / Math.max(0.1, radius))), true)
}

/* -------------------------------------------------------------------------- */
/* Un passo                                                                   */
/* -------------------------------------------------------------------------- */

/** Un passo del pilota a piedi: ricariche e azioni che finiscono, fiato e salute che tornano. */
export function stepFoot(delta: number): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0) return
  const weapon = FOOT_WEAPONS[foot.weapon]
  if (foot.reloadUntil > 0 && field.time >= foot.reloadUntil) {
    foot.reloadUntil = 0
    if (weapon.ammo) {
      const loaded = foot.inventory.loaded[foot.weapon] ?? 0
      const take = Math.min(weapon.magazine - loaded, foot.inventory.ammo[weapon.ammo])
      foot.inventory.loaded[foot.weapon] = loaded + take
      foot.inventory.ammo[weapon.ammo] -= take
    }
  }
  const action = foot.action
  if (action.kind !== 'none' && field.time >= action.until) {
    if (action.kind === 'heal') {
      const healed = Math.min(MEDKIT.heal, foot.stats.maxHp - foot.hp)
      foot.hp += healed
      foot.record.healed += healed
      pushMessage(`Medicato: +${Math.round(healed)} di salute`)
    }
    if (action.kind === 'plate') {
      foot.armor = foot.stats.maxArmor
      pushMessage('Piastra nuova nel giubbotto')
    }
    foot.action = { kind: 'none', at: field.time, until: field.time }
  }
  // Il fiato: si spende correndo, torna camminando, di più da fermi.
  const running = foot.sprint && foot.speed > FOOT_PACE.run * 0.9 && foot.stats.kit !== 'androide'
  if (running) {
    foot.stamina = Math.max(0, foot.stamina - STAMINA.sprint * delta)
    if (foot.stamina <= 0) foot.sprint = false
  } else foot.stamina = Math.min(foot.stats.maxStamina, foot.stamina + STAMINA.recover * (foot.speed > 0 ? 0.6 : 1) * delta)
  if (field.time - foot.hitAt > REGEN.after) foot.hp = Math.min(foot.stats.maxHp, foot.hp + REGEN.perSecond * delta)
  foot.record.distance += foot.speed * delta
  // Fermi su un deposito: munizioni per tutte le armi.
  if (Math.floor(field.time) !== Math.floor(field.time - delta)) resupplyFoot()
}

/** Un deposito vicino riempie le giberne. */
function resupplyFoot(): void {
  const foot = field.foot
  const near = fieldLayout().depots.some((depot) => Math.hypot(foot.position.x - (field.centre.x + depot.x), foot.position.z - (field.centre.z + depot.z)) < DEPOT_RADIUS)
  if (!near) return
  const ammo = foot.inventory.ammo
  if (ammo.rifle >= 150 && ammo.pistol >= 45 && countOf(foot.inventory, 'grenade') >= 2) return
  ammo.rifle = Math.max(ammo.rifle, 150)
  ammo.pistol = Math.max(ammo.pistol, 45)
  if (hasItem(foot.inventory, 'shotgun')) ammo.shells = Math.max(ammo.shells, 28)
  const grenades = countOf(foot.inventory, 'grenade')
  if (grenades < 2) foot.inventory.slots.push({ item: 'grenade', count: 2 - grenades })
  sound.pickup([foot.position.x, 0.3, foot.position.z])
  pushMessage('Deposito: giberne piene')
}

/* -------------------------------------------------------------------------- */
/* Armi                                                                       */
/* -------------------------------------------------------------------------- */

/** Colpi nel caricatore dell'arma impugnata, o Infinity per le armi bianche. */
export function loadedRounds(id: FootWeaponId = field.foot.weapon): number {
  const weapon = FOOT_WEAPONS[id]
  return weapon.ammo ? field.foot.inventory.loaded[id] ?? 0 : Infinity
}

/** Cambio di caricatore, se serve e se ce ne sono. */
export function reloadFoot(): void {
  const foot = field.foot
  const weapon = FOOT_WEAPONS[foot.weapon]
  if (!foot.active || !weapon.ammo || foot.reloadUntil > 0 || foot.action.kind !== 'none') return
  if (loadedRounds() >= weapon.magazine || foot.inventory.ammo[weapon.ammo] <= 0) return
  foot.reloadUntil = field.time + reloadSeconds(weapon, foot.stats)
  sound.reload([foot.position.x, EYE_HEIGHT, foot.position.z])
}

/** Il vecchio nome: la carabina era l'unica arma. */
export const reloadRifle = reloadFoot

/** Impugna un'arma dello zaino. */
export function equipFoot(id: FootWeaponId): void {
  const foot = field.foot
  if (!foot.active || foot.weapon === id || !hasItem(foot.inventory, id) || foot.action.kind === 'heal' || foot.action.kind === 'plate' || foot.action.kind === 'climb') return
  foot.weapon = id
  foot.reloadUntil = 0
  foot.aiming = false
  foot.action = { kind: 'swap', at: field.time, until: field.time + 0.45 / foot.stats.handling }
  foot.nextShot = foot.action.until
  sound.equipFoot([foot.position.x, EYE_HEIGHT, foot.position.z], id === 'knife')
}

/** Arma successiva o precedente fra quelle nello zaino. */
export function cycleFootWeapon(step: 1 | -1): void {
  const list = weaponsIn(field.foot.inventory)
  if (list.length === 0) return
  const index = list.indexOf(field.foot.weapon)
  equipFoot(list[(index + step + list.length) % list.length])
}

/** Tasti numerici a piedi: 1-3 armi per slot, 4 granata, 5 kit medico, 6 piastra, 7 stimolante. */
export function footSlot(digit: number): void {
  const foot = field.foot
  if (digit === 4) return throwGrenade()
  if (digit === 5) return useItem('medkit')
  if (digit === 6) return useItem('plate')
  if (digit === 7) return useItem('stim')
  const choices = weaponsIn(foot.inventory).filter((id) => FOOT_WEAPONS[id].slot === digit)
  if (choices.length === 0) return
  // Due armi sullo stesso slot (carabina e fucile a pompa): il tasto passa dall'una all'altra.
  const index = choices.indexOf(foot.weapon)
  equipFoot(choices[(index + 1) % choices.length])
}

/**
 * Il grilletto in questo fotogramma: `origin` e `forward` sono gli occhi e lo sguardo.
 * Spara se l'arma è pronta; un'arma bianca dà un fendente. Restituisce true se è partito qualcosa.
 */
export function pullFoot(origin: THREE.Vector3, forward: THREE.Vector3): boolean {
  const foot = field.foot
  const trigger = foot.trigger
  const fresh = trigger && !foot.held
  if (fleet.ride) return false
  foot.held = trigger
  if (!foot.active || foot.hp <= 0 || !trigger || foot.sprint) return false
  if (foot.action.kind !== 'none' && foot.action.kind !== 'swap') return false
  const weapon = FOOT_WEAPONS[foot.weapon]
  if (field.time < foot.nextShot || foot.reloadUntil > 0) return false
  if (!weapon.automatic && !fresh) return false
  if (!weapon.ammo) {
    melee()
    return true
  }
  const loaded = loadedRounds()
  if (loaded <= 0) {
    if (fresh) sound.dryFire([foot.position.x, EYE_HEIGHT, foot.position.z])
    reloadFoot()
    return false
  }
  foot.inventory.loaded[foot.weapon] = loaded - 1
  foot.nextShot = field.time + 1 / weapon.rate
  foot.shotAt = field.time
  foot.record.shots += 1
  // Dispersione: la mira del pilota, ferma o in corsa, accucciata o con l'arma alla spalla.
  let spread = weapon.spread * foot.stats.aim
  if (foot.speed > 0) spread *= 1.8
  if (foot.crouch) spread *= 0.7
  if (foot.aiming) spread *= 0.5
  for (let k = 0; k < weapon.pellets; k += 1) {
    const direction = forward.clone()
    direction.x += (Math.random() - 0.5) * 2 * spread
    direction.y += (Math.random() - 0.5) * 2 * spread
    direction.z += (Math.random() - 0.5) * 2 * spread
    direction.normalize()
    fireBus.emit({
      bayId: 1,
      origin: origin.toArray() as [number, number, number],
      velocity: direction.multiplyScalar(weapon.speed).toArray() as [number, number, number],
      gravityScale: 1,
      damage: weapon.damage,
      momentum: 12,
      color: weapon.color,
      size: weapon.pellets > 1 ? 0.07 : 0.12,
      kind: 'ballistic',
      owner: 'player',
      support: true,
      falloff: weapon.pellets > 1 ? [6, 14] : undefined,
      infantry: foot.weapon
    })
  }
  if (loaded - 1 <= 0) reloadFoot()
  return true
}

/** Qualcuno o qualcosa che il pilota può colpire da vicino. */
export interface MeleeTarget {
  position: THREE.Vector3
  hit: (damage: number) => void
}

/** Chi registra bersagli per il corpo a corpo (il pilota rivale, i soldati). */
const meleeSources: Array<() => MeleeTarget[]> = []
export function addMeleeSource(source: () => MeleeTarget[]): void {
  meleeSources.push(source)
}

const ahead = new THREE.Vector3()
const chest = new THREE.Vector3()
const chestAt = new THREE.Vector3()

/** Un fendente o un colpo col calcio: chi sta davanti, entro la portata, lo prende. */
export function melee(): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0 || (foot.action.kind !== 'none' && foot.action.kind !== 'swap')) return
  const knife = foot.weapon === 'knife'
  const reach = knife ? FOOT_WEAPONS.knife.reach : 0.45
  const damage = (knife ? FOOT_WEAPONS.knife.damage : 18) * foot.stats.melee
  foot.action = { kind: 'melee', at: field.time, until: field.time + (knife ? 0.5 : 0.65) }
  foot.nextShot = foot.action.until
  foot.struck = false
  sound.swing([foot.position.x, EYE_HEIGHT, foot.position.z])
  const heading = foot.heading + field.look.yaw
  ahead.set(Math.sin(heading), 0, Math.cos(heading))
  // Il colpo arriva a metà del gesto: chi è davanti adesso lo prende.
  for (const source of meleeSources) {
    for (const target of source()) {
      const dx = target.position.x - foot.position.x
      const dz = target.position.z - foot.position.z
      const distance = Math.hypot(dx, dz)
      if (distance > reach + 0.2 || (dx * ahead.x + dz * ahead.z) / Math.max(1e-3, distance) < 0.45) continue
      // Niente fendenti attraverso un muro.
      if (!blastReaches(chest.copy(foot.position).setY(foot.position.y + EYE_HEIGHT * 0.6), chestAt.copy(target.position).setY(target.position.y + EYE_HEIGHT * 0.6))) continue
      target.hit(damage)
      foot.record.hits += 1
      foot.record.damageDealt += damage
      foot.struck = true
      sound.punch([target.position.x, EYE_HEIGHT * 0.7, target.position.z], knife)
      return
    }
  }
}

const throwAt = new THREE.Vector3()

/** Lancia una granata lungo lo sguardo. */
export function throwGrenade(): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0 || foot.action.kind !== 'none' || field.time < foot.nextShot) return
  if (!removeItem(foot.inventory, 'grenade')) {
    pushMessage('Granate finite', 'warning')
    return
  }
  foot.action = { kind: 'throw', at: field.time, until: field.time + 0.7 }
  foot.nextShot = field.time + GRENADE.every
  const heading = foot.heading + field.look.yaw
  const pitch = THREE.MathUtils.clamp(field.look.pitch, -0.6, 0.9) + GRENADE.lift
  throwAt.set(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch))
  const origin = new THREE.Vector3(foot.position.x, foot.position.y + EYE_HEIGHT * 1.05, foot.position.z).addScaledVector(throwAt, 0.25)
  fireBus.emit({
    bayId: 1,
    origin: origin.toArray() as [number, number, number],
    velocity: throwAt.multiplyScalar(GRENADE.speed).toArray() as [number, number, number],
    gravityScale: 1,
    damage: GRENADE.damage,
    momentum: 40,
    color: '#556b2f',
    size: 0.09,
    kind: 'ballistic',
    owner: 'player',
    support: true,
    blast: GRENADE.blast,
    life: 4,
    infantry: 'grenade'
  })
  sound.throwGrenade([foot.position.x, EYE_HEIGHT, foot.position.z])
}

/** Usa un oggetto dello zaino: kit medico, piastra o stimolante. Le armi si impugnano. */
export function useItem(item: ItemId): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0) return
  if (item in FOOT_WEAPONS) return equipFoot(item as FootWeaponId)
  if (item === 'grenade') return throwGrenade()
  if (foot.action.kind !== 'none' && foot.action.kind !== 'swap') return
  if (item === 'medkit') {
    if (foot.hp >= foot.stats.maxHp - 1) return pushMessage('Salute già piena')
    if (!removeItem(foot.inventory, 'medkit')) return pushMessage('Kit medici finiti', 'warning')
    foot.action = { kind: 'heal', at: field.time, until: field.time + MEDKIT.seconds }
    foot.reloadUntil = 0
    sound.bandage([foot.position.x, EYE_HEIGHT, foot.position.z])
    pushMessage('Medicazione in corso: resta fermo')
  } else if (item === 'plate') {
    if (foot.armor >= foot.stats.maxArmor - 1) return pushMessage('Giubbotto già integro')
    if (!removeItem(foot.inventory, 'plate')) return
    foot.action = { kind: 'plate', at: field.time, until: field.time + PLATE_SECONDS }
    foot.reloadUntil = 0
    sound.equipFoot([foot.position.x, EYE_HEIGHT, foot.position.z])
  } else if (item === 'stim') {
    if (!removeItem(foot.inventory, 'stim')) return
    foot.stamina = foot.stats.maxStamina
    foot.stimUntil = field.time + STIM_SECONDS
    pushMessage('Stimolante: fiato pieno per venti secondi')
  }
}

/** Lascia a terra un oggetto dello zaino: alleggerisce il carico. */
export function dropItem(item: ItemId): void {
  const foot = field.foot
  if (!foot.active || !removeItem(foot.inventory, item)) return
  if (item === foot.weapon) foot.weapon = weaponsIn(foot.inventory)[0] ?? 'knife'
  foot.loot.push({ id: -Math.round(Math.random() * 1e6), x: foot.position.x + Math.sin(foot.heading) * 0.3, z: foot.position.z + Math.cos(foot.heading) * 0.3, items: [{ item, count: 1 }], ammo: {}, label: ITEMS[item].name, taken: false })
  pushMessage(`${ITEMS[item].name} lasciato a terra`)
}

/** Il bottino più vicino a portata di mano, se c'è. */
export function nearestLoot(): Loot | null {
  const foot = field.foot
  let best: Loot | null = null
  let distance = PICKUP_RANGE
  for (const loot of foot.loot) {
    if (loot.taken) continue
    const d = Math.hypot(loot.x - foot.position.x, loot.z - foot.position.z)
    if (d < distance) {
      distance = d
      best = loot
    }
  }
  return best
}

/** Il pilota rientra in un mech: azioni, mira e grilletto si azzerano. */
export function standDown(): void {
  const foot = field.foot
  foot.active = false
  foot.trigger = false
  foot.held = false
  foot.sprint = false
  foot.crouch = false
  foot.aiming = false
  foot.bagOpen = false
  foot.reloadUntil = 0
  foot.action = { kind: 'none', at: field.time, until: field.time }
}

/** Raccoglie il bottino più vicino, se c'è. */
export function pickUp(): boolean {
  const foot = field.foot
  const loot = nearestLoot()
  if (!foot.active || !loot) return false
  const got = takeLoot(foot.inventory, loot)
  if (got.length === 0) {
    pushMessage('Zaino pieno: lascia qualcosa per prendere il resto', 'warning')
    return true
  }
  sound.pickup([loot.x, 0.2, loot.z])
  pushMessage(`Raccolto: ${got.join(', ')}`)
  // Un'arma raccolta senza averne una per quello slot si impugna subito.
  return true
}

/** Un colpo del pilota a piedi è andato a segno: conta nel suo libretto. */
export function creditFoot(damage: number, killed: boolean): void {
  const record = field.foot.record
  record.hits += 1
  record.damageDealt += damage
  if (killed) record.kills += 1
}
