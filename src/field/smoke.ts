import * as THREE from 'three'
import { spawnPuffs } from './effects'

/* ============================================================================
 * Cortine fumogene
 * Le quattro granate dei tamburi delle spalle si aprono a ventaglio davanti al
 * mech. Finché la cortina regge nessuno ci vede attraverso, né il pilota né gli
 * ostili: serve a rompere il contatto, riparare o attraversare una strada.
 * ========================================================================== */

/** Salve a bordo alla partenza e dopo un rifornimento. */
export const SMOKE_CHARGES = 3
const SMOKE_SECONDS = 11
/** Tempo in cui la nuvola si apre, e quello in cui si dirada alla fine. */
const OPENING = 0.8
const THINNING = 2
const CLOUD_RADIUS = 6.5
const DISTANCE = 13
/** Direzioni delle nuvole attorno a quella di lancio, radianti. */
const FAN = [-0.62, 0, 0.62]

export interface SmokeCloud {
  centre: THREE.Vector3
  born: number
}

/** Raggio della nuvola che copre la vista, all'istante `time`. */
export function cloudRadius(cloud: SmokeCloud, time: number): number {
  const age = time - cloud.born
  if (age < 0 || age > SMOKE_SECONDS) return 0
  return CLOUD_RADIUS * Math.min(1, age / OPENING, (SMOKE_SECONDS - age) / THINNING)
}

const along = new THREE.Vector3()
const toCentre = new THREE.Vector3()

/** La linea fra due punti attraversa una cortina? */
export function smokeBlocks(clouds: SmokeCloud[], from: THREE.Vector3, to: THREE.Vector3, time: number): boolean {
  along.subVectors(to, from)
  const lengthSq = along.lengthSq()
  return clouds.some((cloud) => {
    const radius = cloudRadius(cloud, time)
    if (radius <= 0) return false
    toCentre.subVectors(cloud.centre, from)
    const t = lengthSq > 0 ? THREE.MathUtils.clamp(toCentre.dot(along) / lengthSq, 0, 1) : 0
    return toCentre.addScaledVector(along, -t).lengthSq() < radius * radius
  })
}

/** Lancia una salva verso `bearing` (radianti, 0 = +Z) e toglie dall'elenco le nuvole svanite. */
export function launchSmoke(clouds: SmokeCloud[], from: THREE.Vector3, bearing: number, time: number): void {
  clouds.splice(0, clouds.length, ...clouds.filter((cloud) => time - cloud.born < SMOKE_SECONDS))
  for (const offset of FAN) {
    const angle = bearing + offset
    showCloud(clouds, new THREE.Vector3(from.x + Math.sin(angle) * DISTANCE, 3.2, from.z + Math.cos(angle) * DISTANCE), time)
  }
}

/** Apre una nuvola in `centre`: lanciata qui, o da un altro pilota. */
export function showCloud(clouds: SmokeCloud[], centre: THREE.Vector3, born: number): void {
  clouds.push({ centre, born })
  // Più fitto in basso, dove il fumo ristagna.
  spawnPuffs('smoke', centre, 9, { radius: 2.8, size: 4.2, rise: 0.25, life: SMOKE_SECONDS, alpha: 0.95, shade: 0.78 })
  spawnPuffs('smoke', along.set(centre.x, 0.8, centre.z), 4, { radius: 4, size: 4, rise: 0.1, life: SMOKE_SECONDS, alpha: 0.8, shade: 0.72 })
}
