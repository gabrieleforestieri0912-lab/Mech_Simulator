import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { resolveLoadout } from '@/data/partsCatalog'
import { spawnDamageSmoke, spawnExhaust } from '@/field/effects'
import { field } from '@/field/fieldState'
import { FOOT_PACE } from '@/field/infantry'
import { WORLD_SCALE } from '@/lib/scale'
import { computeBuildStats } from '@/lib/stats'
import { blankView, mateBay, mateClock, mates, useMates, view, type Mate, type MateView } from '@/net/mates'
import { createGait, stepGait } from '@/sim/gait'
import { createLegPose } from '@/sim/legKinematics'
import { computeMechRig } from '@/sim/rig'
import type { FigurePalette } from '../figures'
import { FENCE_GROUPS } from '../mecha/collision'
import { MechaModel } from '../MechaModel'
import { SegmentBatching } from '../StaticBatch'
import { applyPose, usePilotRig } from './OnFoot'
import { blankMotion, type PilotMotion } from './pilotRig'

/* ============================================================================
 * Compagni di squadra
 * Corpi cinematici come gli ostili, ma li muove il loro pilota: qui si mostra
 * la posizione ricevuta e si fanno camminare le gambe di conseguenza. Fermano
 * il mech del pilota, e i colpi li attraversano: niente fuoco amico.
 * ========================================================================== */

const UP = new THREE.Vector3(0, 1, 0)
/** Azzurro dei compagni: lo stesso di bussola e minimappa. */
export const MATE_COLOR = '#7fc8ff'
const MATE_PALETTE: FigurePalette = ['#2b3a45', '#3d5566', '#5f8aa5', '#c99a7a', '#1c1e20', '#2a2a2c', '#18191a', '#7fc8ff']

export function Mates() {
  const seats = useMates((state) => state.seats)
  return (
    <>
      {seats.map((seat) => {
        const mate = mates.get(seat)
        return mate ? <MateMech key={seat} mate={mate} /> : null
      })}
    </>
  )
}

/** Oltre questa velocità il corpo non spinge: è una correzione della rete, non un passo. */
const PUSH_SPEED = 12
/** Oltre questo scarto il corpo si sposta di colpo invece di inseguire. */
const SNAP = 3

/**
 * Porta il corpo dove si vede il mech. Un corpo cinematico trasmette a chi tocca la velocità
 * con cui si sposta: un salto della rete scaglierebbe via il mech del pilota.
 */
function moveBody(body: RapierRigidBody | null, to: THREE.Vector3, shown: boolean, delta: number): void {
  if (!body) return
  const from = body.translation()
  const dx = to.x - from.x
  const dz = to.z - from.z
  const distance = Math.hypot(dx, dz)
  if (!shown || distance > SNAP) {
    body.setTranslation({ x: to.x, y: 0, z: to.z }, true)
    return
  }
  const share = Math.min(1, (PUSH_SPEED * delta) / Math.max(1e-6, distance))
  body.setNextKinematicTranslation({ x: from.x + dx * share, y: 0, z: from.z + dz * share })
}

