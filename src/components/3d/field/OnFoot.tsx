import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { sound } from '@/audio/engine'
import { getPilot } from '@/data/crew'
import { EYE_HEIGHT } from '@/field/ejection'
import { field, useFieldStore } from '@/field/fieldState'
import { hijack, useRideStore, type ParkedMech, type RivalState } from '@/field/hijack'
import { HARD_LANDING, JUMP_SPEED } from '@/field/footMotion'
import { FOOT_PACE, pullFoot, reloadProgress } from '@/field/infantry'
import { FOOT_WEAPONS, reloadSeconds, type FootWeaponId } from '@/field/pilotKit'
import { getGlowTexture } from '@/lib/textures'
import { WORLD_SCALE } from '@/lib/scale'
import { createLegPose } from '@/sim/legKinematics'
import { pilotOfBay } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'
import { FIGURE_SCALE, paintFigure, pilotFigure, pilotPalette, type FigurePalette } from '../figures'
import { MechaModel } from '../MechaModel'
import { usePilotPoses } from '../pilotPoses'
import { SegmentBatching } from '../StaticBatch'
import { buildPilotGear } from './pilotGear'
import { MAGAZINE_SLOT, blankMotion, blankWeaponPose, buildPilotSkeleton, measureJoints, posePilot, skinWeights, type HeldWeapon, type PilotMotion, type PilotSkeleton } from './pilotRig'

/* ============================================================================
 * Il pilota a piedi, da vedere
 * In terza persona il pilota intero, con lo scheletro di `pilotRig.ts`: gambe
 * che camminano nella direzione del passo, busto che segue lo sguardo, braccia
 * sull'arma che impugna. In prima persona l'arma in basso a destra, con la sua
 * vampa e il rinculo. Qui parte anche il colpo: dagli occhi, lungo lo sguardo.
 * Insieme a lui si disegnano il pilota rivale di un abbordaggio, i bottini a
 * terra e i mech lasciati parcheggiati.
 * ========================================================================== */

/** Dove sta l'arma rispetto agli occhi, in prima persona, unità: in basso a destra, avanti. */
const VIEW_HOLD: Record<FootWeaponId, [number, number, number]> = {
  carbine: [0.07, -0.075, -0.2],
  shotgun: [0.07, -0.075, -0.2],
  pistol: [0.05, -0.06, -0.2],
  knife: [0.08, -0.08, -0.17]
}
/** Mirando, l'arma sale al centro, con la tacca davanti all'occhio. */
const VIEW_AIM: Record<FootWeaponId, [number, number, number]> = {
  carbine: [0, -0.05, -0.19],
  shotgun: [0, -0.052, -0.19],
  pistol: [0, -0.045, -0.22],
  knife: [0.08, -0.08, -0.17]
}
/**
 * La camera non disegna nulla a meno di mezza unità: l'arma in prima persona sta tre volte
 * più lontana e tre volte più grande di dove la terrebbe il pilota. A schermo è la stessa.
 */
const VIEW_SCALE = 3
const PILOT_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true })
/** «Riduci il movimento» del sistema: lo scatto si china meno e l'atterraggio non piega le ginocchia. */
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const METAL = new THREE.MeshLambertMaterial({ color: '#2b2e30' })
const TRIM = new THREE.MeshLambertMaterial({ color: '#4a4f44' })
const BLADE = new THREE.MeshLambertMaterial({ color: '#c9ccd1' })
const CRATE = new THREE.MeshLambertMaterial({ color: '#4b5320' })
const STRAP = new THREE.MeshBasicMaterial({ color: '#e0b33a', toneMapped: false })
/** Il pilota nemico: tuta scura, bande rosse, visiera rossa. */
const RIVAL_PALETTE: FigurePalette = ['#141415', '#3a2522', '#a3322a', '#c99a7a', '#1c1e20', '#2a2a2c', '#18191a', '#b3261e']

/** Un pezzo dell'arma: scatola o cilindro, in metri, con l'origine sull'impugnatura e la canna verso +Z. */
function part(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): void {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  mesh.castShadow = true
  group.add(mesh)
}

/** Le armi da fanteria, in metri: forme semplici ma con le parti al loro posto. Restituisce l'arma e la sua volata. */
interface Weapon {
  group: THREE.Group
  muzzle: THREE.Vector3
  /** Il caricatore, staccato dal resto per muoverlo durante la ricarica (non ce l'ha il fucile a pompa, né il coltello). */
  magazine?: THREE.Mesh
}

