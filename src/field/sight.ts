import type * as THREE from 'three'
import { useDestruction } from './destruction'
import { field, fieldLayout } from './fieldState'
import { fieldSolids, segmentBlocked } from './solids'

/** Lo scoppio in `from` arriva a uno dei punti `to`, o un muro della mappa li ripara tutti? Punti del mondo. */
export function blastReaches(from: THREE.Vector3, ...to: THREE.Vector3[]): boolean {
  const solids = fieldSolids(fieldLayout())
  const down = useDestruction.getState().down
  const { x, z } = field.centre
  return to.some((point) => !segmentBlocked(solids, from.x - x, from.y, from.z - z, point.x - x, point.y, point.z - z, down))
}
