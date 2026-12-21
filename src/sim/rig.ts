import { ALL_MOUNTS, getMountAvailability, loadoutClass, resolveLoadout } from '@/data/partsCatalog'
import { DEFAULT_TARGET_DISTANCE, MECH_CLASS_SCALE, PLATFORM_TOP, TARGET_CENTER_Y } from '@/data/bays'
import type { ArmsPart, ChassisPart, LegType, LegsPart, Loadout, MountId, ResolvedLoadout, Vec3 } from '@/types/mecha'
import { solveAim, type AimAngles } from './ballistics'
import type { LegKinematics } from './legKinematics'
import { SKINS, onSide } from '@/data/skins'
import { actuatorAuthority, computeSuspension, type SuspensionSpec } from './suspension'

/* ============================================================================
 * Rig del mecha
 * Unica sorgente di verità per la geometria: da un loadout ricava dove stanno
 * anche, piedi, scafo, spalle, piloni e volate. Modelli 3D, collider, masse,
 * statistiche ed effetti leggono tutti da qui, così non possono divergere.
 *
 * Sistema di riferimento: origine a terra sotto il centro del bacino con la
 * sospensione scarica, +Y in alto, +Z in avanti, sinistra = −X.
 *
 * Scala: i pezzi sono disegnati tutti alla stessa scala di progetto. Il rig
 * restituito è in metri reali (i Titan sono ingranditi); `design` è lo stesso
 * rig alla scala di progetto, quello che usano i modelli 3D dentro un gruppo
 * scalato di `scale`.
 * ========================================================================== */

export type Side = -1 | 1

export interface LegRig {
  index: number
  side: Side
  /** Perno dell'anca. */
  hip: Vec3
  /** Rotazione del piano della gamba attorno a Y. */
  yaw: number
  /** Distanza orizzontale anca → caviglia, nel piano della gamba. */
  reach: number
  kinematics: LegKinematics
  /** Fase del passo, 0-1. */
  gaitPhase: number
  /** Indici dei pad di appoggio che appartengono a questa gamba. */
  pads: number[]
}

export interface PadRig {
  x: number
  z: number
  leg: number
}

export interface SupportRect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface HullRig {
  width: number
  height: number
  depth: number
  bottomY: number
  centerY: number
  deckY: number
  /** Sporgenza della prua oltre la faccia anteriore dello scafo. */
  prowLength: number
  /** Sagoma dello scafo: decide dove la cabina si incassa nel muso. */
  style: ChassisPart['style']
}

export interface ArmRig {
  side: Side
  /** Perno della spalla nel sistema del telaio. */
  pivot: Vec3
  upperLength: number
  foreLength: number
  /** Angoli dei due segmenti dalla verticale verso +Z, radianti. */
  upperAngle: number
  foreAngle: number
  /** Gomito e perno dell'arma, relativi al perno della spalla. */
  elbow: Vec3
  weaponPivot: Vec3
}

export type MountCarrier = 'hull' | 'leftArm' | 'rightArm'

export interface MountRig {
  /** Perno dell'arma nel sistema del telaio. */
  position: Vec3
  available: boolean
  carrier: MountCarrier
  /** Brandeggio che porta la volata sul bersaglio di collaudo. */
  aim: AimAngles
}

export interface FootRig {
  length: number
  width: number
  /** Distanza caviglia → punta e caviglia → sperone, lungo Z della gamba. */
  toe: number
  heel: number
}

export interface MechRig {
  legType: LegType | null
  hipHeight: number
  hull: HullRig
  /** Centro del reattore, nel vano motore interno. */
  reactor: Vec3
  legs: LegRig[]
  pads: PadRig[]
  support: SupportRect
  foot: FootRig
  arms: ArmRig[]
  mounts: Record<MountId, MountRig>
  suspension: SuspensionSpec | null
  totalMass: number
  /** Punto di mira del poligono, nel sistema del telaio a riposo. */
  aimPoint: Vec3
  height: number
  /** Metri reali per unità di progetto (1 per la classe standard). */
  scale: number
  /** Lo stesso rig alla scala di progetto, per i modelli 3D. */
  design: MechRig
}

