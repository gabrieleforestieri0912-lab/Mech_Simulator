import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { ArmsPart, PaintDefinition, WeaponPart } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Bolt, Cable, Piston, VentSlats } from './Greebles'
import { WeaponModel } from './WeaponModel'

interface ArmModelProps {
  side: -1 | 1
  arms: ArmsPart
  palette: PaintDefinition
  weapon?: WeaponPart
  weaponMuzzleName: string
  engineOn?: boolean
  fireTick?: number
}

/**
 * Braccio modulare con spallaccio, gomito, avambraccio corazzato e mano.
 * L'origine coincide con il giunto di spalla, così lo stesso componente viene
 * usato sia nel modello statico sia nel corpo Rapier separato.
 */
export function ArmModel({
  side,
  arms,
  palette,
  weapon,
  weaponMuzzleName,
  engineOn = false,
  fireTick = 0
}: ArmModelProps) {
  const materials = useMechaMaterials(palette, arms.accent, arms.emissive)
  const armRef = useRef<THREE.Group>(null)
  const length = arms.length
  const upper = length * 0.46
  const fore = length * 0.4
  const handY = -(upper + fore)
  const pauldronScale = arms.style === 'heavy' ? 1.15 : arms.style === 'brawler' ? 1.05 : arms.style === 'light' ? 0.82 : 0.95

  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (armRef.current) {
      armRef.current.rotation.z = side * (0.03 + Math.sin(t * 1.2 + side) * (engineOn ? 0.03 : 0.012))
      armRef.current.rotation.x = Math.sin(t * 0.9 + side * 1.4) * (engineOn ? 0.025 : 0.01)
    }
  })

  return (
    <group ref={armRef} name={`arm-${side === -1 ? 'left' : 'right'}-${arms.id}`}>
      {/* Giunto di spalla */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.21, 0.21, 0.36, 14]} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.accent}>
        <torusGeometry args={[0.22, 0.03, 6, 18]} />
      </mesh>

      {/* Spallaccio */}
      <RoundedBox
        args={[0.72 * pauldronScale, 0.5 * pauldronScale, 0.9 * pauldronScale]}
        radius={0.07}
        smoothness={2}
        position={[side * 0.14, 0.16, 0]}
        material={materials.primary}
        castShadow
      />
      <RoundedBox
        args={[0.5 * pauldronScale, 0.16, 0.72 * pauldronScale]}
        radius={0.04}
        smoothness={2}
        position={[side * 0.18, 0.4 * pauldronScale, 0]}
        material={materials.secondary}
        castShadow
      />
      <mesh position={[side * 0.38 * pauldronScale, 0.17, 0.28]} material={materials.accent}>
        <boxGeometry args={[0.12, 0.05, 0.24]} />
      </mesh>
      <mesh position={[side * 0.38 * pauldronScale, 0.17, -0.28]} material={materials.accent}>
        <boxGeometry args={[0.12, 0.05, 0.24]} />
      </mesh>
      {arms.style === 'brawler' && (
        <mesh position={[side * 0.22, 0.18, 0.52]} rotation={[0, 0, side * 0.2]} material={materials.accent} castShadow>
          <boxGeometry args={[0.18, 0.44, 0.12]} />
        </mesh>
      )}
      <Bolt position={[side * 0.25, 0.36, 0.32]} material={materials.dark} scale={0.03} />
      <Bolt position={[side * 0.25, 0.36, -0.32]} material={materials.dark} scale={0.03} />

      {/* Braccio superiore */}
      <RoundedBox
        args={[0.34, upper, 0.4]}
        radius={0.05}
        smoothness={2}
        position={[0, -upper / 2, 0]}
        material={materials.secondary}
        castShadow
      />
      <mesh position={[0, -upper * 0.45, 0.22]} material={materials.primary} castShadow>
        <boxGeometry args={[0.4, upper * 0.5, 0.12]} />
      </mesh>
      <VentSlats position={[side * 0.18, -upper * 0.5, 0.02]} rotation={[0, Math.PI / 2, 0]} count={3} width={0.22} material={materials.dark} />
      <Piston from={[-side * 0.16, -0.12, -0.18]} to={[-side * 0.16, -upper + 0.08, -0.26]} radius={0.03} housing={materials.dark} rod={materials.accent} />
      <Cable points={[[0.15, -0.1, -0.2], [0.2, -upper * 0.5, -0.26], [0.08, -upper + 0.05, -0.2]]} material={materials.rubber} radius={0.022} />

      {/* Gomito */}
      <group position={[0, -upper, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.32, 12]} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.accent}>
          <torusGeometry args={[0.17, 0.024, 6, 16]} />
        </mesh>

        {/* Avambraccio */}
        <RoundedBox
          args={[0.4, fore, 0.42]}
          radius={0.05}
          smoothness={2}
          position={[0, -fore / 2, 0]}
          material={materials.primary}
          castShadow
        />
        <RoundedBox
          args={[0.34, fore * 0.55, 0.12]}
          radius={0.03}
          smoothness={2}
          position={[0, -fore * 0.42, 0.24]}
          material={materials.secondary}
          castShadow
        />
        <mesh position={[0, -fore * 0.42, 0.31]} material={materials.glow}>
          <boxGeometry args={[0.18, 0.02, 0.012]} />
        </mesh>
        <VentSlats position={[side * 0.21, -fore * 0.55, 0]} rotation={[0, Math.PI / 2, 0]} count={3} width={0.2} material={materials.dark} />
        <Piston from={[side * 0.13, -0.08, -0.22]} to={[side * 0.13, -fore + 0.08, -0.24]} radius={0.026} housing={materials.dark} rod={materials.accent} />

        {/* Mano / claw */}
        <group position={[0, -fore, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark}>
            <cylinderGeometry args={[0.11, 0.11, 0.22, 10]} />
          </mesh>
          <RoundedBox args={[0.28, 0.22, 0.34]} radius={0.04} smoothness={2} position={[0, -0.1, 0.04]} material={materials.secondary} castShadow />
          {[-1, 0, 1].map((finger) => (
            <mesh key={finger} position={[finger * 0.08, -0.2, 0.18]} rotation={[0.25, 0, 0]} material={materials.dark} castShadow>
              <boxGeometry args={[0.05, 0.16, 0.12]} />
            </mesh>
          ))}
          <mesh position={[side * 0.15, -0.14, 0.08]} rotation={[0.2, 0, side * 0.4]} material={materials.dark} castShadow>
            <boxGeometry args={[0.05, 0.14, 0.1]} />
          </mesh>
          <mesh position={[0, -0.18, 0.06]} material={materials.glow}>
            <boxGeometry args={[0.1, 0.015, 0.02]} />
          </mesh>

          {/* Arma impugnata */}
          {weapon && (
            <group position={[0, -0.14, 0.2]}>
              <WeaponModel weapon={weapon} palette={palette} fireTick={fireTick} muzzleName={weaponMuzzleName} />
            </group>
          )}
        </group>
      </group>
    </group>
  )
}
