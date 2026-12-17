import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { sparkBus } from '@/lib/events'
import { getGlowTexture } from '@/lib/textures'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { box, cone, cylinder, mergeSolids, type Solid } from './staticGeometry'
import { bayYaw, blocksView } from './turntable'

/* ============================================================================
 * Squadra di manutenzione
 * Tecnici alti un metro e ottanta: danno la scala ai mech prima ancora che un
 * rumore di fondo. Ognuno ha un mestiere, lavora a tratti e si ferma a
 * guardare; il suono parte dal gesto, non da un ciclo a parte.
 * Ogni pezzo del corpo è una sola mesh istanziata: tutta la squadra costa
 * otto draw call, qualunque sia il numero.
 * ========================================================================== */

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Job = 'weld' | 'hammer' | 'ratchet' | 'inspect' | 'walk'

interface Worker {
  job: Job
  /** Baia su cui lavora, in coordinate della piattaforma; senza, coordinate dell'hangar. */
  bay?: BayId
  at: Vec3
  /** Verso cui guarda, radianti. */
  yaw?: number
  /** Percorso di chi cammina: avanti e indietro fra `at` e questo punto. */
  to?: Vec3
}

/** Di fianco alle gambe, mai davanti: la camera di una baia guarda dal davanti, di tre quarti. */
const CREW: Worker[] = [
  { job: 'ratchet', bay: 1, at: [2.3, 0, 0.5], yaw: -1.7 },
  { job: 'inspect', bay: 1, at: [-2.7, 0, 2.1], yaw: 2.2 },
  { job: 'hammer', bay: 2, at: [-2.2, 0, 0.3], yaw: 1.7 },
  { job: 'weld', bay: 3, at: [-2.5, 0, 0.5], yaw: 1.65 },
  { job: 'inspect', bay: 3, at: [3.1, 0, 1.9], yaw: -2.2 },
  { job: 'ratchet', bay: 4, at: [-2.3, 0, 0.6], yaw: 1.7 },
  { job: 'weld', bay: 5, at: [2.3, 0, 0.7], yaw: -1.65 },
  { job: 'hammer', bay: 6, at: [3.9, 0, 1.2], yaw: -1.65 },
  { job: 'inspect', bay: 6, at: [-4.6, 0, 3.4], yaw: 2.3 },
  { job: 'inspect', at: [-16.5, 10.16, -17.1], yaw: 0.7 },
  { job: 'walk', at: [-27.2, 0, -14], to: [-27.2, 0, 17] },
  { job: 'walk', at: [27.2, 0, 15], to: [27.2, 0, -9] },
  { job: 'walk', at: [-19, 0, 22.2], to: [21, 0, 22.2] }
]

const VEST = '#c8641c'
const STRIPE = '#c9cdbd'
const OVERALL = '#2c3844'
const SKIN = '#9a7458'
const HELMET = '#c9a22e'
const GLOVE = '#4a4438'
const BOOT = '#1a1917'
const LEATHER = '#4c4033'

const HIP = 0.92
const SHOULDER: [number, number] = [0.225, 0.5]
const UPPER_ARM = 0.29
const THIGH = 0.43

/** Busto e testa, con l'origine alle anche. */
function torso(welder: boolean): Solid[] {
  const coat = welder ? LEATHER : VEST
  const solids = [
    box([0.33, 0.18, 0.2], [0, 0.02, 0], OVERALL),
    box([0.37, 0.28, 0.23], [0, 0.23, 0], coat),
    box([0.42, 0.22, 0.24], [0, 0.45, 0], coat),
    cylinder(0.055, 0.1, [0, 0.6, 0], SKIN, 8),
    cylinder(0.085, 0.2, [0, 0.73, 0.01], SKIN, 10)
  ]
  if (welder) {
    // Maschera abbassata, con il vetrino.
    solids.push(box([0.2, 0.25, 0.1], [0, 0.72, 0.09], '#26292b'), box([0.1, 0.05, 0.01], [0, 0.76, 0.145], '#0b120d'), cylinder(0.11, 0.1, [0, 0.83, 0], '#26292b', 12))
  } else {
    solids.push(
      box([0.43, 0.035, 0.25], [0, 0.31, 0], STRIPE),
      box([0.05, 0.26, 0.25], [0.12, 0.46, 0], STRIPE),
      box([0.05, 0.26, 0.25], [-0.12, 0.46, 0], STRIPE),
      cone(0.06, 0.125, 0.1, [0, 0.85, 0], HELMET, 12),
      box([0.2, 0.015, 0.12], [0, 0.805, 0.12], HELMET)
    )
  }
  return solids
}

