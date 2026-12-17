import { useMemo, useRef, type RefObject } from 'react'
import { useBeforePhysicsStep, useRapier, type RapierRigidBody } from '@react-three/rapier'
import type { LegPose } from '@/sim/legKinematics'
import type { MechRig } from '@/sim/rig'
import { createSuspensionSolver, stepSuspension, type SuspensionSolver } from '@/sim/suspensionSolver'
import { stepBus } from '@/lib/events'
import { SUSPENSION_QUERY } from './collision'

interface LegSuspensionOptions {
  body: RefObject<RapierRigidBody>
  rig: MechRig
  /** Altezza del baricentro da terra, metri. */
  comHeight: number
  pose: LegPose
  engineOn: boolean
  /** Massa del mecha, kg: decide quanto pesa il suono dei passi. */
  mass: number
  onFallen?: () => void
}

/**
 * Collega il risolutore delle sospensioni al motore fisico: a ogni passo
 * calcola e applica le forze delle gambe sul telaio e aggiorna la posa che il
 * modello 3D legge per piegare le gambe.
 * @returns lo stato del risolutore (serve a sapere se il mecha è caduto).
 */
export function useLegSuspension({ body, rig, comHeight, pose, engineOn, mass, onFallen }: LegSuspensionOptions): SuspensionSolver {
  const { rapier } = useRapier()
  const solver = useMemo(
    () => createSuspensionSolver(rig, new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), comHeight),
    [rapier, rig, comHeight]
  )
  const onFallenRef = useRef(onFallen)
  onFallenRef.current = onFallen
  /** Sollevamento di ogni gamba al passo precedente: quando torna a zero il piede ha toccato terra. */
  const lifted = useMemo(() => new Float32Array(rig.legs.length), [rig])

  useBeforePhysicsStep((world) => {
    const hull = body.current
    if (!hull) return
    if (stepSuspension(world, hull, rig, pose, solver, engineOn, SUSPENSION_QUERY)) onFallenRef.current?.()
    for (let leg = 0; leg < lifted.length; leg += 1) {
      const lift = solver.gait.lift[leg] ?? 0
      if (lifted[leg] > 0 && lift <= 0 && !solver.fallen) {
        // Dove si posa il piede: sotto la sua anca, mezzo passo avanti.
        const { x, y, z } = hull.translation()
        const side = rig.legs[leg].hip[0]
        const ahead = (pose.stride[leg] ?? 0) * rig.scale
        const { forward } = solver
        stepBus.emit({ position: [x + forward.z * side + forward.x * ahead, y, z - forward.x * side + forward.z * ahead], tons: mass / 1000 })
      }
      lifted[leg] = lift
    }
  })

  return solver
}