/** Un caricatore a parte: lo si sposta in MAGAZINE_SLOT e fuori. */
function magazineOf(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  mesh.castShadow = true
  group.add(mesh)
  return mesh
}

function makeWeapon(id: FootWeaponId): Weapon {
  const group = new THREE.Group()
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const tube = (r: number, l: number) => new THREE.CylinderGeometry(r, r, l, 10)
  const along: [number, number, number] = [Math.PI / 2, 0, 0]
  if (id === 'carbine') {
    part(group, box(0.05, 0.08, 0.36), METAL, [0, 0.04, 0.08])
    part(group, box(0.055, 0.06, 0.2), TRIM, [0, 0.04, 0.33])
    part(group, tube(0.011, 0.2), METAL, [0, 0.05, 0.52], along)
    const magazine = magazineOf(group, box(0.032, 0.14, 0.06), METAL, MAGAZINE_SLOT.carbine, [0.25, 0, 0])
    part(group, box(0.03, 0.1, 0.04), TRIM, [0, -0.04, 0], [-0.3, 0, 0])
    part(group, box(0.04, 0.09, 0.22), TRIM, [0, 0.02, -0.19])
    part(group, box(0.022, 0.035, 0.09), METAL, [0, 0.1, 0.07])
    return { group, muzzle: new THREE.Vector3(0, 0.05, 0.63), magazine }
  }
  if (id === 'shotgun') {
    part(group, box(0.05, 0.07, 0.26), METAL, [0, 0.04, 0.06])
    part(group, tube(0.014, 0.5), METAL, [0, 0.06, 0.44], along)
    part(group, tube(0.012, 0.42), METAL, [0, 0.025, 0.4], along)
    part(group, box(0.055, 0.05, 0.15), TRIM, [0, 0.025, 0.33])
    part(group, box(0.03, 0.1, 0.04), TRIM, [0, -0.04, 0], [-0.3, 0, 0])
    part(group, box(0.042, 0.1, 0.27), TRIM, [0, 0.01, -0.21], [0.08, 0, 0])
    return { group, muzzle: new THREE.Vector3(0, 0.06, 0.7) }
  }
  if (id === 'pistol') {
    part(group, box(0.03, 0.035, 0.19), METAL, [0, 0.05, 0.05])
    part(group, box(0.028, 0.11, 0.045), TRIM, [0, -0.005, -0.005], [-0.25, 0, 0])
    const magazine = magazineOf(group, box(0.024, 0.05, 0.04), METAL, MAGAZINE_SLOT.pistol, [-0.25, 0, 0])
    return { group, muzzle: new THREE.Vector3(0, 0.055, 0.15), magazine }
  }
  part(group, box(0.025, 0.03, 0.11), TRIM, [0, 0, 0])
  part(group, box(0.05, 0.035, 0.012), METAL, [0, 0, 0.06])
  part(group, box(0.006, 0.03, 0.17), BLADE, [0, 0.004, 0.15])
  return { group, muzzle: new THREE.Vector3(0, 0, 0.24) }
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
      const weapon = makeWeapon(id)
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
  }, [poses, pilotId])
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
  if (phase !== 'combat' && phase !== 'over') return null
  return (
    <Suspense fallback={null}>
      <FootBody />
      <ViewModel />
      <Rival />
      <LootCrates />
      <ParkedMechs />
    </Suspense>
  )
}

