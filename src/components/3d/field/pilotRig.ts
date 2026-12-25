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
      const near = Math.min(distanceToSegment(v, joints.shoulder[side], joints.elbow[side]), distanceToSegment(v, joints.elbow[side], joints.wrist[side]))
      // Le tasche della cintura stanno accanto alla mano ma sono del bacino.
      armWeight = v.y > 0.75 && v.y < 1.5 && (v.y > 0.97 || near < 0.05) ? smooth(-0.01, 0.04, outside) : 0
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
  /** Fase del passo, radianti: avanza con la strada fatta (`stepPhase`). A π/2 il piede sinistro tocca davanti, a 3π/2 il destro. */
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
  /** Quanto l'arma è già salita alla spalla, 0-1; senza, segue `aiming` di colpo. */
  aimed?: number
  crouch: boolean
  /** Rinculo 0-1. */
  kick: number
  action: 'none' | 'melee' | 'throw' | 'heal' | 'plate' | 'climb' | 'swap' | 'reload'
  /** Quanto è in aria, 0-1: ammorbidisce stacco e atterraggio; senza, segue `airborne` di colpo. */
  air?: number
  /** Girarsi da fermi: i piedi si spostano a passettini, 0-1. */
  shuffle: number
  /** Il corpo che si butta dove accelera e resta indietro quando frena, radianti: avanti e verso la sua sinistra. */
  lean: { along: number; across: number }
  /** Avanzamento dell'azione, 0-1. */
  progress: number
  /** Orologio, secondi: respiro e oscillazioni. */
  time: number
  /** In aria (salto o caduta), e con che verso: da +1 (stacco) a −1 (impatto imminente). */
  airborne: boolean
  rise: number
  /** Ginocchia piegate dopo l'atterraggio, 0-1: parte forte e si smorza. */
  landing: number
  /** Quanto è seduto, 0-1. */
  sit: number
  /** Che cosa toccano le mani (volante, cloche, portiera, pioli), nel sistema della figura, e quanto le tiene; null: braccia libere. */
  reach: Array<{ at: THREE.Vector3; weight: number }> | null
  /** Visto dai suoi occhi: il corpo è solidale allo sguardo, l'arma sta davanti al viso e la testa non si disegna. */
  eyes: boolean
  /** In prima persona: di quanto l'arma resta indietro quando lo sguardo gira, metri. */
  lag: { x: number; y: number }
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