/* -------------------------------------------------------------------------- */
/* Costanti di progetto                                                       */
/* -------------------------------------------------------------------------- */

const FALLBACK_HULL: Vec3 = [1.8, 1.6, 1.1]
const FALLBACK_HIP_HEIGHT = 2.2
/** Spessore dell'anello di rotazione tra bacino e scafo. */
const WAIST_HEIGHT = 0.2
/** Quota del perno di spalla lungo l'altezza dello scafo (0 = fondo, 1 = ponte). */
const SHOULDER_LEVEL = 0.7
const SHOULDER_OUTSET = 0.34
/** I piloni dorsali alzano le armi sopra gli spallacci. */
const PYLON_HEIGHT = 0.42
const PYLON_INSET = 0.33
const PYLON_INSET_WIDE = 0.43
const ARM_UPPER_ANGLE = -0.17
const ARM_FORE_ANGLE = 1.36
/** L'arma del braccio è appesa sotto l'avambraccio. */
const ARM_WEAPON_DROP = 0.34

const PROW_LENGTH: Record<ChassisPart['style'], number> = {
  bastion: 0.55,
  stiletto: 0.95,
  colossus: 0.45,
  warden: 0.6,
  // Stessa sporgenza del colossus: la cittadella cambia la sagoma, non le misure.
  citadel: 0.45,
  // Muso lungo e affilato del predone, prua corta della bordata, sperone dello sfondatore.
  harrier: 1.1,
  broadside: 0.4,
  breacher: 0.85,
  // Lo scafo importato ha il suo muso: la prua serve solo a mettere la cabina sul davanti.
  model: 0.5
}

const BIPED_HIP_SPREAD = 0.36
const BIPED_FOOT_CENTER_Z = 0.1
/** La caviglia sta dietro il centro del piede: dita lunghe, sperone corto. */
const BIPED_ANKLE_SETBACK = 0.15
const QUAD_HIP: [number, number] = [0.62, 0.55]
const TRACK_POD_HALF_WIDTH = 0.45

