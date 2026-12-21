import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { resolveLoadout } from '@/data/partsCatalog'
import { shakeBus } from '@/lib/events'
import { computeMechRig } from '@/sim/rig'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, MechClass } from '@/types/mecha'
import { envelopeOf, eyeAt, orbitFor, type Orbit } from './orbit'

/** Spostamento massimo della camera a scuotimento pieno, metri. */
const SHAKE_AMPLITUDE = 0.32
/** Lo scuotimento si esaurisce in circa mezzo secondo. */
const SHAKE_DECAY = 2.2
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

/** Velocità di rotazione attorno a un mech, e dello sguardo in panoramica (che gira al contrario: è la testa a voltarsi). */
const ORBIT_SPEED = 0.9
const LOOK_SPEED = 0.35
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

  /** Mette l'occhio sul giro, a un angolo e a un'inclinazione, con i limiti dell'ingombro. */
  const placeOnOrbit = (controls: CameraControls, bay: number, orbitNow: Orbit, azimuth: number, polar: number, animate = true): void => {
    const [bx, , bz] = getBayLayout(bay as BayId).position
    const [ex, ey, ez] = eyeAt(orbitNow, azimuth, THREE.MathUtils.clamp(polar, orbitNow.polar[0], orbitNow.polar[1]))
    controls.azimuthRotateSpeed = ORBIT_SPEED
    controls.polarRotateSpeed = ORBIT_SPEED
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    controls.minDistance = 0
    controls.maxDistance = Infinity
    controls.minPolarAngle = 0
    controls.maxPolarAngle = Math.PI
    void controls.setLookAt(bx + ex, ey, bz + ez, bx, orbitNow.centerY, bz, animate)
    controls.minDistance = orbitNow.distance
    controls.maxDistance = orbitNow.distance
    controls.minPolarAngle = orbitNow.polar[0]
    controls.maxPolarAngle = orbitNow.polar[1]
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
      void controls.setLookAt(from.x, from.y, from.z, to.x, to.y, to.z, animate)
      controls.minDistance = distance
      controls.maxDistance = distance
      controls.minPolarAngle = polar[0]
      controls.maxPolarAngle = polar[1]
      controls.minAzimuthAngle = azimuth - swing
      controls.maxAzimuthAngle = azimuth + swing
    }

    if (cameraMode === 'overview') {
      // Il punto attorno a cui si gira sta appena davanti all'occhio: trascinando si volta la testa.
      const look = OVERVIEW_LOOK.clone().sub(OVERVIEW_EYE).normalize().multiplyScalar(PIVOT).add(OVERVIEW_EYE)
      controls.azimuthRotateSpeed = -LOOK_SPEED
      controls.polarRotateSpeed = -LOOK_SPEED
      frame(OVERVIEW_SWING, OVERVIEW_POLAR, OVERVIEW_EYE, look)
    } else if (testMode) {
      // In missione la camera la guida il pilota (FieldCamera): la regia si fa da parte.
      return
    } else if (orbitRef.current) {
      // Di tre quarti dal lato del corridoio centrale. Distanza, altezza e inclinazioni vengono dall'ingombro del mech;
      // l'angolo è libero su tutto il giro.
      const mirror = layout.position[0] > 0.5 ? -1 : 1
      placeOnOrbit(controls, activeBay, orbitRef.current, HEADING[layout.mechClass] * mirror + layout.yaw, orbitRef.current.startPolar, animate)
    }
    // placeOnOrbit non dipende da nulla che cambi fra un'inquadratura e l'altra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBay, cameraMode, testMode])

  // Un pezzo nuovo cambia l'ingombro: distanza e limiti si adattano, l'angolo resta quello in cui si sta guardando.
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls || !orbit || !fitted.current || fitted.current === orbit || cameraMode !== 'bay' || testMode) return
    placeOnOrbit(controls, activeBay, orbit, controls.azimuthAngle, controls.polarAngle)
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
