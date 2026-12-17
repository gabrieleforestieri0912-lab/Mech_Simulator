import type { Camera } from 'three'
import { getBayLayout } from '@/data/bays'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'

/* ============================================================================
 * Piattaforme girevoli
 * Di quanto è girata ogni baia rispetto alla sua posizione di riposo. La scrive
 * il mech acceso (`IdleMecha`), la leggono piattaforma, mech fermo e tecnici,
 * così quando si cambia baia nessuno salta al suo posto: tutti tornano piano.
 * ========================================================================== */

const turned = new Map<BayId, number>()

export function bayTurn(id: BayId): number {
  return turned.get(id) ?? 0
}

export function setBayTurn(id: BayId, yaw: number): void {
  turned.set(id, yaw)
}

/** Con una baia aperta si vede solo il suo mech: chi sta fra lui e la camera si toglie di mezzo. */
export function blocksView(id: BayId, camera: Camera): boolean {
  const { activeBay, cameraMode } = useHangarStore.getState()
  if (cameraMode !== 'bay' || id === activeBay) return false
  const distance = (bay: BayId) => {
    const [x, , z] = getBayLayout(bay).position
    return Math.hypot(camera.position.x - x, camera.position.z - z)
  }
  return distance(id) < distance(activeBay) - 1
}

/** Orientamento della baia nel mondo, rotazione compresa. */
export function bayYaw(id: BayId): number {
  return getBayLayout(id).yaw + bayTurn(id)
}
