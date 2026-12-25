import kitUrl from '@/assets/models/equipaggiamento.glb?inline'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { sound } from '@/audio/engine'
import { getPilot } from '@/data/crew'
import { EYE_HEIGHT } from '@/field/ejection'
import { field, useFieldStore } from '@/field/fieldState'
import { hijack, useRideStore, type ParkedMech, type RivalState } from '@/field/hijack'
import { HARD_LANDING, JUMP_SPEED } from '@/field/footMotion'
import { VEHICLES, fleet, pointOf, turretPoint, type Vehicle } from '@/field/fleet'
import { FOOT_PACE, pullFoot, reloadProgress } from '@/field/infantry'
import { FOOT_WEAPONS, reloadSeconds, type FootWeaponId } from '@/field/pilotKit'
import { getGlowTexture } from '@/lib/textures'
import { WORLD_SCALE } from '@/lib/scale'
import { createLegPose } from '@/sim/legKinematics'
import { CAR } from '@/sim/vehicles'
import { pilotOfBay } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'
import { clothMaterial } from '../surfaces'
import { FIGURE_SCALE, paintFigure, pilotFigure, pilotPalette, type FigurePalette } from '../figures'
import { MechaModel } from '../MechaModel'
import { usePilotPoses } from '../pilotPoses'
import { SegmentBatching } from '../StaticBatch'
import { hangingTurn } from './Ejection'
import { buildPilotGear } from './pilotGear'
import { FIGURE_EYE, MAGAZINE_SLOT, blankMotion, blankWeaponPose, buildPilotSkeleton, measureJoints, posePilot, skinWeights, stepPhase, type HeldWeapon, type PilotMotion, type PilotSkeleton } from './pilotRig'

/* ============================================================================
 * Il pilota a piedi, da vedere
 * In terza persona il pilota intero, con lo scheletro di `pilotRig.ts`: gambe
 * che camminano nella direzione del passo, busto che segue lo sguardo, braccia
 * sull'arma che impugna. In prima persona è lo stesso corpo, visto dai suoi
 * occhi: braccia, mani e arma con le stesse azioni. Alla guida sta seduto con le
 * mani sui comandi. Qui parte anche il colpo: dagli occhi, lungo lo sguardo.
 * Insieme a lui si disegnano il pilota rivale di un abbordaggio, i bottini a
 * terra e i mech lasciati parcheggiati.
 * ========================================================================== */

useGLTF.preload(kitUrl)

const PILOT_MATERIAL = clothMaterial()
/** «Riduci il movimento» del sistema: lo scatto si china meno e l'atterraggio non piega le ginocchia. */
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Il pilota nemico: tuta scura, bande rosse, visiera rossa. */
const RIVAL_PALETTE: FigurePalette = ['#141415', '#3a2522', '#a3322a', '#c99a7a', '#1c1e20', '#2a2a2c', '#18191a', '#b3261e']

/** Un'arma da fanteria del modello (`equipaggiamento.py`), con la sua volata in metri. */
interface Weapon {
  group: THREE.Group
  muzzle: THREE.Vector3
  /** Il caricatore, staccato dal resto per muoverlo durante la ricarica (non ce l'ha il fucile a pompa, né il coltello). */
  magazine?: THREE.Object3D
}

const WEAPON_MODELS: Record<FootWeaponId, { node: string; muzzle: [number, number, number]; magazine?: string }> = {
  carbine: { node: 'carabina', muzzle: [0, 0.058, 0.64], magazine: 'carabina-caricatore' },
  shotgun: { node: 'fucile', muzzle: [0, 0.06, 0.71] },
  pistol: { node: 'pistola', muzzle: [0, 0.056, 0.16], magazine: 'pistola-caricatore' },
  knife: { node: 'coltello', muzzle: [0, 0, 0.24] }
}

