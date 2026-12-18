import type { Ray, RigidBody, World } from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { createGait, stepGait, type Gait } from './gait'
import type { LegPose } from './legKinematics'
import type { MechRig } from './rig'
import { SUSPENSION_DROOP, computeLevelling, padForce, type LevellingSpec } from './suspension'

/* ============================================================================
 * Risolutore delle sospensioni
 * Un passo di simulazione delle gambe: raggi verso il terreno, reazione dei
 * pad, attrito, andatura. Non dipende da React: lo esegue il motore dell'app a
 * ogni passo fisico e lo si può far girare identico in un collaudo da riga di
 * comando.
 * ========================================================================== */

/** I raggi partono sopra il piano dei piedi per non nascere dentro il terreno. */
const RAY_TOP = 1
/** Oltre i 35° di inclinazione nessun telaio si riprende: gli attuatori vanno in protezione. */
const FALL_COSINE = Math.cos((35 * Math.PI) / 180)
const FRICTION_COEFFICIENT = 1.1
/** Quota della velocità di strisciamento annullata a ogni passo (attrito regolarizzato). */
const FRICTION_GAIN = 0.5
/**
 * Accelerazione massima del comando di marcia, m/s² e rad/s². Un mech pesante non
 * scatta: la spinta dei piedi sta sotto un baricentro alto e, se arriva tutta in
 * un passo, ribalta lo scafo all'indietro (e in avanti in frenata).
 */
const DRIVE_ACCEL = { biped: 2.4, reverse: 2.9, quad: 2, tracks: 2.2 } as const
const TURN_ACCEL = 1.4
/** La frenata può essere più decisa dell'accelerazione. */
const BRAKE_FACTOR = 1.2
/**
 * Accelerazione laterale ammessa in curva, m/s²: oltre, la spinta dei piedi sotto il
 * baricentro rovescia lo scafo sul fianco. In curva la virata scende a a/v.
 */
const LATERAL_ACCEL = { biped: 2.2, reverse: 1.8, quad: 2.4, tracks: 3 } as const
/** Quota dell'errore di imbardata corretta a ogni passo dalla coppia di virata. */
const YAW_GAIN = 0.15
/**
 * Quota del limite di ribaltamento (g · semiappoggio / altezza del baricentro) che il
 * controllo di marcia si concede: oltre, frenare o curvare solleva i piedi dietro o di lato.
 */
const TIP_SAFETY = 0.36
/** In partenza il mech si sbilancia all'indietro, dove i piedi hanno più margine: si può spingere di più. */
const LAUNCH_FACTOR = 1.6
/** Quota della velocità massima concessa a un mech con il reattore in deficit. */
const UNDERPOWERED_SPEED = 0.55
/** Accelerazione angolare massima della virata, rad/s². */
const YAW_ACCEL_LIMIT = 1.6

/** Con il reattore in deficit la potenza agli attuatori cala a tratti. */
const BROWNOUT_SLOT = 0.3
/** Profondità del calo, in multipli della quota di potenza mancante. */
const BROWNOUT_DEPTH = 1.5
/**
 * Guida diretta (in missione): la velocità comandata si raggiunge in pochi passi e si
 * perde appena si rilascia il comando. Quota dello scarto recuperata a ogni passo.
 */
const DIRECT_GRIP = 0.5
/** Velocità verticale del salto per un mech standard, m/s: circa un terzo della sua altezza. */
const JUMP_SPEED = 5.6
/** Secondi fra un salto e il successivo. */
const JUMP_COOLDOWN = 1.6
/** All'atterraggio gli attuatori assorbono la caduta fino a questa velocità, m/s. */
const LANDING_SPEED = 1.2
/**
 * Giroscopi della guida diretta: lo scafo torna dritto da solo, a questa velocità per
 * radiante d'inclinazione, inseguita di questa quota a ogni passo. Un urto, un rinculo
 * o un muro lo fanno ondeggiare, non cadere.
 */
