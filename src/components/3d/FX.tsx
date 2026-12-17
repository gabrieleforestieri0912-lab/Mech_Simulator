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
 * Scintille: partono dal punto d'impatto, cadono per gravità e si spengono.
 * Usate per i colpi a segno e per l'aggancio di un modulo. Ogni scoppio è
 * autocontenuto e si rimuove da solo.
 */
export function SparkBurst({ position, color = '#ffb347', count = 26, scale = 1, duration = 0.85, onDone }: SparkBurstProps) {
  const pointsRef = useRef<THREE.Points>(null)
  const materialRef = useRef<THREE.PointsMaterial>(null)
  const elapsed = useRef(0)

  const { positions, velocities } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const vel = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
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
    const attribute = points.geometry.getAttribute('position') as THREE.BufferAttribute
    const array = attribute.array as Float32Array
    const drag = 1 - delta * 1.6
    for (let i = 0; i < count; i += 1) {
      velocities[i * 3 + 1] -= 9.8 * delta
      array[i * 3] += velocities[i * 3] * delta
      array[i * 3 + 1] += velocities[i * 3 + 1] * delta
      array[i * 3 + 2] += velocities[i * 3 + 2] * delta
      velocities[i * 3] *= drag
      velocities[i * 3 + 2] *= drag
    }
    attribute.needsUpdate = true
    if (materialRef.current) materialRef.current.opacity = Math.max(0, 1 - elapsed.current / duration)
  })

  return (
    <points ref={pointsRef} position={position} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        color={color}
        size={0.06 * scale}
        sizeAttenuation
        transparent
        opacity={1}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        map={getGlowTexture()}
      />
    </points>
  )
}

/** Sotto il pavimento: si disegna, quindi lo shader si compila, ma non si vede. */
const KEEPER_POSITION: Vec3 = [0, -40, 0]
/** Fotogrammi in cui gli esemplari restano disegnati: il tempo di compilare. */
const KEEPER_FRAMES = 4
const KEEPER_POINT = new Float32Array(3)

/**
 * Tiene pronti gli shader degli effetti di tiro. Tracciante, vampa e
 * scintille nascono e muoiono a ogni colpo, e three.js butta via uno shader
 * quando sparisce l'ultimo materiale che lo usa: senza questo componente la
 * scheda video li ricompila a ogni collaudo, e su una grafica integrata sono
 * diversi decimi di secondo a immagine ferma.
 * Qui un esemplare di ciascuno viene disegnato all'avvio, fuori vista, e poi
 * nascosto ma mai smontato, così lo shader resta in uso.
 */
export function FxShaderKeeper() {
  const group = useRef<THREE.Group>(null)
  const frames = useRef(0)

  useFrame(() => {
    if (!group.current || frames.current > KEEPER_FRAMES) return
    frames.current += 1
    if (frames.current > KEEPER_FRAMES) group.current.visible = false
  })

  return (
    <group ref={group} position={KEEPER_POSITION} scale={0.01}>
      {/* Tracciante e barra del bersaglio. */}
      <mesh frustumCulled={false}>
        <planeGeometry />
        <meshBasicMaterial />
      </mesh>
      {/* Vampa di volata. */}
      <sprite frustumCulled={false}>
        <spriteMaterial map={getGlowTexture()} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </sprite>
      {/* Scintille: gli stessi parametri di SparkBurst. */}
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[KEEPER_POINT, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.06} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending} map={getGlowTexture()} />
      </points>
    </group>
  )
}
