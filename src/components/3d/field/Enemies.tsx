import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { isHeld, useRideStore } from '@/field/hijack'
import { fireBus, shotBus } from '@/lib/events'
import { muzzleName, weaponSlotName } from '@/lib/names'
import { disarmed, enemyArms, weaponBox } from '@/field/weaponLoss'
import { chambered, currentRate, field, fieldLayout, spendRounds, useFieldStore, type EnemyState, type WeaponState } from '@/field/fieldState'
import { sound } from '@/audio/engine'
import { launchSmoke, smokeBlocks } from '@/field/smoke'
import { spawnDamageSmoke, spawnExhaust } from '@/field/effects'
import { MAP_HALF } from '@/field/fieldMap'
import { movingSolids, type Moving } from '@/field/fleet'
import { carry, hanging } from '@/field/delivery'
import { foeSpec } from '@/field/missions'
import { LOB_ANGLE, dispersion, gravityScale, lobSpeed, shotMomentum, solveLaunchElevation } from '@/sim/ballistics'
import { createGait, stepGait } from '@/sim/gait'
import { createLegPose } from '@/sim/legKinematics'
import { GRAVITY } from '@/sim/suspension'
import { ALL_MOUNTS } from '@/data/partsCatalog'
import type { BayId, MountId, WeaponPart } from '@/types/mecha'
import { MechaModel } from '../MechaModel'
import { SegmentBatching } from '../StaticBatch'
import { ENEMY_BAY } from '@/net/mates'
import { leading } from '@/net/role'
import { battleOn } from '@/field/mission'
import { choosePilot, marksFrom, nearestPilot } from '@/field/squad'
import { moveBody } from '../mecha/moveBody'
import { ENEMY_PROJECTILE_QUERY, RANGE_TARGET_GROUPS, TARGET_GROUPS } from '../mecha/collision'
import { MISSILE_LAUNCH_FRACTION } from '../mecha/useFireControl'

/** Distanza oltre cui un nemico non spara, metri. */
const ENEMY_REACH = 260
import { enemyWeapons } from './enemyRoster'
import { HAZE } from './haze'

/* ============================================================================
 * Mech nemici
 * Corpi cinematici che camminano sulle strade del quartiere. Cercano il
 * pilota, lo attaccano quando lo vedono, tengono una distanza di tiro e
 * sparano con le loro armi vere: colpi balistici, vento e dispersione uguali
 * a quelli del pilota, più un errore di mira che cresce con la distanza.
 * Non barano: senza linea di vista non sparano.
 * ========================================================================== */

const SIGHT_RANGE = 190
const ENGAGE_MIN = 32
const ENGAGE_MAX = 75
const WALK_SPEED = 2.6
const TURN_RATE = 0.9
/** Ritmo di fuoco: raffiche di qualche secondo e pause per ricentrare. */
const BURST_ON = 2.2
const BURST_OFF = 1.6
const SIGHT_INTERVAL = 0.25
/** Sotto questa integrità si copre con i fumogeni e si ritira per un po', una volta sola. */
const RETREAT_BELOW = 0.42
const RETREAT_SECONDS = 9
/** Molla con cui lo scafo assorbe un colpo. */
const JOLT = { stiffness: 70, damping: 7 }

/** Le volate dei nemici non devono condividere il nome con quelle del pilota. */
function enemyBay(id: number): BayId {
  return (ENEMY_BAY + id) as BayId
}

const UP = new THREE.Vector3(0, 1, 0)

/** Il punto (coordinate della mappa) cade dentro un edificio, allargato di `radius`? */
function blocked(x: number, z: number, radius: number): boolean {
  for (const print of fieldLayout().footprints) {
    const dx = x - print.x
    const dz = z - print.z
    if (Math.abs(dx) > print.w + print.d + radius || Math.abs(dz) > print.w + print.d + radius) continue
    const cos = Math.cos(print.yaw)
    const sin = Math.sin(print.yaw)
    const lx = dx * cos - dz * sin
    const lz = dx * sin + dz * cos
    if (Math.abs(lx) < print.w / 2 + radius && Math.abs(lz) < print.d / 2 + radius) return true
  }
  return false
}

