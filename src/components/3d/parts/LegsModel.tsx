import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { LegsPart, PaintDefinition } from '@/types/mecha'
import type { MechaMaterials } from '../materials'
import { useMechaMaterials } from '../materials'
import { Bolt, Piston, VentSlats } from './Greebles'
import { getHazardTexture } from '@/lib/textures'
import { damp } from '@/lib/format'

interface LegsModelProps {
  legs: LegsPart
  palette: PaintDefinition
  engineOn: boolean
  sag: number
}

interface BipedLegProps {
  side: -1 | 1
  hipHeight: number
  materials: MechaMaterials
  engineOn: boolean
  sag: number
  phase: number
  position?: [number, number, number]
  yaw?: number
  scale?: number
}

/** Gamba bipede articolata con gait procedurale, pistoni e piede corazzato. */
function BipedLeg({
  side,
  hipHeight,
  materials,
  engineOn,
  sag,
  phase,
  position = [0, 0, 0],
  yaw = 0,
  scale = 1
}: BipedLegProps) {
  const thighRef = useRef<THREE.Group>(null)
  const kneeRef = useRef<THREE.Group>(null)
  const footRef = useRef<THREE.Group>(null)

  const thighLength = (hipHeight - 0.26) * 0.5
  const shinLength = (hipHeight - 0.26) * 0.5
  const hipX = position[0]
  const hipZ = position[2]

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    const walk = engineOn ? 1 : 0
    const swing = Math.sin(t * 2.7 + phase)
    const lift = Math.max(0, Math.sin(t * 2.7 + phase + Math.PI * 0.5))
    const targetHip = walk * swing * 0.34 + sag * 0.16 + Math.sin(t * 1.4 + phase) * 0.008
    const targetKnee = walk * lift * 0.62 + sag * 0.4
    const targetFoot = -(targetHip * 0.35 + targetKnee * 0.55)

    if (thighRef.current) thighRef.current.rotation.x = damp(thighRef.current.rotation.x, targetHip, 12, delta || 0.016)
    if (kneeRef.current) kneeRef.current.rotation.x = damp(kneeRef.current.rotation.x, -targetKnee, 12, delta || 0.016)
    if (footRef.current) footRef.current.rotation.x = damp(footRef.current.rotation.x, targetFoot, 12, delta || 0.016)
  })

  return (
    <group position={[hipX, hipHeight, hipZ]} rotation={[0, yaw, 0]} scale={scale}>
      {/* Giunto anca */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.38, 16]} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.accent}>
        <torusGeometry args={[0.26, 0.032, 6, 20]} />
      </mesh>
      <mesh position={[0, 0.1, 0]} material={materials.glow}>
        <boxGeometry args={[0.02, 0.14, 0.14]} />
      </mesh>

      <group ref={thighRef}>
        {/* Coscia */}
        <RoundedBox
          args={[0.46, thighLength, 0.56]}
          radius={0.055}
          smoothness={2}
          position={[0, -thighLength / 2, 0]}
          material={materials.primary}
          castShadow
          receiveShadow
        />
        <RoundedBox
          args={[0.4, thighLength * 0.72, 0.12]}
          radius={0.03}
          smoothness={2}
          position={[0, -thighLength * 0.48, 0.3]}
          material={materials.secondary}
          castShadow
        />
        <VentSlats
          position={[side * 0.24, -thighLength * 0.52, 0.1]}
          rotation={[0, Math.PI / 2, 0]}
          count={4}
          width={0.28}
          material={materials.dark}
        />
        <Piston
          from={[-side * 0.14, -0.12, -0.24]}
          to={[-side * 0.14, -thighLength + 0.06, -0.3]}
          radius={0.045}
          housing={materials.dark}
          rod={materials.accent}
        />
        <Bolt position={[side * 0.2, -0.2, 0.3]} material={materials.dark} scale={0.035} />
        <Bolt position={[side * 0.2, -thighLength * 0.75, 0.3]} material={materials.dark} scale={0.035} />

        <group ref={kneeRef} position={[0, -thighLength, 0]}>
          {/* Ginocchio */}
          <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
            <cylinderGeometry args={[0.23, 0.23, 0.4, 16]} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]} material={materials.accent}>
            <torusGeometry args={[0.24, 0.028, 6, 20]} />
          </mesh>
          <RoundedBox
            args={[0.3, 0.22, 0.16]}
            radius={0.03}
            smoothness={2}
            position={[0, 0.04, 0.28]}
            material={materials.secondary}
            castShadow
          />
          <mesh position={[0, 0.02, 0.37]} material={materials.glow}>
            <boxGeometry args={[0.16, 0.018, 0.01]} />
          </mesh>

          {/* Stinco */}
          <RoundedBox
            args={[0.42, shinLength, 0.5]}
            radius={0.05}
            smoothness={2}
            position={[0, -shinLength / 2, 0]}
            material={materials.primary}
            castShadow
            receiveShadow
          />
          <RoundedBox
            args={[0.36, shinLength * 0.65, 0.1]}
            radius={0.03}
            smoothness={2}
            position={[0, -shinLength * 0.46, 0.27]}
            material={materials.secondary}
            castShadow
          />
          <Piston
            from={[side * 0.13, -0.1, -0.24]}
            to={[side * 0.13, -shinLength + 0.1, -0.28]}
            radius={0.038}
            housing={materials.dark}
            rod={materials.accent}
          />
          <mesh position={[0, -shinLength * 0.82, 0.23]} material={materials.glow}>
            <boxGeometry args={[0.2, 0.02, 0.02]} />
          </mesh>
          <VentSlats
            position={[-side * 0.22, -shinLength * 0.35, 0.04]}
            rotation={[0, -Math.PI / 2, 0]}
            count={3}
            width={0.2}
            material={materials.dark}
          />

          <group ref={footRef} position={[0, -shinLength, 0]}>
            {/* Caviglia */}
            <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark}>
              <cylinderGeometry args={[0.16, 0.16, 0.3, 12]} />
            </mesh>
            <RoundedBox
              args={[0.5, 0.22, 0.86]}
              radius={0.05}
              smoothness={2}
              position={[0, -0.11, 0.16]}
              material={materials.secondary}
              castShadow
              receiveShadow
            />
            <mesh position={[0, -0.22, 0.16]} material={materials.rubber} receiveShadow>
              <boxGeometry args={[0.52, 0.05, 0.9]} />
            </mesh>
            {/* Dita e tallone */}
            <mesh position={[0, -0.12, 0.62]} rotation={[0.12, 0, 0]} material={materials.primary} castShadow>
              <boxGeometry args={[0.46, 0.16, 0.2]} />
            </mesh>
            <mesh position={[0, -0.1, -0.3]} material={materials.primary} castShadow>
              <boxGeometry args={[0.42, 0.18, 0.18]} />
            </mesh>
            <mesh position={[0, -0.02, 0.62]} material={materials.glow}>
              <boxGeometry args={[0.3, 0.02, 0.02]} />
            </mesh>
            <Bolt position={[0.18, -0.02, 0.62]} material={materials.dark} scale={0.025} />
            <Bolt position={[-0.18, -0.02, 0.62]} material={materials.dark} scale={0.025} />
          </group>
        </group>
      </group>
    </group>
  )
}

