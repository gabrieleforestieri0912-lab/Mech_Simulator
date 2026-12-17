import { useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/* ============================================================================
 * Moti secondari: pezzi che rispondono a ciò che fa il mech, non a un copione.
 * ========================================================================== */

/** Rigidezza e smorzamento di una frusta d'acciaio: circa 1,6 Hz, si ferma in due secondi. */
const WHIP = { stiffness: 100, damping: 2.4, gain: 0.5, limit: 0.45 }

/**
 * Antenne a frusta: si piegano all'indietro quando la base accelera e poi
 * oscillano. Legge l'accelerazione dal movimento del nodo nel mondo, quindi
 * vale per passi, rinculi, urti e virate senza che nessuno glielo dica.
 */
export function useWhip(ref: RefObject<THREE.Object3D>): void {
  const state = useMemo(
    () => ({ position: new THREE.Vector3(), last: new THREE.Vector3(), velocity: new THREE.Vector3(), previous: new THREE.Vector3(), pull: new THREE.Vector3(), turn: new THREE.Quaternion(), angle: [0, 0], rate: [0, 0], frames: 0 }),
    []
  )
  useFrame((_, rawDelta) => {
    const node = ref.current
    if (!node?.parent || rawDelta <= 0) return
    const delta = Math.min(rawDelta, 1 / 20)
    node.parent.getWorldPosition(state.position)
    state.velocity.subVectors(state.position, state.last).divideScalar(delta)
    state.last.copy(state.position)
    state.pull.subVectors(state.velocity, state.previous).divideScalar(delta).clampLength(0, 25)
    state.previous.copy(state.velocity)
    state.frames += 1
    // I primi fotogrammi servono solo a sapere dove sta: non sono un'accelerazione.
    if (state.frames < 3) return
    state.pull.applyQuaternion(node.parent.getWorldQuaternion(state.turn).invert())
    const push = [-state.pull.z, state.pull.x]
    for (let axis = 0; axis < 2; axis += 1) {
      state.rate[axis] += (push[axis] * WHIP.gain - WHIP.stiffness * state.angle[axis] - WHIP.damping * state.rate[axis]) * delta
      state.angle[axis] = THREE.MathUtils.clamp(state.angle[axis] + state.rate[axis] * delta, -WHIP.limit, WHIP.limit)
    }
    node.rotation.set(state.angle[0], 0, state.angle[1])
  })
}

/** Esegue `run` a ogni fotogramma. Messo per primo fra i fratelli, passa prima di loro. */
export function OnFrame({ run }: { run: () => void }) {
  useFrame(run)
  return null
}
