import * as THREE from 'three'
import { WORLD_SCALE } from '@/lib/scale'
import { mergeSolids } from '../staticGeometry'
import { kitGeometry, type Kit } from './kit'

/* ============================================================================
 * Auto, furgoni e pick-up abbandonati nelle strade della mappa
 * I modelli vengono da Blender (`auto_civili.py`, dentro `arredi.glb`): ognuno
 * intero, con le sue varianti di carico, e in versione semplice per chi lo guarda
 * da lontano. La vernice la sceglie il posto in cui sta l'auto.
 * ========================================================================== */

/** Ingombro di un modello, unità: mezza larghezza (X), mezza lunghezza (Z) e cima, i più grandi fra le sue varianti, attorno all'origine dell'auto. */
export interface CarBounds {
  hw: number
  hd: number
  h: number
}

/** Misure e numero di varianti, lette dal file (la prova delle collisioni le confronta): così i solidi non lo aprono. */
const CARS: Record<string, CarBounds & { variants: number }> = {
  'car-compact': { hw: 0.2811, hd: 0.5735, h: 0.4552, variants: 1 },
  'car-coupe': { hw: 0.2988, hd: 0.6796, h: 0.3946, variants: 1 },
  'car-hatchback': { hw: 0.2907, hd: 0.6266, h: 0.4401, variants: 1 },
  'car-minivan': { hw: 0.3288, hd: 0.8311, h: 0.7629, variants: 2 },
  'car-offroad': { hw: 0.3043, hd: 0.6788, h: 0.6258, variants: 2 },
  'car-pickup': { hw: 0.3125, hd: 0.8311, h: 0.5647, variants: 6 },
  'car-sedan': { hw: 0.3016, hd: 0.7402, h: 0.4401, variants: 1 },
  'car-sport': { hw: 0.3152, hd: 0.7122, h: 0.3491, variants: 1 },
  'car-suv': { hw: 0.322, hd: 0.7478, h: 0.7182, variants: 2 },
  'car-wagon': { hw: 0.3016, hd: 0.7478, h: 0.4552, variants: 1 }
}

export const carModels = (): string[] => Object.keys(CARS)
export const carVariants = (model: string): number => CARS[model].variants
export const carBounds = (model: string): CarBounds => CARS[model]

/** La variante di chi la guarda da lontano. */
export const FAR = -1

export interface CarPlacement {
  model: string
  variant: number
  x: number
  z: number
  yaw: number
  /** Tinta della vernice. */
  paint: THREE.Color
  /** Per quanto si moltiplicano tutti i colori: un'auto bruciata tiene appena un'ombra. */
  tone: number
}

/** Fonde le auto in una geometria sola; `solidStarts` dice dove comincia ognuna. */
export function mergeCars(kit: Kit, cars: CarPlacement[]): THREE.BufferGeometry {
  const scale = 1 / WORLD_SCALE
  return mergeSolids(
    cars.map(({ model, variant, x, z, yaw, paint, tone }) => ({
      geometry: kitGeometry(kit, `${model}-${variant === FAR ? 'lontana' : variant}`, [scale, scale, scale], paint, tone),
      position: [x, 0, z],
      rotation: [0, yaw, 0],
      color: '#ffffff'
    }))
  )
}

/** Vernici stinte dal sole e dalla polvere: l'auto ne prende una dal suo posto, senza toccare il resto della mappa. */
const PAINTS = ['#a8322a', '#b9b6ae', '#2c2f33', '#3b4c5c', '#8f8a78', '#4d5547', '#b59a3a', '#2f6f73', '#7a3128', '#5a6b8c', '#8d8f8c', '#6b4a2f']

/** Numero in [0, 1) che dipende solo dal posto e da `salt`: stabile da una partita all'altra. */
export function placeHash(x: number, z: number, salt = 0): number {
  return Math.abs(Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453) % 1
}

export function paintFor(x: number, z: number): THREE.Color {
  const base = new THREE.Color(PAINTS[Math.floor(placeHash(x, z, 1) * PAINTS.length)])
  // Un po' più chiara o più scura, sbiadita verso il grigio, con un velo di polvere che schiarisce quelle scure.
  const fade = 0.5 + placeHash(x, z, 2) * 0.25
  const gray = (base.r + base.g + base.b) / 3
  return base.lerp(new THREE.Color(gray, gray, gray), 0.42).multiplyScalar(fade).addScalar(0.07)
}