function QuadFrame({ legs, materials }: { legs: LegsPart; materials: MechaMaterials }) {
  const hipHeight = legs.hipHeight
  return (
    <group>
      <RoundedBox
        args={[1.7, 0.62, 1.5]}
        radius={0.09}
        smoothness={2}
        position={[0, hipHeight - 0.3, 0]}
        material={materials.secondary}
        castShadow
      />
      <RoundedBox
        args={[1.2, 0.25, 1.1]}
        radius={0.05}
        smoothness={2}
        position={[0, hipHeight + 0.08, 0]}
        material={materials.primary}
        castShadow
      />
      <mesh position={[0, hipHeight - 0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.glow}>
        <cylinderGeometry args={[0.22, 0.22, 1.52, 16]} />
      </mesh>
      <VentSlats position={[0, hipHeight - 0.15, 0.78]} count={4} width={0.6} material={materials.dark} />
    </group>
  )
}

function TrackPod({
  side,
  materials,
  engineOn
}: {
  side: -1 | 1
  materials: MechaMaterials
  engineOn: boolean
}) {
  const wheelRefs = useRef<THREE.Mesh[]>([])
  const hazard = getHazardTexture()
  useFrame((_, delta) => {
    if (!engineOn) return
    for (const wheel of wheelRefs.current) {
      if (wheel) wheel.rotation.y += delta * 5.5
    }
  })

  return (
    <group position={[side * 1.02, 0, 0]}>
      <RoundedBox args={[0.78, 0.95, 2.9]} radius={0.08} smoothness={2} position={[0, 0.62, 0]} material={materials.secondary} castShadow />
      {/* Corazza superiore */}
      <RoundedBox args={[0.9, 0.2, 2.45]} radius={0.04} smoothness={2} position={[side * 0.12, 1.08, 0]} material={materials.primary} castShadow />
      <mesh position={[side * 0.44, 0.98, 0]} material={materials.dark}>
        <boxGeometry args={[0.04, 0.18, 2.2]} />
      </mesh>
      {[-0.92, -0.31, 0.31, 0.92].map((z, index) => (
        <group key={z} position={[side * 0.4, 0.32, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh
            ref={(element) => {
              if (element) wheelRefs.current[index] = element
            }}
            material={materials.dark}
            castShadow
          >
            <cylinderGeometry args={[0.3, 0.3, 0.18, 14]} />
          </mesh>
          <mesh material={materials.accent}>
            <cylinderGeometry args={[0.2, 0.2, 0.2, 10]} />
          </mesh>
        </group>
      ))}
      {/* Cingolo: piastre superiori/inferiori + strisce di pericolo */}
      <mesh position={[0, 0.96, 0]} material={materials.rubber} castShadow>
        <boxGeometry args={[0.9, 0.1, 2.9]} />
      </mesh>
      <mesh position={[0, 0.15, 0]} material={materials.rubber}>
        <boxGeometry args={[0.9, 0.1, 2.9]} />
      </mesh>
      {[-1.2, 1.2].map((z) => (
        <mesh key={z} position={[0, 0.55, z]} rotation={[Math.PI / 2, 0, 0]} material={materials.rubber}>
          <cylinderGeometry args={[0.4, 0.4, 0.9, 12, 1, true]} />
        </mesh>
      ))}
      <mesh position={[side * 0.46, 1.12, 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.72, 1.6]} />
        <meshStandardMaterial map={hazard} roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[side * 0.47, 0.55, -1.35]} rotation={[0, Math.PI / 2, 0]} material={materials.glow}>
        <planeGeometry args={[0.26, 0.1]} />
      </mesh>
      <mesh position={[side * 0.47, 0.55, 1.35]} rotation={[0, Math.PI / 2, 0]} material={materials.accent}>
        <planeGeometry args={[0.26, 0.1]} />
      </mesh>
    </group>
  )
}

/** Assemblaggio completa della locomozione, scelta dal catalogo. */
export function LegsModel({ legs, palette, engineOn, sag }: LegsModelProps) {
  const materials = useMechaMaterials(palette, legs.accent, legs.emissive)
  const hazard = useMemo(() => getHazardTexture(), [])

  if (legs.legType === 'tracks') {
    return (
      <group name={`legs-${legs.id}`}>
        <TrackPod side={-1} materials={materials} engineOn={engineOn} />
        <TrackPod side={1} materials={materials} engineOn={engineOn} />
        <RoundedBox args={[1.5, 0.55, 1.45]} radius={0.06} smoothness={2} position={[0, 1.32, 0]} material={materials.primary} castShadow />
        <RoundedBox args={[1.0, 0.75, 1.0]} radius={0.05} smoothness={2} position={[0, 1.7, 0]} material={materials.secondary} castShadow />
        <mesh position={[0, 1.35, 0.78]} material={materials.glow}>
          <boxGeometry args={[0.42, 0.06, 0.02]} />
        </mesh>
        <mesh position={[0, 0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.4, 0.36]} />
          <meshStandardMaterial map={hazard} roughness={0.6} metalness={0.4} />
        </mesh>
      </group>
    )
  }

  if (legs.legType === 'quad') {
    const h = legs.hipHeight
    const offsets: Array<{ x: -1 | 1; z: -1 | 1; phase: number }> = [
      { x: -1, z: -1, phase: 0 },
      { x: 1, z: -1, phase: Math.PI },
      { x: -1, z: 1, phase: Math.PI },
      { x: 1, z: 1, phase: 0 }
    ]
    return (
      <group name={`legs-${legs.id}`}>
        <QuadFrame legs={legs} materials={materials} />
        {offsets.map((offset, index) => (
          <BipedLeg
            key={index}
            side={offset.x}
            hipHeight={h}
            materials={materials}
            engineOn={engineOn}
            sag={sag * 0.6}
            phase={offset.phase}
            position={[offset.x * 1.18, 0, offset.z * 0.78]}
            yaw={offset.z * 0.24 * offset.x}
            scale={1}
          />
        ))}
      </group>
    )
  }

  return (
    <group name={`legs-${legs.id}`}>
      {/* Bacino corazzato */}
      <RoundedBox args={[1.28, 0.5, 0.8]} radius={0.07} smoothness={2} position={[0, legs.hipHeight - 0.1, 0]} material={materials.secondary} castShadow />
      <mesh position={[0, legs.hipHeight - 0.12, 0.42]} material={materials.accent}>
        <boxGeometry args={[0.6, 0.08, 0.03]} />
      </mesh>
      <mesh position={[0, legs.hipHeight - 0.12, -0.42]} material={materials.glow}>
        <boxGeometry args={[0.36, 0.04, 0.02]} />
      </mesh>
      <BipedLeg
        side={-1}
        hipHeight={legs.hipHeight}
        materials={materials}
        engineOn={engineOn}
        sag={sag}
        phase={Math.PI}
        position={[-legs.supportWidth * 0.34, 0, 0]}
      />
      <BipedLeg
        side={1}
        hipHeight={legs.hipHeight}
        materials={materials}
        engineOn={engineOn}
        sag={sag}
        phase={0}
        position={[legs.supportWidth * 0.34, 0, 0]}
      />
    </group>
  )
}
