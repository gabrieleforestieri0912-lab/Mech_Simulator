import { useRef, type RefObject } from 'react'
import { RigidBody, useBeforePhysicsStep, useRapier, useRevoluteJoint, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import type { MassElement } from '@/sim/massModel'
import type { ArmRig, MechRig } from '@/sim/rig'
import type { SuspensionSolver } from '@/sim/suspensionSolver'
import type { ArmsPart, BayState, Vec3 } from '@/types/mecha'
import { MechaArm } from '../MechaModel'
import { field } from '@/field/fieldState'
import { MassCollider } from './MassCollider'
import type { FireControl } from './useFireControl'

/** Frequenza propria del servo di spalla, Hz: quanto in fretta l'arma torna in mira. */
const SERVO_FREQUENCY = 2.2
/** Escursione consentita attorno alla posa di tiro, radianti. */
const SHOULDER_LIMITS: [number, number] = [-0.5, 1.0]
/** Angolo del fendente: positivo = l'avambraccio cala verso il basso. */
const MELEE_SWING_ANGLE = 0.85
const PITCH_AXIS: Vec3 = [1, 0, 0]
const ORIGIN: Vec3 = [0, 0, 0]

interface PhysicsArmProps {
  bay: BayState
  rig: MechRig
  arm: ArmRig
  arms: ArmsPart
  hull: RefObject<RapierRigidBody>
  body: RefObject<RapierRigidBody>
  elements: MassElement[]
  /** Posa iniziale nel mondo. */
  position: Vec3
  yaw: number
  control: FireControl
  suspension: SuspensionSolver
  mission?: boolean
  onCollider?: (id: string, collider: RapierCollider | null) => void
}

const PLAYER_ARMS = { [-1]: { kind: 'player', part: 'arm', side: -1 }, 1: { kind: 'player', part: 'arm', side: 1 } } as const

/**
 * Braccio come corpo rigido proprio, incernierato alla spalla.
 * Il giunto rotoidale ha un servo in posizione (molla-smorzatore): tiene l'arma
 * in mira, cede sotto il rinculo e la riporta in linea. `recoilAbsorb` del
 * catalogo è il rapporto di smorzamento di quel servo.
 */
export function PhysicsArm({ bay, rig, arm, arms, hull, body, elements, position, yaw, control, suspension, mission = false, onCollider }: PhysicsArmProps) {
  const { rapier } = useRapier()
  const joint = useRevoluteJoint(hull, body, [arm.pivot, ORIGIN, PITCH_AXIS, SHOULDER_LIMITS])
  const configured = useRef(false)
  const carrier = arm.side === -1 ? 'leftArm' : 'rightArm'

  useBeforePhysicsStep(() => {
    const servo = joint.current
    if (!servo) return
    if (!configured.current) {
      // Guadagni normalizzati sulla massa: lo stesso servo vale per braccia leggere e pesanti.
      servo.configureMotorModel(rapier.MotorModel.AccelerationBased)
      configured.current = true
    }
    const omega = 2 * Math.PI * SERVO_FREQUENCY
    const dampingRatio = 0.25 + arms.recoilAbsorb * 0.75
    if (suspension.fallen) {
      // A terra gli attuatori sono in protezione: il braccio resta frenato ma non spinge.
      servo.configureMotorPosition(0, 0, 2 * dampingRatio * omega)
      return
    }
    const swinging = (control.swingUntil.current[carrier] ?? 0) > control.clock.current
    servo.configureMotorPosition(swinging ? MELEE_SWING_ANGLE : 0, omega * omega, 2 * dampingRatio * omega)
  })

  return (
    <RigidBody ref={body} position={position} rotation={[0, yaw, 0]} colliders={false} linearDamping={0.05} angularDamping={0.2} canSleep={false} ccd userData={mission ? PLAYER_ARMS[arm.side] : undefined}>
      {elements.map((element) => (
        <MassCollider key={element.id} element={element} origin={arm.pivot} onCollider={onCollider} />
      ))}
      <MechaArm loadout={bay.loadout} bayId={bay.id} rig={rig} arm={arm} aimAt={mission ? field.player.aimPoint : undefined} />
    </RigidBody>
  )
}
