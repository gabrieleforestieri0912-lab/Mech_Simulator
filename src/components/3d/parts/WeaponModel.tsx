import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { PaintDefinition, WeaponPart } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Bolt, Cable, PanelSeam, VentSlats } from './Greebles'
import { getGlowTexture, getMarkingTexture } from '@/lib/textures'

interface WeaponModelProps {
  weapon: WeaponPart
  palette: PaintDefinition
  fireTick?: number
  muzzleName: string
}

/**
 * Ogni arma è una piccola macchina: corpo, canna, sistemi di alimentazione,
 * rinculo animato e flash di volata. Il gruppo `muzzle-*` viene interrogato
 * dal motore balistico per conoscere origine e direzione del colpo.
 */
export function WeaponModel({ weapon, palette, fireTick = 0, muzzleName }: WeaponModelProps) {
  const materials = useMechaMaterials(palette, weapon.accent, weapon.emissive)
  const flashRef = useRef<THREE.Sprite>(null)
  const flashLightRef = useRef<THREE.PointLight>(null)
  const recoilRef = useRef<THREE.Group>(null)
  const spinRef = useRef<THREE.Group>(null)
  const flash = useRef(0)
  const recoil = useRef(0)
  const glow = getGlowTexture()
  const marking = getMarkingTexture(weapon.name.split(' ')[0]?.slice(0, 6) ?? 'AEGIS', palette.accent)

  useEffect(() => {
    if (fireTick > 0) {
      flash.current = 1
      recoil.current = 1
    }
  }, [fireTick])

  useFrame((state, delta) => {
    flash.current = Math.max(0, flash.current - delta * 6.5)
    recoil.current = Math.max(0, recoil.current - delta * 5)
    if (flashRef.current) {
      const scale = 0.1 + flash.current * (0.55 + weapon.barrelLength * 0.12)
      flashRef.current.scale.setScalar(scale)
      const material = flashRef.current.material as THREE.SpriteMaterial
      material.opacity = flash.current
      flashRef.current.visible = flash.current > 0.01
    }
    if (flashLightRef.current) flashLightRef.current.intensity = flash.current * 22
    if (recoilRef.current) recoilRef.current.position.z = -recoil.current * (weapon.weaponClass === 'ballistic' ? 0.18 : 0.06)
    if (spinRef.current) spinRef.current.rotation.z += delta * (flash.current > 0 ? 18 : 1.2)
    if (weapon.weaponClass === 'melee' && state.clock.elapsedTime % 1 < 0.02) {
      // La lama resta pulsante anche a riposo.
    }
  })

  const barrel = weapon.barrelLength

  return (
    <group name={`weapon-${weapon.id}`}>
      <group ref={recoilRef}>
        {/* Corpo comune */}
        <RoundedBox args={[0.34, 0.32, 0.86]} radius={0.04} smoothness={2} position={[0, 0, 0.18]} material={materials.secondary} castShadow />
        <mesh position={[0, -0.11, 0.0]} material={materials.dark}>
          <boxGeometry args={[0.14, 0.24, 0.18]} />
        </mesh>
        <Bolt position={[0.14, 0.13, 0.36]} material={materials.dark} scale={0.03} />
        <Bolt position={[-0.14, 0.13, 0.36]} material={materials.dark} scale={0.03} />

        {weapon.visual === 'rail' && (
          <group>
            <mesh position={[0, 0.02, 0.62]} material={materials.primary} castShadow>
              <boxGeometry args={[0.4, 0.38, 0.8]} />
            </mesh>
            {[-0.13, 0.13].map((x) => (
              <mesh key={x} position={[x, 0.1, barrel * 0.52]} material={materials.accent} castShadow>
                <boxGeometry args={[0.07, 0.09, barrel * 0.95]} />
              </mesh>
            ))}
            {Array.from({ length: 7 }, (_, index) => (
              <mesh key={index} position={[0, 0.1, 0.55 + index * (barrel / 9)]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <torusGeometry args={[0.15, 0.022, 5, 16]} />
              </mesh>
            ))}
            <mesh position={[0, 0.1, barrel * 0.92]} material={materials.glow}>
              <boxGeometry args={[0.2, 0.02, 0.3]} />
            </mesh>
            <mesh position={[0, 0.1, barrel * 0.98]} material={materials.dark} castShadow>
              <boxGeometry args={[0.36, 0.28, 0.18]} />
            </mesh>
            <mesh position={[0.26, -0.08, 0.6]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
              <cylinderGeometry args={[0.1, 0.1, 0.7, 10]} />
            </mesh>
          </group>
        )}

        {weapon.visual === 'gatling' && (
          <group>
            <mesh position={[0, 0.02, 0.55]} material={materials.primary} castShadow>
              <boxGeometry args={[0.42, 0.4, 0.62]} />
            </mesh>
            <group ref={spinRef} position={[0, 0.04, 0.85]}>
              {Array.from({ length: 6 }, (_, index) => {
                const angle = (index / 6) * Math.PI * 2
                return (
                  <mesh
                    key={index}
                    position={[Math.cos(angle) * 0.11, Math.sin(angle) * 0.11, barrel * 0.34]}
                    rotation={[Math.PI / 2, 0, 0]}
                    material={index % 2 === 0 ? materials.accent : materials.dark}
                    castShadow
                  >
                    <cylinderGeometry args={[0.035, 0.035, barrel * 0.72, 8]} />
                  </mesh>
                )
              })}
              <mesh position={[0, 0, barrel * 0.72]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <torusGeometry args={[0.13, 0.028, 6, 18]} />
              </mesh>
            </group>
            <mesh position={[-0.3, -0.14, 0.22]} rotation={[Math.PI / 2, 0, 0]} material={materials.primary} castShadow>
              <cylinderGeometry args={[0.16, 0.16, 0.32, 14]} />
            </mesh>
            <mesh position={[0, 0.26, 0.4]} material={materials.glow}>
              <boxGeometry args={[0.12, 0.02, 0.2]} />
            </mesh>
          </group>
        )}

        {weapon.visual === 'missile' && (
          <group>
            <RoundedBox args={[0.78, 0.62, 1.1]} radius={0.05} smoothness={2} position={[0, 0.08, 0.58]} material={materials.primary} castShadow />
            {[-1, 0, 1].map((row) =>
              [-1, 1].map((column) => (
                <group key={`${row}-${column}`} position={[column * 0.19, 0.08 + row * 0.17, 1.04]}>
                  <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                    <cylinderGeometry args={[0.115, 0.115, 0.16, 14]} />
                  </mesh>
                  <mesh position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                    <coneGeometry args={[0.08, 0.14, 10]} />
                  </mesh>
                  <mesh position={[0, 0, 0.12]} material={materials.glow}>
                    <sphereGeometry args={[0.025, 6, 6]} />
                  </mesh>
                </group>
              ))
            )}
            <mesh position={[0, 0.44, 0.58]} material={materials.secondary} castShadow>
              <boxGeometry args={[0.6, 0.08, 0.9]} />
            </mesh>
            <VentSlats position={[0, -0.25, 0.38]} count={3} width={0.44} material={materials.dark} />
            <mesh position={[0, 0.08, 0.03]} material={materials.accent}>
              <boxGeometry args={[0.5, 0.04, 0.02]} />
            </mesh>
          </group>
        )}

        {weapon.visual === 'plasma' && (
          <group>
            <mesh position={[0, 0.02, 0.52]} material={materials.primary} castShadow>
              <boxGeometry args={[0.38, 0.36, 0.7]} />
            </mesh>
            {Array.from({ length: 5 }, (_, index) => (
              <mesh key={index} position={[0, 0.03, 0.8 + index * 0.18]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                <torusGeometry args={[0.13, 0.025, 6, 16]} />
              </mesh>
            ))}
            <mesh position={[0, 0.03, barrel * 0.62]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
              <cylinderGeometry args={[0.07, 0.07, barrel * 0.55, 12]} />
            </mesh>
            <mesh position={[0, 0.03, barrel * 0.95]} material={materials.dark} castShadow>
              <boxGeometry args={[0.3, 0.26, 0.16]} />
            </mesh>
            <mesh position={[0.25, -0.12, 0.35]} material={materials.glow}>
              <cylinderGeometry args={[0.09, 0.09, 0.22, 12]} />
            </mesh>
            <Cable points={[[0.2, -0.14, 0.1], [0.26, -0.22, 0.4], [0.12, -0.14, 0.72]]} material={materials.rubber} radius={0.025} />
          </group>
        )}

        {weapon.visual === 'blade' && (
          <group>
            <mesh position={[0, 0.02, 0.28]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
              <cylinderGeometry args={[0.08, 0.08, 0.5, 10]} />
            </mesh>
            <mesh position={[0, 0.02, 0.52]} material={materials.accent} castShadow>
              <boxGeometry args={[0.42, 0.12, 0.1]} />
            </mesh>
            <mesh position={[0, 0.02, 0.52 + barrel * 0.48]} material={materials.primary} castShadow>
              <boxGeometry args={[0.1, 0.28, barrel * 0.9]} />
            </mesh>
            <mesh position={[0, 0.02, 0.52 + barrel * 0.46]} material={materials.glow}>
              <boxGeometry args={[0.018, 0.3, barrel * 0.86]} />
            </mesh>
            <mesh position={[0, 0.02, 0.52 + barrel * 0.98]} rotation={[0, 0, Math.PI / 4]} material={materials.accent} castShadow>
              <boxGeometry args={[0.1, 0.1, 0.3]} />
            </mesh>
            <mesh position={[0, 0.02, 0.2]} material={materials.glow}>
              <boxGeometry args={[0.04, 0.02, 0.18]} />
            </mesh>
          </group>
        )}

        {weapon.visual === 'cannon' && (
          <group>
            <mesh position={[0, 0.02, 0.54]} material={materials.primary} castShadow>
              <boxGeometry args={[0.42, 0.4, 0.72]} />
            </mesh>
            <mesh position={[0, 0.05, 0.7 + barrel * 0.42]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
              <cylinderGeometry args={[0.13, 0.15, barrel * 0.86, 14]} />
            </mesh>
            <mesh position={[0, 0.05, 0.7 + barrel * 0.86]} material={materials.secondary} castShadow>
              <boxGeometry args={[0.3, 0.24, 0.3]} />
            </mesh>
            <mesh position={[0, 0.05, 0.7 + barrel * 0.98]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
              <torusGeometry args={[0.15, 0.03, 6, 16]} />
            </mesh>
            {[-0.22, 0.22].map((x) => (
              <mesh key={x} position={[x, -0.16, 0.35]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <cylinderGeometry args={[0.06, 0.06, 0.5, 8]} />
              </mesh>
            ))}
            <mesh position={[-0.32, -0.1, 0.2]} material={materials.secondary} castShadow>
              <boxGeometry args={[0.22, 0.3, 0.42]} />
            </mesh>
            <VentSlats position={[0, 0.24, 0.45]} count={3} width={0.28} material={materials.dark} />
          </group>
        )}

        {weapon.visual === 'laser' && (
          <group>
            <mesh position={[0, 0.02, 0.5]} material={materials.primary} castShadow>
              <boxGeometry args={[0.32, 0.34, 0.82]} />
            </mesh>
            <mesh position={[0, 0.04, barrel * 0.55]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
              <cylinderGeometry args={[0.09, 0.12, barrel * 0.92, 12]} />
            </mesh>
            {Array.from({ length: 6 }, (_, index) => (
              <mesh key={index} position={[0, 0.04, 0.5 + index * 0.2]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                <torusGeometry args={[0.11, 0.018, 5, 14]} />
              </mesh>
            ))}
            <mesh position={[0, 0.04, barrel * 0.98]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
              <cylinderGeometry args={[0.11, 0.11, 0.04, 16]} />
            </mesh>
            <mesh position={[0, -0.2, 0.25]} material={materials.glow}>
              <boxGeometry args={[0.16, 0.08, 0.26]} />
            </mesh>
            <PanelSeam position={[0, 0.2, 0.55]} size={[0.2, 0.012, 0.01]} material={materials.dark} />
          </group>
        )}

        {weapon.visual === 'mortar' && (
          <group>
            <mesh position={[0, 0.02, 0.34]} material={materials.primary} castShadow>
              <boxGeometry args={[0.62, 0.44, 0.72]} />
            </mesh>
            <group position={[0, 0.15, 0.55]} rotation={[-0.32, 0, 0]}>
              <mesh position={[0, 0, barrel * 0.45]} rotation={[Math.PI / 2, 0, 0]} material={materials.secondary} castShadow>
                <cylinderGeometry args={[0.19, 0.23, barrel * 0.9, 16]} />
              </mesh>
              <mesh position={[0, 0, barrel * 0.92]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <cylinderGeometry args={[0.26, 0.26, 0.14, 16]} />
              </mesh>
              <mesh position={[0, 0, barrel * 0.9]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
                <cylinderGeometry args={[0.15, 0.15, 0.02, 14]} />
              </mesh>
              <group name={muzzleName} position={[0, 0, barrel * 1.02]} />
            </group>
            {[-0.3, 0.3].map((x) => (
              <mesh key={x} position={[x, -0.1, 0.3]} material={materials.dark} castShadow>
                <boxGeometry args={[0.12, 0.32, 0.55]} />
              </mesh>
            ))}
            <mesh position={[0, 0.28, 0.3]} material={materials.accent}>
              <boxGeometry args={[0.36, 0.04, 0.2]} />
            </mesh>
          </group>
        )}

        {/* Decal e luci comuni */}
        <mesh position={[0.18, 0.08, 0.2]} rotation={[0, Math.PI / 2, 0]} castShadow={false}>
          <planeGeometry args={[0.22, 0.11]} />
          <meshBasicMaterial map={marking} transparent toneMapped={false} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.18, 0.02]} material={materials.glow}>
          <sphereGeometry args={[0.02, 6, 6]} />
        </mesh>

        {weapon.visual !== 'mortar' && <group name={muzzleName} position={[0, 0, barrel]} />}
      </group>

      {/* Flash di volata (sprite sempre frontale) */}
      <group position={[0, weapon.visual === 'mortar' ? 0.3 : 0, weapon.visual === 'mortar' ? barrel * 1.06 : barrel + 0.06]}>
        <sprite ref={flashRef} visible={false}>
          <spriteMaterial
            map={glow}
            color={weapon.tracerColor}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight ref={flashLightRef} color={weapon.tracerColor} intensity={0} distance={7} decay={2} />
      </group>
    </group>
  )
}