/** Il pilota intero, visto in terza persona; e il grilletto, in qualunque vista. */
function FootBody() {
  const activeBay = useHangarStore((state) => state.activeBay)
  const pilotId = useMemo(() => pilotOfBay(activeBay as BayId), [activeBay])
  const palette = useMemo(() => pilotPalette(getPilot(pilotId)), [pilotId])
  const rig = usePilotRig(palette, pilotId)
  const camera = useThree((state) => state.camera)
  const motion = useMemo<PilotMotion>(() => blankMotion(), [])
  const fallen = useRef(0)
  const scratch = useMemo(() => ({ forward: new THREE.Vector3(), origin: new THREE.Vector3() }), [])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const foot = field.foot
    const { root } = rig
    root.visible = foot.active && field.view !== 'cockpit'
    if (!foot.active) {
      fallen.current = 0
      return
    }
    // Il colpo parte dagli occhi lungo lo sguardo, anche dalla terza persona.
    if (foot.hp > 0) {
      camera.getWorldDirection(scratch.forward)
      scratch.origin.set(foot.position.x, foot.position.y + EYE_HEIGHT * (foot.crouch ? 0.62 : 1), foot.position.z).addScaledVector(scratch.forward, 0.25)
      pullFoot(scratch.origin, scratch.forward)
    }
    if (!root.visible) return
    const metres = foot.speed * WORLD_SCALE
    const climbing = foot.action.kind === 'climb'
    // Nello scatto il ritmo dei passi sale più della velocità: si vede che si corre.
    const sprinting = foot.speed > FOOT_PACE.run * 1.1
    // In aria le gambe non seguono più il passo: restano dove le ha messe lo stacco.
    if (foot.grounded) motion.phase += delta * (climbing ? 5 : (metres / 1.5) * Math.PI * (sprinting && !REDUCED_MOTION ? 1.18 : 1))
    motion.gait = foot.speed / FOOT_PACE.run
    motion.along = foot.stride.along
    motion.across = foot.stride.across
    motion.pitch = field.look.pitch
    motion.weapon = foot.weapon
    motion.aiming = foot.aiming
    motion.crouch = foot.crouch
    motion.kick = Math.max(0, 1 - (field.time - foot.shotAt) * 10)
    motion.time = field.time
    motion.calm = REDUCED_MOTION
    motion.airborne = !foot.grounded
    motion.rise = THREE.MathUtils.clamp(foot.vy / JUMP_SPEED, -1, 1)
    // Il colpo dell'atterraggio: più forte più è dura la caduta, e si smorza in un quarto di secondo.
    motion.landing = Math.max(0, 1 - (field.time - foot.landedAt) / 0.28) * (0.4 + 0.6 * Math.min(1, foot.impact / HARD_LANDING))
    const action = foot.action
    const reload = reloadProgress(foot, field.time)
    if (action.kind !== 'none' && field.time < action.until) {
      motion.action = action.kind
      motion.progress = (field.time - action.at) / Math.max(0.05, action.until - action.at)
    } else if (reload !== null) {
      motion.action = 'reload'
      motion.progress = reload
    } else {
      motion.action = 'none'
      motion.progress = 0
    }
    if (foot.hp <= 0) fallen.current = Math.min(1, fallen.current + delta * 2.2)
    applyPose(rig, motion, foot.shotAt, fallen.current)
    root.position.copy(foot.position)
    // A terra: cade all'indietro e resta lì.
    root.rotation.set(-fallen.current * Math.PI * 0.48, foot.heading + field.look.yaw, 0, 'YXZ')
  })

  return <primitive object={rig.root} />
}

