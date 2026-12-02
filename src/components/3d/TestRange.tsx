import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard, RoundedBox } from '@react-three/drei'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import type { BayState, ImpactEvent, ProjectileEvent, Vec3 } from '@/types/mecha'
import { BAY_LAYOUTS, bayLocalToWorld, getBayLayout, targetWorldPosition } from '@/data/bays'
import { useHangarStore } from '@/store/useHangarStore'
import { getHazardTexture, getMarkingTexture, fireBus, impactBus } from '@/lib/textures'
import { SparkBurst, ShockRing } from './FX'

/* ============================================================================
 * Range di test: pavimento fisico, barriere contenitive, bersaglio corazzato,
 * proiettili balistici/energetici e particelle di impatto.
 * ========================================================================== */

/** Collider statici dell'hangar. Sempre presenti, la simulazione è in pausa in build mode. */
export function PhysicsStage() {
  const activeBay = useHangarStore((state) => state.activeBay)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const layout = getBayLayout(activeBay)
  const target = targetWorldPosition(activeBay)

  return (
    <>
      <RigidBody type="fixed" colliders={false} friction={0.9}>
        <CuboidCollider args={[62, 0.5, 58]} position={[0, -0.5, 0]} friction={1} restitution={0} />
        {BAY_LAYOUTS.map((bay) => (
          <CylinderCollider key={bay.id} args={[0.18, 5.3]} position={[bay.position[0], 0.18, bay.position[2]]} friction={1.2} />
        ))}
      </RigidBody>

      {testMode && (
        <>
          {/* Recinto fisico: la barriera olografica è anche un vincolo reale */}
          <RigidBody type="fixed" colliders={false} position={[layout.position[0], 0, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
            <CuboidCollider args={[5.05, 2.5, 0.1]} position={[0, 2.5, 5.0]} />
            <CuboidCollider args={[5.05, 2.5, 0.1]} position={[0, 2.5, -5.0]} />
            <CuboidCollider args={[0.1, 2.5, 5.0]} position={[5.0, 2.5, 0]} />
            <CuboidCollider args={[0.1, 2.5, 5.0]} position={[-5.0, 2.5, 0]} />
          </RigidBody>
          {/* Bersaglio: corpo fisso, così il mecha può anche collidervi contro */}
          <RigidBody type="fixed" colliders={false} position={[target[0], 0, target[2]]} rotation={[0, layout.yaw, 0]}>
            <CuboidCollider args={[1.9, 2.3, 0.8]} position={[0, 2.3, 0]} friction={0.8} />
            <CuboidCollider args={[1.6, 0.25, 1.4]} position={[0, 0.25, 0]} friction={0.9} />
          </RigidBody>
        </>
      )}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Bersaglio                                                                  */
/* -------------------------------------------------------------------------- */

function TestTarget({ bay }: { bay: BayState }) {
  const layout = getBayLayout(bay.id)
  const position = useMemo(() => bayLocalToWorld(bay.id, [0, 0, 12.5]), [bay.id])
  const hazard = useMemo(() => getHazardTexture(), [])
  const marking = useMemo(() => getMarkingTexture('TARGET', '#f87171'), [])
  const groupRef = useRef<THREE.Group>(null)
  const flashRef = useRef<THREE.PointLight>(null)
  const hitRef = useRef(0)
  const lastHit = useRef(bay.targetHitTick)
  const destroyed = bay.targetHp <= 0

  useEffect(() => {
    if (bay.targetHitTick !== lastHit.current) {
      lastHit.current = bay.targetHitTick
      hitRef.current = 1
    }
  }, [bay.targetHitTick])

  useFrame((_, delta) => {
    hitRef.current = Math.max(0, hitRef.current - delta * 4)
    if (flashRef.current) flashRef.current.intensity = hitRef.current * 24
    if (groupRef.current) {
      const targetTilt = destroyed ? -1.28 : 0
      groupRef.current.rotation.x += (targetTilt - groupRef.current.rotation.x) * Math.min(1, delta * 2.2)
    }
  })

  const hpRatio = Math.max(0, Math.min(1, bay.targetHp / 1000))
  const barColor = hpRatio > 0.6 ? '#34d399' : hpRatio > 0.3 ? '#fbbf24' : '#f87171'

  return (
    <group ref={groupRef} position={[position[0], 0, position[2]]} rotation={[0, layout.yaw, 0]}>
      {/* Base corazzata */}
      <mesh position={[0, 0.22, 0]} receiveShadow castShadow>
        <boxGeometry args={[4.4, 0.44, 3.2]} />
        <meshStandardMaterial color="#1a2228" metalness={0.78} roughness={0.46} />
      </mesh>
      <mesh position={[0, 0.45, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.1, 2.9]} />
        <meshStandardMaterial map={hazard} roughness={0.62} metalness={0.4} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 1.5, 0.65, 0]} rotation={[0, 0, side * 0.16]} castShadow>
          <boxGeometry args={[0.34, 0.9, 1.6]} />
          <meshStandardMaterial color="#2a343b" metalness={0.8} roughness={0.42} />
        </mesh>
      ))}

      {/* Colonna e piastra frontale */}
      <mesh position={[0, 2.15, 0.15]} castShadow>
        <boxGeometry args={[0.7, 3.5, 0.7]} />
        <meshStandardMaterial color="#252f35" metalness={0.82} roughness={0.4} />
      </mesh>
      <mesh position={[0, 2.5, -0.35]} rotation={[0.08, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 3.1, 0.55]} />
        <meshStandardMaterial color="#3a444b" metalness={0.82} roughness={0.36} />
      </mesh>
      <mesh position={[0, 2.5, -0.68]} rotation={[0.08, 0, 0]} castShadow>
        <boxGeometry args={[2.7, 2.3, 0.2]} />
        <meshStandardMaterial color="#242d33" metalness={0.86} roughness={0.34} />
      </mesh>

      {/* Piastre laterali e rinforzi */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 1.35, 2.6, -0.52]} rotation={[0, side * 0.18, side * 0.06]} castShadow>
            <boxGeometry args={[0.75, 2.4, 0.32]} />
            <meshStandardMaterial color="#48545b" metalness={0.8} roughness={0.4} />
          </mesh>
          <mesh position={[side * 0.95, 1.5, -0.72]}>
            <boxGeometry args={[0.16, 1.2, 0.08]} />
            <meshStandardMaterial color="#11181c" metalness={0.7} roughness={0.55} />
          </mesh>
        </group>
      ))}

      {/* Punto debole */}
      <mesh position={[0, 2.55, -0.82]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.34, 0.34, 0.12, 24]} />
        <meshStandardMaterial
          color="#7f1d1d"
          emissive="#f87171"
          emissiveIntensity={destroyed ? 0.2 : 1.6 + hitRef.current * 3}
          metalness={0.5}
          roughness={0.3}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 2.55, -0.9]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.38, 0.04, 6, 24]} />
        <meshStandardMaterial color="#f87171" emissive="#f87171" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>

      {/* Sensori e luci */}
      <mesh position={[0, 4.25, -0.35]} castShadow>
        <boxGeometry args={[1.2, 0.36, 0.6]} />
        <meshStandardMaterial color="#1d262b" metalness={0.8} roughness={0.42} />
      </mesh>
      <mesh position={[0, 4.27, -0.67]}>
        <boxGeometry args={[0.86, 0.1, 0.03]} />
        <meshBasicMaterial color="#f87171" toneMapped={false} />
      </mesh>
      <mesh position={[0.7, 4.4, -0.3]} rotation={[0, 0, 0.3]}>
        <boxGeometry args={[0.03, 0.8, 0.03]} />
        <meshStandardMaterial color="#2a343a" metalness={0.8} roughness={0.4} />
      </mesh>
      <mesh position={[0.7, 4.82, -0.3]}>
        <sphereGeometry args={[0.06, 8, 8]} />
        <meshBasicMaterial color="#f87171" toneMapped={false} />
      </mesh>

      <mesh position={[0, 3.9, -0.7]} rotation={[0, Math.PI, 0]} castShadow={false}>
        <planeGeometry args={[1.4, 0.7]} />
        <meshBasicMaterial map={marking} transparent toneMapped={false} depthWrite={false} />
      </mesh>

      {/* Barra integrità */}
      <Billboard position={[0, 5.7, -0.2]}>
        <mesh position={[0, 0, 0]}>
          <planeGeometry args={[3.4, 0.28]} />
          <meshBasicMaterial color="#040a0d" transparent opacity={0.86} depthWrite={false} />
        </mesh>
        <mesh position={[-1.6 + 1.6 * hpRatio, 0, 0.01]} scale={[Math.max(0.001, hpRatio), 1, 1]}>
          <planeGeometry args={[3.2, 0.16]} />
          <meshBasicMaterial color={barColor} toneMapped={false} />
        </mesh>
        <pointLight color={barColor} intensity={2.5} distance={3} decay={2} />
      </Billboard>

      <pointLight ref={flashRef} position={[0, 2.6, -1.4]} color="#f87171" intensity={0} distance={12} decay={2} />
    </group>
  )
}