/** Gli occhi della figura in piedi, metri. */
export const FIGURE_EYE = new THREE.Vector3(0, 1.65, 0.08)
/** In prima persona: l'impugnatura rispetto agli occhi, al fianco e in mira (mire sulla linea dello sguardo). */
const EYES_HOLD: Record<Exclude<HeldWeapon, 'none'>, { ready: [number, number, number]; aim: [number, number, number] }> = {
  carbine: { ready: [-0.12, -0.2, 0.33], aim: [0, -0.13, 0.27] },
  shotgun: { ready: [-0.12, -0.2, 0.33], aim: [0, -0.1, 0.29] },
  pistol: { ready: [-0.09, -0.17, 0.42], aim: [0, -0.083, 0.5] },
  knife: { ready: [-0.17, -0.2, 0.4], aim: [-0.17, -0.2, 0.4] }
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

const rotX = (angle: number, out: THREE.Quaternion) => out.setFromAxisAngle(axisX, angle)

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

/** Velocità della corsa, m/s: `gait` 1. */
const RUN = 4.5
/** Quanto si allontana al massimo la caviglia mentre il piede è a terra, metri: è la gamba a deciderlo. */
const CONTACT = 0.92

/** Lunghezza di un ciclo (due passi) a una velocità, metri: si allunga con l'andatura, come in una persona. */
const strideAt = (speed: number): number => Math.min(3.9, 0.66 + 0.56 * speed)

/** Di quanto avanza la fase del passo in un secondo a questa velocità, m/s: così i piedi non scivolano. */
export const stepPhase = (speed: number): number => (speed <= 0 ? 0 : (2 * Math.PI * speed) / strideAt(speed))

/** Dove sta un piede nel suo ciclo: `z` lungo la marcia dal bacino, `y` sopra il terreno, `pitch` + punta in giù. */
const foot = { z: 0, y: 0, pitch: 0 }

/**
 * Il ciclo di un piede. In appoggio tocca di tallone, si posa e resta fermo a terra mentre il corpo gli passa
 * sopra; poi il tallone si alza, la punta spinge e la gamba torna avanti, più alta e raccolta quanto più si corre.
 */
function footCycle(phase: number, speed: number, run: number): void {
  const stride = strideAt(speed)
  const duty = Math.min(CONTACT / stride, 0.62 - 0.05 * speed)
  const contact = duty * stride
  const front = contact * (0.5 - 0.14 * run)
  const back = contact - front
  const heel = 0.1 + 0.13 * run
  const u = (((phase / (2 * Math.PI) - 0.25) % 1) + 1) % 1
  if (u < duty) {
    const r = u / duty
    const push = smooth(0.5, 1, r)
    foot.z = front - contact * r
    foot.y = heel * push
    foot.pitch = 0.85 * push - 0.32 * (1 - 0.7 * run) * (1 - smooth(0, 0.2, r))
    return
  }
  const w = (u - duty) / (1 - duty)
  foot.z = -back + contact * smooth(0, 1, w)
  foot.y = heel * (1 - w) * (1 - w) + (0.06 + 0.26 * run) * Math.sin(Math.PI * w ** (1 - 0.3 * run))
  foot.pitch = THREE.MathUtils.lerp(0.85 + 0.35 * run * Math.sin(Math.PI * w), -0.32 * (1 - 0.7 * run), smooth(0, 0.85, w))
}

const twist = new THREE.Quaternion()
const hint = new THREE.Vector3()
const hips = [new THREE.Vector3(), new THREE.Vector3()]
const ankles = [new THREE.Vector3(), new THREE.Vector3()]
const loose = [new THREE.Vector3(), new THREE.Vector3()]
const kneeAt = new THREE.Vector3()
const pitches = [0, 0]

/**
 * Mette il pilota in posa: busto e testa che seguono lo sguardo, piedi che si posano e
 * spingono nella direzione del passo, braccia sull'arma. Restituisce dove sta l'arma.
 */
export function posePilot(skeleton: PilotSkeleton, motion: PilotMotion, weaponOut: WeaponPose): void {
  const { bones, joints, rest } = skeleton
  const gait = Math.min(1.6, motion.gait)
  const speed = gait * RUN
  const crouch = motion.crouch ? 1 : 0
  const climbing = motion.action === 'climb'
  const airborne = motion.airborne && !climbing
  const air = climbing ? 0 : (motion.air ?? (airborne ? 1 : 0))
  const rise = THREE.MathUtils.clamp(motion.rise, -1, 1)
  // Le ginocchia piegate all'atterraggio sono un'animazione: chi chiede meno movimento non le vede.
  const dip = motion.calm || airborne ? 0 : THREE.MathUtils.clamp(motion.landing, 0, 1)
  /** Scatto: andatura oltre la corsa. Meno marcato per chi chiede meno movimento. */
  const sprint = gait > 1.05 && !airborne
  const bold = motion.calm ? 0.4 : 1
  /** Quanto cammina davvero (0 fermo) e quanto corre: fra l'uno e l'altro il passo cambia forma, non solo ritmo. */
  const walk = climbing ? 0 : smooth(0.02, 0.25, gait) * (Math.hypot(motion.along, motion.across) > 0.05 ? 1 : 0)
  const run = smooth(1.4, 4.4, speed)
  const moving = walk > 0
  const beat = Math.sin(motion.phase) * walk
  const stance = -Math.cos(motion.phase) * walk
  /** Dai suoi occhi il busto sta fermo: sono le gambe, sotto, a camminare. */
  const body = motion.eyes ? 0 : 1

  /* ------------------------------- Bacino ------------------------------- */
  // Il bacino gira a metà verso la marcia; andando indietro il piede fa la strada al contrario.
  let course = Math.atan2(motion.across, motion.along)
  let way = 1
  if (Math.abs(course) > 1.75) {
    course -= Math.sign(course) * Math.PI
    way = -1
  }
  const hipYaw = course * 0.45 * walk
  const lean = body * ((sprint ? 0.2 + 0.26 * bold : 0.1 * gait * walk * way) - crouch * 0.05 + dip * 0.22 + air * 0.08 - motion.sit * 0.1 + motion.lean.along)
  const roll = body * (0.05 * stance * (1 - 0.4 * run) - motion.lean.across * 0.5)
  const pelvisTurn = new THREE.Quaternion().setFromAxisAngle(axisY, hipYaw - body * beat * 0.11).multiply(rotX(lean * 0.5, q)).multiply(q2.setFromAxisAngle(axisZ, roll))
  // Da fermi il peso passa piano da una gamba all'altra.
  const idle = (1 - walk) * (1 - motion.sit) * (1 - air) * (climbing ? 0 : 1) * bold
  const shift = Math.sin(motion.time * 0.55) * 0.022 * idle * body
  const pelvisPoint = joints.pelvis.clone()
  pelvisPoint.x += shift + stance * 0.022 * (1 - 0.6 * run)
  pelvisPoint.z -= crouch * 0.08 * (1 - motion.sit) + dip * 0.05
  // La corsa rimbalza: basso a metà appoggio, alto quando nessun piede tocca.
  const bounce = moving ? -Math.cos(2 * motion.phase - 0.9) * 0.032 * run * walk * bold : 0
  let height = joints.pelvis.y - (0.012 + crouch * 0.36 + dip * 0.2 + walk * (0.02 + 0.035 * run)) + bounce

  /* ------------------------------- Piedi ------------------------------- */
  const armed = motion.weapon !== 'none' ? 1 : 0
  const cx = Math.sin(course) * way
  const cz = Math.cos(course) * way
  for (const k of [0, 1] as const) {
    const s = k === 0 ? 1 : -1
    const legPhase = motion.phase + (k === 0 ? 0 : Math.PI)
    hips[k].copy(joints.hip[k]).sub(joints.pelvis).applyQuaternion(pelvisTurn)
    // In guardia: sinistro avanti, destro indietro; accucciati i piedi si aprono di più.
    const step = motion.shuffle * Math.max(0, Math.sin(legPhase))
    const guard = s * (0.09 * armed + 0.16 * crouch)
    ankles[k].set(joints.ankle[k].x * (1.12 + 0.35 * crouch), rest.ground + step * 0.06, joints.ankle[k].z + guard + (k === 1 ? -0.02 * armed : 0))
    pitches[k] = step * 0.25 + (k === 1 ? crouch * 0.55 : 0)
    if (k === 1) ankles[k].y += crouch * 0.09
    if (walk > 0) {
      footCycle(way > 0 ? legPhase : Math.PI - legPhase, speed, run)
      // Più si corre più i piedi cadono vicini alla linea di marcia.
      v2.set(joints.ankle[k].x * (1 - 0.4 * run) + cx * foot.z * way, rest.ground + foot.y, joints.ankle[k].z + cz * foot.z * way)
      ankles[k].lerp(v2, walk)
      pitches[k] = THREE.MathUtils.lerp(pitches[k], foot.pitch, walk)
    }
    // La gamba non si allunga: è il piede a terra a dire quanto può stare alto il bacino, e il corpo ci passa sopra ad arco.
    const flatReach = Math.hypot(ankles[k].x - pelvisPoint.x - hips[k].x, ankles[k].z - pelvisPoint.z - hips[k].z)
    const leg = (rest.thighLength[k] + rest.shinLength[k]) * 0.992
    height = Math.min(height, ankles[k].y + Math.sqrt(Math.max(0.05, leg * leg - flatReach * flatReach)) - hips[k].y)
  }

  /* ------------------ Gambe sciolte: in aria, seduti, in salita ------------------ */
  const free = climbing ? 1 : Math.max(air, smooth(0, 0.35, motion.sit))
  if (free > 0) {
    for (const k of [0, 1] as const) {
      const lead = k === 0
      // Salto: allo stacco una gamba va avanti e le ginocchia si raccolgono, in discesa le gambe si distendono verso terra.
      const up = (rise + 1) / 2
      const pull = Math.max(0, Math.sin(motion.phase + (lead ? 0 : Math.PI)))
      let swing = climbing ? pull * 1.1 : air * THREE.MathUtils.lerp(lead ? 0.3 : 0.08, lead ? 0.75 : -0.15, up)
      let bend = climbing ? 0.15 + pull * 1.2 : 0.05 + air * THREE.MathUtils.lerp(lead ? 0.45 : 0.25, lead ? 1.3 : 1, up)
      swing = THREE.MathUtils.lerp(swing, 1.32, motion.sit)
      bend = THREE.MathUtils.lerp(bend, 1, motion.sit)
      loose[k].set(0, -Math.cos(swing) * rest.thighLength[k] - Math.cos(swing - bend) * rest.shinLength[k], Math.sin(swing) * rest.thighLength[k] + Math.sin(swing - bend) * rest.shinLength[k]).add(hips[k])
      pitches[k] = THREE.MathUtils.lerp(pitches[k], air * 0.45, free)
    }
    // Il piede più basso resta un palmo sopra il punto d'appoggio, di più allo stacco; seduti e sui pioli il bacino sta dov'è.
    const perch = joints.pelvis.y * motion.sit + (1 - motion.sit) * (climbing ? joints.pelvis.y : rest.ground - Math.min(loose[0].y, loose[1].y) + 0.04 + 0.1 * Math.max(0, rise))
    height = THREE.MathUtils.lerp(height, perch, free)
  }
  pelvisPoint.y = height
  bones.pelvis.position.copy(pelvisPoint)
  bones.pelvis.quaternion.copy(pelvisTurn)
  twist.setFromAxisAngle(axisY, hipYaw)
  for (const k of [0, 1] as const) {
    const L = k === 0 ? 'L' : 'R'
    const s = k === 0 ? 1 : -1
    hips[k].add(pelvisPoint)
    if (free > 0) ankles[k].lerp(loose[k].add(pelvisPoint), free)
    // Le ginocchia guardano avanti, appena in fuori.
    hint.set(s * (0.08 + 0.2 * crouch), 0.25, 1).applyQuaternion(twist)
    solveTwoBone(hips[k], ankles[k], rest.thighLength[k], rest.shinLength[k], hint, kneeAt)
    aimBone(bones[`thigh${L}`], hips[k], kneeAt, rest.thigh[k], twist)
    aimBone(bones[`shin${L}`], kneeAt, ankles[k], rest.shin[k], twist)
    // Se la gamba non ci arriva il piede resta attaccato allo stinco.
    const reach = ankles[k].distanceTo(kneeAt)
    if (Math.abs(reach - rest.shinLength[k]) > 1e-4) ankles[k].sub(kneeAt).multiplyScalar(rest.shinLength[k] / reach).add(kneeAt)
    bones[`foot${L}`].position.copy(ankles[k])
    // Da fermi le punte sono un po' aperte.
    bones[`foot${L}`].quaternion.setFromAxisAngle(axisY, hipYaw + s * 0.14 * (1 - walk)).multiply(rotX(pitches[k], flat))
  }

  /* ------------------------------ Busto e testa ------------------------------ */
  const pitch = THREE.MathUtils.clamp(motion.pitch, -1.1, 1.1)
  const breathe = Math.sin(motion.time * (1.7 + gait)) * (0.013 + 0.008 * gait)
  const aimed = motion.aimed ?? (motion.aiming ? 1 : 0)
  // Le spalle girano al contrario del bacino, e meno quando si mira: il bersaglio resta lì.
  const shoulders = body * beat * (0.1 + 0.05 * run) * (1 - 0.8 * aimed)
  const across = body * motion.lean.across
  const spineTurn = new THREE.Quaternion().setFromAxisAngle(axisY, hipYaw * 0.4).multiply(rotX(lean * 1.1 + crouch * 0.25 - pitch * 0.3, q)).multiply(q2.setFromAxisAngle(axisZ, -roll * 0.4 - across))
  const spineAt = new THREE.Vector3().subVectors(joints.spine, joints.pelvis).applyQuaternion(pelvisTurn).add(bones.pelvis.position)
  bones.spine.position.copy(spineAt)
  bones.spine.quaternion.copy(spineTurn)
  const chestTurn = new THREE.Quaternion().setFromAxisAngle(axisY, shoulders).multiply(rotX(lean * 1.1 + crouch * 0.25 - pitch * 0.65 + breathe, q)).multiply(q2.setFromAxisAngle(axisZ, -roll * 0.6 - across - shift))
  const chestAt = new THREE.Vector3().subVectors(joints.chest, joints.spine).applyQuaternion(spineTurn).add(spineAt)
  bones.chest.position.copy(chestAt)
  bones.chest.quaternion.copy(chestTurn)
  // La testa resta sullo sguardo; da fermi, senza mirare, dà un'occhiata in giro.
  const glance = body * idle * (1 - aimed) * (motion.action === 'none' && !motion.reach ? 1 : 0) * Math.sin(motion.time * 0.43) * Math.sin(motion.time * 0.19 + 1) * 0.4
  const headTurn = new THREE.Quaternion().setFromAxisAngle(axisY, shoulders * 0.2 + glance).multiply(rotX(-pitch + (lean + crouch * 0.25) * 0.4 + breathe * 0.3, q))
  bones.head.position.subVectors(joints.neck, joints.chest).applyQuaternion(chestTurn).add(chestAt)
  bones.head.quaternion.copy(headTurn)
  // Chi guarda da dentro non vede il proprio casco.
  bones.head.scale.setScalar(motion.eyes ? 1e-3 : 1)

  /* -------------------------------- Braccia -------------------------------- */
  const t = motion.progress
  const weapon = motion.weapon
  // L'arma: dove la tiene il petto, girata verso lo sguardo che il busto non ha già preso.
  const weaponTurn = new THREE.Quaternion().copy(chestTurn).multiply(rotX(-pitch * 0.3 - motion.kick * 0.12, q))
  weaponOut.visible = weapon !== 'none' && !motion.reach && motion.action !== 'heal' && motion.action !== 'plate' && !climbing
  weaponOut.magazine.hidden = false
  if (weapon !== 'none') weaponOut.magazine.position.set(...MAGAZINE_SLOT[weapon])
  if (weapon !== 'none') {
    const hold = HOLD[weapon]
    const sprinting = sprint && motion.action === 'none'
    const place = motion.eyes ? EYES_HOLD[weapon] : hold
    anchor.set(...place.ready)
    if (!sprinting) anchor.lerp(v1.set(...place.aim), aimed)
    anchor.z -= motion.kick * 0.05
    if (sprinting && weapon !== 'pistol') {
      // Di corsa l'arma va di traverso sul petto, canna in basso.
      if (motion.eyes) anchor.set(-0.04, -0.27, 0.32)
      else anchor.set(-0.06, -0.08, 0.16)
      weaponTurn.multiply(q2.setFromAxisAngle(axisY, 0.7)).multiply(rotX(0.5, q))
      // L'arma segue il ritmo della corsa: sale e scende a ogni passo, dondola con le spalle.
      anchor.y += Math.abs(Math.sin(motion.phase)) * 0.035 * bold
      anchor.x += Math.sin(motion.phase) * 0.03 * bold
    }
    if (!motion.eyes) {
      // L'arma va su e giù col corpo, un attimo dopo: due volte per ciclo e un dondolio con le spalle.
      const slack = 1 - 0.85 * aimed
      anchor.y -= Math.cos(2 * motion.phase - 1.3) * 0.01 * walk * (0.5 + gait) * slack
      anchor.x += beat * 0.014 * slack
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
    if (motion.eyes) {
      // Il passo dondola l'arma, lo sguardo la lascia un attimo indietro; in mira quasi si ferma.
      const loose = 1 - 0.8 * (motion.aimed ?? 0)
      anchor.x += (Math.sin(motion.phase) * 0.008 * gait * (motion.calm ? 0.3 : 1) + motion.lag.x) * loose
      anchor.y += (-Math.abs(Math.cos(motion.phase)) * 0.009 * gait * (motion.calm ? 0.3 : 1) + breathe * 0.25 + motion.lag.y) * loose
      weaponTurn.multiply(q2.setFromAxisAngle(axisY, motion.lag.x * 2 * loose)).multiply(rotX(-motion.lag.y * 2 * loose, q))
      weaponOut.position.copy(anchor).add(FIGURE_EYE)
    } else weaponOut.position.copy(anchor).applyQuaternion(chestTurn).add(chestAt)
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
    // Senza arma in mano: braccia che oscillano al contrario delle gambe, distese camminando e piegate correndo.
    for (const k of [0, 1] as const) {
      const s = k === 0 ? 1 : -1
      const swing = -s * beat
      hand[k].set(s * (0.25 - 0.06 * run), -0.52 + 0.24 * run + Math.max(0, swing) * (0.07 + 0.12 * run), 0.04 + 0.12 * run + swing * (0.2 + 0.1 * run)).applyQuaternion(chestTurn).add(chestAt)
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
    if (motion.eyes) for (const k of [0, 1] as const) hand[k].addScaledVector(axisY, 0.3).addScaledVector(axisZ, 0.2)
  }
  if (climbing) {
    // Mano dopo mano sui pioli del mech.
    const reach = Math.sin(motion.phase)
    hand[0].set(0.17, 0.5 + reach * 0.12, 0.2).applyQuaternion(chestTurn).add(chestAt)
    hand[1].set(-0.17, 0.5 - reach * 0.12, 0.2).applyQuaternion(chestTurn).add(chestAt)
    if (motion.eyes) for (const k of [0, 1] as const) hand[k].addScaledVector(axisY, -0.12).addScaledVector(axisZ, 0.24)
  }

  if (motion.reach) for (const k of [0, 1] as const) hand[k].lerp(motion.reach[k].at, motion.reach[k].weight)

  for (const k of [0, 1] as const) {
    const L = k === 0 ? 'L' : 'R'
    const s = k === 0 ? 1 : -1
    const shoulder = new THREE.Vector3().subVectors(joints.shoulder[k], joints.chest).applyQuaternion(chestTurn).add(chestAt)
    // In prima persona la spalla, fuori campo, segue la mano se il braccio non ci arriva.
    const reach = (rest.upperLength[k] + rest.foreLength[k]) * 0.93
    if (motion.eyes && shoulder.distanceTo(hand[k]) > reach) shoulder.lerp(hand[k], 1 - reach / shoulder.distanceTo(hand[k]))
    // Il gomito va in basso, in fuori e un po' indietro.
    pole.set(s * 0.6, -1, -0.35).applyQuaternion(chestTurn)
    solveTwoBone(shoulder, hand[k], rest.upperLength[k], rest.foreLength[k], pole, elbowAt)
    aimBone(bones[`upper${L}`], shoulder, elbowAt, rest.upper[k], chestTurn)
    aimBone(bones[`fore${L}`], elbowAt, hand[k], rest.fore[k], chestTurn)
  }
}

/** Una posa vuota, per chi deve riempirla. */
export function blankMotion(): PilotMotion {
  return { phase: 0, gait: 0, along: 0, across: 0, pitch: 0, weapon: 'carbine', aiming: false, crouch: false, kick: 0, action: 'none', progress: 0, time: 0, airborne: false, rise: 0, landing: 0, calm: false, sit: 0, reach: null, eyes: false, lag: { x: 0, y: 0 }, shuffle: 0, lean: { along: 0, across: 0 } }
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
