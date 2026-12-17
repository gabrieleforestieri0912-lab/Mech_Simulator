import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'
import { PORTHOLE_TILE, getMarkingSheet, type Marking } from '@/lib/textures'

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

const FACING: Record<'x' | '-x' | 'z' | '-z', Vec3> = { x: [0, Math.PI / 2, 0], '-x': [0, -Math.PI / 2, 0], z: [0, 0, 0], '-z': [0, Math.PI, 0] }
const decalCache = new Map<string, THREE.BufferGeometry>()

/** Scritta o simbolo di servizio, ritagliata dal foglio comune: cambia la geometria, non il materiale. */
export function Decal({ mark, position, facing, width, material }: { mark: Marking; position: Vec3; facing: keyof typeof FACING; width: number; material: THREE.Material }) {
  const { u, v, w, h } = getMarkingSheet().marks[mark]
  const key = `${mark}:${width.toFixed(3)}`
  let geometry = decalCache.get(key)
  if (!geometry) {
    geometry = new THREE.PlaneGeometry(width, (width * h) / w)
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h)
    decalCache.set(key, geometry)
  }
  return <mesh geometry={geometry} position={position} rotation={FACING[facing]} material={material} castShadow={false} />
}

const portholeCache = new Map<string, THREE.BufferGeometry>()

/** Fascia di oblò: la grandezza di una finestra resta la stessa, qualunque sia la fascia. */
export function Portholes({ position, facing, size, material }: { position: Vec3; facing: keyof typeof FACING; size: [number, number]; material: THREE.Material }) {
  const key = size.map((value) => value.toFixed(3)).join(':')
  let geometry = portholeCache.get(key)
  if (!geometry) {
    geometry = new THREE.PlaneGeometry(size[0], size[1])
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * size[0]) / PORTHOLE_TILE, (uv.getY(i) * size[1]) / PORTHOLE_TILE)
    portholeCache.set(key, geometry)
  }
  return <mesh geometry={geometry} position={position} rotation={FACING[facing]} material={material} castShadow={false} />
}

const beaconCache = new Map<string, THREE.BufferGeometry>()

/** Luce accesa: la forma è colorata nei vertici, il materiale è uno per tutte. */
export function Beacon({ position, color, size = 0.04, lamp = false, material }: { position: Vec3; color: string; size?: number; lamp?: boolean; material: THREE.Material }) {
  const key = `${color}:${size}:${lamp}`
  let geometry = beaconCache.get(key)
  if (!geometry) {
    geometry = lamp ? new THREE.CylinderGeometry(size, size, 0.02, 14).rotateX(Math.PI / 2) : new THREE.SphereGeometry(size, 10, 8)
    const tint = new THREE.Color(color)
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    beaconCache.set(key, geometry)
  }
  return <mesh geometry={geometry} position={position} material={material} castShadow={false} />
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
    // Gli estremi arrivano come array letterali: si confrontano per valore.
  }, [from.join(), to.join()])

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
    // I punti arrivano come array letterali: si confrontano per valore, altrimenti
    // il tubo verrebbe rigenerato (e mai liberato) a ogni render del genitore.
  }, [points.flat().join(), radius, segments])
  useEffect(() => () => geometry.dispose(), [geometry])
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

interface RivetRowProps {
  from: Vec3
  to: Vec3
  count: number
  material: THREE.Material
  /** Asse della testa del rivetto: la normale della lamiera. */
  normal?: 'x' | 'y' | 'z'
  size?: number
}

const RIVET_ROTATION: Record<NonNullable<RivetRowProps['normal']>, Vec3> = {
  x: [0, 0, Math.PI / 2],
  y: [0, 0, 0],
  z: [Math.PI / 2, 0, 0]
}

/** Fila di rivetti a teste tonde tra due punti, su una lamiera con la normale indicata. */
export function RivetRow({ from, to, count, material, normal = 'z', size = 0.018 }: RivetRowProps) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => {
        const t = count === 1 ? 0.5 : index / (count - 1)
        const position: Vec3 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]
        return (
          <mesh key={index} position={position} rotation={RIVET_ROTATION[normal]} material={material} castShadow={false}>
            <cylinderGeometry args={[size, size * 1.15, size * 0.9, 6]} />
          </mesh>
        )
      })}
    </>
  )
}

interface HatchProps {
  position: Vec3
  rotation?: Vec3
  size: [number, number]
  panel: THREE.Material
  hardware: THREE.Material
}

/** Portello d'ispezione: pannello in rilievo, cerniere e maniglia a staffa. La faccia guarda +Z. */
export function Hatch({ position, rotation = [0, 0, 0], size, panel, hardware }: HatchProps) {
  const [width, height] = size
  return (
    <group position={position} rotation={rotation}>
      <mesh material={panel} castShadow={false}>
        <boxGeometry args={[width, height, 0.025]} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[-width / 2 - 0.012, end * height * 0.3, 0.005]} material={hardware} castShadow={false}>
          <cylinderGeometry args={[0.016, 0.016, height * 0.22, 6]} />
        </mesh>
      ))}
      <mesh position={[width * 0.3, 0, 0.03]} rotation={[0, 0, Math.PI / 2]} material={hardware} castShadow={false}>
        <torusGeometry args={[Math.min(0.05, height * 0.2), 0.009, 4, 10, Math.PI]} />
      </mesh>
    </group>
  )
}

interface FinsProps {
  /** Centro del pacco di alette. */
  position: Vec3
  count: number
  /** Passo fra un'aletta e l'altra lungo Z. */
  pitch: number
  /** Larghezza e altezza di un'aletta. */
  size: [number, number]
  material: THREE.Material
}

/** Pacco di alette di raffreddamento perpendicolari all'asse Z: canne, condensatori, attuatori. */
export function Fins({ position, count, pitch, size, material }: FinsProps) {
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[0, 0, (index - (count - 1) / 2) * pitch]} material={material} castShadow={false}>
          <boxGeometry args={[size[0], size[1], 0.012]} />
        </mesh>
      ))}
    </group>
  )
}
