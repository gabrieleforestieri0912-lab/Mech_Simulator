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
