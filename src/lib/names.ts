import type { MountId } from '@/types/mecha'

/** Nome univoco del nodo di volata per baia + mount: il controllo del tiro lo cerca nella scena. */
export function muzzleName(bayId: number, mount: MountId): string {
  return `muzzle-bay${bayId}-${mount}`
}