function direction(angle: number, length: number): Vec3 {
  return [0, -Math.cos(angle) * length, Math.sin(angle) * length]
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

/* -------------------------------------------------------------------------- */
/* Locomozione                                                                */
/* -------------------------------------------------------------------------- */

interface Undercarriage {
  legs: LegRig[]
  pads: PadRig[]
  support: SupportRect
  foot: FootRig
}

function bipedUndercarriage(part: LegsPart): Undercarriage {
  const { hipHeight: h, supportWidth: sw, supportDepth: sd } = part
  const skin = part.skin ? SKINS[part.skin].legs : undefined
  const hipX = skin?.hipX ?? sw * BIPED_HIP_SPREAD
  const ankleZ = skin?.ankleZ ?? BIPED_FOOT_CENTER_Z - sd * BIPED_ANKLE_SETBACK
  // Zampa inversa: coscia che scende all'indietro, stinco lungo in avanti, garretto quasi dritto.
  // Gambe importate: le articolazioni del modello.
  const kinematics: LegKinematics = skin
    ? skin.kinematics
    : part.legType === 'reverse'
      ? { thigh: h * 0.42, shin: h * 0.52, meta: h * 0.2, metaPitch: 1.3, ankleHeight: 0.2, bend: -1 }
      : { thigh: h * 0.44, shin: h * 0.44, meta: h * 0.3, metaPitch: 1.08, ankleHeight: 0.22 }
  const toeZ = skin?.toeZ ?? BIPED_FOOT_CENTER_Z + sd / 2
  const heelZ = skin?.heelZ ?? BIPED_FOOT_CENTER_Z - sd / 2

  const legs: LegRig[] = []
  const pads: PadRig[] = []
  for (const side of [-1, 1] as Side[]) {
    const index = legs.length
    pads.push({ x: (side * sw) / 2, z: toeZ, leg: index }, { x: (side * sw) / 2, z: heelZ, leg: index })
    legs.push({
      index,
      side,
      hip: [side * hipX, h, 0],
      yaw: 0,
      reach: ankleZ,
      kinematics,
      gaitPhase: side === -1 ? 0 : 0.5,
      pads: [pads.length - 2, pads.length - 1]
    })
  }
  return {
    legs,
    pads,
    support: { minX: -sw / 2, maxX: sw / 2, minZ: heelZ, maxZ: toeZ },
    foot: { length: sd, width: (sw / 2 - hipX) * 2, toe: toeZ - ankleZ, heel: ankleZ - heelZ }
  }
}

function quadUndercarriage(part: LegsPart): Undercarriage {
  const { hipHeight: h, supportWidth: sw, supportDepth: sd } = part
  // Quattro zampe importate: anche, piedi e catene sono quelli del modello, gamba per gamba.
  const skin = part.skin ? SKINS[part.skin] : undefined
  const defaults: LegKinematics = { thigh: h * 0.51, shin: h * 0.78, meta: h * 0.15, metaPitch: 1.4, ankleHeight: 0.2 }
  const legs: LegRig[] = []
  const pads: PadRig[] = []
  for (const front of [1, -1]) {
    for (const side of [-1, 1] as Side[]) {
      const index = legs.length
      const model = skin?.quad?.[index]
      const kinematics = model?.kinematics ?? defaults
      const hip: Vec3 = model ? [model.hip[0], h, model.hip[1]] : [side * QUAD_HIP[0], h, front * QUAD_HIP[1]]
      const footX = model ? model.foot[0] : (side * sw) / 2
      const footZ = model ? model.foot[1] : (front * sd) / 2
      pads.push({ x: footX, z: footZ, leg: index })
      legs.push({
        index,
        side,
        hip,
        yaw: Math.atan2(footX - hip[0], footZ - hip[2]),
        reach: Math.hypot(footX - hip[0], footZ - hip[2]),
        kinematics,
        // Trotto: le diagonali si muovono insieme.
        gaitPhase: side * front > 0 ? 0 : 0.5,
        pads: [index]
      })
    }
  }
  return {
    legs,
    pads,
    support: { minX: -sw / 2, maxX: sw / 2, minZ: -sd / 2, maxZ: sd / 2 },
    foot: skin?.quadFoot ?? { length: 0.9, width: 0.7, toe: 0.45, heel: 0.45 }
  }
}

function tracksUndercarriage(part: LegsPart): Undercarriage {
  const { supportWidth: sw, supportDepth: sd } = part
  const pads: PadRig[] = []
  for (const [leg, side] of [-1, 1].entries()) {
    for (const z of [-sd / 2, 0, sd / 2]) pads.push({ x: (side * sw) / 2, z, leg })
  }
  // I cingoli non hanno articolazioni: le due "gambe" servono solo al canale di posa.
  const kinematics: LegKinematics = { thigh: 0, shin: 0, meta: 0, metaPitch: 0, ankleHeight: 0 }
  const legs: LegRig[] = ([-1, 1] as Side[]).map((side, index) => ({
    index,
    side,
    hip: [side * (sw / 2 - TRACK_POD_HALF_WIDTH), part.hipHeight, 0],
    yaw: 0,
    reach: 0,
    kinematics,
    gaitPhase: 0,
    pads: [index * 3, index * 3 + 1, index * 3 + 2]
  }))
  return {
    legs,
    pads,
    support: { minX: -sw / 2, maxX: sw / 2, minZ: -sd / 2, maxZ: sd / 2 },
    foot: { length: sd, width: TRACK_POD_HALF_WIDTH * 2, toe: sd / 2, heel: sd / 2 }
  }
}

function buildUndercarriage(part: LegsPart | undefined): Undercarriage {
  if (!part) {
    return {
      legs: [],
      pads: [],
      support: { minX: -0.4, maxX: 0.4, minZ: -0.4, maxZ: 0.4 },
      foot: { length: 0.8, width: 0.4, toe: 0.4, heel: 0.4 }
    }
  }
  if (part.legType === 'quad') return quadUndercarriage(part)
  if (part.legType === 'tracks') return tracksUndercarriage(part)
  return bipedUndercarriage(part)
}

/* -------------------------------------------------------------------------- */
/* Scafo, braccia, armi                                                       */
/* -------------------------------------------------------------------------- */

function buildArm(side: Side, arms: ArmsPart, hull: HullRig, chassis: ChassisPart | undefined): ArmRig {
  const upperLength = arms.length * 0.46
  const foreLength = arms.length * 0.46
  const elbow = direction(ARM_UPPER_ANGLE, upperLength)
  const alongForearm = direction(ARM_FORE_ANGLE, foreLength * 0.3)
  // Scafo importato: la spalla sta dove la mette il modello, alzata o abbassata con lo scafo.
  const skinHull = chassis?.skin ? SKINS[chassis.skin] : undefined
  const pivot: Vec3 = skinHull
    ? add(onSide(skinHull.shoulder, side), [0, hull.bottomY - skinHull.bottomY, 0])
    : [side * (hull.width / 2 + SHOULDER_OUTSET), hull.bottomY + hull.height * SHOULDER_LEVEL, 0]
  // Braccia importate: l'arma è appesa al perno del modello, non sotto un avambraccio.
  const gun = arms.skin ? onSide(SKINS[arms.skin].gun, side) : undefined // il perno c'è sempre; il pezzo `gun` solo se il modello ha l'arma
  return {
    side,
    pivot,
    upperLength,
    foreLength,
    upperAngle: ARM_UPPER_ANGLE,
    foreAngle: ARM_FORE_ANGLE,
    elbow: gun ? [gun[0] / 2, gun[1] / 2, gun[2] / 2] : elbow,
    weaponPivot: gun ?? add(add(elbow, alongForearm), [0, -ARM_WEAPON_DROP, 0])
  }
}

function totalMassOf(resolved: ResolvedLoadout): number {
  const structural = [resolved.chassis, resolved.legs, resolved.arms, resolved.reactor, resolved.electronics]
  const weapons = ALL_MOUNTS.map((mount) => resolved.weapons[mount])
  return [...structural, ...weapons].reduce((sum, part) => sum + (part?.weight ?? 0), 0)
}

export function powerBudget(resolved: ResolvedLoadout): { output: number; draw: number } {
  const consumers = [resolved.chassis, resolved.legs, resolved.arms, resolved.electronics, ...ALL_MOUNTS.map((mount) => resolved.weapons[mount])]
  return {
    output: resolved.reactor?.power ?? 0,
    draw: consumers.reduce((sum, part) => sum + Math.abs(part?.power ?? 0), 0)
  }
}

interface Geometry {
  legType: LegType | null
  hipHeight: number
  hull: HullRig
  reactor: Vec3
  legs: LegRig[]
  pads: PadRig[]
  support: SupportRect
  foot: FootRig
  arms: ArmRig[]
  mountPositions: Record<MountId, Vec3>
  height: number
}

/** Geometria alla scala di progetto dei pezzi (classe standard = scala reale). */
function designGeometry(resolved: ResolvedLoadout): Geometry {
  const { chassis, legs, arms } = resolved
  const [width, height, depth] = chassis?.silhouette.torso ?? FALLBACK_HULL
  const hipHeight = legs?.hipHeight ?? FALLBACK_HIP_HEIGHT

  const bottomY = hipHeight + WAIST_HEIGHT
  const hull: HullRig = {
    width,
    height,
    depth,
    bottomY,
    centerY: bottomY + height / 2,
    deckY: bottomY + height,
    prowLength: depth * PROW_LENGTH[chassis?.style ?? 'bastion'],
    style: chassis?.style ?? 'bastion'
  }

  const armRigs = arms ? ([-1, 1] as Side[]).map((side) => buildArm(side, arms, hull, chassis)) : []
  // La bordata porta le armi dorsali sulle ali dello scafo, larghe sui fianchi.
  const inset = chassis?.style === 'broadside' ? PYLON_INSET_WIDE : PYLON_INSET
  // Lo scafo importato ha le sue armi dorsali: il perno è quello del modello.
  const skinHull = chassis?.skin ? SKINS[chassis.skin] : undefined
  const pylon = (side: Side): Vec3 =>
    skinHull ? add(onSide(skinHull.pod, side), [0, bottomY - skinHull.bottomY, 0]) : [side * width * inset, hull.deckY + PYLON_HEIGHT, -depth * 0.1]
  const hand = (side: Side): Vec3 => {
    const arm = armRigs.find((entry) => entry.side === side)
    return arm ? add(arm.pivot, arm.weaponPivot) : [side * (width / 2 + SHOULDER_OUTSET), hull.centerY, 0.4]
  }

  return {
    legType: legs?.legType ?? null,
    hipHeight,
    hull,
    // Dentro lo scafo, dietro la cabina: da fuori si vedono solo i portelli del vano motore.
    reactor: [0, bottomY + height * 0.5, -depth * 0.22],
    ...buildUndercarriage(legs),
    arms: armRigs,
    mountPositions: { leftShoulder: pylon(-1), rightShoulder: pylon(1), leftHand: hand(-1), rightHand: hand(1) },
    height: hull.deckY + 0.9
  }
}

function scaleVec(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s]
}