/** L'arma in prima persona, con vampa, rinculo, ricarica e cambio. */
function ViewModel() {
  const camera = useThree((state) => state.camera)
  const { group, models, flash } = useMemo(() => {
    const group = new THREE.Group()
    const models = {} as Record<FootWeaponId, Weapon>
    for (const id of Object.keys(FOOT_WEAPONS) as FootWeaponId[]) {
      const weapon = makeWeapon(id)
      weapon.group.scale.setScalar(FIGURE_SCALE * VIEW_SCALE)
      weapon.group.traverse((child) => {
        child.castShadow = false
        // Sempre sopra la scena: non entra nei muri a cui ci si appoggia.
        if ((child as THREE.Mesh).isMesh) (child as THREE.Mesh).renderOrder = 10
      })
      group.add(weapon.group)
      models[id] = weapon
    }
    const flash = makeFlash('#fde68a')
    group.add(flash)
    group.visible = false
    return { group, models, flash }
  }, [])
  const offset = useMemo(() => new THREE.Vector3(), [])
  const aimBlend = useRef(0)

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const foot = field.foot
    group.visible = foot.active && foot.hp > 0 && field.view === 'cockpit' && foot.action.kind !== 'climb'
    if (!group.visible) return
    aimBlend.current += ((foot.aiming ? 1 : 0) - aimBlend.current) * Math.min(1, delta * 12)
    const id = foot.weapon
    const hold = VIEW_HOLD[id]
    const aim = VIEW_AIM[id]
    const a = aimBlend.current
    offset.set(THREE.MathUtils.lerp(hold[0], aim[0], a), THREE.MathUtils.lerp(hold[1], aim[1], a), THREE.MathUtils.lerp(hold[2], aim[2], a))
    const kick = Math.max(0, 1 - (field.time - foot.shotAt) * 10)
    offset.z += kick * 0.02
    // Ondeggia col passo, scende per cambiare arma o caricatore, scatta avanti per colpire.
    const sway = foot.speed > 0 ? field.time * 9 : 0
    offset.x += Math.sin(sway) * 0.004 * (1 - a)
    offset.y += Math.abs(Math.cos(sway)) * 0.003 * (1 - a)
    let tilt = kick * 0.08
    const action = foot.action
    const t = action.kind !== 'none' && field.time < action.until ? (field.time - action.at) / Math.max(0.05, action.until - action.at) : 0
    if (action.kind === 'swap' || action.kind === 'heal' || action.kind === 'plate' || action.kind === 'throw') offset.y -= Math.sin(Math.min(1, t) * Math.PI) * 0.06
    if (action.kind === 'melee') {
      offset.z -= Math.sin(t * Math.PI) * 0.07
      offset.x -= Math.sin(t * Math.PI) * (id === 'knife' ? 0.05 : 0.01)
    }
    const r = reloadProgress(foot, field.time)
    if (r !== null) {
      offset.y -= Math.sin(r * Math.PI) * 0.035
      tilt -= Math.sin(r * Math.PI) * 0.5
    }
    // Il caricatore esce verso il basso, sparisce un istante e rientra dal basso; a ricarica finita sta nel suo posto.
    for (const key of Object.keys(models) as FootWeaponId[]) {
      const magazine = models[key].magazine
      if (!magazine) continue
      const slot = MAGAZINE_SLOT[key as Exclude<HeldWeapon, 'none'>]
      const out = r === null ? 0 : r < 0.3 ? THREE.MathUtils.smoothstep(r, 0.12, 0.3) : r < 0.55 ? 1 : r < 0.8 ? 1 - THREE.MathUtils.smoothstep(r, 0.55, 0.8) : 0
      magazine.visible = r === null || r < 0.36 || r > 0.5
      magazine.position.set(slot[0], slot[1] - 0.22 * out, slot[2])
    }
    if (foot.sprint && foot.speed > FOOT_PACE.run) {
      offset.x += 0.01
      tilt -= 0.35
      // L'arma segue il passo: sale e scende, a meno che il sistema chieda meno movimento.
      if (!REDUCED_MOTION) offset.y += Math.abs(Math.cos(field.time * 12)) * 0.004
    }
    group.position.copy(camera.position).add(offset.multiplyScalar(VIEW_SCALE).applyQuaternion(camera.quaternion))
    group.quaternion.copy(camera.quaternion)
    group.rotateX(tilt)
    for (const key of Object.keys(models) as FootWeaponId[]) {
      const model = models[key]
      model.group.visible = key === id
      // Le armi guardano lungo −Z della camera: la canna va verso lo sguardo.
      model.group.rotation.set(0, Math.PI, 0)
    }
    const flashing = id !== 'knife' && field.time - foot.shotAt < 0.05
    flash.visible = flashing
    if (flashing) {
      flash.position.copy(models[id].muzzle).multiplyScalar(FIGURE_SCALE * VIEW_SCALE).applyEuler(models[id].group.rotation)
      flash.scale.setScalar((0.03 + Math.random() * 0.02) * VIEW_SCALE)
    }
  })

  return <primitive object={group} />
}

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
    motion.phase += delta * (metres / 1.4) * Math.PI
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
    rig.root.rotation.set(-fallen.current * Math.PI * 0.48, rival.heading, 0, 'YXZ')
  })

  return <primitive object={rig.root} />
}

/** Casse e zaini a terra: quello che lasciano i caduti. */
const CRATE_POOL = 12
function LootCrates() {
  const { group, crates } = useMemo(() => {
    const group = new THREE.Group()
    const body = new THREE.BoxGeometry(0.16, 0.09, 0.11)
    const band = new THREE.BoxGeometry(0.165, 0.02, 0.115)
    const crates = Array.from({ length: CRATE_POOL }, () => {
      const crate = new THREE.Group()
      const box = new THREE.Mesh(body, CRATE)
      box.position.y = 0.045
      box.castShadow = true
      const strap = new THREE.Mesh(band, STRAP)
      strap.position.y = 0.06
      crate.add(box, strap)
      crate.visible = false
      group.add(crate)
      return crate
    })
    return { group, crates }
  }, [])
  useFrame(() => {
    const loot = field.foot.loot.filter((entry) => !entry.taken)
    crates.forEach((crate, index) => {
      const entry = loot[index]
      crate.visible = Boolean(entry)
      if (!entry) return
      crate.position.set(entry.x, 0, entry.z)
      // Un piccolo cenno: si vede da lontano che c'è qualcosa da prendere.
      crate.rotation.y = field.time * 0.8 + index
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
