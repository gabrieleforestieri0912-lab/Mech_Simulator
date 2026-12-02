import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard, ContactShadows, Instance, Instances, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { BayState } from '@/types/mecha'
import { getBayLayout } from '@/data/bays'
import { getPalette } from '@/lib/palette'
import { getBayDecal, getBayHoloLabel, getGratingTexture, getHazardTexture } from '@/lib/textures'
import { damp } from '@/lib/format'
import { useQualityTier } from '@/store/useQualityStore'

interface BayPlatformProps {
  bay: BayState
  active: boolean
}

/* -------------------------------------------------------------------------- */
/* Shader olografico                                                          */
/* -------------------------------------------------------------------------- */

const barrierVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const barrierFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    float scan = smoothstep(0.86, 1.0, sin(vUv.y * 150.0 - uTime * 4.5) * 0.5 + 0.5);
    float grid = smoothstep(0.94, 1.0, sin(vUv.x * 90.0) * 0.5 + 0.5);
    float vertical = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
    float pulse = 0.65 + 0.35 * sin(uTime * 2.2);
    float edge = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
    float alpha = (scan * 0.13 + grid * 0.05 + 0.035) * vertical * edge * pulse * uStrength;
    vec3 color = uColor + vec3(0.1, 0.2, 0.2) * scan;
    gl_FragColor = vec4(color, alpha);
  }
