import * as THREE from 'three'

/* ============================================================================
 * Lo scheletro del pilota
 * Il modello del pilota (`pilotPoses.ts`) è una sola mesh in piedi, senza ossa.
 * Qui gliele si dà: le articolazioni si misurano sulla figura stessa (spalle,
 * gomiti, guanti, anche, ginocchia, caviglie), ogni vertice si lega all'osso
 * della sua parte del corpo con una sfumatura sulle giunture, e la mesh diventa
 * una SkinnedMesh. Le ossa sono tutte figlie della mesh: la catena la calcola
 * `posePilot`, che a ogni fotogramma mette gambe, busto, testa e braccia.
 * Le braccia vanno da sole sull'arma con una cinematica inversa a due ossa.
 * Tutto in metri, nel sistema della figura: in su +Y, davanti +Z, e +X è la
 * sinistra del pilota.
 * ========================================================================== */

export const PILOT_BONES = ['pelvis', 'spine', 'chest', 'head', 'upperL', 'foreL', 'upperR', 'foreR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const
export type PilotBone = (typeof PILOT_BONES)[number]
const INDEX = Object.fromEntries(PILOT_BONES.map((name, index) => [name, index])) as Record<PilotBone, number>

/** Articolazioni nella posa del modello, metri. */
export interface PilotJoints {
  pelvis: THREE.Vector3
  spine: THREE.Vector3
  chest: THREE.Vector3
  neck: THREE.Vector3
  shoulder: [THREE.Vector3, THREE.Vector3]
  elbow: [THREE.Vector3, THREE.Vector3]
  wrist: [THREE.Vector3, THREE.Vector3]
  hip: [THREE.Vector3, THREE.Vector3]
  knee: [THREE.Vector3, THREE.Vector3]
  ankle: [THREE.Vector3, THREE.Vector3]
}

/** Lato: 0 la sinistra del pilota (+X), 1 la destra. */
const SIDES = [1, -1] as const
const GLOVE_PART = 6

function centroid(points: THREE.Vector3[], fallback: THREE.Vector3): THREE.Vector3 {
  if (points.length === 0) return fallback.clone()
  const out = new THREE.Vector3()
  for (const point of points) out.add(point)
  return out.divideScalar(points.length)
}

/** Misura le articolazioni sulla figura in piedi. */
export function measureJoints(source: THREE.BufferGeometry): PilotJoints {
  const position = source.attributes.position as THREE.BufferAttribute
  const arm = source.attributes._arm as THREE.BufferAttribute | undefined
  const part = source.attributes._part as THREE.BufferAttribute | undefined
  const p = new THREE.Vector3()
  const pick = (test: (x: number, y: number, z: number, armWeight: number, part: number) => boolean): THREE.Vector3[] => {
    const out: THREE.Vector3[] = []
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i)
      if (test(p.x, p.y, p.z, arm?.getX(i) ?? 0, part?.getX(i) ?? 1)) out.push(p.clone())
    }
    return out
  }
  const shoulder = SIDES.map((s) => new THREE.Vector3(s * 0.2, 1.43, 0.03)) as [THREE.Vector3, THREE.Vector3]
  const wrist = SIDES.map((s) => centroid(pick((x, _y, _z, a, k) => a > 0.6 && k === GLOVE_PART && Math.sign(x) === s), new THREE.Vector3(s * 0.22, 0.87, 0))) as [THREE.Vector3, THREE.Vector3]
  const elbow = SIDES.map((s, k) => {
    const middle = (shoulder[k].y + wrist[k].y) / 2
    return centroid(pick((x, y, _z, a) => a > 0.6 && Math.sign(x) === s && Math.abs(y - middle) < 0.07), new THREE.Vector3(s * 0.23, middle, 0.05))
  }) as [THREE.Vector3, THREE.Vector3]
  const legAt = (s: number, height: number, band: number, fallback: THREE.Vector3) => centroid(pick((x, y, _z, a) => a < 0.3 && Math.sign(x) === s && Math.abs(y - height) < band), fallback)
  const knee = SIDES.map((s) => legAt(s, 0.5, 0.05, new THREE.Vector3(s * 0.11, 0.5, 0.03))) as [THREE.Vector3, THREE.Vector3]
  const ankle = SIDES.map((s) => legAt(s, 0.12, 0.04, new THREE.Vector3(s * 0.1, 0.12, 0))) as [THREE.Vector3, THREE.Vector3]
  const hip = SIDES.map((s) => new THREE.Vector3(s * 0.095, 0.9, 0)) as [THREE.Vector3, THREE.Vector3]
  return {
    pelvis: new THREE.Vector3(0, 0.95, 0),
    spine: new THREE.Vector3(0, 1.12, -0.01),
    chest: new THREE.Vector3(0, 1.3, -0.01),
    neck: new THREE.Vector3(0, 1.49, 0),
    shoulder,
    elbow,
    wrist,
    hip,
    knee,
    ankle
  }
}