const UPRIGHT_RATE = 4.5
const UPRIGHT_GRIP = 0.18
/**
 * Un telaio caduto si rialza da solo: resta a terra questi secondi, poi gli attuatori
 * lo raddrizzano a questa velocità (rad/s) sollevandolo, finché non è entro pochi gradi.
 */
const RECOVER_DELAY = 2.5
const RISE_SPEED = 0.9
const RISE_LIFT = 0.7
const RISEN_COSINE = Math.cos((7 * Math.PI) / 180)
/** Velocità persa per ogni unità di sovraccarico oltre la targa delle gambe, e il minimo che resta. */
const OVERLOAD_SPEED_LOSS = 0.9
const OVERLOAD_SPEED_FLOOR = 0.35

/**
 * Comando di marcia: velocità e rotazione che i piedi cercano di imprimere al
 * telaio spingendo sul terreno. Zero = fermo, come in hangar.
 */
export interface DriveCommand {
  /** Velocità avanti (+) o indietro (−) lungo l'asse dello scafo, m/s. */
  speed: number
  /** Rotazione attorno alla verticale, rad/s (positiva verso sinistra). */
  turn: number
  /** Velocità di lato, m/s (positiva verso la sinistra del pilota). Solo in guida diretta. */
  strafe: number
}

export interface SuspensionSolver {
  levelling: LevellingSpec
  drive: DriveCommand
  /** Comando effettivo, che insegue `drive` con l'accelerazione ammessa. */
  command: DriveCommand
  /** Margine degli attuatori nell'ultimo passo: 1 a riposo, 0 con il pad più carico in saturazione. */
  headroom: number
  /** Accelerazione longitudinale e laterale oltre cui lo scafo si ribalterebbe, m/s². */
  tipLimit: { longitudinal: number; lateral: number }
  /** Il pilota chiede di muoversi ma gli attuatori non hanno margine: il mech resta fermo. */
  stalled: boolean
  /** Direzione avanti dello scafo nel mondo, aggiornata a ogni passo. */
  forward: THREE.Vector3
  target: THREE.Vector3
  time: number
  gait: Gait
  /** Il mecha è a terra: gambe e braccia non spingono più. */
  fallen: boolean
  /** Secondi passati a terra, e se si sta rialzando. */
  downFor: number
  rising: boolean
  /** Si è appena rimesso in piedi; chi lo legge lo azzera. */
  rose: boolean
  /** Guida diretta: velocità e virata comandate si impongono allo scafo, senza rampe. */
  direct: boolean
  /** Richiesta di salto: la si consuma al passo dopo, se i piedi toccano terra. */
  jump: boolean
  /** Nessun piede tocca terra. */
  airborne: boolean
  /** Prossimo istante in cui si può saltare. */
  jumpReady: number
  /** Velocità di discesa all'ultimo atterraggio, m/s; chi la legge la azzera. */
  landed: number
  /** Trim d'assetto di ogni pad, metri. */
  trim: Float32Array
  compression: Float32Array
  normal: Float32Array
  contacts: THREE.Vector3[]
  velocities: THREE.Vector3[]
  ray: Ray
  rotation: THREE.Quaternion
  inverse: THREE.Quaternion
  up: THREE.Vector3
  down: THREE.Vector3
  localUp: THREE.Vector3
  origin: THREE.Vector3
  com: THREE.Vector3
  linear: THREE.Vector3
  angular: THREE.Vector3
  arm: THREE.Vector3
  offset: THREE.Vector3
  lever: THREE.Vector3
}

/** Limiti di ribaltamento del mech, dall'impronta dei pad e dall'altezza del baricentro. */
function tipLimit(rig: MechRig, comHeight: number): { longitudinal: number; lateral: number } {
  if (rig.pads.length === 0) return { longitudinal: 1, lateral: 1 }
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const pad of rig.pads) {
    minX = Math.min(minX, pad.x)
    maxX = Math.max(maxX, pad.x)
    minZ = Math.min(minZ, pad.z)
    maxZ = Math.max(maxZ, pad.z)
  }
  const height = Math.max(0.8, comHeight)
  const limit = (half: number) => Math.max(0.6, (9.81 * half * TIP_SAFETY) / height)
  return { longitudinal: limit((maxZ - minZ) / 2), lateral: limit((maxX - minX) / 2) }
}