/** Arti con l'origine all'articolazione, distesi verso il basso. */
const LIMBS = {
  upperArm: () => [box([0.1, UPPER_ARM, 0.12], [0, -UPPER_ARM / 2, 0], OVERALL)],
  foreArm: () => [box([0.085, 0.24, 0.1], [0, -0.12, 0], OVERALL), box([0.085, 0.1, 0.1], [0, -0.28, 0], GLOVE)],
  thigh: () => [box([0.15, THIGH, 0.17], [0, -THIGH / 2, 0], OVERALL)],
  shin: () => [box([0.12, 0.38, 0.14], [0, -0.19, 0], OVERALL), box([0.13, 0.1, 0.28], [0, -0.43, 0.05], BOOT)],
  // Chiave, torcia o tavoletta: a questa distanza basta un manico con qualcosa in punta.
  tool: () => [cylinder(0.018, 0.34, [0, -0.3, 0.14], '#5f6468', 6, [Math.PI / 2, 0, 0]), box([0.07, 0.08, 0.07], [0, -0.3, 0.32], '#3a3d3f')]
}

function shadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(0,0,0,0.55)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(canvas)
}

/** Posa di un tecnico: angoli in radianti, positivi in avanti. */
interface Pose {
  /** Altezza delle anche sotto la posizione eretta, metri. */
  drop: number
  lean: number
  /** [spalla, apertura, gomito] di destra e di sinistra. */
  arms: [[number, number, number], [number, number, number]]
  /** [anca, ginocchio] di destra e di sinistra. */
  legs: [[number, number], [number, number]]
}

const KNEELING: Pose['legs'] = [
  [1.45, 1.5],
  [0.05, 1.5]
]
const STANDING: Pose['legs'] = [
  [0.03, 0.05],
  [-0.03, 0.05]
]

/** Il gesto di ogni mestiere. `beat` è la fase del colpo, `busy` quanto sta lavorando (0-1). */
function poseOf(job: Job, t: number, beat: number, busy: number): Pose {
  const breath = Math.sin(t * 1.4) * 0.015
  switch (job) {
    case 'weld':
      return { drop: 0.42, lean: 0.5 + breath, arms: [[1.05 + Math.sin(t * 2.3) * 0.04, 0.1, 0.75], [0.95, 0.15, 0.9]], legs: KNEELING }
    case 'hammer': {
      // Sale piano, cade di colpo.
      const swing = beat < 0.7 ? beat / 0.7 : 1 - (beat - 0.7) / 0.3
      return { drop: 0.03, lean: 0.22 - swing * 0.12 * busy + breath, arms: [[0.75 + swing * 1.5 * busy, 0.12, 0.9], [0.9, 0.1, 0.6]], legs: [[0.25, 0.15], [-0.22, 0.1]] }
    }
    case 'ratchet':
      return { drop: 0.42, lean: 0.35 + breath, arms: [[1.15 + Math.sin(beat * Math.PI * 2) * 0.28 * busy, 0.05, 0.6], [1.0, 0.2, 0.95]], legs: KNEELING }
    case 'walk': {
      const stride = Math.sin(t * 5.4)
      const lift = (k: number) => 0.12 + Math.max(0, k) * 0.75
      return { drop: 0.02 + Math.abs(stride) * 0.025, lean: 0.05, arms: [[-stride * 0.5, 0.06, 0.3], [stride * 0.5, 0.06, 0.3]], legs: [[stride * 0.5, lift(Math.cos(t * 5.4))], [-stride * 0.5, lift(-Math.cos(t * 5.4))]] }
    }
    default:
      // Tavoletta in mano; ogni tanto alza la testa verso il mech.
      return { drop: 0, lean: busy > 0.5 ? -0.12 : 0.06 + breath, arms: [[0.7, 0.02, 1.25], [0.62, 0.05, 1.35]], legs: STANDING }
  }
}