/** Ingrandisce tutte le lunghezze; angoli e fasi restano quelli di progetto. */
function scaleGeometry(g: Geometry, s: number): Geometry {
  if (s === 1) return g
  const { hull, support, foot } = g
  return {
    legType: g.legType,
    hipHeight: g.hipHeight * s,
    hull: {
      width: hull.width * s,
      height: hull.height * s,
      depth: hull.depth * s,
      bottomY: hull.bottomY * s,
      centerY: hull.centerY * s,
      deckY: hull.deckY * s,
      prowLength: hull.prowLength * s,
      style: hull.style
    },
    reactor: scaleVec(g.reactor, s),
    legs: g.legs.map((leg) => ({
      ...leg,
      hip: scaleVec(leg.hip, s),
      reach: leg.reach * s,
      kinematics: {
        ...leg.kinematics,
        thigh: leg.kinematics.thigh * s,
        shin: leg.kinematics.shin * s,
        meta: leg.kinematics.meta * s,
        ankleHeight: leg.kinematics.ankleHeight * s
      }
    })),
    pads: g.pads.map((pad) => ({ ...pad, x: pad.x * s, z: pad.z * s })),
    support: { minX: support.minX * s, maxX: support.maxX * s, minZ: support.minZ * s, maxZ: support.maxZ * s },
    foot: { length: foot.length * s, width: foot.width * s, toe: foot.toe * s, heel: foot.heel * s },
    arms: g.arms.map((arm) => ({
      ...arm,
      pivot: scaleVec(arm.pivot, s),
      upperLength: arm.upperLength * s,
      foreLength: arm.foreLength * s,
      elbow: scaleVec(arm.elbow, s),
      weaponPivot: scaleVec(arm.weaponPivot, s)
    })),
    mountPositions: {
      leftShoulder: scaleVec(g.mountPositions.leftShoulder, s),
      rightShoulder: scaleVec(g.mountPositions.rightShoulder, s),
      leftHand: scaleVec(g.mountPositions.leftHand, s),
      rightHand: scaleVec(g.mountPositions.rightHand, s)
    },
    height: g.height * s
  }
}

