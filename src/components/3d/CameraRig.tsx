import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { shakeBus } from '@/lib/events'
import { useHangarStore } from '@/store/useHangarStore'
import type { MechClass, Vec3 } from '@/types/mecha'

/** Spostamento massimo della camera a scuotimento pieno, metri. */
const SHAKE_AMPLITUDE = 0.32
/** Lo scuotimento si esaurisce in circa mezzo secondo. */
const SHAKE_DECAY = 2.2
const UP = new THREE.Vector3(0, 1, 0)
const OVERVIEW_POSITION = new THREE.Vector3(0, 7.6, 41.5)
const OVERVIEW_TARGET = new THREE.Vector3(0, 5.5, -4)
const STATION_POSITION = new THREE.Vector3(200, 125, 165)
const STATION_TARGET = new THREE.Vector3(-25, 0, -95)
/** Proporzioni di finestra per cui la panoramica è composta: più stretta di così, la camera arretra. */
const OVERVIEW_ASPECT = 1.9

interface View {
  /** Posizione della camera rispetto alla baia, nel suo sistema di riferimento. */
  offset: Vec3
  lookAt: Vec3
}

/**
 * Inquadrature per classe di mecha.
 * - `bay`: a figura intera, di tre quarti e da vicino: il cartello della baia
 *   resta sotto il bordo dell'inquadratura, perché per farcelo stare la camera
 *   dovrebbe arretrare di un terzo. Il Titan si guarda dall'alto, passando
 *   sopra la fila davanti che altrimenti lo coprirebbe.
 * - `test`: alle spalle, in alto e di lato, così entrano nella stessa
 *   inquadratura il mecha e il bersaglio in fondo alla corsia.
 */
const VIEWS: Record<MechClass, { bay: View; test: View }> = {
  standard: {
    bay: { offset: [6.3, 4.9, 11.8], lookAt: [0, 3, 0] },
    test: { offset: [10, 10.5, -12.5], lookAt: [0, 2.3, 7] }
  },
  titan: {
    bay: { offset: [-8.5, 8.6, 22], lookAt: [-2, 5, 2] },
    // Sotto condotte, lampade e carroponte, che nell'hangar ridotto sono bassi, e davanti alla parete di fondo.
    test: { offset: [11, 12, -10.5], lookAt: [0, 3, 11] }
  }
}

/**
 * Regia: posizione e bersaglio della camera ruotano con la baia, così ogni
 * postazione ha la stessa inquadratura. Il passaggio da una all'altra è
 * interpolato da camera-controls.
 */
export function CameraRig() {
  const controlsRef = useRef<CameraControls>(null)
  const activeBay = useHangarStore((state) => state.activeBay)
  const cameraMode = useHangarStore((state) => state.cameraMode)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // Conta solo in panoramica: nelle altre viste ridimensionare la finestra non deve spostare la camera.
  const overviewAspect = useThree((state) => (cameraMode === 'overview' ? state.size.width / Math.max(1, state.size.height) : 0))

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const layout = getBayLayout(activeBay)
    const views = VIEWS[layout.mechClass]
    const [bx, , bz] = layout.position
    const place = (view: View, mirror = 1): void => {
      const offset = new THREE.Vector3(view.offset[0] * mirror, view.offset[1], view.offset[2]).applyAxisAngle(UP, layout.yaw)
      const lookAt = new THREE.Vector3(...view.lookAt).applyAxisAngle(UP, layout.yaw)
      void controls.setLookAt(bx + offset.x, offset.y, bz + offset.z, bx + lookAt.x, lookAt.y, bz + lookAt.z, true)
    }

    if (cameraMode === 'station') {
      // Dall'alto, a sud-est del capannone: il tetto, il piazzale, la torre e la base fino alle montagne.
      void controls.setLookAt(STATION_POSITION.x, STATION_POSITION.y, STATION_POSITION.z, STATION_TARGET.x, STATION_TARGET.y, STATION_TARGET.z, true)
    } else if (cameraMode === 'overview') {
      // Tutta la fila in campo, vista poco sopra l'altezza d'uomo, con il Titan al centro dietro.
      // In una finestra stretta la camera arretra quanto basta a tenere in campo le baie esterne.
      const pullBack = Math.min(1.4, Math.max(1, OVERVIEW_ASPECT / (overviewAspect || OVERVIEW_ASPECT)))
      const position = OVERVIEW_POSITION.clone().sub(OVERVIEW_TARGET).multiplyScalar(pullBack).add(OVERVIEW_TARGET)
      void controls.setLookAt(position.x, position.y, position.z, OVERVIEW_TARGET.x, OVERVIEW_TARGET.y, OVERVIEW_TARGET.z, true)
    } else if (testMode) {
      // In missione la camera la guida il pilota (FieldCamera): la regia si fa da parte.
      return
    } else {
      // Di tre quarti dal lato del corridoio centrale: sullo sfondo resta la parete, non il Titan.
      place(views.bay, bx > 0.5 ? -1 : 1)
    }
  }, [activeBay, cameraMode, testMode, overviewAspect])

  /*
   * Scuotimento: rinculi, impatti e cadute emettono un'intensità 0-1 che si
   * somma e decade. Lo spostamento viene applicato a partire dalla posizione
   * che i controlli vogliono in quel frame, quindi non si accumula mai.
   */
  const shake = useRef({ trauma: 0, time: 0, active: false })
  const base = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => shakeBus.on((intensity) => {
    shake.current.trauma = Math.min(1, Math.max(shake.current.trauma, intensity))
  }), [])

  useFrame(({ camera }, delta) => {
    const controls = controlsRef.current
    const state = shake.current
    if (!controls || testMode || (state.trauma <= 0 && !state.active)) return
    state.trauma = Math.max(0, state.trauma - delta * SHAKE_DECAY)
    state.time += delta
    state.active = state.trauma > 0
    controls.getPosition(base)
    const amplitude = state.trauma * state.trauma * SHAKE_AMPLITUDE
    camera.position.set(
      base.x + Math.sin(state.time * 71) * amplitude,
      base.y + Math.sin(state.time * 93 + 1.7) * amplitude,
      base.z + Math.sin(state.time * 57 + 4.1) * amplitude * 0.6
    )
  })

  return (
    <CameraControls
      ref={controlsRef}
      makeDefault
      enabled={!testMode}
      minDistance={4}
      maxDistance={cameraMode === 'station' ? 520 : 64}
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