`

function HologramWall({ width, height, position, rotation }: { width: number; height: number; position: [number, number, number]; rotation: [number, number, number] }) {
  const materialRef = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#5eead4') },
      uStrength: { value: 1 }
    }),
    []
  )
  useFrame((state) => {
    if (materialRef.current) materialRef.current.uniforms.uTime.value = state.clock.elapsedTime
  })
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[width, height]} />
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={barrierVertex}
        fragmentShader={barrierFragment}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  )
}

/* -------------------------------------------------------------------------- */
/* Piattaforma                                                                */
/* -------------------------------------------------------------------------- */

export function BayPlatform({ bay, active }: BayPlatformProps) {
  const layout = getBayLayout(bay.id)
  const palette = getPalette(bay.loadout.paint)
  const tier = useQualityTier()
  const highQuality = tier === 'high'
  const hazard = useMemo(() => getHazardTexture(), [])
  const grating = useMemo(() => getGratingTexture(), [])
  const decal = useMemo(() => getBayDecal(bay.id, layout.name, layout.sector), [bay.id, layout.sector])
  const holoLabel = useMemo(() => getBayHoloLabel(bay.id, layout.name), [bay.id])
  const ringRef = useRef<THREE.MeshStandardMaterial>(null)
  const clampRefs = useRef<THREE.Group[]>([])
  const clampLights = useRef<THREE.PointLight[]>([])
  const barrierRef = useRef<THREE.Group>(null)

  // Geometrie ripetute: calcolate una volta e disegnate in un solo batch.
  const hazardStrips = useMemo(
    () =>
      Array.from({ length: 32 }, (_, index) => {
        const angle = (index / 32) * Math.PI * 2
        return {
          position: [Math.cos(angle) * 5.06, 0.37, Math.sin(angle) * 5.06] as [number, number, number],
          rotation: [0, -angle, 0] as [number, number, number],
          color: index % 2 === 0 ? '#ffffff' : '#7a7a7a'
        }
      }),
    []
  )

  const bayRays = useMemo(
    () =>
      Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * Math.PI * 2
        return {
          position: [Math.cos(angle) * 3.45, 0.372, Math.sin(angle) * 3.45] as [number, number, number],
          rotation: [-Math.PI / 2, 0, -angle] as [number, number, number]
        }
      }),
    []
  )

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    if (ringRef.current) {
      ringRef.current.emissiveIntensity = active ? 2.2 + Math.sin(t * 2.4) * 0.8 : 0.35
    }
    for (const clamp of clampRefs.current) {
      if (!clamp) continue
      const target = bay.testMode ? 0.62 : 0
      clamp.position.y = damp(clamp.position.y, target, 7, delta)
    }
    for (const light of clampLights.current) {
      if (!light) continue
      light.intensity = bay.testMode ? 6 + Math.sin(t * 5) * 2 : 0
    }
    if (barrierRef.current) {
      barrierRef.current.visible = bay.testMode
      const target = bay.testMode ? 1 : 0
      barrierRef.current.scale.y = damp(barrierRef.current.scale.y, target, 6, delta)
    }
  })

  const accent = palette.accent
  const glow = palette.glow

  return (
    <group position={[layout.position[0], 0, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      {/* Basamento */}
      <mesh position={[0, 0.18, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[5.25, 5.4, 0.36, 64]} />
        <meshStandardMaterial color="#161e23" metalness={0.85} roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.355, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[5.12, 64]} />
        <meshStandardMaterial map={grating} color="#6b7a80" metalness={0.7} roughness={0.62} />
      </mesh>
      {/* Anello esterno */}
      <mesh position={[0, 0.385, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[5.14, 0.055, 8, 96]} />
        <meshStandardMaterial ref={ringRef} color={accent} emissive={accent} emissiveIntensity={0.6} metalness={0.7} roughness={0.3} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.39, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[4.78, 0.018, 6, 96]} />
        <meshBasicMaterial color={glow} transparent opacity={active ? 0.65 : 0.18} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Strisce di pericolo sul bordo: 32 elementi in un solo draw call */}
      <Instances limit={32} receiveShadow castShadow={false}>
        <boxGeometry args={[0.92, 0.02, 0.3]} />
        <meshStandardMaterial
          map={hazard}
          metalness={0.45}
          roughness={0.55}
          emissive={active ? accent : '#000000'}
          emissiveIntensity={active ? 0.12 : 0}
        />
        {hazardStrips.map((strip, index) => (
          <Instance key={index} position={strip.position} rotation={strip.rotation} color={strip.color} />
        ))}
      </Instances>

      {/* Raggi e segmenti interni: 8 elementi in un solo draw call */}
      <Instances limit={8}>
        <planeGeometry args={[0.9, 0.05]} />
        <meshBasicMaterial color={active ? glow : '#3b4a50'} transparent opacity={active ? 0.55 : 0.3} toneMapped={false} />
        {bayRays.map((ray, index) => (
          <Instance key={index} position={ray.position} rotation={ray.rotation} />
        ))}
      </Instances>

      {/* Decal baia */}
      <mesh position={[0, 0.374, 3.15]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.5, 2.5]} />
        <meshBasicMaterial map={decal} transparent opacity={0.72} toneMapped={false} depthWrite={false} />
      </mesh>

      {/* Etichetta olografica flottante */}
      <Billboard position={[0, 5.9, 3.9]}>
        <mesh>
          <planeGeometry args={[3.4, 1.7]} />
          <meshBasicMaterial map={holoLabel} transparent opacity={active ? 0.84 : 0.4} toneMapped={false} depthWrite={false} />
        </mesh>
        {highQuality || active ? (
          <pointLight color={glow} intensity={active ? 3 : 0.8} distance={4} decay={2} />
        ) : null}
      </Billboard>
      {/* Nota: le luci puntuali per baia sono la voce di costo più alta sui
          materiali standard. In qualità bassa resta solo quella della baia in
          primo piano; le altre etichette restano visibili perché emissive. */}

      {/* Blocchi di sicurezza */}
      {[0, 1, 2, 3].map((index) => {
        const angle = Math.PI / 4 + (index / 4) * Math.PI * 2
        const x = Math.cos(angle) * 4.4
        const z = Math.sin(angle) * 4.4
        return (
          <group key={index}>
            <RoundedBox args={[0.95, 0.34, 0.95]} radius={0.04} smoothness={2} position={[x, 0.17, z]} castShadow>
              <meshStandardMaterial color="#1a242a" metalness={0.8} roughness={0.45} />
            </RoundedBox>
            <group
              position={[x, 0, z]}
              ref={(element) => {
                if (element) clampRefs.current[index] = element
              }}
            >
              <RoundedBox args={[0.62, 0.4, 0.62]} radius={0.04} smoothness={2} position={[0, 0.6, 0]} castShadow>
                <meshStandardMaterial color="#2a363d" metalness={0.8} roughness={0.38} />
              </RoundedBox>
              <mesh position={[0, 0.6, 0.32]}>
                <boxGeometry args={[0.42, 0.08, 0.02]} />
                <meshBasicMaterial color={accent} toneMapped={false} />
              </mesh>
              {bay.testMode ? (
                <pointLight
                  ref={(light) => {
                    if (light) clampLights.current[index] = light
                  }}
                  position={[0, 0.95, 0]}
                  color="#f59e0b"
                  intensity={0}
                  distance={3}
                  decay={2}
                />
              ) : null}
            </group>
          </group>
        )
      })}

      {/* Barriera olografica di sicurezza. Il lato posteriore resta aperto:
          è da lì che la regia del collaudo inquadra il mecha, mentre i collider
          continuano a contenere il telaio su tutti e quattro i lati. */}
      <group ref={barrierRef} scale={[1, 0, 1]} visible={false}>
        <HologramWall width={10.1} height={5.2} position={[0, 2.6, 4.95]} rotation={[0, 0, 0]} />
        <HologramWall width={9.9} height={5.2} position={[4.95, 2.6, 0]} rotation={[0, -Math.PI / 2, 0]} />
        <HologramWall width={9.9} height={5.2} position={[-4.95, 2.6, 0]} rotation={[0, Math.PI / 2, 0]} />
        <mesh position={[0, 5.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[4.95, 0.025, 6, 96]} />
          <meshBasicMaterial color="#5eead4" transparent opacity={0.55} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <pointLight position={[0, 4.8, 0]} color="#5eead4" intensity={4} distance={12} decay={2} />
      </group>

      {/* Ombra di contatto della baia attiva. In qualità bassa viene cotta una
          sola volta: è un passaggio extra per frame che su iGPU si sente. */}
      {active && (
        <ContactShadows
          position={[0, 0.4, 0]}
          scale={13}
          resolution={highQuality ? 256 : 128}
          blur={highQuality ? 2.6 : 1.8}
          far={6}
          frames={highQuality ? Infinity : 1}
          opacity={0.72}
          color="#000000"
        />
      )}
    </group>
  )
}
