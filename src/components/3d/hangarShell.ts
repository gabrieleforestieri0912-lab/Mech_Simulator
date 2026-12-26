import type { MechClass } from '@/types/mecha'

/**
 * Misure del capannone, metri: le usano l'interno (`HangarEnvironment`) e chi lo
 * disegna da fuori (`StationExterior`). Il portone del Titan è sulla parete di fondo.
 */
export const HALF_WIDTH = 32
export const BACK = -24
export const FRONT = 56
export const HEIGHT = 17
export const DOOR_HALF = 8
export const DOOR_HEIGHT = 13

/** L'occhio della panoramica sta fuori, oltre la parete di fondo? Dalla vista della stazione, molto più in alto, no. */
export const behindBackWall = (camera: { position: { y: number; z: number } }): boolean => camera.position.z < BACK + 1 && camera.position.y < HEIGHT

/** Quota del carroponte. */
export const CRANE_Y = 13.3

/** Piani di un ponteggio: uno ogni due metri e mezzo, da stare in piedi. */
export const GANTRY_DECKS = 5

/** Dove stanno i due ponteggi di servizio, nel sistema della baia: le stesse misure di `ponteggi` in `hangar.py`, la squadra ci sta in piedi. */
export function gantryLayout(mechClass: MechClass): { x: number; z: number; half: number; height: number } {
  const k = mechClass === 'titan' ? 1.55 : 1
  return { x: 3.2 * k, z: -1.5 * k, half: 0.5, height: 3.7 * k }
}