function makeWeapon(id: FootWeaponId, nodes: Record<string, THREE.Object3D>): Weapon {
  const model = WEAPON_MODELS[id]
  const group = new THREE.Group()
  const take = (name: string) => {
    const copy = nodes[name].clone()
    copy.traverse((node) => { node.castShadow = true })
    group.add(copy)
    return copy
  }
  take(model.node)
  return { group, muzzle: new THREE.Vector3(...model.muzzle), magazine: model.magazine ? take(model.magazine) : undefined }
}

function makeFlash(color: string): THREE.Sprite {
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
  flash.visible = false
  return flash
}

/** Una figura con lo scheletro e le quattro armi pronte, per il pilota o per il rivale. */
interface PilotRig {
  root: THREE.Group
  skeleton: PilotSkeleton
  weapons: Record<FootWeaponId, Weapon>
  flash: THREE.Sprite
}

export function usePilotRig(palette: FigurePalette, pilotId: string | undefined): PilotRig {
  const poses = usePilotPoses()
  const { nodes } = useGLTF(kitUrl)
  return useMemo(() => {
    const source = poses.fermo
    const pilot = pilotId ? getPilot(pilotId) : undefined
    // La figura con i colori e la corazza di chi la porta; il rivale con i colori di chi sta dall'altra parte.
    const painted = (pilotId ? pilotFigure(source, pilot) : paintFigure(source, palette)).clone()
    // Il corredo disegnato in codice (visiera, giunture, protezioni, zaino, strisce) si fonde alla figura: stesso scheletro, nessuna draw call in più.
    const joints = measureJoints(source)
    const gear = buildPilotGear(pilotId ? pilotPalette(pilot) : palette, source, joints, Boolean(painted.index))
    const geometry = mergeGeometries([painted, gear], false) ?? painted
    // Il peso del braccio per vertice, nell'ordine della geometria dipinta.
    const arm = source.attributes._arm as THREE.BufferAttribute
    let weights: number[]
    // I pezzi del corredo non hanno il peso del braccio nel modello: `skinWeights` li lega dalla posizione.
    if (geometry.index) weights = Array.from({ length: arm.count }, (_, i) => arm.getX(i))
    else weights = source.index ? Array.from(source.index.array, (vertex) => arm.getX(vertex)) : Array.from({ length: arm.count }, (_, i) => arm.getX(i))
    skinWeights(geometry, joints, weights)
    const skeleton = buildPilotSkeleton(geometry, joints, PILOT_MATERIAL)
    skeleton.mesh.castShadow = true
    const root = new THREE.Group()
    const body = new THREE.Group()
    body.scale.setScalar(FIGURE_SCALE)
    body.add(skeleton.mesh)
    root.add(body)
    const weapons = {} as PilotRig['weapons']
    for (const id of Object.keys(FOOT_WEAPONS) as FootWeaponId[]) {
      const weapon = makeWeapon(id, nodes)
      weapon.group.visible = false
      body.add(weapon.group)
      weapons[id] = weapon
    }
    const flash = makeFlash('#fde68a')
    flash.scale.setScalar(0.12)
    body.add(flash)
    return { root, skeleton, weapons, flash }
    // La tavolozza è fissa per chi la usa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poses, pilotId, nodes])
}

const weaponPose = blankWeaponPose()
const muzzleAt = new THREE.Vector3()

/** Mette in posa una figura e la sua arma. `fallen` 0-1: quanto è già a terra. */
export function applyPose(rig: PilotRig, motion: PilotMotion, shotAt: number, fallen: number): void {
  posePilot(rig.skeleton, motion, weaponPose)
  const held = motion.weapon === 'none' ? null : motion.weapon
  for (const id of Object.keys(rig.weapons) as FootWeaponId[]) {
    const weapon = rig.weapons[id]
    weapon.group.visible = held === id && weaponPose.visible && fallen < 0.5
    if (!weapon.group.visible) continue
    weapon.group.position.copy(weaponPose.position)
    weapon.group.quaternion.copy(weaponPose.quaternion)
    if (weapon.magazine) {
      weapon.magazine.visible = !weaponPose.magazine.hidden
      weapon.magazine.position.copy(weaponPose.magazine.position)
    }
  }
  const flashing = held !== null && held !== 'knife' && field.time - shotAt < 0.05
  rig.flash.visible = flashing
  if (flashing) {
    const weapon = rig.weapons[held]
    rig.flash.position.copy(muzzleAt.copy(weapon.muzzle).applyQuaternion(weaponPose.quaternion).add(weaponPose.position))
  }
}

export function OnFoot() {
  const phase = useFieldStore((state) => state.phase)
  if (phase !== 'combat' && phase !== 'over' && phase !== 'ejecting') return null
  return (
    <Suspense fallback={null}>
      <FootBody />
      <Rival />
      <LootCrates />
      <ParkedMechs />
    </Suspense>
  )
}

const TURN_BACK = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const reach = [0, 1].map(() => ({ at: new THREE.Vector3(), weight: 1 }))
const euler = new THREE.Euler()
const grip = new THREE.Vector3()

/** Mani sui comandi del mezzo, negli assi della figura: volante, cloche e manetta, bordo della botola. */
function handsOn(v: Vehicle): typeof reach {
  const { body } = v
  const [left, right] = [reach[0].at, reach[1].at]
  if (v.kind === 'car') {
    // Piantone inclinato di 0,42 rad; oltre un quarto di giro le mani scorrono sulla corona.
    const angle = THREE.MathUtils.clamp(-(body.steer / CAR.lock) * 3.6, -1.1, 1.1)
    reach.forEach((hand, k) => {
      const a = (k === 0 ? 0.25 : Math.PI - 0.25) + angle
      hand.at.set(Math.cos(a) * 0.185, Math.sin(a) * 0.185, -0.03).applyEuler(euler.set(0.42, 0, 0)).add(WHEEL_AT)
    })
  } else if (v.kind === 'tank') {
    left.set(-0.19, 2.66, -0.32)
    right.set(-0.91, 2.66, -0.32)
  } else {
    left.set(0.33, 0.76, 5.24 + body.throttle * 0.11)
    right.set(-0.02 - body.surfaces.roll * 0.05, 0.56, 5.29 - body.surfaces.pitch * 0.05)
  }
  const [x, y, z] = VEHICLES[v.kind].seat
  for (const hand of reach) {
    hand.at.set(hand.at.x - x + FIGURE_EYE.x, hand.at.y - y + FIGURE_EYE.y, hand.at.z - z + FIGURE_EYE.z)
    hand.weight = 1
  }
  return reach
}
const WHEEL_AT = new THREE.Vector3(0.46, 1.29, 0.47)

/** Il pilota intero, da fuori e dai suoi occhi (braccia, arma, mani sui comandi); e il grilletto, in qualunque vista. */
function FootBody() {
  const activeBay = useHangarStore((state) => state.activeBay)
  const pilotId = useMemo(() => pilotOfBay(activeBay as BayId), [activeBay])
  const palette = useMemo(() => pilotPalette(getPilot(pilotId)), [pilotId])
  const rig = usePilotRig(palette, pilotId)
  const camera = useThree((state) => state.camera)
  const motion = useMemo<PilotMotion>(() => blankMotion(), [])
  const fallen = useRef(0)
  const look = useRef({ yaw: 0, pitch: 0 })
  /** Il passo ammorbidito, in frazioni della corsa: velocità avanti e di lato, rotazione, e quella delle manovre a bordo in m/s. */
  const body = useRef({ along: 0, across: 0, spin: 0, board: 0 })
  const trail = useRef(new THREE.Vector3())
  const scratch = useMemo(() => ({ forward: new THREE.Vector3(), origin: new THREE.Vector3(), tilt: new THREE.Quaternion() }), [])

  /** Appeso alla vela (o legato al seggiolino): gambe che dondolano, mani sui freni che scendono quando li tira. */
  const hang = (inside: boolean, delta: number) => {
    const { eject } = field
    const { root } = rig
    const open = eject.chute
    motion.phase += delta
    const kick = Math.sin(motion.phase * 1.3) * 0.08
    Object.assign(motion, blankMotion(), { phase: motion.phase, eyes: inside, weapon: 'none', time: field.time, sit: THREE.MathUtils.lerp(1, 0.32 + kick, THREE.MathUtils.smoothstep(open, 0, 0.5)), calm: REDUCED_MOTION && inside })
    // Sui razzi le mani stringono la maniglia fra le gambe; poi salgono ai freni.
    const up = THREE.MathUtils.smoothstep(open, 0.25, 0.7)
    const brakes = eject.flight?.brakes ?? [0.1, 0.1]
    reach.forEach((hand, k) => {
      const side = k === 0 ? 1 : -1
      hand.at.set(side * THREE.MathUtils.lerp(0.05, 0.27, up), THREE.MathUtils.lerp(0.92, 1.97 - brakes[k] * 0.72, up), THREE.MathUtils.lerp(0.34, 0.12 + brakes[k] * 0.1, up))
      hand.weight = 1
    })
    motion.reach = reach
    applyPose(rig, motion, -1, 0)
    hangingTurn(root.quaternion)
    root.position.copy(eject.pilot).sub(scratch.origin.copy(FIGURE_EYE).multiplyScalar(FIGURE_SCALE).applyQuaternion(root.quaternion))
  }

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const foot = field.foot
    const { root } = rig
    const ride = fleet.ride
    const inside = field.view === 'cockpit' && foot.hp > 0
    const boarding = fleet.boarding
    // Nell'ottica del cannoniere il carrista è sceso in torre: non si vede.
    root.visible = foot.active && !(ride?.kind === 'tank' && foot.aiming)
    if (!foot.active) {
      fallen.current = 0
      root.visible = field.eject.active
      if (root.visible) hang(field.view === 'cockpit' || !field.eject.flight, delta)
      return
    }
    // Il colpo parte dagli occhi lungo lo sguardo, anche dalla terza persona.
    if (foot.hp > 0) {
      camera.getWorldDirection(scratch.forward)
      scratch.origin.set(foot.position.x, foot.position.y + EYE_HEIGHT * (foot.crouch ? 0.62 : 1), foot.position.z).addScaledVector(scratch.forward, 0.25)
      pullFoot(scratch.origin, scratch.forward)
    }
    if (!root.visible) return
    const climbing = foot.action.kind === 'climb' && (!boarding || boarding.pose.gait === 'climb')
    // Il corpo ha un peso: prende il passo e lo perde in un paio di decimi, buttandosi avanti quando parte e indietro quando frena.
    const pace = foot.speed / FOOT_PACE.run
    const settle = 1 - Math.exp(-delta * 8)
    const push = { along: foot.stride.along * pace - body.current.along, across: foot.stride.across * pace - body.current.across }
    body.current.along += push.along * settle
    body.current.across += push.across * settle
    const going = Math.hypot(body.current.along, body.current.across)
    motion.gait = going < 0.015 ? 0 : going
    motion.along = going > 0.015 ? body.current.along / going : 1
    motion.across = going > 0.015 ? body.current.across / going : 0
    // In aria le gambe non seguono più il passo: restano dove le ha messe lo stacco.
    if (foot.grounded) motion.phase += delta * (climbing ? 5 : stepPhase(motion.gait * FOOT_PACE.run * WORLD_SCALE))
    motion.eyes = inside
    motion.pitch = inside || ride ? 0 : field.look.pitch
    motion.weapon = foot.weapon
    motion.aiming = foot.aiming
    motion.aimed = THREE.MathUtils.lerp(motion.aimed ?? 0, foot.aiming && foot.reloadUntil <= 0 ? 1 : 0, Math.min(1, delta * 13))
    motion.crouch = foot.crouch && !inside && !ride
    motion.kick = Math.max(0, 1 - (field.time - foot.shotAt) * 10)
    motion.time = field.time
    // Chi chiede meno movimento lo chiede per i suoi occhi: visto da fuori il pilota si muove come sempre.
    motion.calm = REDUCED_MOTION && inside
    motion.airborne = !foot.grounded && !ride
    motion.air = THREE.MathUtils.clamp((motion.air ?? 0) + (motion.airborne ? 9 : -11) * delta, 0, 1)
    motion.rise = THREE.MathUtils.clamp(foot.vy / JUMP_SPEED, -1, 1)
    // Il colpo dell'atterraggio: più forte più è dura la caduta, e si smorza in un quarto di secondo.
    motion.landing = Math.max(0, 1 - (field.time - foot.landedAt) / 0.28) * (0.4 + 0.6 * Math.min(1, foot.impact / HARD_LANDING))
    // L'arma resta un attimo indietro rispetto allo sguardo che gira.
    const yaw = foot.heading + field.look.yaw
    const ease = Math.min(1, delta * 10)
    const turned = Math.atan2(Math.sin(yaw - look.current.yaw), Math.cos(yaw - look.current.yaw))
    motion.lag.x = THREE.MathUtils.lerp(motion.lag.x, REDUCED_MOTION ? 0 : THREE.MathUtils.clamp(-turned * 0.5, -0.05, 0.05), ease)
    motion.lag.y = THREE.MathUtils.lerp(motion.lag.y, REDUCED_MOTION ? 0 : THREE.MathUtils.clamp(-(field.look.pitch - look.current.pitch) * 0.5, -0.04, 0.04), ease)
    // In curva ci si piega verso l'interno; da fermi, girandosi, i piedi si spostano a passettini.
    const spin = THREE.MathUtils.clamp(turned / Math.max(delta, 1e-3), -5, 5)
    body.current.spin += (spin - body.current.spin) * settle
    motion.lean.along = THREE.MathUtils.clamp(push.along * 0.2, -0.16, 0.16)
    motion.lean.across = THREE.MathUtils.clamp(push.across * 0.16 + body.current.spin * motion.gait * 0.035, -0.16, 0.16)
    motion.shuffle = ride || boarding || motion.gait > 0.1 || !foot.grounded ? 0 : THREE.MathUtils.smoothstep(Math.abs(body.current.spin), 0.5, 2)
    if (motion.shuffle > 0) motion.phase += delta * 9 * motion.shuffle
    look.current.yaw = yaw
    look.current.pitch = field.look.pitch
    const action = foot.action
    const reload = reloadProgress(foot, field.time)
    if (boarding) {
      // La manovra: passi veri quando cammina, mani su ciò che apre e stringe.
      // Il ritmo viene dalla strada che fa davvero, così i piedi non scivolano.
      const walking = boarding.pose.gait === 'walk'
      const dx = foot.position.x - trail.current.x
      const dz = foot.position.z - trail.current.z
      const covered = Math.min(2.5, (Math.hypot(dx, dz) * WORLD_SCALE) / Math.max(delta, 1e-3))
      body.current.board += ((walking ? covered : 0) - body.current.board) * settle
      motion.gait = body.current.board / (FOOT_PACE.run * WORLD_SCALE)
      motion.along = boarding.leaving && dx * Math.sin(boarding.yaw) + dz * Math.cos(boarding.yaw) < 0 ? -1 : 1
      motion.across = 0
      motion.phase += delta * stepPhase(body.current.board)
      motion.lean.along = motion.lean.across = 0
      motion.action = climbing ? 'climb' : 'none'
      motion.progress = 0
      motion.airborne = false
      motion.air = 0
      motion.weapon = 'none'
      motion.pitch = 0
    } else if (action.kind !== 'none' && field.time < action.until) {
      motion.action = action.kind
      motion.progress = (field.time - action.at) / Math.max(0.05, action.until - action.at)
    } else if (reload !== null) {
      motion.action = 'reload'
      motion.progress = reload
    } else {
      motion.action = 'none'
      motion.progress = 0
    }
    trail.current.copy(foot.position)
    motion.sit = boarding ? boarding.pose.sit : ride && ride.kind !== 'tank' ? 1 : 0
    motion.reach = ride ? handsOn(ride) : null
    if (boarding) {
      const { vehicle, pose, yaw } = boarding
      root.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)
      root.position.copy(foot.position)
      scratch.tilt.copy(root.quaternion).invert()
      pose.grip.forEach((entry, k) => {
        pointOf(vehicle, entry.at, grip).sub(root.position).applyQuaternion(scratch.tilt).divideScalar(FIGURE_SCALE)
        reach[k].at.copy(grip)
        reach[k].weight = entry.weight
      })
      motion.reach = reach
      applyPose(rig, motion, foot.shotAt, 0)
      return
    }
    if (foot.hp <= 0) {
      // Prima cedono le ginocchia, poi il corpo va giù.
      fallen.current = Math.min(1, fallen.current + delta * 1.5)
      motion.landing = Math.sin(Math.min(1, fallen.current * 1.7) * Math.PI * 0.5)
      motion.gait = 0
    }
    applyPose(rig, motion, foot.shotAt, fallen.current)
    if (ride) {
      // Seduto: gli occhi della figura nel posto di guida, il corpo solidale al mezzo.
      root.quaternion.copy(ride.body.attitude)
      if (ride.tilt !== 0) root.quaternion.multiply(scratch.tilt.setFromAxisAngle(RIGHT, ride.tilt))
      if (ride.kind === 'tank') root.quaternion.multiply(scratch.tilt.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ride.body.turret))
      ;(ride.kind === 'tank' ? turretPoint : pointOf)(ride, VEHICLES[ride.kind].seat, root.position).sub(scratch.origin.copy(FIGURE_EYE).multiplyScalar(FIGURE_SCALE).applyQuaternion(root.quaternion))
      return
    }
    if (inside) {
      // Dai suoi occhi: busto e braccia girano con lo sguardo.
      root.quaternion.copy(camera.quaternion).multiply(TURN_BACK)
      root.position.copy(camera.position).sub(scratch.origin.copy(FIGURE_EYE).multiplyScalar(FIGURE_SCALE).applyQuaternion(root.quaternion))
      return
    }
    root.position.copy(foot.position)
    // A terra: cade all'indietro e resta lì.
    root.rotation.set(-(fallen.current ** 2.2) * Math.PI * 0.48, yaw, 0, 'YXZ')
  })

  return <primitive object={rig.root} />
}
const RIGHT = new THREE.Vector3(1, 0, 0)

