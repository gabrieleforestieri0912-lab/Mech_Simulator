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

/**
 * Molla del busto sulla ralla. Migliaia di tonnellate su un cuscinetto: due battute ogni tre secondi, smorzata
 * a meno di metà del critico, quindi parte dopo il bacino, lo supera e si assesta.
 */
const TORSO = { stiffness: 18, damping: 3.2, leanGain: 0.006, leanLimit: 0.05 }

export interface TorsoInertia {
  /** Ritardo del busto rispetto al bacino, radianti. */
  yaw: number
  /** Beccheggio: si siede quando il mech parte, si inchina quando frena. */
  lean: number
}

/** Un passo della molla: `turned` è quanto ha girato il bacino, `surge` l'accelerazione lungo lo scafo in m/s². */
export function stepTorso(state: TorsoInertia & { yawRate: number; leanRate: number }, turned: number, surge: number, limit: number, delta: number): void {
  // Il bacino gira sotto il busto, che per inerzia resta dov'era.
  state.yaw = THREE.MathUtils.clamp(state.yaw - turned, -limit, limit)
  const steps = Math.max(1, Math.ceil(delta / 0.01))
  const dt = delta / steps
  const lean = THREE.MathUtils.clamp(-surge * TORSO.leanGain, -TORSO.leanLimit, TORSO.leanLimit)
  for (let k = 0; k < steps; k += 1) {
    state.yawRate += (-TORSO.stiffness * state.yaw - TORSO.damping * state.yawRate) * dt
    state.yaw += state.yawRate * dt
    state.leanRate += (TORSO.stiffness * (lean - state.lean) - TORSO.damping * state.leanRate) * dt
    state.lean += state.leanRate * dt
  }
}

/** Inerzia del busto letta dal movimento del nodo: vale per ogni mech, in hangar e in missione. */
export function useTorsoInertia(ref: RefObject<THREE.Object3D>, limit: number): TorsoInertia {
  const state = useMemo(() => ({ yaw: 0, lean: 0, yawRate: 0, leanRate: 0, heading: 0, x: 0, z: 0, speed: 0, surge: 0, frames: 0 }), [])
  useFrame((_, rawDelta) => {
    const parent = ref.current?.parent
    if (!parent || rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.05)
    const m = parent.matrixWorld.elements
    const heading = Math.atan2(m[8], m[10])
    const turned = Math.atan2(Math.sin(heading - state.heading), Math.cos(heading - state.heading))
    const along = ((m[12] - state.x) * Math.sin(heading) + (m[14] - state.z) * Math.cos(heading)) / delta
    state.heading = heading
    state.x = m[12]
    state.z = m[14]
    state.frames += 1
    // All'inizio, e quando il mech viene spostato di peso, non è un movimento.
    if (state.frames < 3 || Math.abs(along) > 25) return
    const before = state.speed
    state.speed += (along - state.speed) * Math.min(1, delta * 8)
    state.surge += ((state.speed - before) / delta - state.surge) * Math.min(1, delta * 8)
    stepTorso(state, turned, state.surge, limit, delta)
  })
  return state
}

/** Esegue `run` a ogni fotogramma. Messo per primo fra i fratelli, passa prima di loro. */
export function OnFrame({ run }: { run: () => void }) {
  useFrame(run)
  return null
}
