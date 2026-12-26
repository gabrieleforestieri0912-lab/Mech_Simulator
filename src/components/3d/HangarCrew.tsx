import { Suspense, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import truckUrl from '@/assets/models/truck.glb?inline'
import { sound } from '@/audio/engine'
import { BAY_LAYOUTS, PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { sparkBus } from '@/lib/events'
import { PERSON } from '@/lib/scale'
import { getGlowTexture } from '@/lib/textures'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { GANTRY_DECKS, gantryLayout } from './hangarShell'
import { WORLD_SCALE } from '@/lib/scale'
import { blendPoses, coarsen, FIGURE_SCALE, WORKER_PALETTES, mergeFigures, paintFigure, useFigures, type FigurePose, type Placed } from './figures'
import { clothMaterial, wornMaterial } from './surfaces'
import { JOB_BEAT, JOB_SHIFT, JOBS, jobPoint, jobWorking } from './hangarJobs'
import { bayYaw, blocksView } from './turntable'

/* ============================================================================
 * Maestranze e mezzi
 * Accanto a un mech di quindici metri una persona arriva alla caviglia: la scala
 * la dà il confronto. Una squadra per baia sulla piattaforma e sui ponteggi,
 * gruppi fermi e gente che va e viene lungo le corsie, e gli autotreni che
 * girano fra le baie. Chi sta fermo è fuso in una geometria per baia; chi
 * cammina è una mesh istanziata per posa del passo.
 * ========================================================================== */

/** Con «riduci animazioni» l'hangar si muove lo stesso, perché è la scena e non un effetto: si spengono solo i lampi. */
const NO_FLASHES = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const TRUCKS = 6
/** Passo d'uomo, in unità al secondo. */
const WALK = 1.4 * (PERSON / 1.8)
/** Durata di un passo: a ogni mezzo ciclo la figura cambia gamba. */
const STRIDE = 0.52
/** Passo d'uomo veloce: dentro l'hangar non si corre. */
const DRIVE = 1.1
/** Corsie dei mezzi: rettangoli [x0, z0, x1, z1] percorsi in senso antiorario. */
const LOOPS: Array<[number, number, number, number]> = [
  [-27.5, 10.5, 27.5, 24],
  [-24.5, 12, 24.5, 22.4],
  [-28.6, -20.5, -24, 24.6],
  [24, -20.5, 28.6, 24.6]
]

function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a * 16807) % 2147483647
    return a / 2147483647
  }
}

/** Squadra di una baia, nel sistema della piattaforma: chi guarda il mech, chi ci lavora ai piedi, chi sta sui ponteggi. */
function bayCrew(id: BayId, random: () => number): Placed[] {
  const { platformRadius, mechClass } = getBayLayout(id)
  const people: Placed[] = []
  const toward = (x: number, z: number) => Math.atan2(-x, -z)
  const deck = mechClass === 'titan' ? 9 : 6
  const poses: FigurePose[] = ['lavora', 'indica', 'chino', 'fermo', 'inalto', 'fermo', 'lavora', 'chino', 'indica']
  for (let k = 0; k < deck; k += 1) {
    // Ai piedi del mech chi lavora chino, sul bordo chi guarda e dà indicazioni.
    const pose = poses[(k + id) % poses.length]
    const angle = (k / deck) * Math.PI * 2 + random() * 0.7
    const radius = platformRadius * (pose === 'chino' || pose === 'inalto' ? 0.3 + random() * 0.1 : 0.62 + random() * 0.28)
    const [x, z] = [Math.sin(angle) * radius, Math.cos(angle) * radius]
    people.push({ pose, palette: Math.floor(random() * 6), position: [x, PLATFORM_TOP, z], yaw: toward(x, z) + (random() - 0.5) * 0.5, build: 0.95 + random() * 0.1 })
    // Di rado si lavora da soli: un compagno a un passo.
    if (k % 3 === 0) people.push({ pose: 'fermo', palette: Math.floor(random() * 6), position: [x + Math.cos(angle) * 0.34, PLATFORM_TOP, z - Math.sin(angle) * 0.34], yaw: toward(x, z) + 0.5, build: 0.95 + random() * 0.1 })
  }
  const { x, z, half, height } = gantryLayout(mechClass)
  const decks = Math.round((GANTRY_DECKS * height) / 3.7)
  for (const side of [-1, 1]) {
    for (let k = 0; k < (mechClass === 'titan' ? 3 : 2); k += 1) {
      const level = 1 + Math.floor(random() * decks)
      const px = side * x - side * half * 0.55
      const pz = z + (random() - 0.5) * half * 1.1
      people.push({ pose: k === 0 ? 'lavora' : random() < 0.5 ? 'inalto' : 'indica', palette: Math.floor(random() * 6), position: [px, PLATFORM_TOP + (level * height) / decks + 0.015, pz], yaw: -side * Math.PI / 2 + (random() - 0.5) * 0.4, build: 0.95 + random() * 0.1 })
    }
  }
  return people
}

