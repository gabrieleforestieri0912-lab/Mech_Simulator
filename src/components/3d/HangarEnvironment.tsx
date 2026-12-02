import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Grid, MeshReflectorMaterial } from '@react-three/drei'
import * as THREE from 'three'
import { getArmorNormalMap, getHazardTexture, getHangarSign } from '@/lib/textures'

/* ============================================================================
 * Ambiente hangar: pavimento riflettente, strutture industriali, segnaletica,
 * polvere sospesa e fasci volumetrici. Tutto procedurale, zero asset esterni.
 * ========================================================================== */

export function HangarEnvironment() {
  return (
    <group>
      <HangarFloor />
      <HangarWalls />
      <CeilingRig />
      <HangarProps />
      <DustMotes />
      <StaticLightShafts />
    </group>
  )
}

function HangarFloor() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[130, 110]} />
        <MeshReflectorMaterial
          resolution={512}
          mirror={0.62}
          mixBlur={1.1}
          mixStrength={3.2}
          blur={[300, 100]}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.4}
          depthScale={1.2}
          depthToBlurRatioBias={0.3}
          color="#0a0f12"
          metalness={0.82}
          roughness={0.52}
          normalMap={getArmorNormalMap()}
          normalScale={new THREE.Vector2(0.35, 0.35)}
        />
      </mesh>
      <Grid
        position={[0, 0.012, 0]}
        args={[126, 106]}
        cellSize={2}
        cellThickness={0.55}
        cellColor="#13383d"
        sectionSize={10}
        sectionThickness={1}
        sectionColor="#1b6a70"
        fadeDistance={78}
        fadeStrength={1.6}
        infiniteGrid={false}
        followCamera={false}
      />
      {/* Guide luminose del corridoio centrale */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 12, 0.02, 20]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.12, 70]} />
          <meshBasicMaterial color="#2dd4bf" transparent opacity={0.35} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 30, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.18, 80]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.2} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

