import { useMemo } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'

interface BoltProps {
  position: Vec3
  rotation?: Vec3
  material: THREE.Material
  scale?: number
}

export function Bolt({ position, rotation = [0, 0, 0], material, scale = 0.045 }: BoltProps) {
  return (
    <mesh position={position} rotation={rotation} material={material} castShadow={false}>
      <cylinderGeometry args={[scale, scale, scale * 1.7, 6]} />
    </mesh>
  )
}

interface VentSlatsProps {
  position: Vec3
  rotation?: Vec3
  count?: number
  width?: number
  height?: number
  depth?: number
  gap?: number
  material: THREE.Material
}

export function VentSlats({
  position,
  rotation = [0, 0, 0],
  count = 5,
  width = 0.34,
  height = 0.045,
  depth = 0.05,
  gap = 0.075,
  material
}: VentSlatsProps) {
  return (
    <group position={position} rotation={rotation}>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[0, (index - (count - 1) / 2) * gap, 0]} material={material} castShadow={false}>
          <boxGeometry args={[width, height, depth]} />
        </mesh>
      ))}
    </group>
  )
}

interface PistonProps {
  from: Vec3
  to: Vec3
  radius?: number
  housing: THREE.Material
  rod: THREE.Material
}

/** Pistone idraulico: cilindro esterno + stelo metallico, orientato tra due punti. */
export function Piston({ from, to, radius = 0.055, housing, rod }: PistonProps) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const direction = new THREE.Vector3().subVectors(b, a)
    const len = direction.length()
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    return { position: mid.toArray() as Vec3, quaternion: quat, length: len }
  }, [from, to])

  return (
    <group position={position} quaternion={quaternion}>
      <mesh position={[0, -length * 0.12, 0]} material={housing} castShadow>
        <cylinderGeometry args={[radius * 1.35, radius * 1.35, length * 0.55, 8]} />
      </mesh>
      <mesh position={[0, length * 0.22, 0]} material={rod} castShadow>
        <cylinderGeometry args={[radius * 0.55, radius * 0.55, length * 0.6, 6]} />
      </mesh>
      <mesh position={[0, -length * 0.4, 0]} material={housing} castShadow={false}>
        <cylinderGeometry args={[radius * 1.7, radius * 1.7, radius * 0.8, 8]} />
      </mesh>
    </group>
  )
}

interface CableProps {
  points: Vec3[]
  radius?: number
  material: THREE.Material
  segments?: number
}

/** Cavo in gomma che segue una curva di Catmull-Rom. */
export function Cable({ points, radius = 0.035, material, segments = 24 }: CableProps) {
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
    return new THREE.TubeGeometry(curve, segments, radius, 5, false)
  }, [points, radius, segments])
  return <mesh geometry={geometry} material={material} castShadow={false} />
}

interface PanelSeamProps {
  position: Vec3
  rotation?: Vec3
  size: Vec3
  material: THREE.Material
}

export function PanelSeam({ position, rotation = [0, 0, 0], size, material }: PanelSeamProps) {
  return (
    <mesh position={position} rotation={rotation} material={material} castShadow={false}>
      <boxGeometry args={size} />
    </mesh>
  )
}

interface AntennaProps {
  position: Vec3
  height?: number
  material: THREE.Material
  tip: THREE.Material
  tilt?: number
}

export function Antenna({ position, height = 0.7, material, tip, tilt = 0.15 }: AntennaProps) {
  return (
    <group position={position} rotation={[0, 0, tilt]}>
      <mesh position={[0, height / 2, 0]} material={material} castShadow={false}>
        <cylinderGeometry args={[0.012, 0.02, height, 5]} />
      </mesh>
      <mesh position={[0, height, 0]} material={tip} castShadow={false}>
        <sphereGeometry args={[0.04, 8, 8]} />
      </mesh>
    </group>
  )
}
