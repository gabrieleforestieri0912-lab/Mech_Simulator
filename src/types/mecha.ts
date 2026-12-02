/* ============================================================================
 * AEGIS FOUNDRY — Domain model
 * Every physical/economic property used by the simulator is typed here.
 * All masses are kg, energy values are MW, distances are metres (1 unit = 1 m).
 * ========================================================================== */

export type Vec3 = [number, number, number]

export type PartCategory = 'chassis' | 'legs' | 'arms' | 'weapon' | 'reactor'
export type PartTier = 'I' | 'II' | 'III' | 'IV'

export type LegType = 'biped' | 'quad' | 'tracks'
export type WeaponClass = 'ballistic' | 'missile' | 'melee' | 'energy'
export type WeaponVisual = 'rail' | 'gatling' | 'missile' | 'plasma' | 'blade' | 'cannon' | 'laser' | 'mortar'
export type ArmStyle = 'heavy' | 'medium' | 'light' | 'brawler'
export type ChassisStyle = 'bastion' | 'stiletto' | 'colossus' | 'warden'

export type PaintScheme = 'gunmetal' | 'arctic' | 'crimson' | 'olive' | 'void' | 'desert'

/** The four weapon attachment points exposed by a chassis + arm pair. */
export type MountId = 'leftShoulder' | 'rightShoulder' | 'leftHand' | 'rightHand'
export type EquipSlot = MountId | 'chassis' | 'legs' | 'arms' | 'reactor'
export type BayId = 1 | 2 | 3 | 4 | 5

export interface PaintDefinition {
  id: PaintScheme
  name: string
  primary: string
  secondary: string
  dark: string
  accent: string
  glow: string
  roughness: number
  metalness: number
}

/* -------------------------------------------------------------------------- */
/* Parts                                                                      */
/* -------------------------------------------------------------------------- */

export interface BasePart {
  id: string
  name: string
  manufacturer: string
  category: PartCategory
  tier: PartTier
  description: string
  /** Total mass in kg (for paired parts this is the mass of the pair). */
  weight: number
  /** Signed MW: negative = consumption, positive = generation (reactors). */
  power: number
  /** Structural integrity in HP. */
  armor: number
  /** Recoil energy rating (weapons mostly). */
  recoil: number
  cost: number
  accent?: string
  emissive?: string
}

export interface HardpointDef {
  id: MountId
  label: string
  /** Local mount position on the chassis root. */
  position: Vec3
  rotation: Vec3
  accepts: PartCategory[]
  size: 'light' | 'medium' | 'heavy'
}

export interface ChassisSilhouette {
  torso: Vec3
  hipWidth: number
  shoulderY: number
  head: 'visor' | 'sensor' | 'command'
}

export interface ChassisPart extends BasePart {
  category: 'chassis'
  hardpoints: HardpointDef[]
  silhouette: ChassisSilhouette
  style: ChassisStyle
  /** Armour plating material roughness hint for the procedural renderer. */
  plating: number
}

export interface LegsPart extends BasePart {
  category: 'legs'
  legType: LegType
  /** Maximum supported total mass, kg. */
  maxLoad: number
  /** Factory stability rating, 0-100. */
  stability: number
  /** Vertical distance from ground to the hip joint. */
  hipHeight: number
  supportWidth: number
  supportDepth: number
  stride: number
}

export interface ArmsPart extends BasePart {
  category: 'arms'
  style: ArmStyle
  /** One ranged/melee hardpoint per hand. */
  weaponSlotsPerArm: number
  length: number
  /** 0-1, how much firing recoil the arm assembly absorbs. */
  recoilAbsorb: number
}

export interface WeaponPart extends BasePart {
  category: 'weapon'
  weaponClass: WeaponClass
  visual: WeaponVisual
  damage: number
  /** Shots per second. */
  rateOfFire: number
  /** m/s (scaled for readability in the hangar range). */
  projectileSpeed: number
  range: number
  /** Impulse applied to the mecha on every shot. */
  recoilImpulse: number
  barrelLength: number
  tracerColor: string
  blastRadius: number
}

export interface ReactorPart extends BasePart {
  category: 'reactor'
  heat: number
  coreColor: string
  /** Seconds for a full reactor spin-up. */
  spinUp: number
}

export type Part = ChassisPart | LegsPart | ArmsPart | WeaponPart | ReactorPart

/* -------------------------------------------------------------------------- */
/* Loadout                                                                    */
/* -------------------------------------------------------------------------- */

export interface Loadout {
  chassisId: string
  legsId: string
  armsId: string
  reactorId: string
  weapons: Partial<Record<MountId, string | null>>
  paint: PaintScheme
  callsign: string
  role: string
}

export interface LastEquip {
  slot: EquipSlot
  partId: string
  tick: number
}

export interface BayState {
  id: BayId
  loadout: Loadout
  testMode: boolean
  engineOn: boolean
  fireTick: number
  stressTick: number
  targetHp: number
  targetHitTick: number
  lastEquip: LastEquip | null
}

/* -------------------------------------------------------------------------- */
/* Derived statistics                                                         */
/* -------------------------------------------------------------------------- */

export interface ResolvedLoadout {
  chassis?: ChassisPart
  legs?: LegsPart
  arms?: ArmsPart
  reactor?: ReactorPart
  weapons: Partial<Record<MountId, WeaponPart>>
}

export type WarningSeverity = 'info' | 'warning' | 'critical'

export interface BuildWarning {
  id: string
  severity: WarningSeverity
  message: string
}

export interface MountInfo {
  id: MountId
  label: string
  short: string
  available: boolean
  weapon?: WeaponPart
}

export interface BuildStats {
  totalWeight: number
  maxLoad: number
  loadRatio: number
  powerDraw: number
  powerOutput: number
  powerBalance: number
  totalArmor: number
  totalRecoil: number
  stability: number
  balance: number
  com: Vec3
  supportWidth: number
  supportDepth: number
  isOverweight: boolean
  powerDeficit: boolean
  weaponCount: number
  height: number
  warnings: BuildWarning[]
  mounts: MountInfo[]
}

/* -------------------------------------------------------------------------- */
/* UI / telemetry                                                             */
/* -------------------------------------------------------------------------- */

export type LogLevel = 'info' | 'success' | 'warning' | 'critical'

export interface LogEntry {
  id: number
  time: string
  level: LogLevel
  message: string
}

export interface Toast {
  id: number
  level: LogLevel
  message: string
}

export type CameraMode = 'bay' | 'overview'

export interface BayLayout {
  id: BayId
  name: string
  sector: string
  position: Vec3
  yaw: number
}

export interface ProjectileEvent {
  origin: Vec3
  direction: Vec3
  speed: number
  damage: number
  color: string
  size: number
  kind: WeaponClass
}

export interface ImpactEvent {
  position: Vec3
  color: string
  scale?: number
  damage?: number
  target?: boolean
}