const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

const segmentPoint = new THREE.Vector3()
const closestOn = new THREE.Line3()
function distanceToSegment(point: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  closestOn.set(a, b).closestPointToPoint(point, true, segmentPoint)
  return segmentPoint.distanceTo(point)
}

/**
 * Lega ogni vertice alle sue ossa (al massimo due, con la sfumatura sulle giunture).
 * `arm` è il peso del braccio per vertice, dal modello; dove manca (i pezzi della
 * corazza montati sopra) si decide dalla posizione.
 */
export function skinWeights(geometry: THREE.BufferGeometry, joints: PilotJoints, arm?: ArrayLike<number>): void {
  const position = geometry.attributes.position as THREE.BufferAttribute
  const count = position.count
  const index = new Uint16Array(count * 4)
  const weight = new Float32Array(count * 4)
  const v = new THREE.Vector3()
  const set = (i: number, a: PilotBone, b: PilotBone, toB: number) => {
    index[i * 4] = INDEX[a]
    index[i * 4 + 1] = INDEX[b]
    weight[i * 4] = 1 - toB
    weight[i * 4 + 1] = toB
  }
  for (let i = 0; i < count; i += 1) {
    v.fromBufferAttribute(position, i)
    const side = v.x >= 0 ? 0 : 1
    const L = side === 0 ? 'L' : 'R'
    // Peso del braccio: dal modello, o dalla posizione per i pezzi aggiunti.
    let armWeight = arm && i < arm.length ? arm[i] : 0
    if (!arm || i >= arm.length) {
      const outside = Math.abs(v.x) - 0.19
      armWeight = v.y > 0.75 && v.y < 1.5 ? smooth(-0.01, 0.04, outside) : 0
    }
    if (armWeight > 0.05) {
      const upper = distanceToSegment(v, joints.shoulder[side], joints.elbow[side])
      const fore = distanceToSegment(v, joints.elbow[side], joints.wrist[side])
      const toFore = smooth(-0.03, 0.03, upper - fore)
      const total = smooth(0.05, 0.6, armWeight)
      if (total > 0.98) set(i, `upper${L}` as PilotBone, `fore${L}` as PilotBone, toFore)
      else if (toFore < 0.5) set(i, 'chest', `upper${L}` as PilotBone, total)
      else set(i, 'chest', `fore${L}` as PilotBone, total)
      continue
    }
    const y = v.y
    if (y > 1.44) set(i, 'chest', 'head', smooth(1.44, 1.53, y))
    else if (y > 1.17) set(i, 'spine', 'chest', smooth(1.17, 1.27, y))
    else if (y > 1.0) set(i, 'pelvis', 'spine', smooth(1.0, 1.1, y))
    else if (y > 0.82) set(i, `thigh${L}` as PilotBone, 'pelvis', smooth(0.82, 0.97, y))
    else {
      const kneeY = joints.knee[side].y
      const ankleY = joints.ankle[side].y
      if (y > kneeY) set(i, `shin${L}` as PilotBone, `thigh${L}` as PilotBone, smooth(kneeY - 0.04, kneeY + 0.06, y))
      else if (y > ankleY - 0.02) set(i, `foot${L}` as PilotBone, `shin${L}` as PilotBone, smooth(ankleY - 0.02, ankleY + 0.04, y))
      else set(i, `foot${L}` as PilotBone, `shin${L}` as PilotBone, 0)
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4))
}

/** Dove sta l'osso nella posa del modello: l'articolazione da cui ruota. */
function bindPoint(joints: PilotJoints, bone: PilotBone): THREE.Vector3 {
  const side = bone.endsWith('L') ? 0 : 1
  switch (bone) {
    case 'pelvis':
      return joints.pelvis
    case 'spine':
      return joints.spine
    case 'chest':
      return joints.chest
    case 'head':
      return joints.neck
    case 'upperL':
    case 'upperR':
      return joints.shoulder[side]
    case 'foreL':
    case 'foreR':
      return joints.elbow[side]
    case 'thighL':
    case 'thighR':
      return joints.hip[side]
    case 'shinL':
    case 'shinR':
      return joints.knee[side]
    default:
      return joints.ankle[side]
  }
}