/**
 * @param ray un `Ray` di Rapier riutilizzato a ogni interrogazione
 * @param comHeight altezza del baricentro da terra, metri
 */
export function createSuspensionSolver(rig: MechRig, ray: Ray, comHeight: number): SuspensionSolver {
  const padCount = rig.pads.length
  return {
    levelling: rig.suspension
      ? computeLevelling(rig.suspension, rig.pads, rig.totalMass, comHeight)
      : { gain: 0, damping: 0, trimRate: 0, trimLimit: 0 },
    drive: { speed: 0, turn: 0, strafe: 0 },
    command: { speed: 0, turn: 0, strafe: 0 },
    headroom: 1,
    tipLimit: tipLimit(rig, comHeight),
    stalled: false,
    forward: new THREE.Vector3(),
    target: new THREE.Vector3(),
    time: 0,
    gait: createGait(rig.legs.length),
    fallen: false,
    downFor: 0,
    rising: false,
    rose: false,
    direct: false,
    jump: false,
    airborne: false,
    jumpReady: 0,
    landed: 0,
    trim: new Float32Array(padCount),
    compression: new Float32Array(padCount),
    normal: new Float32Array(padCount),
    contacts: Array.from({ length: padCount }, () => new THREE.Vector3()),
    velocities: Array.from({ length: padCount }, () => new THREE.Vector3()),
    ray,
    rotation: new THREE.Quaternion(),
    inverse: new THREE.Quaternion(),
    up: new THREE.Vector3(),
    down: new THREE.Vector3(),
    localUp: new THREE.Vector3(),
    origin: new THREE.Vector3(),
    com: new THREE.Vector3(),
    linear: new THREE.Vector3(),
    angular: new THREE.Vector3(),
    arm: new THREE.Vector3(),
    offset: new THREE.Vector3(),
    lever: new THREE.Vector3()
  }
}

function brownout(authority: number, time: number): number {
  if (authority >= 1) return 1
  const noise = Math.abs(Math.sin(Math.floor(time / BROWNOUT_SLOT) * 127.1) * 43758.5453) % 1
  return noise > 0.6 ? Math.max(0.2, 1 - BROWNOUT_DEPTH * (1 - authority)) : 1
}

/**
 * Massa che una forza lungo `direction` "vede" nel punto di contatto: tiene
 * conto dell'inerzia vera del corpo, quindi l'attrito frena lo strisciamento
 * della stessa frazione sia quando il telaio trasla sia quando dondola.
 */
function effectiveMassAt(body: RigidBody, s: SuspensionSolver, direction: THREE.Vector3): number {
  const inv = body.effectiveWorldInvInertiaSqrt()
  s.lever.crossVectors(s.arm, direction)
  const { x, y, z } = s.lever
  const wx = inv.m11 * x + inv.m12 * y + inv.m13 * z
  const wy = inv.m12 * x + inv.m22 * y + inv.m23 * z
  const wz = inv.m13 * x + inv.m23 * y + inv.m33 * z
  return 1 / (1 / body.mass() + wx * wx + wy * wy + wz * wz)
}

/**
 * Sospensioni reali: un raggio per pad misura la distanza dal terreno, la
 * molla-smorzatore calcola la reazione e la applica al telaio nel punto di
 * contatto, insieme all'attrito. Un controllo d'assetto allunga le gambe dal
 * lato che scende, come in ogni macchina su gambe; agisce solo sul comando dei
 * pad, quindi resta entro i limiti degli attuatori.
 *
 * Tutto il resto è conseguenza: lo scafo si abbassa in proporzione alla massa,
 * oscilla col rinculo, si ribalta se il baricentro esce dall'appoggio (la molla
 * può solo spingere) e cede se gli attuatori saturano. Nessun impulso "di
 * copione" decide se il mecha cade.
 *
 * Scrive in `pose` la posa delle gambe per il modello 3D.
 * @returns true nel passo in cui il mecha finisce a terra.
 */