/** Il pilota nemico che difende il suo mech. */
function Rival() {
  const rig = usePilotRig(RIVAL_PALETTE, undefined)
  const motion = useMemo<PilotMotion>(() => blankMotion(), [])
  const fallen = useRef(0)
  const last = useRef<RivalState | null>(null)

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const rival = hijack.rival
    rig.root.visible = rival !== null
    if (!rival) return
    if (last.current !== rival) {
      last.current = rival
      fallen.current = 0
    }
    const metres = rival.speed * WORLD_SCALE
    const step = Math.floor(motion.phase / Math.PI)
    motion.phase += delta * stepPhase(metres)
    // I suoi passi: si sente da che parte arriva.
    if (Math.floor(motion.phase / Math.PI) !== step) sound.footstepFoot([rival.position.x, 0, rival.position.z])
    motion.gait = rival.speed / FOOT_PACE.run
    motion.along = rival.stride.along
    motion.across = rival.stride.across
    // Mira al pilota: alza o abbassa la pistola verso di lui.
    const foot = field.foot
    const flat = Math.hypot(foot.position.x - rival.position.x, foot.position.z - rival.position.z)
    motion.pitch = Math.atan2(foot.position.y - rival.position.y, Math.max(0.5, flat))
    const knifing = flat < 2.2
    motion.weapon = (knifing ? 'knife' : 'pistol') as HeldWeapon
    motion.aiming = !knifing && rival.stage === 'fighting'
    motion.crouch = false
    motion.kick = Math.max(0, 1 - (field.time - rival.shotAt) * 10)
    motion.time = field.time
    const meleeT = (field.time - rival.meleeAt) / 0.5
    if (rival.stage === 'jumping') {
      motion.action = 'climb'
      motion.progress = 0.5
    } else if (meleeT >= 0 && meleeT < 1) {
      motion.action = 'melee'
      motion.progress = meleeT
    } else if (rival.reloadUntil > field.time) {
      motion.action = 'reload'
      motion.progress = 1 - (rival.reloadUntil - field.time) / 1.8
    } else {
      motion.action = 'none'
      motion.progress = 0
    }
    if (rival.stage === 'down') fallen.current = Math.min(1, fallen.current + delta * 2.2)
    applyPose(rig, motion, rival.shotAt, fallen.current)
    rig.root.position.copy(rival.position)
    rig.root.rotation.set(-(fallen.current ** 2.2) * Math.PI * 0.48, rival.heading, 0, 'YXZ')
  })

  return <primitive object={rig.root} />
}