export interface PilotSkeleton {
  mesh: THREE.SkinnedMesh
  bones: Record<PilotBone, THREE.Bone>
  joints: PilotJoints
  /** Direzioni dei segmenti nella posa del modello: da qui si ruota. */
  rest: {
    upper: [THREE.Vector3, THREE.Vector3]
    fore: [THREE.Vector3, THREE.Vector3]
    thigh: [THREE.Vector3, THREE.Vector3]
    shin: [THREE.Vector3, THREE.Vector3]
    upperLength: [number, number]
    foreLength: [number, number]
    thighLength: [number, number]
    shinLength: [number, number]
    ground: number
  }
}

/** Una SkinnedMesh del pilota dalla geometria colorata, già legata alle sue ossa. */
export function buildPilotSkeleton(geometry: THREE.BufferGeometry, joints: PilotJoints, material: THREE.Material): PilotSkeleton {
  const mesh = new THREE.SkinnedMesh(geometry, material)
  const bones = {} as Record<PilotBone, THREE.Bone>
  const list = PILOT_BONES.map((name) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.copy(bindPoint(joints, name))
    bones[name] = bone
    mesh.add(bone)
    return bone
  })
  mesh.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4())
  // Le ossa si muovono ben oltre la scatola della posa: niente scarto per inquadratura.
  mesh.frustumCulled = false
  const dir = (a: THREE.Vector3, b: THREE.Vector3) => b.clone().sub(a).normalize()
  const pair = <T,>(make: (k: 0 | 1) => T): [T, T] => [make(0), make(1)]
  return {
    mesh,
    bones,
    joints,
    rest: {
      upper: pair((k) => dir(joints.shoulder[k], joints.elbow[k])),
      fore: pair((k) => dir(joints.elbow[k], joints.wrist[k])),
      thigh: pair((k) => dir(joints.hip[k], joints.knee[k])),
      shin: pair((k) => dir(joints.knee[k], joints.ankle[k])),
      upperLength: pair((k) => joints.shoulder[k].distanceTo(joints.elbow[k])),
      foreLength: pair((k) => joints.elbow[k].distanceTo(joints.wrist[k])),
      thighLength: pair((k) => joints.hip[k].distanceTo(joints.knee[k])),
      shinLength: pair((k) => joints.knee[k].distanceTo(joints.ankle[k])),
      ground: Math.min(joints.ankle[0].y, joints.ankle[1].y)
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Pose                                                                       */
/* -------------------------------------------------------------------------- */

export type HeldWeapon = 'carbine' | 'shotgun' | 'pistol' | 'knife' | 'none'

/** Cosa fa il pilota in questo fotogramma. */
export interface PilotMotion {
  /** Fase del passo, radianti: avanza con la strada fatta. */
  phase: number
  /** Andatura: 0 fermo, 1 corsa, 1,5 scatto. */
  gait: number
  /** Direzione del passo rispetto al busto: avanti e verso la sinistra del pilota. */
  along: number
  across: number
  /** Sguardo in alto (positivo) o in basso, radianti. */
  pitch: number
  weapon: HeldWeapon
  aiming: boolean
  crouch: boolean
  /** Rinculo 0-1. */
  kick: number
  action: 'none' | 'melee' | 'throw' | 'heal' | 'plate' | 'climb' | 'swap' | 'reload'
  /** Avanzamento dell'azione, 0-1. */
  progress: number
  /** Orologio, secondi: respiro e oscillazioni. */
  time: number
  /** In aria (salto o caduta), e con che verso: da +1 (stacco) a −1 (impatto imminente). */
  airborne: boolean
  rise: number
  /** Ginocchia piegate dopo l'atterraggio, 0-1: parte forte e si smorza. */
  landing: number
  /** Chi chiede meno movimento: lo scatto si china meno, l'atterraggio non fa piegare le ginocchia. */
  calm: boolean
}

/** Arma in pugno: posizione e rotazione nel sistema della figura, e se si vede. */
export interface WeaponPose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  visible: boolean
  /** Il caricatore nell'arma (sistema dell'arma): nel pozzetto, o in mano alla sinistra mentre lo si cambia. */
  magazine: { position: THREE.Vector3; hidden: boolean }
}

/** Dove sta l'arma rispetto al petto, e dove la prendono le mani (nel sistema dell'arma). */
const HOLD: Record<Exclude<HeldWeapon, 'none'>, { ready: [number, number, number]; aim: [number, number, number]; right: [number, number, number]; left: [number, number, number] }> = {
  carbine: { ready: [-0.13, -0.02, 0.2], aim: [-0.07, 0.13, 0.18], right: [0, 0, 0], left: [0, 0.02, 0.27] },
  shotgun: { ready: [-0.13, -0.02, 0.2], aim: [-0.07, 0.13, 0.18], right: [0, 0, 0], left: [0, 0.0, 0.3] },
  pistol: { ready: [-0.06, -0.02, 0.32], aim: [-0.04, 0.12, 0.44], right: [0, 0, 0], left: [0.025, -0.03, -0.005] },
  knife: { ready: [-0.16, -0.04, 0.26], aim: [-0.16, -0.04, 0.26], right: [0, 0, 0], left: [0, 0, 0] }
}

const q = new THREE.Quaternion()
const q2 = new THREE.Quaternion()
const axisX = new THREE.Vector3(1, 0, 0)
const axisY = new THREE.Vector3(0, 1, 0)
const axisZ = new THREE.Vector3(0, 0, 1)
const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const v3 = new THREE.Vector3()
const hand = [new THREE.Vector3(), new THREE.Vector3()]
const elbowAt = new THREE.Vector3()
const pole = new THREE.Vector3()
const anchor = new THREE.Vector3()

const rotX = (angle: number, out = new THREE.Quaternion()) => out.setFromAxisAngle(axisX, angle)

/** Due ossa che arrivano a `target` da `root`, con il gomito (o il ginocchio) verso `hint`. */
function solveTwoBone(root: THREE.Vector3, target: THREE.Vector3, a: number, b: number, hint: THREE.Vector3, out: THREE.Vector3): void {
  const toTarget = v1.subVectors(target, root)
  const distance = THREE.MathUtils.clamp(toTarget.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3)
  toTarget.normalize()
  const cos = THREE.MathUtils.clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1)
  const sin = Math.sqrt(1 - cos * cos)
  // La parte del suggerimento perpendicolare alla direzione del bersaglio.
  const side = v2.copy(hint).addScaledVector(toTarget, -hint.dot(toTarget))
  if (side.lengthSq() < 1e-6) side.set(0, -1, 0)
  side.normalize()
  out.copy(root).addScaledVector(toTarget, a * cos).addScaledVector(side, a * sin)
}

