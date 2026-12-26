import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { getArms, getChassis, getLegs, getPart, getWeapon } from '@/data/partsCatalog'
import { getPalette, weaponFinish } from '@/lib/palette'
import { createLegPose } from '@/sim/legKinematics'
import { computeMechRig } from '@/sim/rig'
import type { BayId, Loadout, Part, SkinId } from '@/types/mecha'
import { StudioEnvironment } from '../3d/Lighting'
import { MechaModel } from '../3d/MechaModel'
import { ArmModel } from '../3d/parts/ArmModel'
import { ChassisModel } from '../3d/parts/ChassisModel'
import { ElectronicsModel } from '../3d/parts/ElectronicsModel'
import { LegsModel } from '../3d/parts/LegsModel'
import { ReactorModel } from '../3d/parts/ReactorModel'
import { SkinReady } from '../3d/parts/SkinParts'
import { WeaponModel } from '../3d/parts/WeaponModel'
import { MaterialSample } from './MaterialSample'
import { useThumbStore, type ThumbRequest, type ThumbSubject } from './thumbStore'

/* ============================================================================
 * Studio delle anteprime
 * Un secondo canvas, piccolo e fuori dallo schermo, montato solo finché c'è
 * qualcosa da fotografare. Monta il modello vero del pezzo o del mech,
 * aspetta che shader e texture siano pronti, lo inquadra di tre quarti e ne
 * salva una foto con lo sfondo trasparente. Poi passa al successivo; a coda
 * vuota si smonta e libera la scheda video.
 * ========================================================================== */

const WIDTH = 480
const HEIGHT = 360
const FOV = 26
/** Fotogrammi da aspettare prima della foto: compilazione degli shader e prime texture. */
const SETTLE_FRAMES = 4
/** Bay fittizia per i nomi dei nodi: non deve coincidere con quelle vere. */
const STUDIO_BAY = 250 as BayId

export function ThumbnailStudio() {
  const head = useThumbStore((state) => state.queue[0])
  const [linger, setLinger] = useState(false)

  // Lo studio resta montato qualche secondo dopo l'ultima foto: le richieste arrivano a ondate.
  useEffect(() => {
    if (head) {
      setLinger(true)
      return
    }
    const timer = window.setTimeout(() => setLinger(false), 4000)
    return () => window.clearTimeout(timer)
  }, [head])

  if (!head && !linger) return null
  return (
    <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0" style={{ width: WIDTH, height: HEIGHT }}>
      <Canvas
        dpr={1}
        gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }}
        camera={{ fov: FOV, near: 0.05, far: 200, position: [4, 3, 6] }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.AgXToneMapping
          gl.toneMappingExposure = 1.2
          gl.setClearColor(0x000000, 0)
        }}
      >
        <hemisphereLight args={['#e4e9ee', '#3b3732', 1.25]} />
        <directionalLight position={[5, 8, 7]} intensity={2.6} />
        <directionalLight position={[-6, 3, -4]} intensity={0.9} color="#cfd8e2" />
        <StudioEnvironment />
        {/* I modelli che si caricano a richiesta: la foto si scatta quando ci sono tutti. */}
        {head ? (
          <Suspense key={head.key} fallback={null}>
            {skinsOf(head.subject).map((skin) => (
              <SkinReady key={skin} skin={skin} />
            ))}
            <Shot request={head} />
          </Suspense>
        ) : null}
      </Canvas>
    </div>
  )
}

function skinsOf(subject: ThumbSubject): SkinId[] {
  if (subject.kind === 'material') return []
  const ids = subject.kind === 'mech' ? [subject.loadout.chassisId, subject.loadout.legsId, subject.loadout.armsId] : [subject.partId]
  const weapons = subject.kind === 'mech' ? Object.values(subject.loadout.weapons) : ids
  const skins = [...ids.map((id) => (getChassis(id) ?? getLegs(id) ?? getArms(id))?.skin), ...weapons.map((id) => getWeapon(id)?.progetto)]
  return [...new Set(skins)].filter((skin) => skin !== undefined)
}

function Shot({ request }: { request: ThumbRequest }) {
  const group = useRef<THREE.Group>(null)
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const frames = useRef(0)
  const view = viewFor(request.subject)

  useFrame(() => {
    frames.current += 1
    const root = group.current
    if (!root) return
    if (frames.current === SETTLE_FRAMES - 1) frame(root, camera, view)
    if (frames.current !== SETTLE_FRAMES) return
    gl.render(scene, camera)
    useThumbStore.getState().resolve(request.key, gl.domElement.toDataURL('image/webp', 0.9))
  })

  return (
    <group ref={group}>
      <Subject subject={request.subject} />
    </group>
  )
}