/** Il passo di un mech ostile fino a (`x`, `z`) gli fa calpestare un carro, un mezzo o un altro mech? Conta solo se ci si avvicina. */
function crowded(self: EnemyState, x: number, z: number, moving: Moving[]): boolean {
  const { centre, player } = field
  const enters = (px: number, pz: number, reach: number) => {
    const next = Math.hypot(centre.x + x - px, centre.z + z - pz)
    return next < reach && next < Math.hypot(self.position.x - px, self.position.z - pz)
  }
  const wide = 1.4 * (field.enemyRigs.get(self.id)?.scale ?? 1)
  return (
    moving.some(({ solid }) => enters(solid.x + centre.x, solid.z + centre.z, wide + 1)) ||
    enters(player.position.x, player.position.z, wide * 2) ||
    field.enemies.some((other) => other !== self && enters(other.position.x, other.position.z, wide * 2.2))
  )
}

/** Deviazioni provate, in ordine, quando la direzione voluta entra in un muro. */
const DETOURS = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]

export function Enemies() {
  const phase = useFieldStore((state) => state.phase)
  // L'elenco degli ostili è mutabile: si rilegge a ogni cambio di fase e di ondata.
  const roster = useFieldStore((state) => state.roster)
  // Un mech rubato esce di scena: lo si rilegge quando il pilota cambia mech.
  useRideStore((state) => state.ride?.key)
  if (phase === 'idle') return null
  return (
    <>
      {field.enemies.filter((enemy) => !enemy.captured).map((enemy) => (
        <Enemy key={`${roster}-${enemy.id}`} enemy={enemy} />
      ))}
    </>
  )
}

