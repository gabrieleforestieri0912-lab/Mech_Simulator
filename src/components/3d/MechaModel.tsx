import { useMemo } from 'react'
import { getArms, getChassis, getLegs, getReactor, getWeapon } from '@/data/partsCatalog'
import { getPalette } from '@/lib/palette'
import { muzzleName } from '@/lib/names'
import type { Loadout, MountId, Vec3 } from '@/types/mecha'
import { ArmModel } from './parts/ArmModel'
import { ChassisModel } from './parts/ChassisModel'
import { LegsModel } from './parts/LegsModel'
import { ReactorModel } from './parts/ReactorModel'
import { WeaponModel } from './parts/WeaponModel'

export type ArmsVisibility = 'both' | 'none' | 'left' | 'right'

interface MechaModelProps {
  loadout: Loadout
  bayId: number
  engineOn?: boolean
  fireTick?: number
  sag?: number
  showArms?: ArmsVisibility
  dim?: boolean
}

const SHOULDER_MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder']
const HAND_MOUNTS: MountId[] = ['leftHand', 'rightHand']

/**
 * Modello modulare completo. Non conosce la fisica: riceve il loadout e
 * compone i pezzi procedurali. In modalità test viene spezzato in torso +
 * braccia, ciascuno agganciato a un corpo Rapier separato.
 */
export function MechaModel({
  loadout,
  bayId,
  engineOn = false,
  fireTick = 0,
  sag = 0,
  showArms = 'both',
  dim = false
}: MechaModelProps) {
  const palette = useMemo(() => getPalette(loadout.paint), [loadout.paint])
  const chassis = getChassis(loadout.chassisId)
  const legs = getLegs(loadout.legsId)
  const arms = getArms(loadout.armsId)
  const reactor = getReactor(loadout.reactorId)

  const shoulderWeapons = useMemo(() => {
    const result: Partial<Record<MountId, ReturnType<typeof getWeapon>>> = {}
    for (const mount of SHOULDER_MOUNTS) {
      const weaponId = loadout.weapons[mount] ?? null
      const weapon = getWeapon(weaponId)
      if (weapon) result[mount] = weapon
    }
    return result
  }, [loadout.weapons])

  const handWeapons = useMemo(() => {
    const result: Partial<Record<MountId, ReturnType<typeof getWeapon>>> = {}
    for (const mount of HAND_MOUNTS) {
      const weaponId = loadout.weapons[mount] ?? null
      const weapon = getWeapon(weaponId)
      if (weapon) result[mount] = weapon
    }
    return result
  }, [loadout.weapons])

  if (!chassis || !legs) {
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

  const [width, , depth] = chassis.silhouette.torso
  const shoulderY = chassis.silhouette.shoulderY
  const halfWidth = width / 2
  const shoulderX = halfWidth + 0.44
  const reactorPosition: Vec3 = [0, shoulderY - 0.25, -depth / 2 - 0.18]

  const renderLeft = showArms === 'both' || showArms === 'left'
  const renderRight = showArms === 'both' || showArms === 'right'

  return (
    <group name={`mecha-bay${bayId}`}>
      <LegsModel legs={legs} palette={palette} engineOn={engineOn} sag={sag} />
      <ChassisModel chassis={chassis} palette={palette} callsign={loadout.callsign} dim={dim} />
      {reactor && <ReactorModel reactor={reactor} palette={palette} position={reactorPosition} />}

      {/* Armi su hardpoint di spalla */}
      {SHOULDER_MOUNTS.map((mount) => {
        const weapon = shoulderWeapons[mount]
        if (!weapon) return null
        const side = mount === 'leftShoulder' ? -1 : 1
        return (
          <group key={mount} position={[side * shoulderX, shoulderY + 0.02, 0.16]}>
            <WeaponModel
              weapon={weapon}
              palette={palette}
              fireTick={fireTick}
              muzzleName={muzzleName(bayId, mount)}
            />
          </group>
        )
      })}

      {/* Braccia modulari con arma in mano */}
      {arms && renderLeft && (
        <group position={[-shoulderX, shoulderY, 0.05]}>
          <ArmModel
            side={-1}
            arms={arms}
            palette={palette}
            weapon={handWeapons.leftHand}
            weaponMuzzleName={muzzleName(bayId, 'leftHand')}
            engineOn={engineOn}
            fireTick={fireTick}
          />
        </group>
      )}
      {arms && renderRight && (
        <group position={[shoulderX, shoulderY, 0.05]}>
          <ArmModel
            side={1}
            arms={arms}
            palette={palette}
            weapon={handWeapons.rightHand}
            weaponMuzzleName={muzzleName(bayId, 'rightHand')}
            engineOn={engineOn}
            fireTick={fireTick}
          />
        </group>
      )}

    </group>
  )
}
