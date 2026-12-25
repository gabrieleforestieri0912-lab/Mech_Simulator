import type { MountId } from '@/types/mecha'

/** Nome univoco del nodo di volata per baia + mount: il controllo del tiro lo cerca nella scena. */
export function muzzleName(bayId: number, mount: MountId): string {
  return `muzzle-bay${bayId}-${mount}`
}

/** Il gruppo di un'arma montata: lo si nasconde quando l'arma si stacca. */
export function weaponSlotName(bayId: number, mount: MountId): string {
  return `weapon-slot-${bayId}-${mount}`
}
