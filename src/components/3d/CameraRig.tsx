import { useEffect, useRef } from 'react'
import { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { useHangarStore } from '@/store/useHangarStore'

/**
 * Regia cinematografica: posizione e target vengono ruotati con la baia,
 * così ogni postazione ha la stessa inquadratura 3/4 ma orientata verso il
 * corridoio centrale. Il passaggio è interpolato da camera-controls.
 */
export function CameraRig() {
  const controlsRef = useRef<CameraControls>(null)
  const activeBay = useHangarStore((state) => state.activeBay)
  const cameraMode = useHangarStore((state) => state.cameraMode)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const layout = getBayLayout(activeBay)
    const axis = new THREE.Vector3(0, 1, 0)

    if (cameraMode === 'overview') {
      void controls.setLookAt(0, 13.5, 42, 0, 2.4, 0, true)
      return
    }

    if (testMode) {
      /*
       * Collaudo: sguardo alle spalle del mecha, in alto e di lato, così nella
       * stessa inquadratura entrano il pilota (a destra, vicino) e il bersaglio
       * sul fondo della corsia. La posizione si specchia per le baie di destra
       * in modo da restare sempre dentro l'hangar.
       */
      const mirror = layout.position[0] > 0.5 ? -1 : 1
      const offset = new THREE.Vector3(8.5 * mirror, 8.8, -9).applyAxisAngle(axis, layout.yaw)
      const lookAt = new THREE.Vector3(0, 2.3, 6.5).applyAxisAngle(axis, layout.yaw)
      void controls.setLookAt(
        layout.position[0] + offset.x,
        offset.y,
        layout.position[2] + offset.z,
        layout.position[0] + lookAt.x,
        lookAt.y,
        layout.position[2] + lookAt.z,
        true
      )
      return
    }

    const offset = new THREE.Vector3(0, 4.7, 11.4).applyAxisAngle(axis, layout.yaw)
    void controls.setLookAt(
      layout.position[0] + offset.x,
      offset.y,
      layout.position[2] + offset.z,
      layout.position[0],
      2.7,
      layout.position[2],
      true
    )
  }, [activeBay, cameraMode, testMode])

  return (
    <CameraControls
      ref={controlsRef}
      makeDefault
      minDistance={4}
      maxDistance={34}
      minPolarAngle={0.18}
      maxPolarAngle={Math.PI / 2.02}
      smoothTime={0.55}
      draggingSmoothTime={0.08}
      dollySpeed={0.6}
      truckSpeed={0.7}
      azimuthRotateSpeed={0.9}
      polarRotateSpeed={0.9}
    />
  )
}
