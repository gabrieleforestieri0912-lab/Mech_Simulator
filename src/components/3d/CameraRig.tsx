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
/** Proporzioni di finestra per cui la panoramica è composta: più stretta di così, la camera arretra. */
const OVERVIEW_ASPECT = 1.9

/**
 * Dove può arrivare la camera: abbastanza per girare attorno a un mech o scorrere la fila,
 * mai tanto da inquadrare altro. `swing` è quanto ci si può spostare di lato dall'inquadratura.
 */
interface Reach {
  distance: [number, number]
  swing: number
  polar: [number, number]
}
const REACH: Record<MechClass | 'overview', Reach> = {
  standard: { distance: [6.5, 14.2], swing: Infinity, polar: [0.75, 1.54] },
  // Dietro il Titan ci sono il portone e la parete: si guarda solo dal davanti.
  titan: { distance: [12, 24], swing: 1.25, polar: [0.85, 1.54] },
  overview: { distance: [30, 64], swing: 0.5, polar: [1.2, 1.54] }
}
/** `ACTION.NONE` di camera-controls: il tasto non fa nulla. */
const NO_ACTION = 0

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
    // Spostare il punto guardato porterebbe i mech fuori campo: si gira e ci si avvicina soltanto.
    controls.mouseButtons.right = NO_ACTION
    controls.mouseButtons.middle = NO_ACTION
    controls.touches.two = controls.touches.three = NO_ACTION
    /** Apre i limiti, muove la camera, e li richiude attorno all'inquadratura nuova. */
    const frame = (reach: Reach, from: THREE.Vector3, to: THREE.Vector3): void => {
      // camera-controls riporta l'angolo fra 0 e 2π: i limiti devono stare nello stesso giro.
      const azimuth = THREE.MathUtils.euclideanModulo(Math.atan2(from.x - to.x, from.z - to.z), Math.PI * 2)
      controls.minAzimuthAngle = -Infinity
      controls.maxAzimuthAngle = Infinity
      void controls.setLookAt(from.x, from.y, from.z, to.x, to.y, to.z, true)
      controls.minDistance = reach.distance[0]
      controls.maxDistance = Math.max(reach.distance[1], from.distanceTo(to))
      controls.minPolarAngle = reach.polar[0]
      controls.maxPolarAngle = reach.polar[1]
      controls.minAzimuthAngle = azimuth - reach.swing
      controls.maxAzimuthAngle = azimuth + reach.swing
    }
    const [bx, , bz] = layout.position
    const place = (view: View, mirror = 1): void => {
      const offset = new THREE.Vector3(view.offset[0] * mirror, view.offset[1], view.offset[2]).applyAxisAngle(UP, layout.yaw)
      const lookAt = new THREE.Vector3(...view.lookAt).applyAxisAngle(UP, layout.yaw)
      frame(REACH[layout.mechClass], new THREE.Vector3(bx + offset.x, offset.y, bz + offset.z), new THREE.Vector3(bx + lookAt.x, lookAt.y, bz + lookAt.z))
    }

    if (cameraMode === 'overview') {
      // Tutta la fila in campo, vista poco sopra l'altezza d'uomo, con il Titan al centro dietro.
      // In una finestra stretta la camera arretra quanto basta a tenere in campo le baie esterne.
      const pullBack = Math.min(1.4, Math.max(1, OVERVIEW_ASPECT / (overviewAspect || OVERVIEW_ASPECT)))
      const position = OVERVIEW_POSITION.clone().sub(OVERVIEW_TARGET).multiplyScalar(pullBack).add(OVERVIEW_TARGET)
      frame(REACH.overview, position, OVERVIEW_TARGET)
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
      smoothTime={0.55}
      draggingSmoothTime={0.08}
      dollySpeed={0.6}
      azimuthRotateSpeed={0.9}
      polarRotateSpeed={0.9}
    />
  )
}
