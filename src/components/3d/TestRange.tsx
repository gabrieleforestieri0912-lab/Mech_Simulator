import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { BAY_LAYOUTS, PLATFORM_TOP, bayLocalToWorld, getBayLayout, targetLocalOffset } from '@/data/bays'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayState } from '@/types/mecha'
import { FENCE_GROUPS, TARGET_GROUPS, TARGET_USER_DATA, WORLD_GROUPS } from './mecha/collision'
import { box, cylinder, mergeSolids, type Solid } from './staticGeometry'

/* ============================================================================
 * Poligono di collaudo: collider statici dell'hangar, recinto di sicurezza e
 * bersaglio corazzato. I proiettili vivono in `ProjectileSystem`.
 * ========================================================================== */

/** Il recinto corre poco oltre il bordo della piattaforma. */
const FENCE_MARGIN = 0.4
const FENCE_HALF_HEIGHT = 2.5
const FENCE_HALF_THICKNESS = 0.1
const TARGET_MAX_HP = 1000

/** Collider statici dell'hangar. Sempre presenti: la simulazione è in pausa fuori dal collaudo. */
export function PhysicsStage() {
  const activeBay = useHangarStore((state) => state.activeBay)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const layout = getBayLayout(activeBay)
  const target = useMemo(() => bayLocalToWorld(activeBay, targetLocalOffset(activeBay)), [activeBay])
  const fence = layout.platformRadius + FENCE_MARGIN

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        {/* Il terreno copre anche la mappa del campo di prova, che si monta attorno a qualunque baia. */}
        <CuboidCollider args={[300, 0.5, 300]} position={[0, -0.5, 0]} friction={1} restitution={0} collisionGroups={WORLD_GROUPS} />
        {/* In missione le piattaforme non ci sono: il mech scende a terra dalla piazzola dipinta e cammina sul piano. */}
        {BAY_LAYOUTS.filter(() => !testMode).map((bay) => (
          <CylinderCollider
            key={bay.id}
            args={[PLATFORM_TOP / 2, bay.platformRadius]}
            position={[bay.position[0], PLATFORM_TOP / 2, bay.position[2]]}
            friction={1.2}
            restitution={0}
            collisionGroups={WORLD_GROUPS}
          />
        ))}
      </RigidBody>

    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Bersaglio                                                                  */
/* -------------------------------------------------------------------------- */

const PLATE = '#4a5055'
const PLATE_DARK = '#2a2e31'
const RING_WHITE = '#d9d6cc'
const RING_RED = '#a8322a'
/** Centro dei cerchi verniciati sulla piastra, nel sistema del bersaglio. */
const BULLSEYE: [number, number, number] = [0, 2.55, -0.64]

/** Piastra d'acciaio su cavalletto, con i cerchi di mira verniciati sul lato del tiratore. */
function buildTarget(): Solid[] {
  const solids: Solid[] = [
    box([4.4, 0.44, 3.2], [0, 0.22, 0], PLATE_DARK),
    box([0.7, 3.5, 0.7], [0, 2.15, 0.3], PLATE_DARK),
    box([3.4, 3.4, 0.5], [0, 2.55, -0.35], PLATE),
    box([0.3, 3.6, 0.6], [-1.85, 2.55, -0.35], PLATE_DARK),
    box([0.3, 3.6, 0.6], [1.85, 2.55, -0.35], PLATE_DARK)
  ]
  for (const side of [-1, 1]) solids.push(box([0.3, 2.6, 0.3], [side * 1.2, 1.3, 0.9], PLATE_DARK, [-0.5, 0, 0]))
  const rings: [number, string][] = [
    [1.4, RING_WHITE],
    [1.0, RING_RED],
    [0.6, RING_WHITE],
    [0.24, RING_RED]
  ]
  rings.forEach(([radius, color], index) => {
    solids.push(cylinder(radius, 0.02, [BULLSEYE[0], BULLSEYE[1], BULLSEYE[2] - index * 0.012], color, 40, [Math.PI / 2, 0, 0]))
  })
  return solids
}

let targetGeometry: THREE.BufferGeometry | null = null

/** Il bersaglio è sempre lo stesso: la geometria si costruisce una volta e resta. */
function getTargetGeometry(): THREE.BufferGeometry {
  targetGeometry ??= mergeSolids(buildTarget())
  return targetGeometry
}

function integrityColor(ratio: number): string {
  if (ratio > 0.6) return '#d9d6cc'
  return ratio > 0.3 ? '#d8a21c' : '#c2412d'
}

function TestTarget({ bay }: { bay: BayState }) {
  const layout = getBayLayout(bay.id)
  const position = useMemo(() => bayLocalToWorld(bay.id, targetLocalOffset(bay.id)), [bay.id])
  const groupRef = useRef<THREE.Group>(null)
  const destroyed = bay.targetHp <= 0

  // Abbattuto, il bersaglio si ribalta all'indietro.
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    const tilt = destroyed ? 1.28 : 0
    group.rotation.x += (tilt - group.rotation.x) * Math.min(1, delta * 2.2)
  })

  const ratio = Math.max(0, Math.min(1, bay.targetHp / TARGET_MAX_HP))

  return (
    <group position={[position[0], 0, position[2]]} rotation={[0, layout.yaw, 0]}>
      <group ref={groupRef}>
        <mesh geometry={getTargetGeometry()} castShadow receiveShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
      </group>

      {/* Integrità residua */}
      <Billboard position={[0, 5.4, 0]}>
        <mesh>
          <planeGeometry args={[3.4, 0.24]} />
          <meshBasicMaterial color="#141516" />
        </mesh>
        <mesh position={[-1.62 + 1.62 * ratio, 0, 0.01]} scale={[Math.max(0.001, ratio), 1, 1]}>
          <planeGeometry args={[3.24, 0.12]} />
          <meshBasicMaterial color={integrityColor(ratio)} />
        </mesh>
      </Billboard>
    </group>
  )
}

/** Bersaglio visibile solo nella baia attiva in test mode. */
export function TestRange() {
  const bay = useHangarStore((state) => state.bays[state.activeBay - 1])
  if (!bay?.testMode) return null
  return <TestTarget bay={bay} />
}
