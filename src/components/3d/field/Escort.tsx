import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { DRONES } from '@/data/crew'
import { field, useFieldStore } from '@/field/fieldState'
import { box, cylinder, mergeSolids } from '../staticGeometry'

/* ============================================================================
 * Drone di scorta: un quadricottero largo un metro e mezzo che vola dietro la
 * spalla del mech. La condotta sta in `field/support.ts`; qui c'è solo il
 * modello, con le eliche che girano e la luce del suo mestiere.
 * ========================================================================== */

/** Lato del drone, unità di scena: circa un metro e mezzo. */
const SPAN = 0.46

export function EscortDrone() {
  const phase = useFieldStore((state) => state.phase)
  const root = useRef<THREE.Group>(null)
  const rotors = useRef<Array<THREE.Mesh | null>>([])
  const lamp = useRef<THREE.MeshBasicMaterial>(null)
  const assets = useMemo(() => {
    const arm = SPAN / 2
    return {
      body: mergeSolids([
        box([SPAN * 0.42, SPAN * 0.16, SPAN * 0.6], [0, 0, 0], '#3a3f43'),
        box([SPAN * 0.3, SPAN * 0.1, SPAN * 0.3], [0, -SPAN * 0.12, SPAN * 0.1], '#1b1d1f'),
        ...[-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [box([SPAN * 0.06, SPAN * 0.05, arm * 1.2], [x * arm * 0.5, 0, z * arm * 0.5], '#2a2d30', [0, x * z * 0.78, 0]), cylinder(SPAN * 0.07, SPAN * 0.12, [x * arm, SPAN * 0.04, z * arm], '#15171a', 10)]))
      ]),
      disc: new THREE.CircleGeometry(SPAN * 0.3, 14).rotateX(-Math.PI / 2),
      material: new THREE.MeshLambertMaterial({ vertexColors: true })
    }
  }, [])

  useFrame((_, delta) => {
    const group = root.current
    if (!group) return
    const kind = field.escort.drone
    group.visible = Boolean(kind) && phase !== 'idle' && phase !== 'ejecting'
    if (!kind) return
    group.position.copy(field.escort.dronePosition)
    group.rotation.set(0, field.player.heading, 0)
    for (const rotor of rotors.current) if (rotor) rotor.rotation.y += delta * 55
    lamp.current?.color.set(DRONES[kind].color)
  })

  return (
    <group ref={root} visible={false} name="escort-drone">
      <mesh geometry={assets.body} material={assets.material} castShadow />
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <mesh key={`${x}${z}`} ref={(node) => (rotors.current[(x + 1) + (z + 1) / 2] = node)} geometry={assets.disc} position={[(x * SPAN) / 2, SPAN * 0.11, (z * SPAN) / 2]}>
            <meshBasicMaterial color="#9aa0a6" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        ))
      )}
      <mesh position={[0, -SPAN * 0.2, SPAN * 0.1]}>
        <sphereGeometry args={[SPAN * 0.07, 10, 8]} />
        <meshBasicMaterial ref={lamp} toneMapped={false} />
      </mesh>
    </group>
  )
}