const MOUNT_CARRIER: Record<MountId, MountCarrier> = {
  leftShoulder: 'hull',
  rightShoulder: 'hull',
  leftHand: 'leftArm',
  rightHand: 'rightArm'
}

export interface RigOptions {
  /** Distanza del bersaglio di collaudo davanti al mecha, metri. */
  targetDistance?: number
}

export function computeMechRig(
  loadout: Loadout,
  resolved: ResolvedLoadout = resolveLoadout(loadout),
  { targetDistance = DEFAULT_TARGET_DISTANCE }: RigOptions = {}
): MechRig {
  const scale = MECH_CLASS_SCALE[loadoutClass(resolved)] * (resolved.chassis?.frameScale ?? 1)
  const drawn = designGeometry(resolved)
  const built = scaleGeometry(drawn, scale)

  const totalMass = totalMassOf(resolved)
  const power = powerBudget(resolved)
  const suspension = resolved.legs
    ? computeSuspension(resolved.legs, totalMass, actuatorAuthority(power.output, power.draw), scale)
    : null
  const aimPoint: Vec3 = [0, TARGET_CENTER_Y - PLATFORM_TOP + (suspension?.staticSag ?? 0), targetDistance]

  // La soluzione di tiro si calcola sulle misure reali; gli angoli valgono anche per il disegno.
  const available = getMountAvailability(loadout)
  const aims = Object.fromEntries(
    ALL_MOUNTS.map((id) => {
      const weapon = resolved.weapons[id]
      return [id, weapon ? solveAim(built.mountPositions[id], aimPoint, weapon, scale) : { yaw: 0, elevation: 0 }]
    })
  ) as Record<MountId, AimAngles>

  const assemble = (g: Geometry, rigScale: number): Omit<MechRig, 'design'> => {
    const { mountPositions, ...geometry } = g
    return {
      ...geometry,
      mounts: Object.fromEntries(
        ALL_MOUNTS.map((id) => [id, { position: mountPositions[id], available: available[id], carrier: MOUNT_CARRIER[id], aim: aims[id] }])
      ) as Record<MountId, MountRig>,
      suspension,
      totalMass,
      aimPoint,
      scale: rigScale
    }
  }

  const rig = assemble(built, scale) as MechRig
  if (scale === 1) {
    rig.design = rig
  } else {
    const design = assemble(drawn, 1) as MechRig
    design.design = design
    rig.design = design
  }
  return rig
}

