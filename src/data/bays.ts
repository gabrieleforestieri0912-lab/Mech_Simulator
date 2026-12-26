import type { BayId, BayLayout, MechClass, Vec3 } from '@/types/mecha'

/**
 * Geometria dell'hangar: cinque baie standard a ferro di cavallo, con le due
 * esterne arretrate ai fianchi del Titan, che sta al centro dietro la fila.
 * Camere, bersagli e collider leggono tutti da qui.
 */
export const BAY_LAYOUTS: BayLayout[] = [
  { id: 1, name: 'Baia 01', position: [-17.5, 0, -4.5], yaw: 0.22, mechClass: 'standard', platformRadius: 4.6, targetDistance: 12.5 },
  { id: 2, name: 'Baia 02', position: [-9.5, 0, 1.2], yaw: 0.12, mechClass: 'standard', platformRadius: 4.6, targetDistance: 12.5 },
  { id: 3, name: 'Baia 03', position: [0, 0, 3.5], yaw: 0, mechClass: 'standard', platformRadius: 4.6, targetDistance: 12.5 },
  { id: 4, name: 'Baia 04', position: [9.5, 0, 1.2], yaw: -0.12, mechClass: 'standard', platformRadius: 4.6, targetDistance: 12.5 },
  { id: 5, name: 'Baia 05', position: [17.5, 0, -4.5], yaw: -0.22, mechClass: 'standard', platformRadius: 4.6, targetDistance: 12.5 },
  { id: 6, name: 'Baia Titan', position: [0, 0, -11.5], yaw: 0, mechClass: 'titan', platformRadius: 7.2, targetDistance: 28 }
]

export const BAY_IDS: BayId[] = BAY_LAYOUTS.map((bay) => bay.id)
export const DEFAULT_BAY: BayId = 3
/** All'inizio c'è un solo mech, in questa baia: il SENTINEL, di serie e senza avvisi. Le altre si riempiono comprando o importando. */
export const START_BAY: BayId = 4

/** Fattore di scala lineare di ogni classe rispetto alla scala di progetto dei pezzi. */
export const MECH_CLASS_SCALE: Record<MechClass, number> = { standard: 1, titan: 1.6 }

export const PLATFORM_TOP = 0.36
export const DEFAULT_TARGET_DISTANCE = 12.5
export const TARGET_CENTER_Y = 2.7

export function isBayId(value: unknown): value is BayId {
  return BAY_IDS.includes(value as BayId)
}

export function getBayLayout(id: BayId): BayLayout {
  return BAY_LAYOUTS.find((bay) => bay.id === id) ?? BAY_LAYOUTS[DEFAULT_BAY - 1]
}

/**
 * Sigla della baia così come è verniciata a terra e scritta nelle schede:
 * due cifre per le baie normali, `T` per quella del Titan.
 */
export function bayLabel(id: BayId): string {
  return getBayLayout(id).mechClass === 'titan' ? 'T' : String(id).padStart(2, '0')
}

/** Posizione del bersaglio di collaudo nel sistema della baia. */
export function targetLocalOffset(id: BayId): Vec3 {
  return [0, 0, getBayLayout(id).targetDistance]
}

/** Ruota un punto locale (X,Y,Z) attorno all'asse Y e lo somma alla baia. */
export function bayLocalToWorld(id: BayId, local: Vec3): Vec3 {
  const bay = getBayLayout(id)
  const [x, y, z] = local
  const c = Math.cos(bay.yaw)
  const s = Math.sin(bay.yaw)
  return [bay.position[0] + x * c + z * s, bay.position[1] + y, bay.position[2] - x * s + z * c]
}