export function stepSuspension(
  world: World,
  hull: RigidBody,
  rig: MechRig,
  pose: LegPose,
  s: SuspensionSolver,
  engineOn: boolean,
  queryGroups: number
): boolean {
  const spec = rig.suspension
  if (!spec) return false
  const dt = world.timestep
  s.time += dt

  // Forze e coppie di Rapier persistono finché non vengono azzerate (sono due
  // accumulatori distinti): si riparte da zero a ogni passo.
  hull.resetForces(true)
  hull.resetTorques(true)

  const rotation = hull.rotation()
  s.rotation.set(rotation.x, rotation.y, rotation.z, rotation.w)
  s.up.set(0, 1, 0).applyQuaternion(s.rotation)
  s.down.copy(s.up).negate()
  s.localUp.set(0, 1, 0).applyQuaternion(s.inverse.copy(s.rotation).invert())
  pose.up[0] = s.localUp.x
  pose.up[1] = s.localUp.y
  pose.up[2] = s.localUp.z

  // In guida diretta i giroscopi tengono lo scafo dritto (vedi sotto): non cade.
  const justFell = !s.fallen && !s.direct && s.up.y < FALL_COSINE
  if (justFell) s.fallen = true

  const translation = hull.translation()
  s.origin.set(translation.x, translation.y, translation.z)
  const com = hull.worldCom()
  s.com.set(com.x, com.y, com.z)
  const linear = hull.linvel()
  s.linear.set(linear.x, linear.y, linear.z)
  const angular = hull.angvel()
  s.angular.set(angular.x, angular.y, angular.z)

  // I cali di potenza tolgono spinta ai passi, non sostegno: un mech sottoalimentato arranca ma non crolla.
  // A terra gli attuatori sono in protezione; quando si rialza tornano a spingere.
  const authority = s.fallen && !s.rising ? 0 : spec.authority
  const thrust = s.fallen ? 0 : brownout(spec.authority, s.time)
  const { gain, damping, trimRate, trimLimit } = s.levelling

  /* ---- Passo: la gamba in volo non regge peso, il carico passa alle altre ---- */
  // Con gli attuatori vicini al limite il controllo di marcia ammorbidisce tutto: la spinta
  // che manca per raddrizzare lo scafo non la può dare nessuno.
  // Senza margine il controllo non muove il mech: meglio fermo che a terra.
  // In guida diretta gli attuatori lavorano oltre la targa (vedi `computeSuspension`): niente stallo.
  const margin = s.direct ? 1 : Math.max(0, Math.min(1, (s.headroom - 0.08) / 0.2))
  s.stalled = margin < 0.05 && (Math.abs(s.drive.speed) > 0.05 || Math.abs(s.drive.turn) > 0.02)
  const legType = rig.legType ?? 'biped'
  const launch = s.drive.speed > 0 ? LAUNCH_FACTOR : 1
  const accel = Math.min(DRIVE_ACCEL[legType], s.tipLimit.longitudinal * launch) * margin * dt
  // Frenare costa meno che partire: il piede si pianta, non deve spingere il mech.
  const brake = Math.min(DRIVE_ACCEL[legType] * BRAKE_FACTOR, s.tipLimit.longitudinal) * Math.max(0.3, margin) * dt
  const turnAccel = TURN_ACCEL * margin * dt
  // Con le gambe sottoalimentate i cali di potenza arrivano a ogni passo: si marcia piano.
  // Sovraccarico: le gambe reggono, ma il passo si accorcia con il peso in più.
  const burden = Math.max(OVERLOAD_SPEED_FLOOR, 1 - Math.max(0, spec.load - 1) * OVERLOAD_SPEED_LOSS)
  const wantSpeed = s.fallen ? 0 : s.drive.speed * burden * (spec.authority < 0.999 ? UNDERPOWERED_SPEED : 1)
  const lateral = Math.min(LATERAL_ACCEL[legType], s.tipLimit.lateral) * margin
  // La curva si misura sulla velocità vera dello scafo: in frenata resta più alta del comando.
  const groundSpeed = Math.max(Math.abs(s.command.speed), Math.hypot(s.linear.x, s.linear.z))
  const turnCap = lateral / Math.max(0.5, groundSpeed)
  const wantTurn = s.fallen ? 0 : s.direct ? s.drive.turn : Math.max(-turnCap, Math.min(turnCap, s.drive.turn))
  if (s.direct) {
    // Niente rampe: la velocità è quella comandata, o zero.
    s.command.speed = wantSpeed
    s.command.turn = wantTurn
    // Di lato il passo è più corto: stessi limiti di carico e di potenza della marcia.
    s.command.strafe = s.fallen ? 0 : s.drive.strafe * burden * (spec.authority < 0.999 ? UNDERPOWERED_SPEED : 1)
  } else {
    s.command.strafe = 0
    const slowing = Math.abs(wantSpeed) < Math.abs(s.command.speed) || Math.sign(wantSpeed) !== Math.sign(s.command.speed)
    const step = slowing ? brake : accel
    s.command.speed += Math.max(-step, Math.min(step, wantSpeed - s.command.speed))
    s.command.turn += Math.max(-turnAccel, Math.min(turnAccel, wantTurn - s.command.turn))
  }
  const driving = !s.fallen && (Math.abs(s.command.speed) > 0.05 || Math.abs(s.command.turn) > 0.02 || Math.abs(s.command.strafe) > 0.05)
  const walking = (engineOn || driving) && !s.fallen && rig.legType !== 'tracks'
  s.forward.set(0, 0, 1).applyQuaternion(s.rotation)
  s.forward.y = 0
  s.forward.normalize()
  // I piedi seguono il moto vero dello scafo, non il comando: anche un urto o uno strattone li fa muovere.
  const motion = { x: s.origin.x, z: s.origin.z, heading: Math.atan2(s.forward.x, s.forward.z), vx: s.linear.x, vz: s.linear.z, turn: s.angular.y }
  stepGait(s.gait, pose, rig.legs, motion, rig.hipHeight, rig.scale, walking, dt)

  /* ------------------------- Reazione normale dei pad ------------------------ */
  let grounded = 0
  for (let i = 0; i < rig.pads.length; i += 1) {
    const pad = rig.pads[i]
    const contact = s.contacts[i]
    contact.set(pad.x, RAY_TOP, pad.z).applyQuaternion(s.rotation).add(s.origin)
    s.ray.origin.x = contact.x
    s.ray.origin.y = contact.y
    s.ray.origin.z = contact.z
    s.ray.dir.x = s.down.x
    s.ray.dir.y = s.down.y
    s.ray.dir.z = s.down.z

    const hit = world.castRay(s.ray, RAY_TOP + SUSPENSION_DROOP, true, undefined, queryGroups)
    const compression = hit ? RAY_TOP - hit.timeOfImpact : -SUSPENSION_DROOP
    s.compression[i] = compression
    s.normal[i] = 0

    // Assetto: di quanto l'attacco del pad è sceso rispetto al centro del telaio.
    s.offset.set(pad.x, 0, pad.z).applyQuaternion(s.rotation)
    const drop = -s.offset.y
    s.trim[i] = s.fallen ? 0 : Math.min(trimLimit, Math.max(-trimLimit, s.trim[i] + trimRate * drop * dt))
    // Marcia sul posto (collaudo in hangar): il piede in volo non regge, e si vede il carico
    // passare all'altra gamba. In marcia comandata il controllo d'equilibrio del mech appoggia
    // il piede prima che lo scafo si sbilanci: per la fisica i pad restano a terra e l'alzata
    // vive solo nella posa del modello. Senza, un bipede su un piede solo si ribalta alla
    // prima spinta laterale.
    if (!hit || compression <= 0 || (walking && !driving && s.gait.lift[pad.leg] > 0)) continue

    contact.addScaledVector(s.down, hit.timeOfImpact)
    s.arm.subVectors(contact, s.com)
    const velocity = s.velocities[i].crossVectors(s.angular, s.arm).add(s.linear)
    const tiltRate = -(s.angular.z * s.offset.x - s.angular.x * s.offset.z)
    const compressionRate = -velocity.y / Math.max(0.3, s.up.y) + damping * tiltRate
    const command = compression + authority * (gain * drop + s.trim[i])
    s.normal[i] = padForce(spec, command, compressionRate, authority)
    if (s.normal[i] > 0) grounded += 1
  }

  /* --------------------------- Salto e atterraggio --------------------------- */
  const wasAirborne = s.airborne
  s.airborne = grounded === 0 && !s.fallen
  if (wasAirborne && !s.airborne && s.linear.y < -LANDING_SPEED) {
    // Gli attuatori incassano la caduta: il resto della velocità diventa un colpo sui piedi.
    s.landed = -s.linear.y
    s.linear.y = -LANDING_SPEED
    hull.setLinvel({ x: s.linear.x, y: s.linear.y, z: s.linear.z }, true)
  }
  if (s.jump) {
    s.jump = false
    if (grounded > 0 && !s.fallen && s.time >= s.jumpReady) {
      s.jumpReady = s.time + JUMP_COOLDOWN
      s.linear.y = Math.max(0, s.linear.y) + JUMP_SPEED * Math.sqrt(rig.scale)
      hull.setLinvel({ x: s.linear.x, y: s.linear.y, z: s.linear.z }, true)
      s.airborne = true
      for (let i = 0; i < rig.pads.length; i += 1) s.normal[i] = 0
      grounded = 0
    }
  }
  if (s.direct && !s.fallen) {
    // L'asse che riporta la verticale dello scafo su quella del mondo è up × Y = (−up.z, 0, up.x).
    s.angular.x += (-s.up.z * UPRIGHT_RATE - s.angular.x) * UPRIGHT_GRIP
    s.angular.z += (s.up.x * UPRIGHT_RATE - s.angular.z) * UPRIGHT_GRIP
    hull.setAngvel({ x: s.angular.x, y: s.angular.y, z: s.angular.z }, true)
  }

  /* ------------------------------ Rialzarsi da solo ------------------------------ */
  if (s.fallen) {
    s.downFor += dt
    if (!s.rising && s.downFor > RECOVER_DELAY) s.rising = true
    if (s.rising) {
      // Ruota attorno all'asse che riporta la verticale dello scafo su quella del mondo, a velocità costante.
      const lean = Math.hypot(s.up.x, s.up.z) || 1
      const speed = Math.min(RISE_SPEED, Math.acos(Math.max(-1, Math.min(1, s.up.y))) * 3)
      s.angular.x += ((-s.up.z / lean) * speed - s.angular.x) * 0.25
      s.angular.z += ((s.up.x / lean) * speed - s.angular.z) * 0.25
      s.angular.y *= 0.9
      hull.setAngvel({ x: s.angular.x, y: s.angular.y, z: s.angular.z }, true)
      // Finché è coricato si solleva piano, così non striscia sul terreno mentre gira.
      s.linear.x *= 0.9
      s.linear.z *= 0.9
      if (s.up.y < 0.94) s.linear.y = Math.max(s.linear.y, RISE_LIFT)
      hull.setLinvel({ x: s.linear.x, y: s.linear.y, z: s.linear.z }, true)
      if (s.up.y > RISEN_COSINE) {
        s.fallen = false
        s.rising = false
        s.downFor = 0
        s.rose = true
      }
    }
  }

  /* ------------------ Guida diretta: velocità imposta allo scafo ------------------ */
  const imposed = s.direct && grounded > 0 && !s.fallen
  if (imposed) {
    // La sinistra del pilota è Y × avanti = (avanti.z, 0, −avanti.x).
    s.linear.x += (s.forward.x * s.command.speed + s.forward.z * s.command.strafe - s.linear.x) * DIRECT_GRIP
    s.linear.z += (s.forward.z * s.command.speed - s.forward.x * s.command.strafe - s.linear.z) * DIRECT_GRIP
    s.angular.y += (s.command.turn - s.angular.y) * DIRECT_GRIP
    hull.setLinvel({ x: s.linear.x, y: s.linear.y, z: s.linear.z }, true)
    hull.setAngvel({ x: s.angular.x, y: s.angular.y, z: s.angular.z }, true)
  }

  let peak = 0
  for (let i = 0; i < rig.pads.length; i += 1) peak = Math.max(peak, s.normal[i])
  const ceiling = spec.peakForce * Math.max(0.05, authority)
  s.headroom += (Math.max(0, 1 - peak / ceiling) - s.headroom) * Math.min(1, dt * 6)

  /* ---------------------------- Forze sul telaio ----------------------------- */
  for (let i = 0; i < rig.pads.length; i += 1) {
    const normal = s.normal[i]
    if (normal <= 0) continue
    const contact = s.contacts[i]
    const velocity = s.velocities[i]
    hull.addForceAtPoint({ x: 0, y: normal, z: 0 }, contact, true)
    // Con la velocità imposta l'attrito dei piedi non ha niente da correggere.
    if (imposed) continue

    // Attrito di Coulomb regolarizzato: frena lo strisciamento senza superare μ·N.
    // In marcia i piedi spingono: lo strisciamento si misura rispetto alla
    // velocità che il comando vuole per quel punto (avanzamento più rotazione).
    s.arm.subVectors(contact, s.com)
    if (driving && authority > 0) {
      const k = authority * thrust
      s.target.copy(s.forward).multiplyScalar(s.command.speed * k)
      // La virata non passa dai piedi: un bipede su un piede solo, spinto di lato per girare,
      // si ribalta. La gira una coppia pura sullo scafo (sotto), e l'attrito lascia libera la
      // rotazione che c'è già: ω attorno a +Y dà v = ω × r = (ω·rz, 0, −ω·rx).
      s.target.x += s.angular.y * s.arm.z
      s.target.z -= s.angular.y * s.arm.x
      velocity.x -= s.target.x
      velocity.z -= s.target.z
    }
    const slip = Math.hypot(velocity.x, velocity.z)
    if (slip < 1e-4) continue
    velocity.set(-velocity.x / slip, 0, -velocity.z / slip)
    const stopping = (FRICTION_GAIN * effectiveMassAt(hull, s, velocity) * slip) / (dt * grounded)
    hull.addForceAtPoint(velocity.multiplyScalar(Math.min(FRICTION_COEFFICIENT * normal, stopping)), contact, true)
  }

  /* ------------------------------- Virata ---------------------------------- */
  // Coppia attorno alla verticale che porta la velocità d'imbardata al comando. In marcia
  // tiene anche la rotta dritta; da fermo resta l'attrito dei piedi a fermare la rotazione.
  if (driving && authority > 0 && grounded > 0 && !imposed) {
    const inv = hull.effectiveWorldInvInertiaSqrt()
    const inertia = 1 / Math.max(1e-9, inv.m12 * inv.m12 + inv.m22 * inv.m22 + inv.m23 * inv.m23)
    const accelYaw = Math.max(-YAW_ACCEL_LIMIT, Math.min(YAW_ACCEL_LIMIT, (YAW_GAIN * (s.command.turn * authority - s.angular.y)) / dt))
    hull.addTorque({ x: 0, y: accelYaw * inertia, z: 0 }, true)
  }

  /* ------------------------------ Posa visiva ------------------------------- */
  for (const leg of rig.legs) {
    let sum = 0
    for (const index of leg.pads) sum += s.compression[index]
    const mean = sum / Math.max(1, leg.pads.length)
    // La posa è alla scala di progetto, quella in cui è disegnato il modello.
    pose.compression[leg.index] = Math.min(spec.travel + 0.04, Math.max(-SUSPENSION_DROOP, mean)) / rig.scale
  }

  return justFell
}
