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

/** I proiettili inerti cadono; fasci di energia e missili a spinta no. */
export function gravityScale(weapon: WeaponPart): number {
  return weapon.weaponClass === 'ballistic' ? 1 : 0
}

/** Dispersione angolare (1σ), radianti. */
export function dispersion(weapon: WeaponPart): number {
  switch (weapon.weaponClass) {
    case 'missile':
      return 0.02
    case 'energy':
      return 0.003
    default:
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
