import { Suspense, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { DRONES, DRONE_KINDS, type DroneKind } from '@/data/crew'
import { useGLTF } from '@react-three/drei'
import dronesUrl from '@/assets/models/drones.glb?inline'
import { field, useFieldStore } from '@/field/fieldState'

/* ============================================================================
 * Drone di scorta: un drone largo un metro e mezzo che vola dietro la
 * spalla del mech, con il modello del suo mestiere. La condotta sta in `field/support.ts`; qui c'è solo il
 * modello, con le eliche che girano e la luce del suo mestiere.
 * ========================================================================== */

/** Lato del drone, unità di scena: circa un metro e mezzo. */
const SPAN = 0.46

export function EscortDrone() {
  const phase = useFieldStore((state) => state.phase)
  const root = useRef<THREE.Group>(null)
  const models = useRef<Partial<Record<DroneKind, THREE.Object3D | null>>>({})
  const lamp = useRef<THREE.MeshBasicMaterial>(null)

  useFrame(({ clock }) => {
    const group = root.current
    if (!group) return
    const kind = field.escort.drone
    group.visible = Boolean(kind) && phase !== 'idle' && phase !== 'ejecting'
    if (!kind) return
    group.position.copy(field.escort.dronePosition)
    // Sta sospeso: oscilla appena e s'inclina un poco in avanti.
    group.position.y += Math.sin(clock.elapsedTime * 2.1) * 0.03
    group.rotation.set(0.08, field.player.heading, Math.sin(clock.elapsedTime * 1.3) * 0.05)
    for (const [name, model] of Object.entries(models.current)) if (model) model.visible = name === kind
    lamp.current?.color.set(DRONES[kind].color)
  })

  return (
    <group ref={root} visible={false} name="escort-drone">
      <Suspense fallback={null}>
        <DroneModels models={models} />
      </Suspense>
      <mesh position={[0, -SPAN * 0.25, SPAN * 0.1]}>
        <sphereGeometry args={[SPAN * 0.07, 10, 8]} />
        <meshBasicMaterial ref={lamp} toneMapped={false} />
      </mesh>
    </group>
  )
}

useGLTF.preload(dronesUrl)
const DRONE_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true })

/**
 * Un modello per mestiere: Picchio è il «Subdiv-ready Drone» di Ida Faber, Vespa il
 * «Drone Scout HyperX» di Lukas Bobor, Scudiero il «Support Drone concept» di
 * Leksandr (tutti CC BY 4.0, vedi `assets/models/CREDITS.md`).
 */
function DroneModels({ models }: { models: MutableRefObject<Partial<Record<DroneKind, THREE.Object3D | null>>> }) {
  const { nodes } = useGLTF(dronesUrl)
  return (
    <>
      {DRONE_KINDS.map((kind) => (
        <mesh
          key={kind}
          ref={(node) => (models.current[kind] = node)}
          geometry={(nodes[`drone-${kind}`] as THREE.Mesh).geometry}
          material={DRONE_MATERIAL}
          visible={false}
          castShadow
        />
      ))}
    </>
  )
}
