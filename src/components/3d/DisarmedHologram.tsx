import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getProhibitedTexture } from '@/lib/textures'
import type { Vec3 } from '@/types/mecha'

/** Rosso del segnale: pieno e trasparente, senza somma additiva né alone. */
const HOLOGRAM_RED = '#e0392b'
const BASE_OPACITY = 0.78

interface DisarmedHologramProps {
  /** Centro del segnale, in coordinate del mondo. */
  position: Vec3
  /** Lato del segnale, metri. */
  size: number
}

/**
 * Segnale olografico di divieto proiettato davanti allo scafo di un mecha
 * senza nessuna arma montata. Guarda sempre la camera, sfarfalla appena come
 * una proiezione e ha una base di proiezione sotto. Sta fuori dal batch del
 * mecha: è trasparente e si muove.
 */
export function DisarmedHologram({ position, size }: DisarmedHologramProps) {
  const plane = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const texture = getProhibitedTexture()

  useFrame(({ camera, clock }) => {
    const mesh = plane.current
    if (!mesh) return
    // Ruota solo attorno alla verticale: il segnale resta dritto.
    mesh.rotation.y = Math.atan2(camera.position.x - position[0], camera.position.z - position[2])
    const t = clock.elapsedTime
    if (material.current) {
      const flicker = Math.sin(t * 23) * 0.04 + (Math.sin(t * 2.3) > 0.97 ? -0.25 : 0)
      material.current.opacity = BASE_OPACITY + flicker
    }
    mesh.position.y = position[1] + Math.sin(t * 1.4) * size * 0.015
  })

  return (
    <group>
      <mesh ref={plane} position={position} renderOrder={10}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial
          ref={material}
          map={texture}
          color={HOLOGRAM_RED}
          transparent
          opacity={BASE_OPACITY}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}
