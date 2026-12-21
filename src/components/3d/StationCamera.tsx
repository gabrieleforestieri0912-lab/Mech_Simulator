import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, Html } from '@react-three/drei'
import * as THREE from 'three'
import { BAY_LAYOUTS, MECH_CLASS_SCALE, PLATFORM_TOP, bayLabel } from '@/data/bays'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'
import {
  DEFAULT_AZIMUTH,
  DEFAULT_POLAR,
  MAX_DISTANCE,
  MIN_DISTANCE,
  MIN_POLAR,
  STATION_CENTER,
  STATION_FAR,
  STATION_FOV,
  STATION_NEAR,
  TARGET_BOX,
  eyeAt,
  fitDistance,
  maxPolarAt
} from './stationView'

/* ============================================================================
 * Vista dell'intera stazione
 * La camera sta in alto e in diagonale e guarda tutta la base: capannone senza
 * tetto (così si vedono le baie), piattaforme, torre, centrale, muro di cinta.
 * Trascinando si gira, con la rotella si zooma, col tasto destro ci si sposta
 * sul piazzale. I limiti stanno in `stationView.ts`. Un clic su una baia la apre.
 * Prende il posto di `CameraRig` finché dura la vista, e gli rende la scena
 * quando finisce: il passaggio è coperto dalla dissolvenza dal nero di `App`.
 * ========================================================================== */

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Oltre questa distanza le etichette delle baie si sovrapporrebbero: restano solo gli anelli. */
const LABEL_RANGE = 340
/** Oltre questi pixel di spostamento fra pressione e rilascio è un trascinamento della camera. */
const DRAG_PIXELS = 6

/** Telecamera della vista «Stazione» e i segni che permettono di scegliere una baia. */
export function StationView() {
  return (
    <>
      <StationCamera />
      {BAY_LAYOUTS.map(({ id }) => (
        <BayMarker key={id} bayId={id} />
      ))}
    </>
  )
}

function StationCamera() {
  const controlsRef = useRef<CameraControls>(null)
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height))
  const start = useRef(aspect)

  // Obiettivo largo e piani lontani solo per la durata della vista.
  useEffect(() => {
    const saved = { fov: camera.fov, near: camera.near, far: camera.far }
    camera.fov = STATION_FOV
    camera.near = STATION_NEAR
    camera.far = STATION_FAR
    camera.updateProjectionMatrix()
    return () => {
      camera.fov = saved.fov
      camera.near = saved.near
      camera.far = saved.far
      camera.updateProjectionMatrix()
    }
  }, [camera])

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    controls.minDistance = MIN_DISTANCE
    controls.maxDistance = MAX_DISTANCE
    controls.minPolarAngle = MIN_POLAR
    controls.maxPolarAngle = maxPolarAt(MAX_DISTANCE)
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    // Il punto guardato resta sul piazzale, dentro il muro di cinta; col tasto destro ci si sposta a terra.
    controls.setBoundary(new THREE.Box3(new THREE.Vector3(...TARGET_BOX.min), new THREE.Vector3(...TARGET_BOX.max)))
    controls.verticalDragToForward = true
    controls.azimuthRotateSpeed = 0.9
    controls.polarRotateSpeed = 0.9
    const distance = fitDistance(STATION_FOV, start.current)
    const eye = eyeAt(STATION_CENTER, DEFAULT_AZIMUTH, DEFAULT_POLAR, distance)
    void controls.setLookAt(eye[0], eye[1], eye[2], STATION_CENTER[0], STATION_CENTER[1], STATION_CENTER[2], false)
  }, [])

  // L'occhio non scende sotto l'edificio più alto: l'angolo massimo dipende dalla distanza di adesso.
  useFrame(() => {
    const controls = controlsRef.current
    if (!controls) return
    const limit = maxPolarAt(controls.distance)
    controls.maxPolarAngle = limit
    // Lo zoom non passa dai limiti angolari: se avvicinandosi l'angolo supera il limite, lo si riporta subito dentro.
    if (controls.polarAngle > limit) void controls.rotatePolarTo(limit, false)
  }, -2)

  return <CameraControls ref={controlsRef} makeDefault smoothTime={REDUCED_MOTION ? 0.001 : 0.45} draggingSmoothTime={REDUCED_MOTION ? 0.001 : 0.1} />
}

/** Un segno per baia: un volume sensibile al puntatore sopra il mech, l'anello a terra e l'etichetta col numero. */
function BayMarker({ bayId }: { bayId: BayId }) {
  const layout = BAY_LAYOUTS.find((bay) => bay.id === bayId)
  const [hot, setHot] = useState(false)
  const group = useRef<THREE.Group>(null)
  const tag = useRef<HTMLButtonElement>(null)
  const near = useRef(true)
  const empty = useCompanyStore((state) => {
    const status = state.wear[bayId]?.status
    return status === 'empty' || status === 'recovering'
  })

  useEffect(
    () => () => {
      document.body.style.cursor = ''
    },
    []
  )

  // Da lontano le etichette si accavallerebbero: si mostrano solo quando c'è posto.
  useFrame(({ camera }) => {
    const element = tag.current
    const anchor = group.current
    if (!element || !anchor) return
    const visible = camera.position.distanceTo(anchor.position) <= LABEL_RANGE
    if (visible !== near.current) {
      near.current = visible
      element.dataset.far = visible ? 'false' : 'true'
    }
  })

  if (!layout) return null
  const scale = MECH_CLASS_SCALE[layout.mechClass]
  const label = bayLabel(bayId)
  const open = () => {
    document.body.style.cursor = ''
    useHangarStore.getState().setActiveBay(bayId)
  }

  return (
    <group ref={group} position={[layout.position[0], PLATFORM_TOP, layout.position[2]]}>
      {empty ? null : (
        // Invisibile: non si disegna, ma riceve il puntatore (nessuna draw call in più).
        <mesh
          visible={false}
          position={[0, 3.2 * scale, 0]}
          onPointerOver={(event: ThreeEvent<PointerEvent>) => {
            event.stopPropagation()
            setHot(true)
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            setHot(false)
            document.body.style.cursor = ''
          }}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            event.stopPropagation()
            if (event.delta > DRAG_PIXELS) return
            open()
          }}
        >
          <cylinderGeometry args={[layout.platformRadius * 1.15, layout.platformRadius * 1.15, 6.4 * scale, 20]} />
        </mesh>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} visible={hot}>
        <ringGeometry args={[layout.platformRadius * 1.02, layout.platformRadius * 1.22, 48]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      {empty ? null : (
        <Html position={[0, 8.5 * scale, 0]} center zIndexRange={[4, 0]}>
          <button
            ref={tag}
            type="button"
            className="station-tag"
            data-hot={hot}
            aria-label={`Apri la ${layout.name}`}
            onPointerEnter={() => setHot(true)}
            onPointerLeave={() => setHot(false)}
            onClick={open}
          >
            {label}
          </button>
        </Html>
      )}
    </group>
  )
}