function HangarWalls() {
  const hazard = useMemo(() => getHazardTexture(), [])
  const sign = useMemo(() => getHangarSign(), [])
  const normal = useMemo(() => getArmorNormalMap(), [])
  const panelZ = useMemo(() => [-30, -22, -14, -6, 2, 10, 18, 26], [])

  return (
    <group>
      {/* Parete di fondo */}
      <mesh position={[0, 10, -40]} receiveShadow>
        <boxGeometry args={[92, 20, 1.2]} />
        <meshStandardMaterial color="#0d1418" metalness={0.7} roughness={0.62} normalMap={normal} normalScale={new THREE.Vector2(0.9, 0.9)} />
      </mesh>
      {panelZ.map((z, index) => (
        <group key={z}>
          <mesh position={[-41.5, 10, z]}>
            <boxGeometry args={[0.9, 20, 7]} />
            <meshStandardMaterial color={index % 2 === 0 ? '#121b20' : '#0f171b'} metalness={0.72} roughness={0.58} normalMap={normal} />
          </mesh>
          <mesh position={[41.5, 10, z]}>
            <boxGeometry args={[0.9, 20, 7]} />
            <meshStandardMaterial color={index % 2 === 0 ? '#121b20' : '#0f171b'} metalness={0.72} roughness={0.58} normalMap={normal} />
          </mesh>
          <mesh position={[0, 1.1, -39.3]}>
            <planeGeometry args={[2.4, 0.8]} />
            <meshStandardMaterial map={hazard} roughness={0.6} metalness={0.4} />
          </mesh>
        </group>
      ))}
      {/* Bande orizzontali di separazione */}
      {[4.2, 12.5].map((y) => (
        <group key={y}>
          <mesh position={[0, y, -39.2]}>
            <boxGeometry args={[92, 0.14, 0.1]} />
            <meshBasicMaterial color="#1f4b50" transparent opacity={0.5} toneMapped={false} />
          </mesh>
          <mesh position={[0, y, -39.14]}>
            <boxGeometry args={[82, 0.03, 0.02]} />
            <meshBasicMaterial color="#5eead4" transparent opacity={0.22} toneMapped={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
      {/* Insegna hangar */}
      <mesh position={[0, 10.4, -39.3]}>
        <planeGeometry args={[25, 6.25]} />
        <meshBasicMaterial map={sign} transparent toneMapped={false} depthWrite={false} />
      </mesh>
      {/* Montanti verticali e travi */}
      {[-34, -22, -10, 2, 14, 26, 38].map((x) => (
        <group key={x}>
          <mesh position={[x, 10, -39.1]}>
            <boxGeometry args={[0.5, 20, 0.5]} />
            <meshStandardMaterial color="#1a252b" metalness={0.85} roughness={0.42} />
          </mesh>
          <mesh position={[x, 10, -38.8]}>
            <boxGeometry args={[0.1, 18, 0.06]} />
            <meshBasicMaterial color="#7dd3fc" transparent opacity={0.25} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* Tubazioni */}
      {[6.4, 7.1, 7.8].map((y, index) => (
        <mesh key={y} position={[0, y, -38.6]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.16 + index * 0.04, 0.16 + index * 0.04, 88, 12]} />
          <meshStandardMaterial color={index === 1 ? '#8a5a20' : '#26343c'} metalness={0.8} roughness={0.48} />
        </mesh>
      ))}
      {[-30, -15, 0, 15, 30].map((x) => (
        <mesh key={x} position={[x, 7.1, -38.6]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.46, 0.06, 6, 12]} />
          <meshStandardMaterial color="#2a3840" metalness={0.8} roughness={0.5} />
        </mesh>
      ))}
    </group>
  )
}

function CeilingRig() {
  return (
    <group>
      <mesh position={[0, 20.5, -5]} receiveShadow>
        <boxGeometry args={[92, 0.8, 90]} />
        <meshStandardMaterial color="#070b0e" metalness={0.6} roughness={0.8} />
      </mesh>
      {/* Travi reticolari */}
      {[-32, -24, -16, -8, 0, 8, 16, 24, 32].map((z) => (
        <group key={z}>
          <mesh position={[0, 19.4, z]}>
            <boxGeometry args={[90, 0.42, 0.42]} />
            <meshStandardMaterial color="#1a242a" metalness={0.85} roughness={0.4} />
          </mesh>
          <mesh position={[0, 18.9, z]}>
            <boxGeometry args={[86, 0.08, 0.08]} />
            <meshBasicMaterial color="#2dd4bf" transparent opacity={0.35} toneMapped={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
      {[-36, -18, 0, 18, 36].map((x) => (
        <mesh key={x} position={[x, 19.4, -5]}>
          <boxGeometry args={[0.3, 0.3, 88]} />
          <meshStandardMaterial color="#162126" metalness={0.8} roughness={0.45} />
        </mesh>
      ))}
      {/* Barre luminose sul soffitto */}
      {[-24, -12, 0, 12, 24].map((x) => (
        <group key={x}>
          <mesh position={[x, 18.55, -16]}>
            <boxGeometry args={[0.22, 0.12, 18]} />
            <meshBasicMaterial color="#9be8ef" toneMapped={false} />
          </mesh>
          <pointLight position={[x, 18.2, -16]} color="#8fd8e2" intensity={22} distance={24} decay={2} />
        </group>
      ))}
    </group>
  )
}

function HangarProps() {
  const hazard = useMemo(() => getHazardTexture(), [])
  const normal = useMemo(() => getArmorNormalMap(), [])
  const cratePositions: Array<[number, number, number, number]> = [
    [-37, 0.6, 16, 0.2],
    [-35.6, 0.6, 18, -0.15],
    [-37.4, 1.8, 16.6, 0.05],
    [37, 0.6, 18, -0.4],
    [35.4, 0.6, 15.5, 0.3],
    [37.2, 1.8, 17.2, 0.1],
    [-38, 0.6, -14, 0.35],
    [38, 0.55, -12, -0.2]
  ]

  return (
    <group>
      {/* Container e casse */}
      {cratePositions.map(([x, y, z, rot], index) => (
        <group key={index} position={[x, y, z]} rotation={[0, rot, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[2.4, 1.2, 1.6]} />
            <meshStandardMaterial color={index % 3 === 0 ? '#37413c' : '#2b3438'} metalness={0.55} roughness={0.62} normalMap={normal} />
          </mesh>
          <mesh position={[0, 0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.2, 1.1]} />
            <meshStandardMaterial map={hazard} roughness={0.7} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.82]}>
            <planeGeometry args={[1.1, 0.5]} />
            <meshStandardMaterial color="#0e1518" emissive="#2dd4bf" emissiveIntensity={0.35} metalness={0.3} roughness={0.45} />
          </mesh>
        </group>
      ))}
      {/* Piloni con bande di pericolo */}
      {[-28, -4, 22].map((x) => (
        <group key={x}>
          <mesh position={[x, 8, -34]} castShadow>
            <boxGeometry args={[1.2, 16, 1.2]} />
            <meshStandardMaterial color="#1b262c" metalness={0.8} roughness={0.5} normalMap={normal} />
          </mesh>
          <mesh position={[x, 1.4, -33.35]}>
            <planeGeometry args={[1.15, 1.6]} />
            <meshStandardMaterial map={hazard} roughness={0.65} metalness={0.35} />
          </mesh>
          <mesh position={[x, 12, -33.35]}>
            <planeGeometry args={[1.15, 1.6]} />
            <meshStandardMaterial map={hazard} roughness={0.65} metalness={0.35} />
          </mesh>
          <mesh position={[x + 0.65, 6, -34]}>
            <boxGeometry args={[0.04, 5, 0.2]} />
            <meshBasicMaterial color="#5eead4" transparent opacity={0.3} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* Catwalk laterali */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 34, 6.2, 0]} castShadow>
            <boxGeometry args={[4.5, 0.25, 64]} />
            <meshStandardMaterial color="#1c272d" metalness={0.8} roughness={0.45} normalMap={normal} />
          </mesh>
          {[-1, 1].map((edge) => (
            <mesh key={edge} position={[side * 34 + edge * 2.1, 7.1, 0]}>
              <boxGeometry args={[0.08, 1.6, 64]} />
              <meshStandardMaterial color="#2a3a42" metalness={0.85} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={[side * 34, 6.4, 0]}>
            <boxGeometry args={[0.08, 0.05, 63]} />
            <meshBasicMaterial color="#f59e0b" transparent opacity={0.5} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* Serbatoi criogenici */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 40, 0, 6]}>
          <mesh position={[0, 3.2, 0]} castShadow>
            <cylinderGeometry args={[1.9, 1.9, 6.4, 24]} />
            <meshStandardMaterial color="#26343a" metalness={0.8} roughness={0.4} normalMap={normal} />
          </mesh>
          <mesh position={[0, 6.4, 0]}>
            <sphereGeometry args={[1.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#2b3a41" metalness={0.8} roughness={0.38} />
          </mesh>
          {[1.6, 3.2, 4.8].map((y) => (
            <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.94, 0.06, 6, 24]} />
              <meshStandardMaterial color="#5eead4" emissive="#2dd4bf" emissiveIntensity={0.5} metalness={0.5} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={[0, 7.2, 0]}>
            <cylinderGeometry args={[0.25, 0.35, 1.2, 12]} />
            <meshStandardMaterial color="#1a2429" metalness={0.8} roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function DustMotes() {
  const pointsRef = useRef<THREE.Points>(null)
  const geometry = useMemo(() => {
    const count = 650
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 84
      positions[i * 3 + 1] = Math.random() * 17
      positions[i * 3 + 2] = (Math.random() - 0.5) * 78
    }
    const buffer = new THREE.BufferGeometry()
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return buffer
  }, [])

  useFrame((state) => {
    if (!pointsRef.current) return
    const t = state.clock.elapsedTime
    pointsRef.current.rotation.y = t * 0.006
    pointsRef.current.position.y = Math.sin(t * 0.25) * 0.15
  })

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial color="#a7d8df" size={0.035} sizeAttenuation transparent opacity={0.32} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

/** Cono volumetrico fake, usato sopra le baie e in fondo al corridoio. */
export function VolumetricCone({
  position,
  height,
  radius,
  color = '#7dd3fc',
  opacity = 0.035
}: {
  position: [number, number, number]
  height: number
  radius: number
  color?: string
  opacity?: number
}) {
  const materialRef = useRef<THREE.MeshBasicMaterial>(null)
  useFrame((state) => {
    if (materialRef.current) {
      materialRef.current.opacity = opacity * (0.7 + Math.sin(state.clock.elapsedTime * 0.8 + position[0]) * 0.15)
    }
  })
  return (
    <mesh position={[position[0], position[1] - height / 2, position[2]]}>
      <coneGeometry args={[radius, height, 32, 1, true]} />
      <meshBasicMaterial
        ref={materialRef}
        color={color}
        transparent
        opacity={opacity}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

function StaticLightShafts() {
  return (
    <group>
      {[
        [-28, 18, -22],
        [28, 18, -22],
        [0, 18, -34]
      ].map(([x, y, z], index) => (
        <VolumetricCone key={index} position={[x, y, z]} height={17} radius={5.5} color={index === 2 ? '#f59e0b' : '#7dd3fc'} opacity={0.022} />
      ))}
    </group>
  )
}
