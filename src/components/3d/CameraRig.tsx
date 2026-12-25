import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { resolveLoadout } from '@/data/partsCatalog'
import { shakeBus } from '@/lib/events'
import { computeMechRig } from '@/sim/rig'
import { useBenchStore } from '@/store/useBenchStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, MechClass } from '@/types/mecha'
import { BENCH_CENTER } from './BenchScene'
import { FOV, HANGAR_ORBIT, envelopeOf, eyeAt, orbitFor, type Orbit } from './orbit'

/** Spostamento massimo della camera a scuotimento pieno, metri. */
const SHAKE_AMPLITUDE = 0.32
/** Lo scuotimento si esaurisce in circa mezzo secondo. */
const SHAKE_DECAY = 2.2
/** Velocità di rotazione trascinando, e giro per ogni tacca della rotella (radianti per pixel di scorrimento). */
const ORBIT_SPEED = 0.9
const WHEEL_TURN = 0.0016
/** `ACTION.NONE` di camera-controls: il tasto non fa nulla. */
const NO_ACTION = 0

/**
 * Da dove si entra in una baia: l'angolo dell'occhio rispetto al davanti del mech
 * (0 = di fronte), di tre quarti dal lato del corridoio centrale. Il Titan si guarda
 * un po' dall'altro lato, perché sulla sua sinistra c'è la baia 03 e dietro di lui il portone.
 * Distanza, altezza e inclinazione non stanno qui: le dà l'ingombro del mech (`orbitFor`).
 * Poi si gira liberamente di 360 gradi: nella sala del mech non ci sono pareti.
 */
const HEADING: Record<MechClass, number> = { standard: 0.49, titan: -0.31 }

/** Al banco si sta in piedi davanti alla scheda: distanza, inclinazione e quanto ci si può sporgere di lato. */
const BENCH_VIEW = { distance: 9.8, polar: 1.02, rise: 0.75, swing: 0.6 }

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
  const loadout = useHangarStore((state) => state.bays[state.activeBay - 1]?.loadout)
  const bench = useBenchStore((state) => state.bayId !== null)
  // Il giro si misura sul mech che c'è: cambiando pezzi cambiano ingombro, distanza e altezza.
  const orbit = useMemo<Orbit | null>(() => {
    if (!loadout) return null
    const resolved = resolveLoadout(loadout)
    return orbitFor(envelopeOf(computeMechRig(loadout, resolved), resolved))
  }, [loadout])
  const orbitRef = useRef(orbit)
  orbitRef.current = orbit
  /** Il giro con cui si è inquadrato l'ultima volta: se poi cambia (un pezzo nuovo) si riadatta restando all'angolo in cui si guardava. */
  const fitted = useRef<Orbit | null>(null)

  /** Mette l'occhio su un giro attorno a un centro: la distanza e l'inclinazione restano quelle, l'angolo è libero su 360 gradi. */
  const circle = (controls: CameraControls, eye: readonly [number, number, number], center: readonly [number, number, number], animate: boolean): void => {
    controls.azimuthRotateSpeed = ORBIT_SPEED
    // Sopra e sotto non si guarda: si gira solo attorno.
    controls.polarRotateSpeed = 0
    controls.minDistance = 0
    controls.maxDistance = Infinity
    void controls.setLookAt(eye[0], eye[1], eye[2], center[0], center[1], center[2], animate)
    controls.minDistance = controls.maxDistance = Math.hypot(eye[0] - center[0], eye[1] - center[1], eye[2] - center[2])
  }
  const placeOnOrbit = (controls: CameraControls, bay: number, orbitNow: Orbit, azimuth: number, animate = true): void => {
    const [bx, , bz] = getBayLayout(bay as BayId).position
    const [ex, ey, ez] = eyeAt(orbitNow, azimuth)
    circle(controls, [bx + ex, ey, bz + ez], [bx, orbitNow.centerY, bz], animate)
    fitted.current = orbitNow
  }

  /** Il primo posizionamento dopo il montaggio è un salto, non un volo: si esce dalla vista Stazione, da 218 m, mentre l'immagine si dissolve. */
  const placedOnce = useRef(false)

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const animate = placedOnce.current
    placedOnce.current = true
    const layout = getBayLayout(activeBay)
    // Niente zoom e niente spostamenti: in hangar ci si gira attorno e basta, trascinando o con la rotella.
    controls.mouseButtons.wheel = NO_ACTION
    controls.mouseButtons.right = NO_ACTION
    controls.mouseButtons.middle = NO_ACTION
    controls.touches.two = controls.touches.three = NO_ACTION
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    if (cameraMode === 'overview') {
      const { center, distance, polar } = HANGAR_ORBIT
      circle(controls, [center[0], center[1] + Math.cos(polar) * distance, center[2] + Math.sin(polar) * distance], center, animate)
    } else if (testMode) {
      // In missione la camera la guida il pilota (FieldCamera): la regia si fa da parte.
      return
    } else if (bench) {
      const [bx, , bz] = layout.position
      const [cx, , cz] = BENCH_CENTER
      // Si guarda un po' sopra la scheda: dietro ci sta anche il pezzo sul cavalletto.
      const { distance, polar, rise, swing } = BENCH_VIEW
      const cy = BENCH_CENTER[1] + rise
      circle(controls, [bx + cx, cy + Math.cos(polar) * distance, bz + cz + Math.sin(polar) * distance], [bx + cx, cy, bz + cz], false)
      controls.minAzimuthAngle = -swing
      controls.maxAzimuthAngle = swing
      fitted.current = null
    } else if (orbitRef.current) {
      // Di tre quarti dal lato del corridoio centrale. Distanza e altezza vengono dall'ingombro del mech;
      // l'angolo è libero su tutto il giro.
      const mirror = layout.position[0] > 0.5 ? -1 : 1
      placeOnOrbit(controls, activeBay, orbitRef.current, HEADING[layout.mechClass] * mirror + layout.yaw, animate)
    }
    // placeOnOrbit non dipende da nulla che cambi fra un'inquadratura e l'altra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBay, cameraMode, testMode, bench])

  // La rotella gira attorno, come il trascinamento.
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    if (testMode) return
    const turn = (event: WheelEvent): void => {
      event.preventDefault()
      const step = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      void controlsRef.current?.rotate(THREE.MathUtils.clamp(step, -240, 240) * WHEEL_TURN, 0, true)
    }
    canvas.addEventListener('wheel', turn, { passive: false })
    return () => canvas.removeEventListener('wheel', turn)
  }, [canvas, testMode])

  // La panoramica ha un obiettivo più largo: dal davanti ci stanno tutte e sei le baie.
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  useEffect(() => {
    if (testMode || cameraMode !== 'overview') return
    camera.fov = HANGAR_ORBIT.fov
    camera.updateProjectionMatrix()
    return () => {
      camera.fov = FOV
      camera.updateProjectionMatrix()
    }
  }, [camera, cameraMode, testMode])

  // Un pezzo nuovo cambia l'ingombro: distanza e altezza si adattano, l'angolo resta quello in cui si sta guardando.
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls || !orbit || !fitted.current || fitted.current === orbit || cameraMode !== 'bay' || testMode) return
    placeOnOrbit(controls, activeBay, orbit, controls.azimuthAngle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbit])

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
