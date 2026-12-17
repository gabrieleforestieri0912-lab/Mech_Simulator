import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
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
/**
 * Panoramica: la camera sta ferma in un punto davanti alla fila, all'altezza del
 * petto dei mech, e si gira soltanto. Da lì, ruotando lo sguardo, si vedono tutti
 * e sei: le due baie esterne ai lati, il Titan in fondo al centro.
 */
const OVERVIEW_EYE = new THREE.Vector3(0, 6, 28)
/** Direzione iniziale dello sguardo: il centro della fila, fra la baia 03 e il Titan. */
const OVERVIEW_LOOK = new THREE.Vector3(0, 4.4, -4)
/** Quanto ci si può girare a destra e a sinistra, e in su e in giù, rispetto allo sguardo iniziale. */
const OVERVIEW_SWING = 0.5
const OVERVIEW_POLAR: [number, number] = [1.12, 1.78]
/** Distanza fra l'occhio e il punto attorno a cui gira: minima, così la camera ruota su se stessa. */
const PIVOT = 0.01

/**
 * Dove può arrivare la camera in una baia: si gira attorno al mech a distanza
 * fissa, senza avvicinarsi né allontanarsi. `swing` è quanto ci si può spostare
 * di lato dall'inquadratura.
 */
interface Reach {
  swing: number
  polar: [number, number]
}
const REACH: Record<MechClass, Reach> = {
  standard: { swing: Infinity, polar: [0.75, 1.54] },
  // Dietro il Titan ci sono il portone e la parete: si guarda solo dal davanti.
  titan: { swing: 1.25, polar: [0.85, 1.54] }
}
/** Velocità di rotazione attorno a un mech, e dello sguardo in panoramica (che gira al contrario: è la testa a voltarsi). */
const ORBIT_SPEED = 0.9
const LOOK_SPEED = 0.35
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

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const layout = getBayLayout(activeBay)
    const views = VIEWS[layout.mechClass]
    // Niente zoom e niente spostamenti: in hangar ci si gira e basta.
    controls.mouseButtons.wheel = NO_ACTION
    controls.mouseButtons.right = NO_ACTION
    controls.mouseButtons.middle = NO_ACTION
    controls.touches.two = controls.touches.three = NO_ACTION
    /** Apre i limiti, muove la camera, e li richiude attorno all'inquadratura nuova. */
    const frame = (swing: number, polar: [number, number], from: THREE.Vector3, to: THREE.Vector3): void => {
      // camera-controls riporta l'angolo fra 0 e 2π: i limiti devono stare nello stesso giro.
      const azimuth = THREE.MathUtils.euclideanModulo(Math.atan2(from.x - to.x, from.z - to.z), Math.PI * 2)
      const distance = from.distanceTo(to)
      controls.minAzimuthAngle = -Infinity
      controls.maxAzimuthAngle = Infinity
      controls.minDistance = 0
      controls.maxDistance = Infinity
      void controls.setLookAt(from.x, from.y, from.z, to.x, to.y, to.z, true)
      controls.minDistance = distance
      controls.maxDistance = distance
      controls.minPolarAngle = polar[0]
      controls.maxPolarAngle = polar[1]
      controls.minAzimuthAngle = azimuth - swing
      controls.maxAzimuthAngle = azimuth + swing
    }
    const [bx, , bz] = layout.position

    if (cameraMode === 'overview') {
      // Il punto attorno a cui si gira sta appena davanti all'occhio: trascinando si volta la testa.
      const look = OVERVIEW_LOOK.clone().sub(OVERVIEW_EYE).normalize().multiplyScalar(PIVOT).add(OVERVIEW_EYE)
      controls.azimuthRotateSpeed = -LOOK_SPEED
      controls.polarRotateSpeed = -LOOK_SPEED
      frame(OVERVIEW_SWING, OVERVIEW_POLAR, OVERVIEW_EYE, look)
    } else if (testMode) {
      // In missione la camera la guida il pilota (FieldCamera): la regia si fa da parte.
      return
    } else {
      // Di tre quarti dal lato del corridoio centrale: sullo sfondo resta la parete, non il Titan.
      const view = views.bay
      const mirror = bx > 0.5 ? -1 : 1
      const offset = new THREE.Vector3(view.offset[0] * mirror, view.offset[1], view.offset[2]).applyAxisAngle(UP, layout.yaw)
      const lookAt = new THREE.Vector3(...view.lookAt).applyAxisAngle(UP, layout.yaw)
      const reach = REACH[layout.mechClass]
      controls.azimuthRotateSpeed = ORBIT_SPEED
      controls.polarRotateSpeed = ORBIT_SPEED
      frame(reach.swing, reach.polar, new THREE.Vector3(bx + offset.x, offset.y, bz + offset.z), new THREE.Vector3(bx + lookAt.x, lookAt.y, bz + lookAt.z))
    }
  }, [activeBay, cameraMode, testMode])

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
      dollySpeed={0}
    />
  )
}
