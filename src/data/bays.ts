import type { BayId, BayLayout, Vec3 } from '@/types/mecha'

/**
 * Geometria dell'hangar: 5 baie disposte ad arco, tutte rivolte verso il
 * corridoio centrale. Le telecamere e i target usano questa stessa sorgente
 * di verità, quindi niente riferimenti hard-coded sparsi nel renderer.
 */
export const BAY_LAYOUTS: BayLayout[] = [
  { id: 1, name: 'BAY 01', sector: 'A-01', position: [-20, 0, -2], yaw: 0.38 },
  { id: 2, name: 'BAY 02', sector: 'A-02', position: [-10, 0, 1], yaw: 0.2 },
  { id: 3, name: 'BAY 03', sector: 'A-03', position: [0, 0, 2.5], yaw: 0 },
  { id: 4, name: 'BAY 04', sector: 'A-04', position: [10, 0, 1], yaw: -0.2 },
  { id: 5, name: 'BAY 05', sector: 'A-05', position: [20, 0, -2], yaw: -0.38 }
]

export const PLATFORM_TOP = 0.36
export const TARGET_LOCAL_OFFSET: Vec3 = [0, 0, 12.5]
export const TARGET_CENTER_Y = 2.7

export function getBayLayout(id: BayId): BayLayout {
  return BAY_LAYOUTS.find((bay) => bay.id === id) ?? BAY_LAYOUTS[2]
}

const cos = Math.cos
const sin = Math.sin

/** Ruota un punto locale (X,Y,Z) attorno all'asse Y e lo somma alla baia. */
export function bayLocalToWorld(id: BayId, local: Vec3): Vec3 {
  const bay = getBayLayout(id)
  const [x, y, z] = local
  const c = cos(bay.yaw)
  const s = sin(bay.yaw)
  return [bay.position[0] + x * c + z * s, bay.position[1] + y, bay.position[2] - x * s + z * c]
}

/** Direzione locale (X,Y,Z) ruotata dalla baia, senza traslazione. */
export function bayLocalDirection(id: BayId, local: Vec3): Vec3 {
  const bay = getBayLayout(id)
  const [x, y, z] = local
  const c = cos(bay.yaw)
  const s = sin(bay.yaw)
  return [x * c + z * s, y, -x * s + z * c]
}

export function targetWorldPosition(id: BayId): Vec3 {
  return bayLocalToWorld(id, [TARGET_LOCAL_OFFSET[0], TARGET_CENTER_Y, TARGET_LOCAL_OFFSET[2]])
}
