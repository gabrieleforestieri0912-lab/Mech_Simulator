import type { RapierRigidBody } from '@react-three/rapier'
import type * as THREE from 'three'

/** Oltre questa velocità il corpo non spinge: è una correzione della rete, non un passo. */
const PUSH_SPEED = 12
/** Oltre questo scarto il corpo si sposta di colpo invece di inseguire. */
const SNAP = 3

/**
 * Porta un corpo cinematico dove si vede il suo mech. A chi lo tocca trasmette la velocità
 * con cui si sposta: un salto della rete scaglierebbe via il mech del pilota.
 */
export function moveBody(body: RapierRigidBody | null, to: THREE.Vector3, shown: boolean, delta: number): void {
  if (!body) return
  const from = body.translation()
  const dx = to.x - from.x
  const dz = to.z - from.z
  const distance = Math.hypot(dx, dz)
  if (!shown || distance > SNAP) {
    body.setTranslation({ x: to.x, y: 0, z: to.z }, true)
    return
  }
  const share = Math.min(1, (PUSH_SPEED * delta) / Math.max(1e-6, distance))
  body.setNextKinematicTranslation({ x: from.x + dx * share, y: 0, z: from.z + dz * share })
}
