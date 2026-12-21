import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'

/* ============================================================================
 * Vista dell'intera stazione: geometria della camera, senza scena.
 * Il capannone è solo una parte della base: attorno ci sono le piattaforme, la
 * torre, la centrale, gli hangar gemelli e il muro di cinta (vedi
 * `StationExterior`). Qui stanno i confini della base e i limiti della camera
 * che la guarda dall'alto: si gira, si zooma e ci si sposta, ma l'occhio sta
 * sempre più in alto dell'edificio più alto, quindi non entra in un muro e non
 * va sotto il pavimento a nessun angolo.
 * ========================================================================== */

/** Il centro della base: il muro di cinta è un cerchio attorno a questo punto. */
export const STATION_CENTER: Vec3 = [0, 0, -80]
/** Raggio del muro di cinta, metri. Fuori ci sono solo prato e montagne. */
export const STATION_RADIUS = 300
/** Raggio entro cui sta tutto ciò che è costruito: capannone, piattaforme, torre, centrale, hangar gemelli, arena, monorotaia. */
export const STATION_CORE_RADIUS = 230
/** L'edificio più alto: il radar e il lampeggiante sopra la torre di controllo, metri. */
export const TALLEST_STRUCTURE = 64
/** Altezza minima dell'occhio: sopra la torre, con un margine. */
export const EYE_FLOOR = TALLEST_STRUCTURE + 8

/** Campo visivo largo: la base intera sta in inquadratura senza allontanarsi troppo. */
export const STATION_FOV = 55
/** Piano vicino e lontano: il più vicino è lontano dall'occhio, così la profondità regge a mezzo chilometro. */
export const STATION_NEAR = 6
export const STATION_FAR = 2400

/** Quanto ci si può avvicinare e allontanare dal punto guardato, metri. */
export const MIN_DISTANCE = 110
export const MAX_DISTANCE = 600

/** Angolo dalla verticale: quasi dall'alto, e al più 70° (il resto lo decide `maxPolarAt`). */
export const MIN_POLAR = 0.2
export const MAX_POLAR = 1.22

/** Inquadratura di partenza: dall'alto, in diagonale, dal lato della facciata. */
export const DEFAULT_AZIMUTH = 0.72
export const DEFAULT_POLAR = 1.05

/** Il punto guardato resta dentro un rettangolo che contiene il muro di cinta, a terra. */
export const TARGET_BOX = {
  min: [STATION_CENTER[0] - STATION_RADIUS, 0, STATION_CENTER[2] - STATION_RADIUS] as Vec3,
  max: [STATION_CENTER[0] + STATION_RADIUS, 0, STATION_CENTER[2] + STATION_RADIUS] as Vec3
}

/**
 * Angolo massimo dalla verticale a una certa distanza: tiene l'occhio a `EYE_FLOOR`
 * o più in alto. Da vicino bisogna guardare più dall'alto, da lontano si può radere.
 */
export function maxPolarAt(distance: number): number {
  if (distance <= EYE_FLOOR) return MIN_POLAR
  return THREE.MathUtils.clamp(Math.acos(EYE_FLOOR / distance), MIN_POLAR, MAX_POLAR)
}

/** Dove sta l'occhio, dato il punto guardato e la posizione sulla sfera attorno a lui. */
export function eyeAt(target: Vec3, azimuth: number, polar: number, distance: number): Vec3 {
  const horizontal = Math.sin(polar) * distance
  return [target[0] + Math.sin(azimuth) * horizontal, target[1] + Math.cos(polar) * distance, target[2] + Math.cos(azimuth) * horizontal]
}

/**
 * Distanza a cui un cerchio a terra attorno al centro della base sta tutto in
 * inquadratura con un po' di margine, dati campo visivo e proporzioni dello
 * schermo. Con il raggio di tutto ciò che è costruito dà la distanza di partenza.
 */
export function fitDistance(fov: number, aspect: number, radius = STATION_CORE_RADIUS, azimuth = DEFAULT_AZIMUTH, polar = DEFAULT_POLAR, margin = 0.92): number {
  const camera = new THREE.PerspectiveCamera(fov, aspect, STATION_NEAR, STATION_FAR)
  const target = new THREE.Vector3(...STATION_CENTER)
  const ring: THREE.Vector3[] = []
  for (let k = 0; k < 48; k += 1) {
    const a = (k / 48) * Math.PI * 2
    ring.push(new THREE.Vector3(STATION_CENTER[0] + Math.cos(a) * radius, 0, STATION_CENTER[2] + Math.sin(a) * radius))
  }
  const fits = (distance: number): boolean => {
    camera.position.set(...eyeAt(STATION_CENTER, azimuth, polar, distance))
    camera.lookAt(target)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    const point = new THREE.Vector3()
    return ring.every((corner) => {
      point.copy(corner).project(camera)
      return Math.abs(point.x) <= margin && Math.abs(point.y) <= margin && point.z < 1
    })
  }
  let low = MIN_DISTANCE
  let high = MAX_DISTANCE
  if (!fits(high)) return high
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2
    if (fits(mid)) high = mid
    else low = mid
  }
  return high
}