/** Inquadra le sole parti visibili, di tre quarti dal davanti e un po' dall'alto. */
function frame(root: THREE.Object3D, camera: THREE.PerspectiveCamera, view: THREE.Vector3): void {
  root.updateWorldMatrix(true, true)
  const box = new THREE.Box3()
  const part = new THREE.Box3()
  root.traverseVisible((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    if (!mesh.geometry.boundingBox) return
    part.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld)
    box.union(part)
  })
  if (box.isEmpty()) return
  const centre = box.getCenter(new THREE.Vector3())
  // La sfera che contiene la scatola è larga per oggetti lunghi e stretti: la si stringe un poco.
  const radius = box.getBoundingSphere(new THREE.Sphere()).radius * 0.8
  const fit = Math.min(FOV, FOV * (WIDTH / HEIGHT))
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(fit) / 2)
  camera.position.copy(centre).addScaledVector(view, distance)
  camera.near = Math.max(0.01, distance - radius * 2)
  camera.far = distance + radius * 2
  camera.lookAt(centre)
  camera.updateProjectionMatrix()
}

const MECH_VIEW = new THREE.Vector3(0.8, 0.42, 1).normalize()
const SIDE_VIEW = new THREE.Vector3(1, 0.38, 0.42).normalize()
const TOP_VIEW = new THREE.Vector3(0.6, 0.9, 0.9).normalize()

function viewFor(subject: ThumbSubject): THREE.Vector3 {
  if (subject.kind === 'material') return TOP_VIEW
  if (subject.kind === 'part' && getPart(subject.partId)?.category === 'weapon') return SIDE_VIEW
  return MECH_VIEW
}

function Subject({ subject }: { subject: ThumbSubject }) {
  if (subject.kind === 'material') return <MaterialSample material={subject.material} />
  if (subject.kind === 'mech') return <MechSubject loadout={subject.loadout} />
  const part = getPart(subject.partId)
  return part ? <PartSubject part={part} /> : null
}

function MechSubject({ loadout }: { loadout: Loadout }) {
  const rig = useMemo(() => computeMechRig(loadout), [loadout])
  const pose = useMemo(() => createLegPose(rig.legs.length, (rig.suspension?.staticSag ?? 0) / rig.scale), [rig])
  return <MechaModel loadout={loadout} bayId={STUDIO_BAY} rig={rig} pose={pose} />
}

/** Il mech di riferimento della classe del pezzo, con quel pezzo montato: serve il suo rig. */
function referenceLoadout(part: Part): Loadout {
  const base = DEFAULT_LOADOUTS[part.mechClass === 'titan' ? 6 : 1]
  const loadout: Loadout = { ...base, weapons: { ...base.weapons } }
  if (part.category === 'chassis') loadout.chassisId = part.id
  if (part.category === 'legs') loadout.legsId = part.id
  if (part.category === 'arms') loadout.armsId = part.id
  if (part.category === 'reactor') loadout.reactorId = part.id
  if (part.category === 'electronics') loadout.electronicsId = part.id
  return loadout
}

/** Il pezzo da solo: per le anteprime e sul banco di riparazione. */
export function PartSubject({ part }: { part: Part }) {
  const loadout = useMemo(() => referenceLoadout(part), [part])
  const rig = useMemo(() => computeMechRig(loadout), [loadout])
  const pose = useMemo(() => createLegPose(rig.legs.length, 0), [rig])
  const palette = useMemo(() => getPalette('gunmetal'), [])
  let model: ReactNode = null
  if (part.category === 'weapon') model = <WeaponModel weapon={part} palette={weaponFinish(part.id)} muzzleName="studio-muzzle" />
  if (part.category === 'chassis') model = <ChassisModel chassis={part} rig={rig.design} palette={palette} callsign="" pose={pose} />
  if (part.category === 'legs') model = <LegsModel legs={part} rig={rig.design} palette={palette} pose={pose} />
  if (part.category === 'arms') model = <ArmModel arms={part} rig={rig.design.arms[0]} palette={palette} />
  if (part.category === 'reactor') model = <ReactorModel reactor={part} palette={palette} position={[0, 0, 0]} />
  if (part.category === 'electronics') model = <ElectronicsModel electronics={part} rig={rig.design} palette={palette} />
  return <>{model}</>
}
