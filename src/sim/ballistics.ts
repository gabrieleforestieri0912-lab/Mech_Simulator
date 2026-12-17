import type { Vec3, WeaponPart } from '@/types/mecha'
import { GRAVITY } from './suspension'

/* ============================================================================
 * Balistica
 * Rinculo come conservazione della quantità di moto, traiettorie con gravità
 * e soluzione di tiro. Modulo puro, senza dipendenze dal renderer.
 * ========================================================================== */

/** Finestra temporale di un ciclo di fuoco: quanti colpi partono per ogni comando. */
const BURST_WINDOW = 0.25
const MAX_BURST = 4

export interface AimAngles {
  /** Rotazione attorno a Y, radianti (positiva verso +X). */
  yaw: number
  /** Alzo sopra l'orizzonte, radianti. */
  elevation: number
}

export function burstCount(weapon: WeaponPart): number {
  if (weapon.weaponClass === 'melee') return 1
  return Math.min(MAX_BURST, Math.max(1, Math.round(weapon.rateOfFire * BURST_WINDOW)))
}

/** Intervallo tra due colpi della stessa raffica, secondi. */
export function burstInterval(weapon: WeaponPart): number {
  return 1 / Math.max(0.1, weapon.rateOfFire)
}

/** Quantità di moto di un singolo colpo, N·s: è anche il rinculo che riceve il telaio. */
export function shotMomentum(weapon: WeaponPart): number {
  return weapon.projectileMass * weapon.muzzleVelocity
}

export function cycleMomentum(weapon: WeaponPart): number {
  return shotMomentum(weapon) * burstCount(weapon)
}

/** Gravità dei razzi d'artiglieria, in multipli di quella del mondo: una parabola che dura secondi, non minuti. */
export const LOB_GRAVITY = 3
/** Alzo fisso dei razzi d'artiglieria, radianti: salgono ripidi e ricadono dall'alto. */
export const LOB_ANGLE = 0.95

/** I proiettili inerti cadono, i razzi d'artiglieria più in fretta; fasci di energia e missili a spinta no. */
export function gravityScale(weapon: WeaponPart): number {
  if (weapon.arc) return LOB_GRAVITY
  return weapon.weaponClass === 'ballistic' ? 1 : 0
}

/**
 * Velocità di lancio con l'alzo `angle` per ricadere a `distance` in orizzontale e
 * `deltaY` in verticale. Se il punto è irraggiungibile a quell'alzo, la gittata massima.
 */
export function lobSpeed(distance: number, deltaY: number, gravity: number, angle = LOB_ANGLE): number {
  const cos = Math.cos(angle)
  const rise = distance * Math.tan(angle) - deltaY
  if (rise <= 0.1) return Math.sqrt(gravity * Math.max(1, distance))
  return Math.sqrt((gravity * distance * distance) / (2 * cos * cos * rise))
}

/** Dispersione angolare (1σ), radianti. */
export function dispersion(weapon: WeaponPart): number {
  if (weapon.pellets) return 0.045
  if (weapon.arc) return 0.008
  switch (weapon.weaponClass) {
    case 'missile':
      return weapon.salvo ? 0.035 : 0.02
    case 'energy':
      return 0.003
    default:
      // Le mitragliatrici a lunga gittata raccolgono i colpi meglio di quelle a corta.
      if (weapon.range >= 400) return weapon.rateOfFire >= 4 ? 0.006 : 0.0015
      return weapon.rateOfFire >= 4 ? 0.012 : 0.005
  }
}

/**
 * Alzo (soluzione tesa) per colpire un punto a `distance` metri in orizzontale
 * e `deltaY` metri in verticale, con velocità iniziale `speed`.
 * Senza gravità è la semplice linea di mira; fuori gittata restituisce 45°.
 */
export function solveLaunchElevation(distance: number, deltaY: number, speed: number, gravity: number): number {
  if (gravity <= 0 || speed <= 0) return Math.atan2(deltaY, distance)
  const v2 = speed * speed
  const discriminant = v2 * v2 - gravity * (gravity * distance * distance + 2 * deltaY * v2)
  if (discriminant < 0) return Math.PI / 4
  return Math.atan2(v2 - Math.sqrt(discriminant), gravity * distance)
}

/**
 * Angoli di brandeggio di un'arma imperniata in `pivot` per colpire `target`.
 * La volata dista `barrelLength` dal perno lungo l'asse della canna, quindi la
 * soluzione viene raffinata una volta partendo dalla posizione reale della volata.
 * @param scale metri reali per unità di progetto dell'arma.
 */
export function solveAim(pivot: Vec3, target: Vec3, weapon: WeaponPart, scale = 1): AimAngles {
  const gravity = GRAVITY * gravityScale(weapon)
  let origin = pivot
  let yaw = 0
  let elevation = 0
  for (let pass = 0; pass < 2; pass += 1) {
    const dx = target[0] - origin[0]
    const dz = target[2] - origin[2]
    yaw = Math.atan2(target[0] - pivot[0], target[2] - pivot[2])
    elevation = solveLaunchElevation(Math.hypot(dx, dz), target[1] - origin[1], weapon.projectileSpeed, gravity)
    origin = muzzlePosition(pivot, { yaw, elevation }, weapon.barrelLength * scale)
  }
  return { yaw, elevation }
}

export function aimDirection(aim: AimAngles): Vec3 {
  const horizontal = Math.cos(aim.elevation)
  return [Math.sin(aim.yaw) * horizontal, Math.sin(aim.elevation), Math.cos(aim.yaw) * horizontal]
}

export function muzzlePosition(pivot: Vec3, aim: AimAngles, barrelLength: number): Vec3 {
  const direction = aimDirection(aim)
  return [
    pivot[0] + direction[0] * barrelLength,
    pivot[1] + direction[1] * barrelLength,
    pivot[2] + direction[2] * barrelLength
  ]
}