function MateMech({ mate }: { mate: Mate }) {
  const { loadout } = mate
  const rig = useMemo(() => computeMechRig(loadout, resolveLoadout(loadout)), [loadout])
  const tons = useMemo(() => computeBuildStats(loadout).totalWeight / 1000, [loadout])
  const signature = useMemo(() => JSON.stringify(loadout), [loadout])
  const sag = (rig.suspension?.staticSag ?? 0) / rig.scale
  const pose = useMemo(() => createLegPose(rig.legs.length, sag), [rig, sag])
  const gait = useMemo(() => createGait(rig.legs.length), [rig])
  const lifted = useMemo(() => rig.legs.map(() => 0), [rig])
  const seen = useMemo(() => ({ ...blankView(), shown: false, turned: 0 }), [])
  const aim = useMemo(() => new THREE.Vector3(), [])
  const spin = useMemo(() => new THREE.Quaternion(), [])
  const body = useRef<RapierRigidBody>(null)
  const visual = useRef<THREE.Group>(null)
  const [walked, setWalked] = useState(false)

  useFrame((_, rawDelta) => {
    const group = visual.current
    if (!group) return
    const delta = Math.min(rawDelta, 0.1)
    const before = seen.heading
    const was = seen.shown
    seen.shown = view(mate, mateClock(), seen)
    group.visible = seen.shown
    // Finché non è in campo il suo corpo non ferma nessuno.
    if (body.current?.isEnabled() !== seen.shown) body.current?.setEnabled(seen.shown)
    if (!seen.shown) return
    const { position, heading, vx, vz, integrity } = seen
    // Dalle coordinate della mappa al mondo di questo computer.
    position.x += field.centre.x
    position.z += field.centre.z
    aim.set(seen.aim.x + field.centre.x, seen.aim.y, seen.aim.z + field.centre.z)
    const turn = was ? Math.atan2(Math.sin(heading - before), Math.cos(heading - before)) / Math.max(1e-3, delta) : 0
    const walking = Math.hypot(vx, vz) > 0.1 || Math.abs(turn) > 0.05
    stepGait(gait, pose, rig.legs, { x: position.x, z: position.z, heading, vx, vz, turn }, rig.hipHeight, rig.scale, walking, delta)
    gait.lift.forEach((lift, leg) => {
      const foot = gait.feet[leg]
      // Solo il suono: il colpo in cabina è dei passi del proprio mech.
      if (lifted[leg] > 0 && lift <= 0 && foot) sound.footstep([foot.x, position.y, foot.z], tons)
      lifted[leg] = lift
    })
    group.position.copy(position)
    group.rotation.set(0, heading, 0)
    moveBody(body.current, position, was, delta)
    body.current?.setNextKinematicRotation(spin.setFromAxisAngle(UP, heading))
    spawnDamageSmoke(position, heading, rig.hull, integrity, delta)
    if (Math.hypot(vx, vz) > 0.4 && Math.floor(field.time * 8) !== Math.floor((field.time - delta) * 8)) spawnExhaust(position, heading, rig.hull, 0.6)
    if (seen.foot && !walked) setWalked(true)
  })

  const { hull } = rig
  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[0, -100, 0]}>
        <CuboidCollider args={[hull.width / 2, hull.height / 2, (hull.depth + hull.prowLength) / 2]} position={[0, hull.centerY, hull.prowLength / 2]} collisionGroups={FENCE_GROUPS} />
        <CuboidCollider args={[hull.width * 0.45, hull.bottomY / 2, hull.depth * 0.4]} position={[0, hull.bottomY / 2, 0]} collisionGroups={FENCE_GROUPS} />
      </RigidBody>
      <group ref={visual} visible={false} name={`mate-${mate.seat}`}>
        <SegmentBatching signature={signature} fused={rig.height * 1.3}>
          <MechaModel loadout={loadout} bayId={mateBay(mate.seat)} rig={rig} pose={pose} aimAt={aim} />
        </SegmentBatching>
        <NamePlate name={mate.name} height={rig.height + 1.1} seen={seen} />
      </group>
      {walked ? (
        <Suspense fallback={null}>
          <MateOnFoot seen={seen} />
        </Suspense>
      ) : null}
    </>
  )
}

/** Il compagno sceso a terra, con l'arma che impugna. */
function MateOnFoot({ seen }: { seen: MateView & { shown: boolean } }) {
  const rig = usePilotRig(MATE_PALETTE, undefined)
  const motion = useMemo<PilotMotion>(() => blankMotion(), [])
  const fallen = useRef(0)
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const foot = seen.shown ? seen.foot : null
    rig.root.visible = foot !== null
    if (!foot) {
      fallen.current = 0
      return
    }
    motion.phase += delta * ((foot.speed * WORLD_SCALE) / 1.5) * Math.PI
    motion.gait = foot.speed / FOOT_PACE.run
    motion.along = 1
    motion.across = 0
    motion.weapon = foot.weapon
    motion.time = field.time
    fallen.current = foot.down ? Math.min(1, fallen.current + delta * 2.2) : 0
    applyPose(rig, motion, -1, fallen.current)
    rig.root.position.set(foot.at[0] + field.centre.x, foot.at[1], foot.at[2] + field.centre.z)
    rig.root.rotation.set(-fallen.current * Math.PI * 0.48, foot.heading, 0, 'YXZ')
  })
  return <primitive object={rig.root} />
}

const PLATE = { width: 256, height: 64 }

/** Nome e integrità sopra il mech: stessa misura a ogni distanza, anche dietro i muri. */
function NamePlate({ name, height, seen }: { name: string; height: number; seen: MateView }) {
  const { texture, ctx } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = PLATE.width
    canvas.height = PLATE.height
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return { texture, ctx: canvas.getContext('2d') }
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  const drawn = useRef(-1)

  useFrame(() => {
    const percent = Math.round(seen.integrity * 100)
    if (!ctx || percent === drawn.current) return
    drawn.current = percent
    ctx.clearRect(0, 0, PLATE.width, PLATE.height)
    ctx.font = '600 28px "IBM Plex Sans", sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(8,16,22,0.85)'
    ctx.strokeText(name, PLATE.width / 2, 34, PLATE.width - 12)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(name, PLATE.width / 2, 34, PLATE.width - 12)
    ctx.fillStyle = 'rgba(8,16,22,0.85)'
    ctx.fillRect(48, 46, 160, 10)
    ctx.fillStyle = percent < 35 ? '#ff7f82' : MATE_COLOR
    ctx.fillRect(50, 48, 156 * seen.integrity, 6)
    texture.needsUpdate = true
  })

  return (
    <sprite position={[0, height, 0]} scale={[0.17, 0.0425, 1]} renderOrder={9}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} sizeAttenuation={false} toneMapped={false} fog={false} />
    </sprite>
  )
}
