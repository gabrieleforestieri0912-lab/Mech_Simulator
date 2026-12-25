import * as THREE from 'three'
import { DROP_ALTITUDE, dropPose, field, fieldLayout, type EnemyState } from './fieldState'

/* ============================================================================
 * Mech ostili portati in elicottero
 * Arrivano appesi sotto i loro elicotteri, da fuori mappa, e vengono calati a un
 * incrocio. Finché i cavi non si sganciano non combattono, ma si possono
 * colpire. Li disegna `Carriers` in `Helicopter.tsx`.
 * ========================================================================== */

/** Secondi dal primo avvistamento allo sgancio, e quanto dopo arriva il mech successivo. */
export const DELIVERY = { seconds: 26, every: 4 }
/** Da quanto lontano arriva il convoglio, unità: oltre la foschia, così non compare dal nulla. */
const APPROACH = 280
/** Distanza dal pilota a cui vengono calati, unità: in collaudo vicino, in battaglia a qualche isolato. */
const LANDING = { practice: [70, 125], battle: [115, 200] } as const

/** Gli incroci dove calare `count` mech: alla distanza giusta dal pilota e lontani fra loro. Coordinate della mappa. */
export function landingSpots(count: number, practice: boolean): Array<[number, number]> {
  const x = field.player.position.x - field.centre.x
  const z = field.player.position.z - field.centre.z
  const [near, far] = LANDING[practice ? 'practice' : 'battle']
  const reach = ([nx, nz]: [number, number]) => Math.hypot(nx - x, nz - z)
  const nodes = fieldLayout().nodes
  // Le due mappe hanno sempre abbastanza incroci attorno al pilota; se mancassero, si prendono i più lontani.
  const close = nodes.filter((node) => reach(node) >= near && reach(node) <= far)
  const pool = close.length >= count ? close : [...nodes].sort((a, b) => reach(b) - reach(a)).slice(0, Math.max(count, 4))
  const chosen = [pool[Math.floor(Math.random() * pool.length)]]
  while (chosen.length < count) {
    const gap = (node: [number, number]) => Math.min(...chosen.map(([cx, cz]) => Math.hypot(node[0] - cx, node[1] - cz)))
    chosen.push(pool.reduce((best, node) => (gap(node) > gap(best) ? node : best)))
  }
  return chosen
}

/** Il mech è ancora appeso ai cavi. */
export const hanging = (enemy: EnemyState): boolean => field.time < enemy.arrives

/** Porta il mech appeso dove dev'essere adesso; a fine discesa sta a terra nel suo incrocio. */
export function carry(enemy: EnemyState): void {
  const progress = THREE.MathUtils.clamp(1 - (enemy.arrives - field.time) / DELIVERY.seconds, 0, 1)
  dropPose(progress, enemy.heading, enemy.position, APPROACH)
  enemy.position.x += enemy.landing[0]
  enemy.position.z += enemy.landing[1]
  // Molto lontano il convoglio vola un po' più alto: passa sopra i palazzi del perimetro.
  if (progress < 0.3) enemy.position.y = DROP_ALTITUDE
}