/** Ruota l'osso perché il segmento vada da `from` verso `to`, partendo dalla sua direzione a riposo. */
function aimBone(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, rest: THREE.Vector3, twist: THREE.Quaternion): void {
  bone.position.copy(from)
  const direction = v3.subVectors(to, from).normalize()
  // Il giro del busto prima, poi la minima rotazione che porta il segmento dove deve.
  const restTurned = v1.copy(rest).applyQuaternion(twist)
  bone.quaternion.setFromUnitVectors(restTurned, direction).multiply(twist)
}

const flat = new THREE.Quaternion()
const mag = new THREE.Vector3()
const inverseTurn = new THREE.Quaternion()

/**
 * La mano sinistra cambia il caricatore. Fucile e pistola: la mano va al caricatore e lo sfila, lo porta alla
 * tasca sul fianco e ne prende uno pieno, lo riporta e lo spinge su, poi tira l'otturatore. Fucile a pompa: tre
 * cartucce una per una, dalla tasca al pozzetto, e un colpo di pompa. Il caricatore segue la mano mentre non è nell'arma.
 */
function reloadHand(motion: PilotMotion, weapon: Exclude<HeldWeapon, 'none'>, left: [number, number, number], weaponOut: WeaponPose, weaponTurn: THREE.Quaternion, chestTurn: THREE.Quaternion, chestAt: THREE.Vector3): void {
  const t = motion.progress
  const grip = v1.set(...left).applyQuaternion(weaponTurn).add(weaponOut.position).clone()
  const pouch = v3.set(0.12, -0.32, 0.08).applyQuaternion(chestTurn).add(chestAt).clone()
  if (weapon === 'shotgun') {
    // Il portello sotto il castello: le cartucce ci entrano dal basso.
    const port = v2.set(0, -0.05, 0.12).applyQuaternion(weaponTurn).add(weaponOut.position).clone()
    const body = 0.82
    if (t < body) {
      const shell = Math.min(2, Math.floor((t / body) * 3))
      const u = (t / body) * 3 - shell
      if (u < 0.5) hand[0].lerpVectors(port, pouch, smooth(0, 0.5, u))
      else hand[0].lerpVectors(pouch, port, smooth(0.5, 1, u))
    } else if (t < 0.94) {
      // La pompa: la mano va in avanti lungo la canna e indietro.
      const pump = Math.sin(smooth(body, 0.94, t) * Math.PI)
      hand[0].copy(grip).addScaledVector(v2.set(0, 0, -0.14).applyQuaternion(weaponTurn), pump)
    } else hand[0].copy(grip)
    weaponOut.magazine.hidden = true
    return
  }
  const slot = v2.set(...MAGAZINE_SLOT[weapon]).applyQuaternion(weaponTurn).add(weaponOut.position).clone()
  const down = v1.set(0, -0.2, 0.0).applyQuaternion(weaponTurn).clone()
  const out = slot.clone().add(down)
  const rack = v2.set(0, 0.06, -0.03).applyQuaternion(weaponTurn).add(weaponOut.position).clone()
  if (t < 0.12) hand[0].lerpVectors(grip, slot, smooth(0, 0.12, t))
  else if (t < 0.28) hand[0].lerpVectors(slot, out, smooth(0.12, 0.28, t))
  else if (t < 0.48) hand[0].lerpVectors(out, pouch, smooth(0.28, 0.48, t))
  else if (t < 0.56) hand[0].copy(pouch)
  else if (t < 0.74) hand[0].lerpVectors(pouch, out, smooth(0.56, 0.74, t))
  else if (t < 0.82) hand[0].lerpVectors(out, slot, smooth(0.74, 0.82, t))
  else if (t < 0.9) hand[0].lerpVectors(slot, rack, smooth(0.82, 0.9, t))
  else if (t < 0.96) hand[0].lerpVectors(rack, grip, smooth(0.9, 0.96, t)).addScaledVector(v3.set(0, 0, -0.08).applyQuaternion(weaponTurn), Math.sin(smooth(0.9, 0.96, t) * Math.PI))
  else hand[0].copy(grip)
  // Il caricatore segue la mano da quando lo si sfila a quando lo si è rimesso; al cambio nella tasca sparisce un istante.
  if (t > 0.14 && t < 0.8) {
    inverseTurn.copy(weaponTurn).invert()
    mag.copy(hand[0]).sub(weaponOut.position).applyQuaternion(inverseTurn)
    weaponOut.magazine.position.copy(mag)
    weaponOut.magazine.hidden = t > 0.4 && t < 0.58
  }
}