/** Gruppi fermi sul pavimento: capannelli davanti alle baie e lungo le pareti. */
function floorCrew(random: () => number): Placed[] {
  const people: Placed[] = []
  const spots: Array<[number, number]> = [[-6, 12.5], [7.5, 14], [-14.5, 9.5], [15, 8.5], [-22, 4], [22.5, 2], [-3, 19], [11, 20.5], [-21.5, -14], [21, -15], [-11, -9], [11.5, -8]]
  for (const [cx, cz] of spots) {
    const size = 2 + Math.floor(random() * 3)
    for (let k = 0; k < size; k += 1) {
      const angle = (k / size) * Math.PI * 2 + random()
      const [x, z] = [cx + Math.sin(angle) * 0.36, cz + Math.cos(angle) * 0.36]
      people.push({ pose: k === 0 ? 'indica' : random() < 0.3 ? 'lavora' : 'fermo', palette: Math.floor(random() * 6), position: [x, 0, z], yaw: Math.atan2(cx - x, cz - z) + (random() - 0.5) * 0.4, build: 0.95 + random() * 0.1 })
    }
  }
  return people
}

interface Walker {
  at: Vec3
  /** Ampiezza e direzione del va e vieni, e quanto dura. */
  reach: number
  heading: number
  period: number
  phase: number
  palette: number
}

const WALKER_PALETTES = 3
/** Pose fra un piede avanti e l'altro: si percorrono avanti e indietro, un passo per verso. */
const GAIT = 6
/** Cella con cui si semplificano le persone dell'hangar, metri: si vedono da venti metri in su. */
const COARSE = 0.032

function walkers(): Walker[] {
  const random = seeded(421)
  return Array.from({ length: 16 }, (_, k) => {
    const side = random() < 0.5 ? -1 : 1
    const near = random() < 0.45
    const at: Vec3 = near ? [(random() - 0.5) * 46, 0, 10 + random() * 14] : [side * (23 + random() * 5), 0, -18 + random() * 38]
    const reach = 2.5 + random() * 6
    // Lungo le corsie: davanti alle baie di traverso, ai lati per il lungo.
    const heading = (near ? Math.PI / 2 : 0) + (random() - 0.5) * 0.3
    return { at, reach, heading, period: (reach * 4) / WALK + 6, phase: random() * 100, palette: k % WALKER_PALETTES }
  })
}

/** Punto e direzione a distanza `s` lungo il rettangolo. */
function along([x0, z0, x1, z1]: [number, number, number, number], s: number): [number, number, number] {
  const w = x1 - x0
  const d = z1 - z0
  let t = s % (2 * (w + d))
  if (t < w) return [x0 + t, z0, Math.PI / 2]
  t -= w
  if (t < d) return [x1, z0 + t, 0]
  t -= d
  if (t < w) return [x1 - t, z1, -Math.PI / 2]
  return [x0, z1 - (t - w), Math.PI]
}

