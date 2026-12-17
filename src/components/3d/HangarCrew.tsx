import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { BAY_LAYOUTS, PLATFORM_TOP } from '@/data/bays'
import { sparkBus } from '@/lib/events'
import { PERSON } from '@/lib/scale'
import { getGlowTexture } from '@/lib/textures'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { GANTRY_DECKS, gantryLayout } from './BayPlatform'
import { box, cylinder, mergeSolids } from './staticGeometry'
import { bayYaw, blocksView } from './turntable'

/* ============================================================================
 * Maestranze e mezzi
 * Accanto a un mech di 260 metri una persona è un puntino arancione: la scala
 * la dà il numero. Qualche centinaio di operai sulle piattaforme, sui ponteggi
 * e lungo le corsie, e gli autotreni che girano fra le baie. Persone e camion
 * sono una mesh istanziata per tipo: due draw call, quanti che siano.
 * ========================================================================== */

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const PER_BAY = { deck: 84, gantry: 34 }
const ON_FLOOR = 260
/** Disegnate una volta e mezza il vero: a grandezza esatta sarebbero un pixel. */
const DRAWN = 1.5
const TRUCKS = 34
const WALK = 1.4 * (PERSON / 1.8) * 4
/** I camion vanno più piano di quanto vorrebbe la scala: a quella vera sembrerebbero insetti. */
const DRIVE = 0.42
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

interface Walker {
  bay?: BayId
  at: Vec3
  /** Ampiezza e direzione del va e vieni, e quanto dura. */
  reach: number
  heading: number
  period: number
  phase: number
}