/**
 * Mette il pilota in posa: busto e testa che seguono lo sguardo, gambe che camminano
 * nella direzione del passo, braccia sull'arma. Restituisce dove sta l'arma.
 */
export function posePilot(skeleton: PilotSkeleton, motion: PilotMotion, weaponOut: WeaponPose): void {
  const { bones, joints, rest } = skeleton
  const gait = Math.min(1.6, motion.gait)
  const crouch = motion.crouch ? 1 : 0
  const climbing = motion.action === 'climb'
  const airborne = motion.airborne && !climbing
  const rise = THREE.MathUtils.clamp(motion.rise, -1, 1)
  // Le ginocchia piegate all'atterraggio sono un'animazione: chi chiede meno movimento non le vede.
  const dip = motion.calm || airborne ? 0 : THREE.MathUtils.clamp(motion.landing, 0, 1)
  /** Scatto: andatura oltre la corsa. Meno marcato per chi chiede meno movimento. */
  const sprint = gait > 1.05 && !airborne
  const bold = motion.calm ? 0.4 : 1

  /* ------------------------------- Gambe ------------------------------- */
  // Direzione del passo nel piano del busto; da fermi, avanti.
  let mx = motion.across
  let mz = motion.along
  const moving = Math.hypot(mx, mz) > 0.05 && gait > 0.01
  if (!moving) {
    mx = 0
    mz = 1
  }
  const m = Math.hypot(mx, mz)
  mx /= m
  mz /= m
  const stride = climbing ? 0.7 : moving ? (0.32 + 0.18 * Math.min(1, gait)) * (sprint ? 1.2 + 0.4 * bold : 1) : 0
  const hipPos = [new THREE.Vector3(), new THREE.Vector3()]
  const pelvisAt = v3.copy(joints.pelvis)
  // Accucciati, il bacino scende e va indietro; scattando il busto va avanti.
  const lean = (sprint ? 0.2 + 0.26 * bold : moving ? 0.1 * gait : 0) - crouch * 0.05 + dip * 0.22 + (airborne ? 0.08 : 0)
  const pelvisTurn = rotX(lean * 0.5, new THREE.Quaternion()).multiply(q2.setFromAxisAngle(axisY, moving ? Math.sin(motion.phase) * 0.12 * stride : 0))
  const pelvisPoint = pelvisAt.clone()
  if (crouch) pelvisPoint.z -= 0.08
  const ankles = [new THREE.Vector3(), new THREE.Vector3()]
  const knees = [new THREE.Vector3(), new THREE.Vector3()]
  const thighDir = [new THREE.Vector3(), new THREE.Vector3()]
  const shinDir = [new THREE.Vector3(), new THREE.Vector3()]
  for (const k of [0, 1] as const) {
    hipPos[k].copy(joints.hip[k]).sub(joints.pelvis).applyQuaternion(pelvisTurn).add(pelvisPoint)
    const legPhase = motion.phase + (k === 0 ? 0 : Math.PI)
    let swing = climbing ? Math.max(0, Math.sin(legPhase)) * 1.1 : Math.sin(legPhase) * stride + crouch * 0.75
    // Il ginocchio si piega quando la gamba torna avanti, e accucciati; nello scatto sale più in alto.
    const forwardSwing = Math.cos(legPhase)
    let bend = (moving || climbing ? 0.15 + Math.max(0, forwardSwing) * (0.6 + 0.4 * Math.min(1, gait)) * (sprint ? 1 + 0.35 * bold : 1) : 0.05) + crouch * 1.45
    if (airborne) {
      // Salto: allo stacco una gamba va avanti e le ginocchia si raccolgono, in discesa le gambe si distendono verso terra.
      const up = (rise + 1) / 2
      const lead = k === 0
      swing = THREE.MathUtils.lerp(lead ? 0.3 : 0.08, lead ? 0.75 : -0.15, up)
      bend = THREE.MathUtils.lerp(lead ? 0.5 : 0.3, lead ? 1.35 : 1.05, up)
    } else if (dip > 0) {
      // Atterraggio: le ginocchia assorbono il colpo.
      swing = THREE.MathUtils.lerp(swing, 0.38, dip)
      bend = THREE.MathUtils.lerp(bend, 1.05, dip)
    }
    // Accucciati il passo si allarga di lato, non solo avanti.
    thighDir[k].set(mx * Math.sin(swing), -Math.cos(swing), mz * Math.sin(swing))
    if (airborne || (dip > 0.05 && !moving)) thighDir[k].set(0, -Math.cos(swing), Math.sin(swing))
    else if (crouch && !moving) thighDir[k].set(0, -Math.cos(swing), Math.sin(swing))
    const shinAngle = swing - bend
    shinDir[k].set(mx * Math.sin(shinAngle), -Math.cos(shinAngle), mz * Math.sin(shinAngle))
    if (airborne || (dip > 0.05 && !moving)) shinDir[k].set(0, -Math.cos(shinAngle), Math.sin(shinAngle))
    else if (crouch && !moving) shinDir[k].set(0, -Math.cos(shinAngle), Math.sin(shinAngle))
    knees[k].copy(hipPos[k]).addScaledVector(thighDir[k], rest.thighLength[k])
    ankles[k].copy(knees[k]).addScaledVector(shinDir[k], rest.shinLength[k])
  }
  // Il piede più basso tocca terra: tutto il corpo scende o sale di conseguenza.
  const drop = rest.ground - Math.min(ankles[0].y, ankles[1].y)
  // In aria i piedi stanno un palmo sopra il punto d'appoggio, di più allo stacco.
  const lift = climbing ? 0 : drop + (airborne ? 0.04 + 0.1 * Math.max(0, rise) : 0)
  const offset = v2.set(0, lift, 0)

  bones.pelvis.position.copy(pelvisPoint).add(offset)
  bones.pelvis.quaternion.copy(pelvisTurn)
  for (const k of [0, 1] as const) {
    const L = k === 0 ? 'L' : 'R'
    hipPos[k].add(offset)
    knees[k].add(offset)
    ankles[k].add(offset)
    bones[`thigh${L}`].position.copy(hipPos[k])
    bones[`thigh${L}`].quaternion.setFromUnitVectors(rest.thigh[k], thighDir[k])
    bones[`shin${L}`].position.copy(knees[k])
    bones[`shin${L}`].quaternion.setFromUnitVectors(rest.shin[k], shinDir[k])
    // Il piede resta quasi piano: si alza di punta solo quando la gamba è indietro.
    const legPhase = motion.phase + (k === 0 ? 0 : Math.PI)
    bones[`foot${L}`].position.copy(ankles[k])
    bones[`foot${L}`].quaternion.copy(rotX(moving ? Math.max(0, -Math.cos(legPhase)) * 0.35 * stride * 2 : crouch * 0.2, flat))
  }

  /* ------------------------------ Busto e testa ------------------------------ */
  const pitch = THREE.MathUtils.clamp(motion.pitch, -1.1, 1.1)
  const breathe = Math.sin(motion.time * 1.7) * 0.015
  const bob = moving && !airborne ? Math.abs(Math.sin(motion.phase)) * (sprint ? 0.025 + 0.02 * bold : 0.025) * gait : 0
  bones.pelvis.position.y += bob
  const spineTurn = new THREE.Quaternion().copy(pelvisTurn).multiply(rotX(lean * 0.6 + crouch * 0.25 - pitch * 0.3, q))
  const spineAt = new THREE.Vector3().subVectors(joints.spine, joints.pelvis).applyQuaternion(pelvisTurn).add(bones.pelvis.position)
  bones.spine.position.copy(spineAt)
  bones.spine.quaternion.copy(spineTurn)
  // Il petto annulla il giro del bacino: le spalle restano verso il bersaglio.
  const chestTurn = new THREE.Quaternion().copy(spineTurn).multiply(q2.setFromAxisAngle(axisY, moving ? -Math.sin(motion.phase) * 0.12 * stride : 0)).multiply(rotX(-pitch * 0.35 + breathe, q))
  const chestAt = new THREE.Vector3().subVectors(joints.chest, joints.spine).applyQuaternion(spineTurn).add(spineAt)
  bones.chest.position.copy(chestAt)
  bones.chest.quaternion.copy(chestTurn)
  const headTurn = new THREE.Quaternion().copy(chestTurn).multiply(rotX(-pitch * 0.35 - (lean + crouch * 0.25) * 0.5, q))
  bones.head.position.subVectors(joints.neck, joints.chest).applyQuaternion(chestTurn).add(chestAt)
  bones.head.quaternion.copy(headTurn)

  /* -------------------------------- Braccia -------------------------------- */
  const t = motion.progress
  const weapon = motion.weapon
  // L'arma: dove la tiene il petto, girata verso lo sguardo che il busto non ha già preso.
  const weaponTurn = new THREE.Quaternion().copy(chestTurn).multiply(rotX(-pitch * 0.3 - motion.kick * 0.12, q))
  weaponOut.visible = weapon !== 'none' && motion.action !== 'heal' && motion.action !== 'plate' && !climbing
  weaponOut.magazine.hidden = false
  if (weapon !== 'none') weaponOut.magazine.position.set(...MAGAZINE_SLOT[weapon])
  if (weapon !== 'none') {
    const hold = HOLD[weapon]
    const sprinting = sprint && motion.action === 'none'
    const base = motion.aiming && !sprinting ? hold.aim : hold.ready
    anchor.set(base[0], base[1], base[2])
    anchor.z -= motion.kick * 0.05
    if (sprinting && weapon !== 'pistol') {
      // Di corsa l'arma va di traverso sul petto, canna in basso.
      anchor.set(-0.06, -0.08, 0.16)
      weaponTurn.multiply(q2.setFromAxisAngle(axisY, 0.7)).multiply(rotX(0.5, q))
      // L'arma segue il ritmo della corsa: sale e scende a ogni passo, dondola con le spalle.
      anchor.y += Math.abs(Math.sin(motion.phase)) * 0.035 * bold
      anchor.x += Math.sin(motion.phase) * 0.03 * bold
    }
    if (motion.action === 'reload') {
      // Per cambiare il caricatore l'arma si inclina verso la mano sinistra e si abbassa un poco.
      const lift = smooth(0, 0.16, t) * (1 - smooth(0.88, 1, t))
      const tilt = weapon === 'shotgun' ? 0.65 : weapon === 'pistol' ? 0.3 : 0.5
      anchor.y -= 0.04 * lift * bold
      anchor.z -= 0.03 * lift * bold
      weaponTurn.multiply(q2.setFromAxisAngle(axisZ, -tilt * lift * (0.5 + 0.5 * bold))).multiply(rotX(0.28 * lift * bold, q))
    }
    if (motion.action === 'swap') {
      anchor.y -= Math.sin(t * Math.PI) * 0.22
      weaponTurn.multiply(rotX(Math.sin(t * Math.PI) * 0.8, q))
    }
    if (motion.action === 'melee' && weapon !== 'knife') {
      // Colpo col calcio: l'arma va avanti di scatto e torna.
      anchor.z += Math.sin(t * Math.PI) * 0.22
      anchor.y += Math.sin(t * Math.PI) * 0.06
    }
    if (motion.action === 'throw') {
      // La mano destra lancia: l'arma resta nella sinistra, bassa.
      anchor.set(0.02, -0.16, 0.16)
      weaponTurn.multiply(rotX(0.6, q))
    }
    weaponOut.position.copy(anchor).applyQuaternion(chestTurn).add(chestAt)
    weaponOut.quaternion.copy(weaponTurn)
    hand[1].set(...hold.right).applyQuaternion(weaponTurn).add(weaponOut.position)
    hand[0].set(...hold.left).applyQuaternion(weaponTurn).add(weaponOut.position)
    if (weapon === 'knife') {
      // Coltello: la destra avanti, la sinistra a pugno chiuso davanti al viso.
      hand[0].set(0.12, 0.08, 0.26).applyQuaternion(chestTurn).add(chestAt)
      if (motion.action === 'melee') {
        const swing = Math.sin(t * Math.PI)
        v1.set(-0.22 + swing * 0.2, 0.12 - swing * 0.1, 0.08 + swing * 0.5).applyQuaternion(chestTurn).add(chestAt)
        hand[1].copy(v1)
        weaponOut.position.copy(v1)
        weaponOut.quaternion.copy(chestTurn).multiply(q2.setFromAxisAngle(axisY, 0.6 - swing * 1.2))
      }
    }
    if (motion.action === 'reload') reloadHand(motion, weapon, hold.left, weaponOut, weaponTurn, chestTurn, chestAt)
  }
  if (weapon === 'none' || !weaponOut.visible) {
    // Senza arma in mano: braccia che oscillano col passo.
    for (const k of [0, 1] as const) {
      const s = k === 0 ? 1 : -1
      const swing = moving ? Math.sin(motion.phase + (k === 0 ? Math.PI : 0)) * 0.3 * stride * 2 : 0
      hand[k].set(s * 0.24, -0.45, 0.05 + swing).applyQuaternion(chestTurn).add(chestAt)
    }
  }
  if (motion.action === 'throw') {
    const arc = t < 0.45 ? t / 0.45 : 1
    const release = t < 0.45 ? 0 : (t - 0.45) / 0.55
    v1.set(-0.2, 0.32, -0.18).lerp(v2.set(-0.22, 0.38, -0.1), arc)
    v1.lerp(v2.set(-0.06, 0.12, 0.5), release)
    hand[1].copy(v1).applyQuaternion(chestTurn).add(chestAt)
  }
  if (motion.action === 'heal' || motion.action === 'plate') {
    const dab = Math.sin(motion.time * 9) * 0.03
    hand[0].set(0.05, -0.18 + dab, 0.18).applyQuaternion(chestTurn).add(chestAt)
    hand[1].set(-0.05, -0.16 - dab, 0.2).applyQuaternion(chestTurn).add(chestAt)
  }
  if (climbing) {
    // Mano dopo mano sui pioli del mech.
    const reach = Math.sin(motion.phase)
    hand[0].set(0.17, 0.5 + reach * 0.12, 0.2).applyQuaternion(chestTurn).add(chestAt)
    hand[1].set(-0.17, 0.5 - reach * 0.12, 0.2).applyQuaternion(chestTurn).add(chestAt)
  }

  for (const k of [0, 1] as const) {
    const L = k === 0 ? 'L' : 'R'
    const s = k === 0 ? 1 : -1
    const shoulder = new THREE.Vector3().subVectors(joints.shoulder[k], joints.chest).applyQuaternion(chestTurn).add(chestAt)
    // Il gomito va in basso, in fuori e un po' indietro.
    pole.set(s * 0.6, -1, -0.35).applyQuaternion(chestTurn)
    solveTwoBone(shoulder, hand[k], rest.upperLength[k], rest.foreLength[k], pole, elbowAt)
    aimBone(bones[`upper${L}`], shoulder, elbowAt, rest.upper[k], chestTurn)
    aimBone(bones[`fore${L}`], elbowAt, hand[k], rest.fore[k], chestTurn)
  }
}

/** Una posa vuota, per chi deve riempirla. */
export function blankMotion(): PilotMotion {
  return { phase: 0, gait: 0, along: 0, across: 0, pitch: 0, weapon: 'carbine', aiming: false, crouch: false, kick: 0, action: 'none', progress: 0, time: 0, airborne: false, rise: 0, landing: 0, calm: false }
}

/** Una posa d'arma vuota. */
export function blankWeaponPose(): WeaponPose {
  return { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), visible: false, magazine: { position: new THREE.Vector3(), hidden: false } }
}

/** Dove sta il caricatore nel pozzetto di ogni arma, nel sistema dell'arma. */
export const MAGAZINE_SLOT: Record<Exclude<HeldWeapon, 'none'>, [number, number, number]> = {
  carbine: [0, -0.05, 0.16],
  shotgun: [0, 0, 0],
  pistol: [0, -0.085, 0.01],
  knife: [0, 0, 0]
}

export { axisZ }
