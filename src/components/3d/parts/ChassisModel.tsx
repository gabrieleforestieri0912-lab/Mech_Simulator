import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { ChassisPart, PaintDefinition } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Antenna, Bolt, Cable, PanelSeam, VentSlats } from './Greebles'
import { getMarkingTexture } from '@/lib/textures'

interface ChassisModelProps {
  chassis: ChassisPart
  palette: PaintDefinition
  callsign: string
  dim?: boolean
}

/**
 * Torso procedurale: piastre a strati, cockpit, griglie, cablaggi e sensori.
 * La silhouette del catalogo controlla proporzioni e stile, così ogni telaio
 * è riconoscibile anche senza asset GLB.
 */
export function ChassisModel({ chassis, palette, callsign, dim = false }: ChassisModelProps) {
  const materials = useMechaMaterials(palette, chassis.accent, chassis.emissive)
  const headRef = useRef<THREE.Group>(null)
  const coreRef = useRef<THREE.Mesh>(null)

  const [width, height, depth] = chassis.silhouette.torso
  const shoulderY = chassis.silhouette.shoulderY
  const torsoCenter = shoulderY - height * 0.34
  const headY = torsoCenter + height / 2 + 0.34
  const halfWidth = width / 2
  const marking = getMarkingTexture(callsign.slice(0, 7), palette.accent)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (headRef.current) {
      headRef.current.rotation.y = Math.sin(t * 0.42 + chassis.id.length) * 0.14
      headRef.current.position.y = headY + Math.sin(t * 0.9) * 0.008
    }
    if (coreRef.current) {
      const material = coreRef.current.material as THREE.MeshStandardMaterial
      material.emissiveIntensity = 2.6 + Math.sin(t * 3.4) * 0.65
    }
  })

  const headStyle = chassis.silhouette.head
  const headWidth = headStyle === 'command' ? width * 0.4 : width * 0.31
  const headHeight = headStyle === 'sensor' ? 0.26 : 0.34

  return (
    <group name={`chassis-${chassis.id}`}>
      {/* ------------------------------- TORSO ------------------------------- */}
      <RoundedBox
        args={[width, height, depth]}
        radius={0.09}
        smoothness={3}
        position={[0, torsoCenter, 0]}
        material={materials.primary}
        castShadow
        receiveShadow
      />
      {/* Piastra pettorale stratificata */}
      <RoundedBox
        args={[width * 0.82, height * 0.5, depth * 0.26]}
        radius={0.05}
        smoothness={2}
        position={[0, torsoCenter + height * 0.16, depth / 2 + 0.03]}
        material={materials.secondary}
        castShadow
      />
      <RoundedBox
        args={[width * 0.55, height * 0.24, depth * 0.1]}
        radius={0.035}
        smoothness={2}
        position={[0, torsoCenter + height * 0.28, depth / 2 + 0.16]}
        material={materials.primary}
        castShadow
      />
      {/* Vano cockpit / visore */}
      <mesh position={[0, torsoCenter + height * 0.33, depth / 2 + 0.19]} material={materials.glass}>
        <boxGeometry args={[width * 0.42, 0.18, 0.05]} />
      </mesh>
      <mesh position={[0, torsoCenter + height * 0.33, depth / 2 + 0.22]} material={materials.glow}>
        <boxGeometry args={[width * 0.32, 0.035, 0.012]} />
      </mesh>

      {/* Core reactor visibile nel petto */}
      <mesh
        ref={coreRef}
        position={[0, torsoCenter + 0.02, depth / 2 + 0.05]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.glow}
      >
        <cylinderGeometry args={[0.18, 0.18, 0.05, 24]} />
      </mesh>
      <mesh position={[0, torsoCenter + 0.02, depth / 2 + 0.035]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
        <torusGeometry args={[0.24, 0.045, 8, 24]} />
      </mesh>

      {/* Griglie di raffreddamento */}
      <VentSlats
        position={[-width * 0.32, torsoCenter + 0.05, depth / 2 + 0.2]}
        count={4}
        width={0.28}
        material={materials.dark}
      />
      <VentSlats
        position={[width * 0.32, torsoCenter + 0.05, depth / 2 + 0.2]}
        count={4}
        width={0.28}
        material={materials.dark}
      />

      {/* Strisce di identificazione */}
      <mesh position={[width * 0.4, torsoCenter + height * 0.3, depth / 2 + 0.19]} material={materials.accent}>
        <boxGeometry args={[width * 0.08, 0.05, 0.02]} />
      </mesh>
      <mesh position={[-width * 0.4, torsoCenter + height * 0.3, depth / 2 + 0.19]} material={materials.accent}>
        <boxGeometry args={[width * 0.08, 0.05, 0.02]} />
      </mesh>

      {/* Marking callsign */}
      <mesh position={[-width * 0.23, torsoCenter + height * 0.02, depth / 2 + 0.205]} castShadow={false}>
        <planeGeometry args={[width * 0.3, width * 0.15]} />
        <meshBasicMaterial map={marking} transparent toneMapped={false} depthWrite={false} />
      </mesh>

      {/* -------------------------- VITA E BACINO --------------------------- */}
      <mesh position={[0, torsoCenter - height / 2 - 0.16, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
        <cylinderGeometry args={[0.38, 0.44, 0.3, 16]} />
      </mesh>
      <mesh position={[0, torsoCenter - height / 2 - 0.18, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
        <torusGeometry args={[0.41, 0.025, 6, 24]} />
      </mesh>
      <RoundedBox
        args={[width * 0.7, 0.32, depth * 0.62]}
        radius={0.05}
        smoothness={2}
        position={[0, torsoCenter - height / 2 - 0.42, 0]}
        material={materials.secondary}
        castShadow
      />
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          {/* Attacco coscia */}
          <mesh position={[side * width * 0.26, torsoCenter - height / 2 - 0.48, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.dark}>
            <cylinderGeometry args={[0.2, 0.2, 0.3, 12]} />
          </mesh>
          <mesh position={[side * width * 0.26, torsoCenter - height / 2 - 0.48, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.accent}>
            <torusGeometry args={[0.21, 0.028, 6, 16]} />
          </mesh>
        </group>
      ))}

      {/* ---------------------------- SPALLACCI ----------------------------- */}
      {chassis.hardpoints.map((hardpoint) => {
        const side = hardpoint.position[0] < 0 ? -1 : 1
        const socketX = hardpoint.position[0]
        return (
          <group key={hardpoint.id} position={hardpoint.position}>
            {/* Collare di collegamento */}
            <mesh position={[-side * Math.abs(socketX - halfWidth) * 0.5, -0.12, 0]} material={materials.secondary} castShadow>
              <boxGeometry args={[Math.abs(socketX - halfWidth) + 0.25, 0.26, depth * 0.7]} />
            </mesh>
            {/* Boccola hardpoint */}
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
              <cylinderGeometry args={[0.24, 0.27, 0.2, 16]} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
              <torusGeometry args={[0.25, 0.032, 6, 20]} />
            </mesh>
            <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
              <torusGeometry args={[0.16, 0.012, 5, 20]} />
            </mesh>
            {/* Piastre spalla */}
            {chassis.style === 'colossus' && (
              <RoundedBox
                args={[0.68, 0.2, 0.78]}
                radius={0.05}
                smoothness={2}
                position={[side * 0.2, 0.28, 0]}
                material={materials.primary}
                castShadow
              />
            )}
            {chassis.style === 'bastion' && (
              <RoundedBox
                args={[0.5, 0.16, 0.66]}
                radius={0.04}
                smoothness={2}
                position={[side * 0.16, 0.25, 0]}
                material={materials.primary}
                castShadow
              />
            )}
            {chassis.style === 'stiletto' && (
              <mesh position={[side * 0.25, 0.22, 0]} rotation={[0, 0, side * 0.32]} material={materials.accent} castShadow>
                <boxGeometry args={[0.34, 0.08, 0.5]} />
              </mesh>
            )}
            <Bolt position={[0.14, 0.15, 0.18]} material={materials.dark} scale={0.035} />
            <Bolt position={[-0.14, 0.15, 0.18]} material={materials.dark} scale={0.035} />
          </group>
        )
      })}

      {/* ------------------------------ TESTA ------------------------------- */}
      <group ref={headRef} position={[0, headY, 0]}>
        <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
          <cylinderGeometry args={[0.16, 0.2, 0.18, 10]} />
        </mesh>
        <RoundedBox
          args={[headWidth, headHeight, depth * 0.42]}
          radius={0.055}
          smoothness={2}
          position={[0, 0.2, 0]}
          material={materials.primary}
          castShadow
        />
        {headStyle === 'visor' && (
          <>
            <mesh position={[0, 0.22, depth * 0.21 + 0.01]} material={materials.glass}>
              <boxGeometry args={[headWidth * 0.86, 0.1, 0.04]} />
            </mesh>
            <mesh position={[0, 0.22, depth * 0.21 + 0.035]} material={materials.glow}>
              <boxGeometry args={[headWidth * 0.7, 0.026, 0.012]} />
            </mesh>
          </>
        )}
        {headStyle === 'sensor' && (
          <>
            <mesh position={[0, 0.22, depth * 0.21 + 0.03]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
              <cylinderGeometry args={[0.075, 0.075, 0.03, 16]} />
            </mesh>
            <mesh position={[0, 0.22, depth * 0.21 + 0.045]} rotation={[Math.PI / 2, 0, 0]} material={materials.glass}>
              <cylinderGeometry args={[0.11, 0.11, 0.02, 16]} />
            </mesh>
          </>
        )}
        {headStyle === 'command' && (
          <>
            <mesh position={[0, 0.24, depth * 0.21 + 0.02]} material={materials.glass}>
              <boxGeometry args={[headWidth * 0.92, 0.14, 0.04]} />
            </mesh>
            <mesh position={[0, 0.24, depth * 0.21 + 0.042]} material={materials.glow}>
              <boxGeometry args={[headWidth * 0.8, 0.03, 0.012]} />
            </mesh>
            <mesh position={[0, 0.34, -0.02]} material={materials.accent}>
              <boxGeometry args={[headWidth * 0.7, 0.035, depth * 0.24]} />
            </mesh>
          </>
        )}
        <Antenna position={[-headWidth * 0.42, 0.3, -0.02]} height={0.62} material={materials.dark} tip={materials.glow} tilt={0.18} />
        <Antenna position={[headWidth * 0.42, 0.3, -0.02]} height={headStyle === 'command' ? 0.72 : 0.4} material={materials.dark} tip={materials.accent} tilt={-0.18} />
        <Bolt position={[0, 0.1, depth * 0.21 + 0.03]} material={materials.accent} scale={0.03} />
      </group>

      {/* ---------------------------- SCHIENA ------------------------------- */}
      <mesh position={[0, torsoCenter + 0.08, -depth / 2 - 0.06]} material={materials.secondary} castShadow>
        <boxGeometry args={[width * 0.72, height * 0.58, 0.14]} />
      </mesh>
      <VentSlats
        position={[0, torsoCenter + 0.08, -depth / 2 - 0.14]}
        rotation={[0, Math.PI, 0]}
        count={5}
        width={width * 0.42}
        material={materials.dark}
      />
      <Cable
        points={[
          [-width * 0.28, torsoCenter + 0.4, -depth / 2 - 0.02],
          [-width * 0.34, torsoCenter + 0.72, -depth / 2 - 0.2],
          [-width * 0.12, headY - 0.05, -0.1]
        ]}
        material={materials.rubber}
        radius={0.035}
      />
      <Cable
        points={[
          [width * 0.28, torsoCenter + 0.4, -depth / 2 - 0.02],
          [width * 0.34, torsoCenter + 0.72, -depth / 2 - 0.2],
          [width * 0.12, headY - 0.05, -0.1]
        ]}
        material={materials.rubber}
        radius={0.035}
      />

      {/* Pannellature e bulloni */}
      <PanelSeam position={[0, torsoCenter - height * 0.12, depth / 2 + 0.17]} size={[width * 0.72, 0.012, 0.01]} material={materials.dark} />
      <PanelSeam position={[width * 0.31, torsoCenter + height * 0.02, depth / 2 + 0.16]} size={[0.012, height * 0.4, 0.01]} material={materials.dark} />
      <Bolt position={[-width * 0.38, torsoCenter + height * 0.37, depth / 2 + 0.15]} material={materials.accent} scale={0.03} />
      <Bolt position={[width * 0.38, torsoCenter + height * 0.37, depth / 2 + 0.15]} material={materials.accent} scale={0.03} />

      {/* Luci di servizio */}
      <mesh position={[width * 0.44, torsoCenter - height * 0.18, depth / 2 + 0.03]} material={materials.glow}>
        <sphereGeometry args={[0.035, 8, 8]} />
      </mesh>
      <mesh position={[-width * 0.44, torsoCenter - height * 0.18, depth / 2 + 0.03]} material={materials.glow}>
        <sphereGeometry args={[0.035, 8, 8]} />
      </mesh>

      {dim && (
        <mesh position={[0, torsoCenter, 0]} material={materials.glass} visible={false}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      )}
    </group>
  )
}
