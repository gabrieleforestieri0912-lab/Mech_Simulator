import type { MountId } from '@/types/mecha'

/** Nome univoco del muzzle per baia + hardpoint (usato dal raycast dei colpi). */
export function muzzleName(bayId: number, mount: MountId): string {
  return `muzzle-bay${bayId}-${mount}`
}

export function mechaRootName(bayId: number): string {
  return `mecha-bay${bayId}`
}
