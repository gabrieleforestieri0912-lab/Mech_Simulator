import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'
import { getGlowTexture } from '@/lib/textures'

interface SparkBurstProps {
  position: Vec3
  color?: string
  count?: number
  scale?: number
  duration?: number
  onDone: () => void
}

/**
 * Esplosione di scintille a particelle: usata per impatti, flash di
 * equipaggiamento e stress test. Ogni burst è autocontenuto e si rimuove.
 */
export function SparkBurst({
  position,
  color = '#7dd3fc',
  count = 26,
  scale = 1,
  duration = 0.85,
  onDone
}: SparkBurstProps) {
  const pointsRef = useRef<THREE.Points>(null)
  const materialRef = useRef<THREE.PointsMaterial>(null)
  const elapsed = useRef(0)

  const { positions, velocities } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const vel = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = 0
      pos[i * 3 + 1] = 0
      pos[i * 3 + 2] = 0
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      const speed = (0.8 + Math.random() * 4.2) * scale
      vel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed
      vel[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed + 1.2 * scale
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed
    }
    return { positions: pos, velocities: vel }
  }, [count, scale])

  useEffect(() => {
    const timer = window.setTimeout(onDone, duration * 1000)
    return () => window.clearTimeout(timer)
  }, [duration, onDone])

  useFrame((_, delta) => {
    elapsed.current += delta
    const points = pointsRef.current
    if (!points) return
    const geometry = points.geometry
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute
    const array = attribute.array as Float32Array
    for (let i = 0; i < count; i += 1) {
      velocities[i * 3 + 1] -= 9.8 * delta
      array[i * 3] += velocities[i * 3] * delta
      array[i * 3 + 1] += velocities[i * 3 + 1] * delta
      array[i * 3 + 2] += velocities[i * 3 + 2] * delta
      velocities[i * 3] *= 1 - delta * 1.6
      velocities[i * 3 + 2] *= 1 - delta * 1.6
    }
    attribute.needsUpdate = true
    if (materialRef.current) {
      materialRef.current.opacity = Math.max(0, 1 - elapsed.current / duration)
    }
  })

  return (
    <points ref={pointsRef} position={position}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        color={color}
        size={0.075 * scale}
        sizeAttenuation
        transparent
        opacity={1}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        map={getGlowTexture()}
        toneMapped={false}
      />
    </points>
  )
}

interface HoloPulseProps {
  position: Vec3
  color?: string
  onDone: () => void
}

/** Anello olografico di aggancio hardpoint. */
export function HoloPulse({ position, color = '#5eead4', onDone }: HoloPulseProps) {
  const ringRef = useRef<THREE.Mesh>(null)
  const beamRef = useRef<THREE.Mesh>(null)
  const groupRef = useRef<THREE.Group>(null)
  const elapsed = useRef(0)

  useEffect(() => {
    const timer = window.setTimeout(onDone, 900)
    return () => window.clearTimeout(timer)
  }, [onDone])

  useFrame((_, delta) => {
    elapsed.current += delta
    const t = Math.min(1, elapsed.current / 0.9)
    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.3 + t * 2.6)
      const material = ringRef.current.material as THREE.MeshBasicMaterial
      material.opacity = (1 - t) * 0.8
    }
    if (beamRef.current) {
      const material = beamRef.current.material as THREE.MeshBasicMaterial
      material.opacity = (1 - t) * 0.35
      beamRef.current.scale.y = 0.4 + t * 1.6
    }
    if (groupRef.current) groupRef.current.rotation.y += delta * 2.2
  })

  return (
    <group position={position}>
      <group ref={groupRef}>
        <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.38, 0.018, 6, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={beamRef} position={[0, 0.6, 0]}>
          <cylinderGeometry args={[0.28, 0.12, 1.2, 12, 1, true]} />
          <meshBasicMaterial color={color} transparent opacity={0.25} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      <pointLight color={color} intensity={6} distance={3} decay={2} />
    </group>
  )
}

/** Onda di shock per gli impatti più violenti. */
export function ShockRing({ position, color = '#f87171', onDone }: HoloPulseProps) {
  const ringRef = useRef<THREE.Mesh>(null)
  const elapsed = useRef(0)
  useEffect(() => {
    const timer = window.setTimeout(onDone, 700)
    return () => window.clearTimeout(timer)
  }, [onDone])

  useFrame((_, delta) => {
    elapsed.current += delta
    const t = Math.min(1, elapsed.current / 0.7)
    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.2 + t * 4)
      const material = ringRef.current.material as THREE.MeshBasicMaterial
      material.opacity = (1 - t) * 0.5
    }
  })

  return (
    <mesh ref={ringRef} position={position} rotation={[Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.35, 0.42, 48]} />
      <meshBasicMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