function Enemy({ enemy }: { enemy: EnemyState }) {
  const { world, rapier } = useRapier()
  const rig = field.enemyRigs.get(enemy.id)
  const body = useRef<RapierRigidBody>(null)
  const visual = useRef<THREE.Group>(null)
  const sag = rig?.suspension?.staticSag ?? 0
  const pose = useMemo(() => createLegPose(rig?.legs.length ?? 2, sag / (rig?.scale ?? 1)), [rig, sag])
  const weapons = useMemo<WeaponState[]>(() => enemyWeapons(enemy), [enemy])
  const signature = useMemo(() => JSON.stringify(enemy.loadout), [enemy.loadout])
  // Un'arma staccata non si vede e non si colpisce più: si rifà l'elenco solo quando ne cade una.
  const [fallen, setFallen] = useState(0)
  const armed = useMemo(() => Object.entries(enemyArms(enemy)) as Array<[MountId, WeaponPart]>, [enemy, fallen])
  const memory = useRef({ sightAt: 0, visible: false, pilot: null as number | null, last: { x: enemy.position.x, z: enemy.position.z, heading: enemy.heading }, errorAt: 0, error: new THREE.Vector3(), burstStart: 0, strafe: Math.random() < 0.5 ? -1 : 1, turnAt: 0, retreatUntil: -1, tilt: 0, tiltRate: 0, fall: 0, side: 1, speed: 0, course: new THREE.Vector3() })
  const gait = useMemo(() => createGait(rig?.legs.length ?? 2), [rig])
  const eyeOf = useRef(new THREE.Vector3())
  const scratch = useMemo(
    () => ({
      ray: new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
      to: new THREE.Vector3(),
      move: new THREE.Vector3(),
      origin: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      quaternion: new THREE.Quaternion()
    }),
    [rapier]
  )

  /** Linea di vista libera fra due punti, contro edifici e terreno. */
  const clear = (from: THREE.Vector3, to: THREE.Vector3): boolean => {
    const { ray, direction } = scratch
    direction.subVectors(to, from)
    const length = direction.length()
    direction.divideScalar(Math.max(1e-6, length))
    ray.origin.x = from.x
    ray.origin.y = from.y
    ray.origin.z = from.z
    ray.dir.x = direction.x
    ray.dir.y = direction.y
    ray.dir.z = direction.z
    const hit = world.castRay(ray, length, true, undefined, ENEMY_PROJECTILE_QUERY)
    if (!hit) return true
    const kind = (hit.collider?.parent()?.userData as { kind?: string } | undefined)?.kind
    return kind === 'player' || kind === 'mate'
  }

  /** Prossimo incrocio verso `goal`, sulla griglia delle strade. */
  const nextNode = (goal: THREE.Vector3): [number, number] => {
    const nodes = fieldLayout().nodes
    const x = enemy.position.x - field.centre.x
    const z = enemy.position.z - field.centre.z
    const gx = goal.x - field.centre.x
    const gz = goal.z - field.centre.z
    let best: [number, number] = nodes[0]
    let score = Infinity
    // Fuori dalle strade (nel cortile di un isolato) si torna prima all'incrocio più vicino.
    let closest = Infinity
    for (const [nx, nz] of nodes) {
      const near = Math.hypot(nx - x, nz - z)
      if (near < closest) {
        closest = near
        if (score === Infinity) best = [nx, nz]
      }
      // Solo incroci adiacenti sulla stessa strada: si cammina lungo gli assi.
      if (near < 4 || near > 64 || (Math.abs(nx - x) > 4 && Math.abs(nz - z) > 4)) continue
      const value = Math.hypot(nx - gx, nz - gz)
      if (value < score) {
        score = value
        best = [nx, nz]
      }
    }
    return best
  }

  /** Mette il modello dove sta il mech, con il contraccolpo dei colpi presi. */
  const stand = (delta: number): void => {
    const group = visual.current
    const memo = memory.current
    if (!group) return
    group.position.set(enemy.position.x, enemy.position.y - sag, enemy.position.z)
    // Appeso sotto l'elicottero e ancora perso nella foschia: non si disegna.
    group.visible = enemy.position.y < 1 || group.position.distanceTo(eyeOf.current) < HAZE.far
    // Vacilla quando è colpito: un colpo alla molla, da una parte a caso.
    if (enemy.jolt > 0) {
      memo.side = Math.random() < 0.5 ? -1 : 1
      memo.tiltRate += enemy.jolt * 9
      enemy.jolt = 0
    }
    const dt = Math.min(delta, 0.03)
    memo.tiltRate += (-JOLT.stiffness * memo.tilt - JOLT.damping * memo.tiltRate) * dt
    memo.tilt += memo.tiltRate * dt
    group.rotation.set(-memo.tilt, enemy.heading, memo.tilt * memo.side * 0.6, 'YXZ')
  }

  /** Chi non conduce la battaglia: il mech va dove dice chi ospita, e qui gli si muovono le gambe. */
  const follow = (delta: number): void => {
    if (!rig) return
    const { last } = memory.current
    const dt = Math.max(1e-3, delta)
    const vx = (enemy.position.x - last.x) / dt
    const vz = (enemy.position.z - last.z) / dt
    const turn = Math.atan2(Math.sin(enemy.heading - last.heading), Math.cos(enemy.heading - last.heading)) / dt
    Object.assign(last, { x: enemy.position.x, z: enemy.position.z, heading: enemy.heading })
    const walking = Math.hypot(vx, vz) > 0.1
    stepGait(gait, pose, rig.legs, { x: enemy.position.x, z: enemy.position.z, heading: enemy.heading, vx, vz, turn }, rig.hipHeight, rig.scale, walking || Math.abs(turn) > 0.05, delta)
    spawnDamageSmoke(enemy.position, enemy.heading, rig.hull, enemy.hp / enemy.maxHp, delta)
    if (walking && Math.floor(field.time * 8) !== Math.floor((field.time - delta) * 8)) spawnExhaust(enemy.position, enemy.heading, rig.hull, 0.6)
    moveBody(body.current, enemy.position, true, delta)
    body.current?.setNextKinematicRotation(scratch.quaternion.setFromAxisAngle(UP, enemy.heading))
    stand(delta)
  }

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    if (!rig) return
    const group = visual.current
    eyeOf.current.copy(camera.position)
    const off = ALL_MOUNTS.filter((mount) => enemy.lost[mount] === 'off')
    if (off.length !== fallen && group) {
      for (const mount of ALL_MOUNTS) {
        const slot = group.getObjectByName(weaponSlotName(enemyBay(enemy.id), mount))
        if (slot) slot.visible = enemy.lost[mount] !== 'off'
      }
      setFallen(off.length)
    }
    if (!enemy.alive) {
      // Abbattuto mentre era appeso: precipita, e con lui il suo corpo solido.
      if (enemy.position.y > 0) {
        memory.current.fall += GRAVITY * delta
        enemy.position.y = Math.max(0, enemy.position.y - memory.current.fall * delta)
        body.current?.setNextKinematicTranslation(enemy.position)
        stand(delta)
        return
      }
      // Fuori combattimento: si accascia su un fianco e resta lì come relitto.
      if (group) {
        group.rotation.order = 'YXZ'
        group.rotation.z += (0.5 - group.rotation.z) * delta * 1.5
        group.position.y += (-0.6 - sag - group.position.y) * delta
      }
      return
    }
    const memo = memory.current
    if (!leading()) {
      follow(delta)
      return
    }
    if (hanging(enemy)) {
      carry(enemy)
      body.current?.setNextKinematicTranslation(enemy.position)
      body.current?.setNextKinematicRotation(scratch.quaternion.setFromAxisAngle(UP, enemy.heading))
      enemy.aimPoint.set(enemy.position.x + Math.sin(enemy.heading) * 40, enemy.position.y + 2, enemy.position.z + Math.cos(enemy.heading) * 40)
      stand(delta)
      return
    }
    enemy.position.y = 0
    const fighting = battleOn()
    const eye = scratch.origin.set(enemy.position.x, rig.hull.centerY, enemy.position.z)
    // I piloti in campo: chi è sceso a terra conta da solo, e il mech che ha lasciato fermo non conta più.
    const pilots = marksFrom(eye)
    if (fighting && field.time - memo.sightAt > SIGHT_INTERVAL) {
      memo.sightAt = field.time
      const seen = choosePilot(eye, memo.pilot, pilots, ({ at }) => eye.distanceTo(at) < SIGHT_RANGE && !smokeBlocks(field.smoke, eye, at, field.time) && clear(eye, at))
      memo.visible = seen !== null
      if (seen) {
        memo.pilot = seen.seat
        enemy.spottedAt = field.time
      }
    }
    const chosen = pilots.find((pilot) => pilot.seat === memo.pilot)
    // Chi mirava a un pilota che non c'è più smette subito, e ne cerca un altro.
    if (!chosen) memo.visible = false
    const pilot = (memo.visible ? chosen : null) ?? nearestPilot(eye, pilots)
    const target = pilot ? scratch.to.copy(pilot.at) : scratch.to.copy(field.player.position).setY(field.player.position.y + (field.playerRig?.hull.centerY ?? 3))
    const distance = eye.distanceTo(target)
    const hunted = memo.visible || field.time - enemy.spottedAt < 6
    const integrity = enemy.hp / enemy.maxHp
    if (fighting && memo.visible && memo.retreatUntil < 0 && integrity < RETREAT_BELOW) {
      memo.retreatUntil = field.time + RETREAT_SECONDS
      enemy.route.length = 0
      launchSmoke(field.smoke, enemy.position, Math.atan2(target.x - eye.x, target.z - eye.z), field.time)
      sound.smoke([enemy.position.x, 4, enemy.position.z])
    }
    // Senza più armi non gli resta che allontanarsi.
    const retreating = field.time < memo.retreatUntil || disarmed(enemy)
    enemy.state = !fighting ? 'patrol' : retreating ? 'retreat' : hunted ? 'engage' : 'patrol'
    // Cambia verso ogni pochi secondi: girare sempre dalla stessa parte lo rende un bersaglio.
    if (field.time > memo.turnAt) {
      memo.turnAt = field.time + 3.5 + Math.random() * 4
      memo.strafe = -memo.strafe
    }
    spawnDamageSmoke(enemy.position, enemy.heading, rig.hull, integrity, delta)
    // Abbordato: il suo pilota è sceso a terra, o non c'è più. Il mech resta fermo e non spara.
    if (isHeld(enemy)) {
      enemy.state = 'patrol'
      memo.speed = 0
      stepGait(gait, pose, rig.legs, { x: enemy.position.x, z: enemy.position.z, heading: enemy.heading, vx: 0, vz: 0, turn: 0 }, rig.hipHeight, rig.scale, false, delta)
      return
    }

    /* ------------------------------ Movimento ------------------------------ */
    const move = scratch.move.set(0, 0, 0)
    if (fighting && pilot) {
      if (retreating) move.subVectors(eye, target).setY(0).normalize()
      else if (enemy.state === 'engage' && memo.visible) {
        move.subVectors(target, eye).setY(0).normalize()
        if (distance < ENGAGE_MIN) move.negate()
        else if (distance < ENGAGE_MAX) move.set(-move.z * memo.strafe, 0, move.x * memo.strafe).multiplyScalar(0.6)
      } else {
        // Verso il pilota lungo le strade, un incrocio alla volta.
        if (enemy.route.length === 0) enemy.route.push(nextNode(target))
        const [nx, nz] = enemy.route[0]
        move.set(field.centre.x + nx - enemy.position.x, 0, field.centre.z + nz - enemy.position.z)
        if (move.length() < 3) enemy.route.shift()
        move.normalize()
      }
    }
    // I nemici sono cinematici: i muri li fermano solo se li guardano. Prima di ogni passo si
    // controlla il punto d'arrivo contro gli edifici e, se serve, si gira attorno all'ostacolo.
    if (move.lengthSq() > 1e-4) {
      const radius = rig.hull.width * 0.6 + 0.8
      const probe = 3
      const baseX = enemy.position.x - field.centre.x
      const baseZ = enemy.position.z - field.centre.z
      let found = false
      const moving = movingSolids()
      for (const angle of DETOURS) {
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const mx = move.x * cos + move.z * sin
        const mz = -move.x * sin + move.z * cos
        if (!blocked(baseX + mx * probe, baseZ + mz * probe, radius) && !crowded(enemy, baseX + mx * probe * 0.5, baseZ + mz * probe * 0.5, moving)) {
          move.set(mx, 0, mz)
          found = true
          break
        }
      }
      if (!found) move.set(0, 0, 0)
      // Chi aggira un ostacolo riparte dalla rete stradale: niente scorciatoie nei cortili.
      if (!found || (enemy.state === 'engage' && blocked(baseX + move.x * probe * 2, baseZ + move.z * probe * 2, radius))) enemy.route.length = 0
    }
    const walking = move.lengthSq() > 1e-4
    const headingBefore = enemy.heading
    const beforeX = enemy.position.x
    const beforeZ = enemy.position.z
    // Chi combatte tiene il busto verso il pilota e si sposta di lato o all'indietro; chi cerca guarda dove va.
    const facing = enemy.state !== 'patrol' && memo.visible
    if (walking || facing) {
      const want = facing ? Math.atan2(target.x - eye.x, target.z - eye.z) : Math.atan2(move.x, move.z)
      const turn = Math.atan2(Math.sin(want - enemy.heading), Math.cos(want - enemy.heading))
      enemy.heading += THREE.MathUtils.clamp(turn, -TURN_RATE * delta, TURN_RATE * delta)
      // Di fianco e all'indietro si va più piano che in avanti.
      const along = move.x * Math.sin(enemy.heading) + move.z * Math.cos(enemy.heading)
      const want01 = facing ? 0.55 + 0.45 * Math.max(0, along) : Math.max(0, Math.cos(turn))
      // Un mech non parte e non si ferma di colpo.
      memo.speed += (WALK_SPEED * (0.35 + 0.65 * enemy.zones.legs) * want01 * move.length() - memo.speed) * Math.min(1, delta * 2.2)
      memo.course.lerp(move, Math.min(1, delta * 2.5))
      enemy.position.addScaledVector(memo.course, memo.speed * delta)
      const limit = MAP_HALF - 22
      enemy.position.x = THREE.MathUtils.clamp(enemy.position.x, field.centre.x - limit, field.centre.x + limit)
      enemy.position.z = THREE.MathUtils.clamp(enemy.position.z, field.centre.z - limit, field.centre.z + limit)
    } else memo.speed = 0
    const dtGait = Math.max(1e-3, delta)
    const motion = { x: enemy.position.x, z: enemy.position.z, heading: enemy.heading, vx: (enemy.position.x - beforeX) / dtGait, vz: (enemy.position.z - beforeZ) / dtGait, turn: (enemy.heading - headingBefore) / dtGait }
    stepGait(gait, pose, rig.legs, motion, rig.hipHeight, rig.scale, Math.hypot(motion.vx, motion.vz) > 0.1 || Math.abs(motion.turn) > 0.05, delta)
    if (walking && Math.floor(field.time * 8) !== Math.floor((field.time - delta) * 8)) spawnExhaust(enemy.position, enemy.heading, rig.hull, 0.6)
    body.current?.setNextKinematicTranslation({ x: enemy.position.x, y: 0, z: enemy.position.z })
    body.current?.setNextKinematicRotation(scratch.quaternion.setFromAxisAngle(UP, enemy.heading))
    stand(delta)

    /* -------------------------------- Fuoco -------------------------------- */
    if (field.time - memo.errorAt > 0.6) {
      memo.errorAt = field.time
      // Errore di mira: circa 2 m a 50 m, 4 m a 120 m. Un mech fermo all'aperto regge circa un minuto.
      // Il disturbo elettronico del pilota allarga l'errore.
      const sigma = (0.9 + distance * 0.026) * (1 + (pilot?.ecm ?? 0) * 0.9) * foeSpec(useFieldStore.getState().mode, useFieldStore.getState().difficulty).aim
      memo.error.set((Math.random() - 0.5) * 2 * sigma, (Math.random() - 0.5) * sigma, (Math.random() - 0.5) * 2 * sigma)
    }
    enemy.aimPoint.copy(target).add(memo.error)
    if (!fighting || !memo.visible || distance > SIGHT_RANGE) {
      memo.burstStart = field.time
      return
    }
    const cycle = (field.time - memo.burstStart) % (BURST_ON + BURST_OFF)
    if (cycle > BURST_ON) return
    // Spara chi ha già il busto verso il bersaglio: le armi guardano dove guarda lui.
    if (Math.abs(Math.atan2(Math.sin(Math.atan2(target.x - eye.x, target.z - eye.z) - enemy.heading), Math.cos(Math.atan2(target.x - eye.x, target.z - eye.z) - enemy.heading))) > 0.5) return
    let lineChecked = false
    for (const state of weapons) {
      const weapon = state.weapon
      if (enemy.lost[state.mount] || weapon.weaponClass === 'melee' || weapon.weaponClass === 'shield' || state.ammo <= 0 || field.time < state.nextShot) continue
      // I nemici aprono il fuoco solo a distanza di combattimento, anche con armi a lunga gittata.
      if (Math.min(weapon.range, ENEMY_REACH) < distance * 0.8) continue
      if (weapon.minRange && distance < weapon.minRange) continue
      // Caricatori e ricariche valgono anche per loro.
      if (!chambered(state, field.time)) continue
      const mount = rig.mounts[state.mount]
      const origin = new THREE.Vector3(...mount.position).applyAxisAngle(UP, enemy.heading).add(enemy.position)
      // Dalla bocca dell'arma, non dagli occhi: un muretto davanti al braccio blocca il tiro.
      // L'artiglieria e i missili a ricerca passano sopra i ripari.
      if (!lineChecked && !weapon.arc && !weapon.homing) {
        lineChecked = true
        if (!clear(origin, target)) return
      }
      const count = spendRounds(state, weapon.salvo ?? 1, field.time)
      state.nextShot = field.time + count / Math.max(0.1, currentRate(state, field.time))
      const aim = new THREE.Vector3().subVectors(enemy.aimPoint, origin)
      const flat = Math.hypot(aim.x, aim.z)
      const missile = weapon.weaponClass === 'missile' && !weapon.arc
      let speed = weapon.projectileSpeed * (missile ? MISSILE_LAUNCH_FRACTION : 1)
      if (weapon.arc) {
        aim.set(aim.x / flat, Math.tan(LOB_ANGLE), aim.z / flat).normalize()
        speed = lobSpeed(flat, enemy.aimPoint.y - origin.y, GRAVITY * gravityScale(weapon))
      } else {
        // Alzo per la caduta: i nemici conoscono le loro armi, ma non il vento.
        const elevation = solveLaunchElevation(flat, aim.y, weapon.projectileSpeed, GRAVITY * gravityScale(weapon))
        aim.set(aim.x / flat, Math.tan(elevation), aim.z / flat).normalize()
      }
      const muzzle = origin.clone().addScaledVector(aim, weapon.barrelLength * rig.scale + 0.6)
      shotBus.emit(muzzleName(enemyBay(enemy.id), state.mount))
      const sigma = dispersion(weapon) * 1.5
      for (let k = 0; k < count * (weapon.pellets ?? 1); k += 1) {
        const direction = aim.clone()
        direction.x += (Math.random() - 0.5) * 2 * sigma
        direction.y += (Math.random() - 0.5) * 2 * sigma
        direction.z += (Math.random() - 0.5) * 2 * sigma
        direction.normalize()
        fireBus.emit({
          bayId: 1,
          origin: muzzle.toArray() as [number, number, number],
          velocity: direction.multiplyScalar(speed).toArray() as [number, number, number],
          target: missile ? (enemy.aimPoint.toArray() as [number, number, number]) : undefined,
          gravityScale: gravityScale(weapon),
          damage: weapon.damage * foeSpec(useFieldStore.getState().mode, useFieldStore.getState().difficulty).damage,
          momentum: shotMomentum(weapon),
          color: weapon.tracerColor,
          size: missile || weapon.arc ? 1.8 : weapon.pellets ? 0.35 : 0.55,
          kind: weapon.arc ? 'ballistic' : weapon.weaponClass,
          owner: 'enemy',
          blast: weapon.blastRadius,
          homingSeat: weapon.homing ? pilot?.seat : undefined,
          falloff: weapon.falloff,
          longRange: weapon.longRange,
          shieldBonus: weapon.shieldBonus,
          life: weapon.arc ? 14 : weapon.flame ? weapon.range / Math.max(1, weapon.projectileSpeed) : undefined,
          flame: weapon.flame,
          cluster: weapon.cluster
        })
      }
    }
  })

  if (!rig) return null
  const { hull } = rig
  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={enemy.position.toArray()} userData={{ kind: 'enemy', id: enemy.id }}>
        <CuboidCollider args={[hull.width / 2, hull.height / 2, (hull.depth + hull.prowLength) / 2]} position={[0, hull.centerY, hull.prowLength / 2]} collisionGroups={TARGET_GROUPS} />
        <CuboidCollider args={[hull.width * 0.45, hull.bottomY / 2, hull.depth * 0.4]} position={[0, hull.bottomY / 2, 0]} collisionGroups={TARGET_GROUPS} />
        {/* Le armi sporgono dallo scafo: si possono prendere di mira. Le vedono solo i colpi. */}
        {armed.map(([mount, weapon]) => {
          if (!rig.mounts[mount].available) return null
          const { center, half } = weaponBox(mount, weapon, rig)
          return <CuboidCollider key={mount} args={half} position={center} collisionGroups={RANGE_TARGET_GROUPS} />
        })}
      </RigidBody>
      <group ref={visual} position={[enemy.position.x, enemy.position.y - sag, enemy.position.z]} rotation={[0, enemy.heading, 0]}>
        <SegmentBatching signature={signature} fused={rig.height * 1.3}>
          <MechaModel loadout={enemy.loadout} bayId={enemyBay(enemy.id)} rig={rig} pose={pose} aimAt={enemy.aimPoint} />
        </SegmentBatching>
      </group>
    </>
  )
}

