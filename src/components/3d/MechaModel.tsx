import { memo, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { getArms, getChassis, getElectronics, getLegs, getWeapon } from '@/data/partsCatalog'
import { getPalette, weaponFinish } from '@/lib/palette'
import { muzzleName } from '@/lib/names'
import type { LegPose } from '@/sim/legKinematics'
import type { ArmRig, MechRig } from '@/sim/rig'
import { gravityScale } from '@/sim/ballistics'
import type { BayId, Loadout, MountId, WeaponPart } from '@/types/mecha'
import { ArmModel } from './parts/ArmModel'
import { ChassisModel } from './parts/ChassisModel'
import { ElectronicsModel } from './parts/ElectronicsModel'
import { LegsModel } from './parts/LegsModel'
import { useTorsoInertia } from './parts/motion'
import { Segment } from './StaticBatch'
import { WeaponModel } from './parts/WeaponModel'
import { HAND_LIMITS, WeaponMount } from './parts/WeaponMount'
import { SkinMuzzle, SkinPiece } from './parts/SkinParts'
import { SKINS, skinSide } from '@/data/skins'

const DORSAL_MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder']

/** Il gruppo di un'arma montata, per nasconderla quando il pilota la sgancia. */
export function weaponSlotName(bayId: BayId, mount: MountId): string {
  return `weapon-slot-${bayId}-${mount}`
}

interface MechaModelProps {
  loadout: Loadout
  bayId: BayId
  rig: MechRig
  pose: LegPose
  /** In collaudo le braccia vivono in corpi rigidi propri e vengono disegnate lì. */
  showArms?: boolean
  /** Punto da inquadrare con le armi, aggiornato da fuori: in missione le armi lo seguono. */
  aimAt?: THREE.Vector3
}

/**
 * Modello modulare completo. Non conosce la fisica: riceve loadout, rig e posa
 * delle gambe e compone i pezzi procedurali nelle posizioni decise dal rig.
 * I pezzi sono disegnati alla scala di progetto (`rig.design`) dentro un gruppo
 * ingrandito di `rig.scale`: un Titan è lo stesso disegno, più grande.
 * Lo scafo e ogni parte mobile sono `Segment`, cioè pezzi rigidi che il
 * collaudo disegna come batch separati.
 * È memoizzato: sono centinaia di mesh, e fuoco, stress e motori non devono
 * farle ricalcolare.
 */
export const MechaModel = memo(function MechaModel({ loadout, bayId, rig, pose, showArms = true, aimAt }: MechaModelProps) {
  const palette = useMemo(() => getPalette(loadout.paint), [loadout.paint])
  const chassis = getChassis(loadout.chassisId)
  const legs = getLegs(loadout.legsId)
  const electronics = getElectronics(loadout.electronicsId)

  if (!chassis || !legs) return <PlaceholderFrame bayId={bayId} />
  const design = rig.design

  return (
    <Segment name={`mecha-bay${bayId}`} scale={rig.scale}>
      <LegsModel legs={legs} rig={design} palette={palette} pose={pose} />
      <UpperBody pose={pose} pivot={design.hipHeight}>
        {/* Il reattore è dentro lo scafo: non si disegna. */}
        <ChassisModel chassis={chassis} rig={design} palette={palette} callsign={loadout.callsign} pose={pose} />
        {electronics && !chassis.skin && <ElectronicsModel electronics={electronics} rig={design} palette={palette} />}

        {DORSAL_MOUNTS.map((mount) => {
          const hardpoint = chassis.hardpoints.find((entry) => entry.id === mount)
          if (!hardpoint) return null
          const weapon = getWeapon(loadout.weapons[mount])
          // Scafo importato: l'arma dorsale è il lanciatore del modello, che brandeggia e spara da sé.
          if (chassis.skin && SKINS[chassis.skin].podMuzzle) {
            const side = mount === 'leftShoulder' ? -1 : 1
            return (
              <WeaponMount key={mount} bare position={design.mounts[mount].position} aim={design.mounts[mount].aim} palette={palette} aimAt={aimAt} slotName={weaponSlotName(bayId, mount)} muzzleSpeed={fallingSpeed(weapon)}>
                <SkinPiece skin={chassis.skin} piece={`pod-${skinSide(side)}`} />
                {weapon ? <SkinMuzzle name={muzzleName(bayId, mount)} position={SKINS[chassis.skin].podMuzzle ?? [0, 0, 0]} color={weapon.tracerColor} /> : null}
              </WeaponMount>
            )
          }
          return (
            <WeaponMount key={mount} position={design.mounts[mount].position} aim={design.mounts[mount].aim} cradle palette={palette} size={hardpoint.size} aimAt={aimAt} slotName={weaponSlotName(bayId, mount)} muzzleSpeed={fallingSpeed(weapon)}>
              {weapon ? <WeaponModel weapon={weapon} palette={weaponFinish(weapon.id)} muzzleName={muzzleName(bayId, mount)} /> : null}
            </WeaponMount>
          )
        })}

        {showArms &&
          design.arms.map((arm) => (
            <group key={arm.side} position={arm.pivot}>
              <MechaArm loadout={loadout} bayId={bayId} rig={design} arm={arm} aimAt={aimAt} />
            </group>
          ))}
      </UpperBody>
    </Segment>
  )
})

/**
 * Tutto ciò che sta sopra la ralla. In marcia si carica sulla gamba in appoggio:
 * pochi centimetri e poco più di un grado, presi dalla posa delle gambe. Sulla
 * piattaforma dell'hangar, che gli gira sotto, resta indietro e poi si assesta
 * (`useTorsoInertia`). Quando cammina è il contrario: gira prima il busto, e le
 * gambe lo raggiungono a passi (vedi `gait.ts`).
 */
function UpperBody({ pose, pivot, children }: { pose: LegPose; pivot: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  const inertia = useTorsoInertia(ref, 0.03)
  useFrame(() => {
    ref.current?.position.set(pose.sway[0], pivot + pose.sway[1], 0)
    ref.current?.rotation.set(inertia.lean, pose.planted ? 0 : inertia.yaw, pose.sway[2])
  })
  return (
    <group ref={ref} position={[0, pivot, 0]}>
      <Segment position={[0, -pivot, 0]}>{children}</Segment>
    </group>
  )
}

/** Velocità dei colpi che cadono per gravità, per l'alzo dei servocomandi. */
function fallingSpeed(weapon: WeaponPart | undefined): number {
  return weapon && gravityScale(weapon) > 0 ? weapon.projectileSpeed : 0
}

interface MechaArmProps {
  loadout: Loadout
  bayId: BayId
  rig: MechRig
  arm: ArmRig
  aimAt?: THREE.Vector3
}

/**
 * Un braccio con la sua arma, con origine nel perno della spalla.
 * Accetta il braccio di un rig qualunque e lo disegna alla scala di quel rig.
 */
export const MechaArm = memo(function MechaArm({ loadout, bayId, rig, arm, aimAt }: MechaArmProps) {
  const palette = useMemo(() => getPalette(loadout.paint), [loadout.paint])
  const arms = getArms(loadout.armsId)
  if (!arms) return null
  const mount: MountId = arm.side === -1 ? 'leftHand' : 'rightHand'
  const weapon = getWeapon(loadout.weapons[mount])

  const drawn = rig.design.arms.find((entry) => entry.side === arm.side) ?? arm

  if (arms.skin && SKINS[arms.skin].gunMuzzle) {
    // L'arma da braccio è quella del modello: si punta con il servo e spara dalla sua canna.
    return (
      <Segment scale={rig.scale}>
        <ArmModel arms={arms} rig={drawn} palette={palette}>
          <WeaponMount bare aim={rig.mounts[mount].aim} palette={palette} aimAt={aimAt} limits={HAND_LIMITS} slotName={weaponSlotName(bayId, mount)} muzzleSpeed={fallingSpeed(weapon)}>
            <SkinPiece skin={arms.skin} piece={`gun-${skinSide(arm.side)}`} />
            {weapon ? <SkinMuzzle name={muzzleName(bayId, mount)} position={[0, 0, SKINS[arms.skin].gunMuzzle ?? 0]} color={weapon.tracerColor} /> : null}
          </WeaponMount>
        </ArmModel>
      </Segment>
    )
  }

  return (
    <Segment scale={rig.scale}>
      <ArmModel arms={arms} rig={drawn} palette={palette}>
        <WeaponMount aim={rig.mounts[mount].aim} palette={palette} size="medium" aimAt={aimAt} limits={HAND_LIMITS} slotName={weaponSlotName(bayId, mount)} muzzleSpeed={fallingSpeed(weapon)}>
          {weapon ? <WeaponModel weapon={weapon} palette={weaponFinish(weapon.id)} muzzleName={muzzleName(bayId, mount)} /> : null}
        </WeaponMount>
      </ArmModel>
    </Segment>
  )
})

/** Sagoma di cortesia mostrata se il loadout non ha telaio o gambe validi. */
function PlaceholderFrame({ bayId }: { bayId: BayId }) {
  return (
    <group name={`mecha-bay${bayId}`}>
      <mesh position={[0, 1.4, 0]} castShadow>
        <boxGeometry args={[1.4, 2.4, 0.9]} />
        <meshStandardMaterial color="#3a4149" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[1.6, 0.4, 1.2]} />
        <meshStandardMaterial color="#1c2126" metalness={0.7} roughness={0.5} />
      </mesh>
    </group>
  )
}
