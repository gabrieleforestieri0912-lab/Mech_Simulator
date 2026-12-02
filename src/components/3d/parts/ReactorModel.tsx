import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { PaintDefinition, ReactorPart, Vec3 } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Cable, VentSlats } from './Greebles'

interface ReactorModelProps {
  reactor: ReactorPart
  palette: PaintDefinition
  position?: Vec3
}

/** Reattore posteriore: gabbia, anelli magnetici rotanti e nucleo emissivo. */
export function ReactorModel({ reactor, palette, position = [0, 3.3, -1.1] }: ReactorModelProps) {
  const materials = useMechaMaterials(palette, reactor.accent, reactor.coreColor)
  const coreRef = useRef<THREE.Mesh>(null)
  const ringsRef = useRef<THREE.Group>(null)
  const lightRef = useRef<THREE.PointLight>(null)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (ringsRef.current) {
      ringsRef.current.rotation.z = t * (0.4 + reactor.spinUp * 0.2)
    }
    if (coreRef.current) {
      const material = coreRef.current.material as THREE.MeshStandardMaterial
      const pulse = 0.82 + Math.sin(t * 3.4) * 0.18
      material.emissiveIntensity = 2.8 * pulse
      coreRef.current.scale.setScalar(0.95 + Math.sin(t * 2.1) * 0.04)
    }
    if (lightRef.current) lightRef.current.intensity = 4 + Math.sin(t * 4.3) * 1.4
  })

  return (
    <group position={position} name={`reactor-${reactor.id}`}>
      {/* Zaino corazzato */}
      <RoundedBox args={[0.95, 1.05, 0.5]} radius={0.06} smoothness={2} position={[0, 0.08, 0]} material={materials.secondary} castShadow />
      <RoundedBox args={[0.72, 0.72, 0.34]} radius={0.05} smoothness={2} position={[0, 0.1, -0.3]} material={materials.dark} castShadow />

      {/* Nucleo cilindrico */}
      <mesh position={[0, 0.1, -0.55]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.52, 20]} />
      </mesh>
      <mesh ref={coreRef} position={[0, 0.1, -0.83]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
        <cylinderGeometry args={[0.27, 0.27, 0.06, 24]} />
      </mesh>
      <mesh position={[0, 0.1, -0.87]} rotation={[Math.PI / 2, 0, 0]} material={materials.glass}>
        <cylinderGeometry args={[0.31, 0.31, 0.03, 24]} />
      </mesh>
      <mesh position={[0, 0.1, -0.52]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
        <torusGeometry args={[0.4, 0.035, 6, 24]} />
      </mesh>

      {/* Anelli magnetici */}
      <group ref={ringsRef} position={[0, 0.1, -0.6]}>
        {[-0.16, 0, 0.16].map((offset, index) => (
          <mesh key={offset} position={[0, 0, offset]} rotation={[0, 0, index * 0.6]} material={index === 1 ? materials.accent : materials.primary} castShadow>
            <torusGeometry args={[0.46 - index * 0.02, 0.022, 6, 32, Math.PI * 1.55]} />
          </mesh>
        ))}
      </group>

      {/* Alette di raffreddamento */}
      {[-1, 1].map((side) => (
        <group key={side}>
          {[-0.26, 0, 0.26].map((y) => (
            <mesh key={y} position={[side * 0.56, 0.1 + y, -0.32]} rotation={[0, 0, side * 0.12]} material={materials.primary} castShadow>
              <boxGeometry args={[0.22, 0.08, 0.62]} />
            </mesh>
          ))}
        </group>
      ))}
      <VentSlats position={[0, 0.48, 0.06]} count={4} width={0.62} material={materials.dark} />
      <VentSlats position={[0, -0.4, 0.06]} count={3} width={0.5} material={materials.dark} />

      {/* Cablaggi verso il torso */}
      <Cable
        points={[
          [-0.48, 0.35, -0.1],
          [-0.64, 0.55, 0.22],
          [-0.4, 0.62, 0.38]
        ]}
        material={materials.rubber}
        radius={0.045}
      />
      <Cable
        points={[
          [0.48, 0.35, -0.1],
          [0.64, 0.55, 0.22],
          [0.4, 0.62, 0.38]
        ]}
        material={materials.rubber}
        radius={0.045}
      />
      <mesh position={[0.34, -0.32, 0.26]} material={materials.glow}>
        <sphereGeometry args={[0.035, 8, 8]} />
      </mesh>
      <mesh position={[-0.34, -0.32, 0.26]} material={materials.accent}>
        <sphereGeometry args={[0.035, 8, 8]} />
      </mesh>

      <pointLight ref={lightRef} color={reactor.coreColor} intensity={4} distance={7} decay={2} position={[0, 0.1, -1]} />
    </group>
  )
}