/* -------------------------------------------------------------------------- */
/* Proiettili                                                                 */
/* -------------------------------------------------------------------------- */

interface ProjectileData {
  id: number
  bayId: number
  origin: Vec3
  position: THREE.Vector3
  direction: THREE.Vector3
  speed: number
  damage: number
  color: string
  size: number
  kind: ProjectileEvent['kind']
  life: number
}

let projectileId = 0

interface ImpactFx {
  id: number
  position: Vec3
  color: string
  scale: number
  ring: boolean
}

let impactId = 0

function Tracer({
  projectile,
  onDone
}: {
  projectile: ProjectileData
  onDone: (id: number, hit: boolean, position: Vec3, projectile: ProjectileData) => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const position = useRef(projectile.position.clone())
  const life = useRef(0)
  const finished = useRef(false)
  const target = useMemo(() => targetWorldPosition(projectile.bayId as BayState['id']), [projectile.bayId])
  const targetVec = useMemo(() => new THREE.Vector3(target[0], target[1], target[2]), [target])
  const originVec = useMemo(() => new THREE.Vector3(...projectile.origin), [projectile.origin])
  const quaternion = useMemo(() => {
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), projectile.direction)
  }, [projectile.direction])
  const previous = useMemo(() => new THREE.Vector3(), [])
  const segment = useMemo(() => new THREE.Vector3(), [])
  const closest = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, delta) => {
    if (finished.current) return
    // A frame molto lunghi il proiettile può superare il bersaglio in un solo
    // passo: si limita il delta e si usa un test di collisione sul segmento.
    const step = Math.min(delta, 0.12)
    life.current += step
    previous.copy(position.current)
    position.current.addScaledVector(projectile.direction, projectile.speed * step)
    if (groupRef.current) groupRef.current.position.copy(position.current)

    const hitDistance = projectile.kind === 'missile' ? 2.2 : 1.5
    segment.subVectors(position.current, previous)
    const lengthSq = segment.lengthSq()
    const t = lengthSq > 1e-6 ? THREE.MathUtils.clamp(closest.copy(targetVec).sub(previous).dot(segment) / lengthSq, 0, 1) : 0
    closest.copy(previous).addScaledVector(segment, t)
    if (closest.distanceTo(targetVec) < hitDistance) {
      finished.current = true
      onDone(projectile.id, true, closest.toArray() as Vec3, projectile)
      return
    }
    if (life.current > 2.8 || position.current.y < 0.02) {
      finished.current = true
      onDone(projectile.id, false, position.current.toArray() as Vec3, projectile)
    }
  })

  const beamLength = projectile.kind === 'energy' ? 2.8 : projectile.kind === 'missile' ? 0.5 : 1.1
  const radius = projectile.kind === 'energy' ? 0.022 : 0.04 * projectile.size

  return (
    <group ref={groupRef} position={originVec} quaternion={quaternion}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius * 0.6, beamLength, 6]} />
        <meshBasicMaterial color={projectile.color} transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {projectile.kind !== 'energy' && (
        <mesh position={[0, 0, -beamLength * 0.6]}>
          <sphereGeometry args={[radius * 1.8, 6, 6]} />
          <meshBasicMaterial color={projectile.color} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

/** Sistema centrale: si iscrive al bus e gestisce traccianti + esplosioni. */
export function ProjectileSystem() {
  const [projectiles, setProjectiles] = useState<ProjectileData[]>([])
  const [impacts, setImpacts] = useState<ImpactFx[]>([])

  useEffect(() => {
    const unsubscribeFire = fireBus.on((event: ProjectileEvent) => {
      projectileId += 1
      const data: ProjectileData = {
        id: projectileId,
        bayId: useHangarStore.getState().activeBay,
        origin: event.origin,
        position: new THREE.Vector3(...event.origin),
        direction: new THREE.Vector3(...event.direction),
        speed: event.speed,
        damage: event.damage,
        color: event.color,
        size: event.size,
        kind: event.kind,
        life: 0
      }
      setProjectiles((current) => [...current.slice(-38), data])
    })

    const unsubscribeImpact = impactBus.on((event: ImpactEvent) => {
      impactId += 1
      const id = impactId
      setImpacts((current) => [
        ...current.slice(-24),
        { id, position: event.position, color: event.color, scale: event.scale ?? 1, ring: (event.scale ?? 1) > 1.2 }
      ])
      window.setTimeout(() => setImpacts((current) => current.filter((entry) => entry.id !== id)), 1200)
    })

    return () => {
      unsubscribeFire()
      unsubscribeImpact()
    }
  }, [])

  const removeProjectile = useCallback((id: number, hit: boolean, position: Vec3, projectile: ProjectileData) => {
    setProjectiles((current) => current.filter((entry) => entry.id !== id))
    if (hit) {
      // Ogni colpo ferisce la baia da cui è partito, anche se nel frattempo
      // l'operatore ha cambiato postazione.
      useHangarStore.getState().damageTarget(projectile.bayId as BayState['id'], projectile.damage)
      impactBus.emit({ position, color: projectile.color, scale: projectile.kind === 'missile' ? 2.4 : 1.2 })
    } else {
      impactBus.emit({ position, color: projectile.color, scale: 0.8 })
    }
  }, [])

  const removeImpact = useCallback((id: number) => {
    setImpacts((current) => current.filter((entry) => entry.id !== id))
  }, [])

  return (
    <>
      {projectiles.map((projectile) => (
        <Tracer key={projectile.id} projectile={projectile} onDone={removeProjectile} />
      ))}
      {impacts.map((impact) => (
        <group key={impact.id}>
          <SparkBurst
            position={impact.position}
            color={impact.color}
            scale={impact.scale}
            count={impact.scale > 1.5 ? 40 : 20}
            onDone={() => removeImpact(impact.id)}
          />
          {impact.ring && <ShockRing position={impact.position} color={impact.color} onDone={() => removeImpact(impact.id)} />}
        </group>
      ))}
    </>
  )
}

/** Bersaglio visibile solo nella baia attiva in test mode. */
export function TestRange() {
  const bay = useHangarStore((state) => state.bays[state.activeBay - 1])
  if (!bay?.testMode) return null
  return <TestTarget bay={bay} />
}