/** Posizione nel sistema del telaio del punto in cui "si vede" uno slot (per gli effetti). */
export function slotAnchor(rig: MechRig, slot: MountId | 'chassis' | 'legs' | 'arms' | 'reactor' | 'electronics'): Vec3 {
  switch (slot) {
    case 'electronics':
      return [0, rig.hull.deckY + 0.3, rig.hull.depth * 0.1]
    case 'chassis':
      return [0, rig.hull.centerY, rig.hull.depth / 2]
    case 'legs':
      return [0, rig.hipHeight * 0.5, 0]
    case 'arms':
      return rig.arms[0] ? add(rig.arms[0].pivot, [0, -0.3, 0]) : [0, rig.hull.centerY, 0]
    case 'reactor':
      return rig.reactor
    default:
      return rig.mounts[slot].position
  }
}

/** Cabina di pilotaggio: dove sta sul muso e quanto è grande, nel sistema dello scafo. */
export interface CockpitFrame {
  position: Vec3
  span: number
  length: number
  rise: number
}

/**
 * Dove si incassa la cabina, per sagoma di scafo: `forward` è la quota della prua
 * (0 la faccia anteriore dello scafo, 1 la punta), `up` la quota dell'altezza dello
 * scafo a cui sta la base. La base resta dentro la superficie dello scafo, così la
 * cabina ne esce come una parte sola: sopra il naso nei caccia, sul muso tozzo nella
 * cupola, dentro il tamburo nella torretta, sulla plancia rialzata nella cittadella.
 */
const COCKPIT_SEAT: Record<ChassisPart['style'], { forward: number; up: number }> = {
  bastion: { forward: 0.5, up: 0.46 },
  stiletto: { forward: 0.3, up: 0.5 },
  colossus: { forward: 0.38, up: 0.5 },
  warden: { forward: 0.12, up: 0.42 },
  citadel: { forward: 0.32, up: 0.5 },
  harrier: { forward: 0.26, up: 0.52 },
  broadside: { forward: 0.3, up: 0.38 },
  breacher: { forward: 0.1, up: 0.56 },
  model: { forward: 0.9, up: 0.55 }
}

/**
 * La cabina sta sul davanti dello scafo, sotto le armi dorsali: è la faccia del
 * mech. Il modello la disegna qui e la camera in prima persona ci si siede dentro.
 */
export function cockpitFrame(hull: MechRig['hull']): CockpitFrame {
  const span = hull.width * 0.46
  const length = hull.depth * 0.4 + hull.prowLength * 0.5
  const rise = hull.height * 0.4
  const seat = COCKPIT_SEAT[hull.style]
  return { position: [0, hull.bottomY + hull.height * seat.up, hull.depth / 2 + hull.prowLength * seat.forward], span, length, rise }
}