/** Velocità al passo, m/s, e secondi di sosta a ogni capo del percorso. */
const WALK_SPEED = 1.35
const WALK_PAUSE = 5
/** Secondi di un turno: prima si lavora, poi si guarda. */
const SHIFT: Record<Job, [work: number, rest: number]> = { weld: [5, 6], hammer: [4.4, 9], ratchet: [3.6, 7], inspect: [5, 6], walk: [1, 0] }
const BEAT: Record<Job, number> = { weld: 0.4, hammer: 1.1, ratchet: 0.6, inspect: 1, walk: 1 }

type Part = 'crew' | 'welder' | 'upperArm' | 'foreArm' | 'thigh' | 'shin' | 'tool'

export function HangarCrew() {
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const meshes = useRef<Partial<Record<Part, THREE.InstancedMesh | null>>>({})
  const shadows = useRef<THREE.InstancedMesh>(null)
  const arcs = useRef<Array<THREE.Sprite | null>>([])
  const beats = useRef(CREW.map(() => -1))
  const geometry = useMemo<Record<Part, THREE.BufferGeometry>>(
    () => ({
      crew: mergeSolids(torso(false)),
      welder: mergeSolids(torso(true)),
      upperArm: mergeSolids(LIMBS.upperArm()),
      foreArm: mergeSolids(LIMBS.foreArm()),
      thigh: mergeSolids(LIMBS.thigh()),
      shin: mergeSolids(LIMBS.shin()),
      tool: mergeSolids(LIMBS.tool())
    }),
    []
  )
  const material = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true }), [])
  const shadow = useMemo(() => new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), [])
  const scratch = useMemo(
    () => ({ root: new THREE.Matrix4(), body: new THREE.Matrix4(), limb: new THREE.Matrix4(), tip: new THREE.Matrix4(), local: new THREE.Matrix4(), position: new THREE.Vector3(), euler: new THREE.Euler(), quaternion: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1) }),
    []
  )

  useFrame(({ clock, camera }) => {
    if (testing) return
    const { root, body, limb, tip, local, position, euler, quaternion, one } = scratch
    const now = REDUCED_MOTION ? 0 : clock.elapsedTime
    const { wear } = useCompanyStore.getState()
    const used: Record<Part, number> = { crew: 0, welder: 0, upperArm: 0, foreArm: 0, thigh: 0, shin: 0, tool: 0 }
    const put = (part: Part, matrix: THREE.Matrix4) => meshes.current[part]?.setMatrixAt(used[part]++, matrix)
    const joint = (out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, pitch: number, roll: number) =>
      out.multiplyMatrices(parent, local.compose(position.set(x, y, 0), quaternion.setFromEuler(euler.set(-pitch, 0, roll)), one))

    CREW.forEach((worker, index) => {
      if (worker.bay && blocksView(worker.bay, camera)) {
        shadows.current?.setMatrixAt(index, local.makeScale(0, 0, 0))
        if (arcs.current[index]) arcs.current[index]!.visible = false
        return
      }
      const t = now + index * 4.7
      const status = worker.bay ? wear[worker.bay]?.status : undefined
      // Piattaforma vuota: non c'è niente da saldare, si aspetta.
      const job: Job = status === 'empty' || status === 'recovering' ? 'inspect' : worker.job
      const [work, rest] = SHIFT[job]
      const turn = t % (work + rest)
      const busy = turn < work ? Math.min(1, turn * 2, (work - turn) * 2) : 0
      let [x, y, z] = worker.at
      let yaw = worker.yaw ?? 0
      let moving = true

      if (worker.bay) {
        const layout = getBayLayout(worker.bay)
        const turned = bayYaw(worker.bay)
        const [lx, , lz] = worker.at
        x = layout.position[0] + lx * Math.cos(turned) + lz * Math.sin(turned)
        z = layout.position[2] - lx * Math.sin(turned) + lz * Math.cos(turned)
        y = PLATFORM_TOP
        yaw += turned
      } else if (worker.to) {
        const [tx, , tz] = worker.to
        const length = Math.hypot(tx - x, tz - z)
        const leg = length / WALK_SPEED + WALK_PAUSE
        const phase = t % (leg * 2)
        const back = phase > leg
        const walked = Math.min(length, (phase % leg) * WALK_SPEED)
        moving = walked < length
        const k = (back ? length - walked : walked) / length
        yaw = Math.atan2(tx - x, tz - z) + (back ? Math.PI : 0)
        x += (tx - x) * k
        z += (tz - z) * k
      }

      const beat = (t / BEAT[job]) % 1
      const pose = poseOf(job === 'walk' && !moving ? 'inspect' : job, t, beat, busy)
      root.compose(position.set(x, y + HIP - pose.drop, z), quaternion.setFromEuler(euler.set(0, yaw, 0)), one)
      joint(body, root, 0, 0, -pose.lean, 0)
      put(job === 'weld' ? 'welder' : 'crew', body)
      pose.arms.forEach(([shoulder, spread, elbow], side) => {
        // Il tecnico guarda +Z: la sua destra è −X.
        const x0 = side === 0 ? -SHOULDER[0] : SHOULDER[0]
        joint(limb, body, x0, SHOULDER[1], shoulder, side === 0 ? -spread : spread)
        put('upperArm', limb)
        joint(tip, limb, 0, -UPPER_ARM, elbow, 0)
        put('foreArm', tip)
        if (side === 0 && job !== 'walk') put('tool', tip)
      })
      pose.legs.forEach(([hip, knee], side) => {
        joint(limb, root, side === 0 ? -0.09 : 0.09, -0.02, hip, 0)
        put('thigh', limb)
        joint(tip, limb, 0, -THIGH, -knee, 0)
        put('shin', tip)
      })
      shadows.current?.setMatrixAt(index, local.compose(position.set(x, y + 0.015, z), quaternion.setFromEuler(euler.set(-Math.PI / 2, 0, 0)), one))

      // Il rumore nasce dal gesto: al colpo, allo scatto, all'innesco dell'arco.
      const struck = Math.floor(t / BEAT[job])
      const at: Vec3 = [x + Math.sin(yaw) * 0.75, y + 0.75, z + Math.cos(yaw) * 0.75]
      const arc = arcs.current[index]
      const welding = job === 'weld' && busy > 0.3
      if (arc) {
        arc.visible = welding
        arc.position.set(...at)
        arc.scale.setScalar(0.35 + Math.random() * 0.75)
      }
      if (struck === beats.current[index] || REDUCED_MOTION) return
      beats.current[index] = struck
      if (busy < 0.3) return
      if (job === 'weld') {
        sound.work('weld', at)
        if (struck % 2 === 0) sparkBus.emit({ position: at, color: '#ffd9a0', size: 0.32 })
      } else if (job === 'hammer' || job === 'ratchet') sound.work(job, at)
    })

    for (const part of Object.keys(used) as Part[]) {
      const mesh = meshes.current[part]
      if (!mesh) continue
      mesh.count = used[part]
      mesh.instanceMatrix.needsUpdate = true
    }
    if (shadows.current) shadows.current.instanceMatrix.needsUpdate = true
  })

  const pairs = CREW.length * 2
  return (
    <group name="crew">
      {(Object.keys(geometry) as Part[]).map((part) => (
        <instancedMesh key={part} ref={(node) => (meshes.current[part] = node)} args={[geometry[part], material, part === 'crew' || part === 'welder' || part === 'tool' ? CREW.length : pairs]} frustumCulled={false} receiveShadow renderOrder={1} />
      ))}
      <instancedMesh ref={shadows} args={[undefined, shadow, CREW.length]} frustumCulled={false} renderOrder={4}>
        <planeGeometry args={[1.1, 1.1]} />
      </instancedMesh>
      {CREW.map((worker, index) =>
        worker.job === 'weld' ? (
          <sprite key={index} ref={(node) => (arcs.current[index] = node)} visible={false} renderOrder={6}>
            <spriteMaterial map={getGlowTexture()} color="#c4e2ff" transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </sprite>
        ) : null
      )}
    </group>
  )
}
