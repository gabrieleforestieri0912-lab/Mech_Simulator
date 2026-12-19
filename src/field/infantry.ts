import * as THREE from 'three'
import { EYE_HEIGHT } from './ejection'
import { field, pushMessage } from './fieldState'

/* ============================================================================
 * Il pilota a piedi
 * Salute, fucile e colpi ricevuti. Le armi dei mech sono fatte per i mech: su
 * un uomo un proiettile pesante toglie quasi metà della salute e un missile o
 * un'esplosione vicina non lascia scampo. Il fucile del pilota fa poco ai mech
 * ma abbatte i bersagli del poligono. Fermo al riparo la salute torna piano.
 * ========================================================================== */

/** Danno di un colpo di mech che toglie tutta la salute del pilota. */
const LETHAL_DAMAGE = 120
/** Raggio del pilota per i colpi che gli passano vicino, unità (circa 60 cm). */
const BODY_RADIUS = 0.18
/** Secondi senza colpi prima che la salute torni, e quanta ne torna al secondo. */
const REGEN = { after: 6, perSecond: 0.06 }

export const RIFLE = {
  damage: 9,
  rate: 10,
  speed: 240,
  magazine: 30,
  reserve: 150,
  reload: 2.4,
  color: '#fde68a'
} as const

export interface FootState {
  active: boolean
  position: THREE.Vector3
  heading: number
  speed: number
  /** Salute, 0-1. */
  hp: number
  hitAt: number
  ammo: number
  reserve: number
  reloadUntil: number
  nextShot: number
  trigger: boolean
}

export function createFoot(): FootState {
  return { active: false, position: new THREE.Vector3(), heading: 0, speed: 0, hp: 1, hitAt: -100, ammo: RIFLE.magazine, reserve: RIFLE.reserve, reloadUntil: 0, nextShot: 0, trigger: false }
}

/** Centro del corpo del pilota a piedi, nel mondo. */
export function footCentre(out: THREE.Vector3): THREE.Vector3 {
  return out.copy(field.foot.position).setY(EYE_HEIGHT * 0.6)
}

/** Danno al pilota a piedi, in unità di danno dei mech. */
export function hurtFoot(damage: number): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0) return
  foot.hp = Math.max(0, foot.hp - damage / LETHAL_DAMAGE)
  foot.hitAt = field.time
  if (foot.hp <= 0) pushMessage('Pilota a terra, colpito', 'critical')
  else if (foot.hp < 0.35) pushMessage('Ferito: cerca un riparo', 'warning')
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
  footCentre(centre)
  segment.set(from, to).closestPointToPoint(centre, true, closest)
  // Il corpo è alto: si confronta in pianta con il raggio, in quota con mezza altezza.
  const across = Math.hypot(closest.x - centre.x, closest.z - centre.z)
  const up = Math.abs(closest.y - centre.y)
  if (across < BODY_RADIUS && up < EYE_HEIGHT * 0.6) return 1
  return Math.hypot(across, Math.max(0, up - EYE_HEIGHT * 0.6)) < GRAZE.radius ? GRAZE.share : 0
}

/** Un colpo che batte a terra o su un muro vicino al pilota: schegge. */
export function splinterFoot(point: THREE.Vector3, damage: number): void {
  if (!field.foot.active) return
  if (point.distanceTo(footCentre(centre)) < GRAZE.radius * 1.5) hurtFoot(damage * GRAZE.share * 0.6)
}

/** Un'esplosione vicina al pilota a piedi. */
export function blastFoot(point: THREE.Vector3, damage: number, radius: number): void {
  if (!field.foot.active || radius <= 0) return
  const distance = point.distanceTo(footCentre(centre))
  if (distance > radius + BODY_RADIUS) return
  hurtFoot(damage * (1 - 0.6 * Math.min(1, distance / Math.max(0.1, radius))))
}

/** Un passo del pilota a piedi: ricarica finita e salute che torna. */
export function stepFoot(delta: number): void {
  const foot = field.foot
  if (!foot.active || foot.hp <= 0) return
  if (foot.reloadUntil > 0 && field.time >= foot.reloadUntil) {
    const take = Math.min(RIFLE.magazine - foot.ammo, foot.reserve)
    foot.ammo += take
    foot.reserve -= take
    foot.reloadUntil = 0
  }
  if (field.time - foot.hitAt > REGEN.after) foot.hp = Math.min(1, foot.hp + REGEN.perSecond * delta)
}

/** Cambio di caricatore, se serve e se ce ne sono. */
export function reloadRifle(): void {
  const foot = field.foot
  if (!foot.active || foot.reloadUntil > 0 || foot.ammo >= RIFLE.magazine || foot.reserve <= 0) return
  foot.reloadUntil = field.time + RIFLE.reload
}