export function HangarCrew() {
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const poses = useFigures()
  const trucks = useRef<THREE.InstancedMesh>(null)
  const bays = useRef<Array<THREE.Mesh | null>>([])
  const strides = useRef<Array<THREE.InstancedMesh | null>>([])
  const arcs = useRef<Array<THREE.Sprite | null>>([])
  const beats = useRef(JOBS.map(() => -1))
  const sounding = useRef(JOBS.map(() => false))
  const moving = useMemo(walkers, [])
  const crews = useMemo(() => {
    const random = seeded(977)
    return {
      bays: BAY_LAYOUTS.map(({ id }) => mergeFigures(poses, bayCrew(id, random), COARSE)),
      floor: mergeFigures(poses, floorCrew(random), COARSE),
      // Chi cammina: le pose del passo e la sosta, per ciascuna delle tre tute.
      strides: [...Array.from({ length: GAIT }, (_, k) => blendPoses(poses.passoA, poses.passoB, k / (GAIT - 1))), poses.fermo].flatMap((pose) => Array.from({ length: WALKER_PALETTES }, (_, k) => coarsen(paintFigure(pose, WORKER_PALETTES[k]), COARSE)))
    }
  }, [poses])
  const assets = useMemo(() => ({
    material: clothMaterial('#ffffff', { camo: false, metres: 1 / FIGURE_SCALE }),
    // Una copia per le istanze: con un materiale solo three.js ricontrolla lo shader a ogni passaggio dall'una all'altra.
    walking: clothMaterial('#ffffff', { camo: false, metres: 1 / FIGURE_SCALE }),
    trucks: wornMaterial(WORLD_SCALE, 0.1, 0.25)
  }), [])
  const scratch = useMemo(() => ({ matrix: new THREE.Matrix4(), position: new THREE.Vector3(), euler: new THREE.Euler(), quaternion: new THREE.Quaternion(), size: new THREE.Vector3(), hue: new THREE.Color() }), [])
  const painted = useRef(false)

  useFrame(({ clock, camera }) => {
    // Con la sala di un mech aperta l'hangar è spento: niente saldature né rumori di lavoro.
    if (testing || !trucks.current || useHangarStore.getState().cameraMode === 'bay') return
    const { matrix, position, euler, quaternion, size, hue } = scratch
    const now = clock.elapsedTime
    const { wear } = useCompanyStore.getState()
    const place = new Map(BAY_LAYOUTS.map(({ id, position: [x, , z] }) => [id, { x, z, yaw: bayYaw(id), hidden: blocksView(id, camera) }]))

    // Le squadre girano con la piattaforma e spariscono quando la baia copre la vista.
    BAY_LAYOUTS.forEach(({ id }, index) => {
      const mesh = bays.current[index]
      const base = place.get(id)
      if (!mesh || !base) return
      mesh.visible = !base.hidden && wear[id]?.status !== 'empty'
      mesh.rotation.y = base.yaw
    })

    const used = strides.current.map(() => 0)
    for (const walker of moving) {
      // Va e viene con una sosta a ogni capo.
      const t = ((now + walker.phase) / walker.period) % 1
      const swing = THREE.MathUtils.clamp(Math.sin(t * Math.PI * 2) * 1.5, -1, 1)
      const still = Math.abs(swing) === 1
      const forward = Math.cos(t * Math.PI * 2) > 0 ? 0 : Math.PI
      const x = walker.at[0] + Math.sin(walker.heading) * swing * walker.reach
      const z = walker.at[2] + Math.cos(walker.heading) * swing * walker.reach
      const gait = 0.5 - 0.5 * Math.cos(((now + walker.phase) / STRIDE) * Math.PI)
      const pose = still ? GAIT : Math.round(gait * (GAIT - 1))
      const slot = pose * WALKER_PALETTES + walker.palette
      const mesh = strides.current[slot]
      if (!mesh) continue
      mesh.setMatrixAt(used[slot], matrix.compose(position.set(x, still ? 0 : -0.012 * Math.abs(gait - 0.5), z), quaternion.setFromEuler(euler.set(0, walker.heading + forward, 0)), size.setScalar(FIGURE_SCALE)))
      used[slot] += 1
    }
    strides.current.forEach((mesh, slot) => {
      if (!mesh) return
      mesh.count = used[slot]
      mesh.instanceMatrix.needsUpdate = true
    })

    for (let k = 0; k < TRUCKS; k += 1) {
      const [x, z, yaw] = along(LOOPS[k % LOOPS.length], now * DRIVE * (k % LOOPS.length === 1 ? 1.15 : 1) + k * 23.3)
      trucks.current.setMatrixAt(k, matrix.compose(position.set(x, 0, z), quaternion.setFromEuler(euler.set(0, yaw, 0)), size.setScalar(1)))
      // Appena diversi l'uno dall'altro: il colore dell'istanza moltiplica quello del modello.
      if (!painted.current) trucks.current.setColorAt(k, hue.setHSL((k * 0.137) % 1, 0.12, 0.9))
    }
    if (!painted.current && trucks.current.instanceColor) trucks.current.instanceColor.needsUpdate = true
    painted.current = true
    trucks.current.instanceMatrix.needsUpdate = true

    JOBS.forEach((job, index) => {
      const base = place.get(job.bay)
      const status = wear[job.bay]?.status
      const t = now + index * 5.3
      const working = base && !base.hidden && status !== 'empty' && status !== 'recovering' && jobWorking(index, now)
      const arc = arcs.current[index]
      if (arc) arc.visible = Boolean(working)
      if (!working || !base) {
        sounding.current[index] = false
        return
      }
      const [lx, ly, lz] = jobPoint(job, now)
      const at: Vec3 = [base.x + lx * Math.cos(base.yaw) + lz * Math.sin(base.yaw), PLATFORM_TOP + ly, base.z - lx * Math.sin(base.yaw) + lz * Math.cos(base.yaw)]
      if (arc) {
        arc.position.set(...at)
        arc.scale.setScalar(NO_FLASHES ? 0.2 : 0.06 + Math.random() * 0.16)
      }
      const beat = Math.floor(t / JOB_BEAT[job.kind])
      if (beat === beats.current[index]) return
      beats.current[index] = beat
      // La registrazione dura quanto il turno: parte una volta sola, all'inizio.
      if (!sounding.current[index]) sound.work(job.kind, at, JOB_SHIFT.work)
      sounding.current[index] = true
      if (job.kind === 'weld' && beat % 2 === 0) sparkBus.emit({ position: at, color: '#ffd9a0', size: 0.14 })
    })
  })

  return (
    <group name="crew">
      {BAY_LAYOUTS.map(({ id, position: [x, , z] }, index) => (
        <mesh key={id} ref={(node) => (bays.current[index] = node)} geometry={crews.bays[index]} material={assets.material} position={[x, 0, z]} castShadow renderOrder={1} />
      ))}
      <mesh geometry={crews.floor} material={assets.material} castShadow renderOrder={1} />
      {crews.strides.map((geometry, slot) => (
        <instancedMesh key={slot} ref={(node) => (strides.current[slot] = node)} args={[geometry, assets.walking, moving.length]} frustumCulled={false} castShadow renderOrder={1} />
      ))}
      <Suspense fallback={null}>
        <TruckFleet meshRef={trucks} material={assets.trucks} />
      </Suspense>
      {JOBS.map((job, index) =>
        job.kind === 'weld' ? (
          <sprite key={index} ref={(node) => (arcs.current[index] = node)} visible={false} renderOrder={6}>
            <spriteMaterial map={getGlowTexture()} color="#c4e2ff" transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </sprite>
        ) : null
      )}
    </group>
  )
}

useGLTF.preload(truckUrl)

/**
 * Gli autotreni che girano attorno all'hangar, con il
 * colore nei vertici. Li muove `HangarCrew`, un'istanza ciascuno.
 */
function TruckFleet({ meshRef, material }: { meshRef: RefObject<THREE.InstancedMesh>; material: THREE.Material }) {
  const { nodes } = useGLTF(truckUrl)
  const geometry = (nodes.truck as THREE.Mesh).geometry
  return <instancedMesh ref={meshRef} args={[geometry, material, TRUCKS]} frustumCulled={false} castShadow receiveShadow renderOrder={1} />
}