function crew(): Walker[] {
  const random = seeded(421)
  const walkers: Walker[] = []
  const add = (at: Vec3, reach: number, heading: number, bay?: BayId) =>
    walkers.push({ bay, at, reach, heading, period: Math.max(6, (reach * 4) / WALK), phase: random() * 100 })
  for (const { id, platformRadius, mechClass } of BAY_LAYOUTS) {
    let angle = 0
    let radius = 0
    for (let k = 0; k < PER_BAY.deck; k += 1) {
      // A squadre di sette, attorno ai piedi e lungo il bordo.
      if (k % 7 === 0) {
        angle = random() * Math.PI * 2
        radius = platformRadius * (0.36 + random() * 0.5)
      }
      add([Math.sin(angle) * radius + (random() - 0.5) * 0.45, PLATFORM_TOP, Math.cos(angle) * radius + (random() - 0.5) * 0.45], random() < 0.45 ? 0 : 0.1 + random() * 0.5, random() * Math.PI * 2, id)
    }
    const { x, z, half, height } = gantryLayout(mechClass)
    for (let k = 0; k < PER_BAY.gantry; k += 1) {
      const side = k % 2 ? 1 : -1
      const deck = 1 + Math.floor(random() * (GANTRY_DECKS - 1))
      add([side * x + (random() - 0.5) * half, PLATFORM_TOP + (deck * height) / GANTRY_DECKS, z + (random() - 0.5) * half], 0.08, 0, id)
    }
  }
  for (let k = 0; k < ON_FLOOR; k += 1) {
    const side = random() < 0.5 ? -1 : 1
    const near = random() < 0.4
    add(near ? [(random() - 0.5) * 50, 0, 8 + random() * 22] : [side * (22 + random() * 7), 0, -20 + random() * 44], 0.2 + random() * 1.6, random() * Math.PI * 2)
  }
  return walkers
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

/** Da dove arrivano i lavori che si sentono e si vedono: saldature in quota e martellate. */
interface Job {
  bay: BayId
  kind: 'weld' | 'hammer' | 'ratchet'
  at: Vec3
}
const JOBS: Job[] = BAY_LAYOUTS.flatMap(({ id, mechClass }, index) => {
  const k = mechClass === 'titan' ? 1.6 : 1
  const side = index % 2 ? 1 : -1
  return [
    { bay: id, kind: 'weld' as const, at: [side * 1.75 * k, 1.6 * k, -0.3 * k] as Vec3 },
    { bay: id, kind: index % 2 ? ('hammer' as const) : ('ratchet' as const), at: [-side * 1.7 * k, 0.6, 0.4 * k] as Vec3 }
  ]
})
const JOB_SHIFT = { work: 4.5, rest: 8 }
const JOB_BEAT = { weld: 0.4, hammer: 1.3, ratchet: 0.7 }

export function HangarCrew() {
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const people = useRef<THREE.InstancedMesh>(null)
  const trucks = useRef<THREE.InstancedMesh>(null)
  const arcs = useRef<Array<THREE.Sprite | null>>([])
  const beats = useRef(JOBS.map(() => -1))
  const walkers = useMemo(crew, [])
  const assets = useMemo(() => {
    const u = PERSON / 1.8
    const p = u * DRAWN
    return {
      // Un corpo in quattro pezzi: a questa grandezza contano solo il giubbotto e l'elmetto.
      person: mergeSolids([
        box([0.34 * p, 0.86 * p, 0.26 * p], [0, 0.43 * p, 0], '#26313b'),
        box([0.5 * p, 0.62 * p, 0.3 * p], [0, 1.16 * p, 0], '#f07a1e'),
        box([0.24 * p, 0.26 * p, 0.24 * p], [0, 1.6 * p, 0], '#b08a6c'),
        box([0.3 * p, 0.12 * p, 0.32 * p], [0, 1.74 * p, 0], '#ffd23a')
      ]),
      truck: mergeSolids([
        box([2.5 * u, 2.7 * u, 2.4 * u], [0, 1.9 * u, 7 * u], '#c9ccc9'),
        box([2.5 * u, 2.8 * u, 12 * u], [0, 2.4 * u, -0.6 * u], '#9a5a2c'),
        box([2.3 * u, 0.6 * u, 15 * u], [0, 0.7 * u, 0.4 * u], '#17191a'),
        ...[-4.6, -3.2, 3.6, 6.6].map((z) => cylinder(0.55 * u, 2.6 * u, [0, 0.55 * u, z * u], '#0c0d0d', 8, [0, 0, Math.PI / 2]))
      ]),
      // Giubbotti catarifrangenti: brillano anche nell'ombra dei mech.
      vest: new THREE.MeshBasicMaterial({ vertexColors: true }),
      material: new THREE.MeshLambertMaterial({ vertexColors: true })
    }
  }, [])
  const scratch = useMemo(() => ({ matrix: new THREE.Matrix4(), position: new THREE.Vector3(), euler: new THREE.Euler(), quaternion: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1), hue: new THREE.Color() }), [])
  const painted = useRef(false)

  useFrame(({ clock, camera }) => {
    if (testing || !people.current || !trucks.current) return
    const { matrix, position, euler, quaternion, one, hue } = scratch
    const now = REDUCED_MOTION ? 0 : clock.elapsedTime
    const { wear } = useCompanyStore.getState()
    const place = new Map(BAY_LAYOUTS.map(({ id, position: [x, , z] }) => [id, { x, z, yaw: bayYaw(id), hidden: blocksView(id, camera) }]))

    let shown = 0
    for (const walker of walkers) {
      const base = walker.bay ? place.get(walker.bay) : undefined
      if (base?.hidden) continue
      let [x, y, z] = walker.at
      // Va e viene con una sosta a ogni capo.
      const t = ((now + walker.phase) / walker.period) % 1
      const swing = THREE.MathUtils.clamp(Math.sin(t * Math.PI * 2) * 1.5, -1, 1)
      const forward = Math.cos(t * Math.PI * 2) > 0 ? 0 : Math.PI
      x += Math.sin(walker.heading) * swing * walker.reach
      z += Math.cos(walker.heading) * swing * walker.reach
      let yaw = walker.heading + forward
      if (base) {
        const c = Math.cos(base.yaw)
        const s = Math.sin(base.yaw)
        ;[x, z] = [base.x + x * c + z * s, base.z - x * s + z * c]
        yaw += base.yaw
      }
      people.current.setMatrixAt(shown, matrix.compose(position.set(x, y, z), quaternion.setFromEuler(euler.set(0, yaw, 0)), one))
      shown += 1
    }
    people.current.count = shown
    people.current.instanceMatrix.needsUpdate = true

    for (let k = 0; k < TRUCKS; k += 1) {
      const [x, z, yaw] = along(LOOPS[k % LOOPS.length], now * DRIVE * (k % LOOPS.length === 1 ? 1.15 : 1) + k * 7.3)
      trucks.current.setMatrixAt(k, matrix.compose(position.set(x, 0, z), quaternion.setFromEuler(euler.set(0, yaw, 0)), one))
      // Cassoni di colori diversi: il colore dell'istanza moltiplica quello dei vertici.
      if (!painted.current) trucks.current.setColorAt(k, hue.setHSL((k * 0.137) % 1, 0.22, 0.72))
    }
    if (!painted.current && trucks.current.instanceColor) trucks.current.instanceColor.needsUpdate = true
    painted.current = true
    trucks.current.instanceMatrix.needsUpdate = true

    JOBS.forEach((job, index) => {
      const base = place.get(job.bay)
      const status = wear[job.bay]?.status
      const t = now + index * 5.3
      const working = !REDUCED_MOTION && base && !base.hidden && status !== 'empty' && status !== 'recovering' && t % (JOB_SHIFT.work + JOB_SHIFT.rest) < JOB_SHIFT.work
      const arc = arcs.current[index]
      if (arc) arc.visible = Boolean(working)
      if (!working || !base) return
      const [lx, ly, lz] = job.at
      const at: Vec3 = [base.x + lx * Math.cos(base.yaw) + lz * Math.sin(base.yaw), PLATFORM_TOP + ly, base.z - lx * Math.sin(base.yaw) + lz * Math.cos(base.yaw)]
      if (arc) {
        arc.position.set(...at)
        arc.scale.setScalar(0.06 + Math.random() * 0.16)
      }
      const beat = Math.floor(t / JOB_BEAT[job.kind])
      if (beat === beats.current[index]) return
      beats.current[index] = beat
      sound.work(job.kind, at)
      if (job.kind === 'weld' && beat % 2 === 0) sparkBus.emit({ position: at, color: '#ffd9a0', size: 0.14 })
    })
  })

  return (
    <group name="crew">
      <instancedMesh ref={people} args={[assets.person, assets.vest, walkers.length]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={trucks} args={[assets.truck, assets.material, TRUCKS]} frustumCulled={false} receiveShadow renderOrder={1} />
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