/** Casse e zaini a terra: quello che lasciano i caduti. */
const CRATE_POOL = 12
function LootCrates() {
  const { nodes } = useGLTF(kitUrl)
  const { group, crates } = useMemo(() => {
    const group = new THREE.Group()
    const crates = Array.from({ length: CRATE_POOL }, () => {
      const crate = nodes.cassa.clone()
      crate.scale.setScalar(1 / WORLD_SCALE)
      crate.traverse((node: THREE.Object3D) => { node.castShadow = true })
      crate.visible = false
      group.add(crate)
      return crate
    })
    return { group, crates }
  }, [nodes])
  useFrame(() => {
    const loot = field.foot.loot.filter((entry) => !entry.taken)
    crates.forEach((crate, index) => {
      const entry = loot[index]
      crate.visible = Boolean(entry)
      if (!entry) return
      crate.position.set(entry.x, 0, entry.z)
      // Ognuna girata a modo suo, come è caduta.
      crate.rotation.y = entry.id * 2.4
    })
  })
  return <primitive object={group} />
}

/** I mech lasciati per rubarne un altro: fermi dove sono stati lasciati. */
function ParkedMechs() {
  const count = useRideStore((state) => state.parked)
  const ride = useRideStore((state) => state.ride?.key)
  // L'elenco è mutabile: lo si rilegge quando cambia chi guida cosa.
  const parked = useMemo(() => [...hijack.parked], [count, ride])
  return (
    <>
      {parked.map((entry) => (
        <Parked key={entry.key} entry={entry} />
      ))}
    </>
  )
}

function Parked({ entry }: { entry: ParkedMech }) {
  const { rig } = entry
  const sag = rig.suspension?.staticSag ?? 0
  const pose = useMemo(() => createLegPose(rig.legs.length, sag / rig.scale), [rig, sag])
  const signature = useMemo(() => JSON.stringify(entry.loadout), [entry.loadout])
  const aim = useMemo(() => new THREE.Vector3(entry.position.x + Math.sin(entry.heading) * 40, rig.hull.centerY, entry.position.z + Math.cos(entry.heading) * 40), [entry, rig])
  const visual = useRef<THREE.Group>(null)
  useEffect(() => {
    visual.current?.position.set(entry.position.x, -sag, entry.position.z)
  }, [entry, sag])
  return (
    <group ref={visual} position={[entry.position.x, -sag, entry.position.z]} rotation={[0, entry.heading, 0]}>
      <SegmentBatching signature={signature}>
        <MechaModel loadout={entry.loadout} bayId={(200 + entry.key) as BayId} rig={rig} pose={pose} aimAt={aim} />
      </SegmentBatching>
    </group>
  )
}
