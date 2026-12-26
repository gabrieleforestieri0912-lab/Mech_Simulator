/* ============================================================================
 * MECH SIMULATOR — Domain model
 * Every physical/economic property used by the simulator is typed here.
 * All masses are kg, energy values are MW, distances are metres (1 unit = 1 m).
 * ========================================================================== */

export type Vec3 = [number, number, number]

export type PartCategory = 'chassis' | 'legs' | 'arms' | 'weapon' | 'reactor' | 'electronics'
export type PartTier = 'I' | 'II' | 'III' | 'IV'

/** `reverse`: bipede a zampa inversa, col ginocchio che piega all'indietro. */
export type LegType = 'biped' | 'reverse' | 'quad' | 'tracks'
export type WeaponClass = 'ballistic' | 'missile' | 'melee' | 'energy' | 'shield'
/**
 * Un'arma è una combinazione di pezzi del kit (`assets/models/weapons.glb`): gli attacchi
 * sono uguali per tutti, quindi ogni combinazione si monta. Un'arma nuova è una riga qui.
 */
export interface WeaponKit {
  receiver: 'light' | 'heavy' | 'energy' | 'cradle' | 'breech' | 'turret' | 'twin'
  /** Canna, che si allunga a `barrelLength`, o lanciatore intero (da montare su `cradle`). */
  barrel:
    | 'rotary' | 'auto' | 'heavy' | 'rail' | 'plasma' | 'laser' | 'lance' | 'blade'
    | 'triple' | 'quad' | 'duo' | 'siege' | 'gemini'
    | 'six' | 'eight' | 'mortar' | 'honeycomb' | 'ram'
  tip?: 'brake' | 'flash' | 'rail' | 'emitter' | 'nozzle'
  feed?: 'drum' | 'box' | 'belt' | 'tanks' | 'cells'
  optic?: 'scope' | 'ball' | 'range'
}
/** Taglia di un'arma e di un attacco: un attacco regge armi della sua taglia o più piccole. */
export type WeaponSize = 'light' | 'medium' | 'heavy'
export type DamageType = 'kinetic' | 'explosive' | 'energy'
export type ArmStyle = 'heavy' | 'medium' | 'light' | 'brawler'
/** Ogni scafo è un modello 3D intero (vedi `skin`). */
export type ChassisStyle = 'model'

/** Modello 3D di un mech, diviso nei pezzi rigidi del rig (`data/skins.ts`). */
type ReplacedSkin = 'ironclad' | 'battle' | 'tl22' | 'military' | 'camo' | 'pvo' | 'ragno3'
export type SkinId = ReplacedSkin | 'tempra' | 'araldo' | 'medusa' | 'demolitore' | 'falcata' | 'scorpione' | 'grifone' | `${ReplacedSkin}-storico` | `progetto-${string}`

export type PaintScheme = 'gunmetal' | 'arctic' | 'crimson' | 'olive' | 'void' | 'desert'

/** The four weapon attachment points exposed by a chassis + arm pair. */
export type MountId = 'leftShoulder' | 'rightShoulder' | 'leftHand' | 'rightHand'
export type EquipSlot = MountId | 'chassis' | 'legs' | 'arms' | 'reactor' | 'electronics'
export type BayId = 1 | 2 | 3 | 4 | 5 | 6

/**
 * Classe di telaio. I pezzi Titan sono disegnati alla stessa scala di progetto
 * degli altri e ingranditi dal rig: non sono intercambiabili con quelli standard.
 */
export type MechClass = 'standard' | 'titan'

export interface PaintDefinition {
  /** Una livrea (`PaintScheme`) o una finitura d'arma. */
  id: string
  name: string
  primary: string
  secondary: string
  dark: string
  /** Tinta delle marcature verniciate. */
  accent: string
  /** Colore delle ottiche dei sensori. */
  lens: string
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
  cost: number
  /** Assente = standard. */
  mechClass?: MechClass
  /** Arriva solo montato su un mech del catalogo: l'arsenale non lo propone. */
  catalogOnly?: true
}

/** Dorsal weapon pylon. Its position is derived by the rig, not stored here. */
export interface HardpointDef {
  id: MountId
  label: string
  accepts: PartCategory[]
  size: 'light' | 'medium' | 'heavy'
}

export interface ChassisSilhouette {
  /** Hull envelope: width (X), height (Y), depth (Z) in metres. */
  torso: Vec3
  head: 'visor' | 'sensor' | 'command'
}

export interface ChassisPart extends BasePart {
  category: 'chassis'
  /** Grandezza di tutta la macchina rispetto alla sua classe; assente = 1. */
  frameScale?: number
  hardpoints: HardpointDef[]
  silhouette: ChassisSilhouette
  style: ChassisStyle
  /** Lo scafo e i perni di spalle e armi dorsali vengono da questo modello. */
  skin?: SkinId
}

export interface LegsPart extends BasePart {
  category: 'legs'
  legType: LegType
  /** Maximum supported total mass, kg. */
  maxLoad: number
  /** Factory stability rating, 0-100. Drives the suspension damping ratio. */
  stability: number
  /** Vertical distance from ground to the hip joint (unloaded). */
  hipHeight: number
  /** Footprint of the contact pads (outer edge to outer edge), metres. */
  supportWidth: number
  supportDepth: number
  /** Cosce, stinchi e piedi vengono da questo modello, con le sue articolazioni. */
  skin?: SkinId
}

export interface ArmsPart extends BasePart {
  category: 'arms'
  style: ArmStyle
  /** Shoulder pivot to wrist, metres. */
  length: number
  /** 0-1, damping ratio of the shoulder servo: how quickly a recoil kick dies out. */
  recoilAbsorb: number
  /** Le braccia e il perno dell'arma vengono da questo modello. */
  skin?: SkinId
}

export interface WeaponPart extends BasePart {
  category: 'weapon'
  weaponClass: WeaponClass
  /** Arma importata: la forma è quella del file, non del `kit` (`data/progetti.ts`). */
  progetto?: SkinId
  /** I pezzi di cui è fatta; `shield` è lo scudo, un pezzo solo che non spara. */
  kit: WeaponKit | 'shield'
  damage: number
  /** Shots per second. */
  rateOfFire: number
  /** On-screen tracer speed, m/s (scaled down so the flight is readable in the range). */
  projectileSpeed: number
  range: number
  /** Mass of a single projectile, kg. Zero for beams and blades. */
  projectileMass: number
  /** Real muzzle velocity, m/s. Recoil momentum per shot = projectileMass × muzzleVelocity. */
  muzzleVelocity: number
  barrelLength: number
  tracerColor: string
  blastRadius: number
  /** Taglia; assente = ricavata dal peso (vedi `weaponSize`). */
  size?: WeaponSize
  damageType?: DamageType
  /** Colpi per caricatore e secondi di ricarica; assenti = ricavati dalla cadenza. */
  magazine?: number
  reload?: number
  /** Dopo `after` secondi di fuoco continuo la cadenza si moltiplica per `factor`. */
  spinUp?: { after: number; factor: number }
  /** Pallettoni per colpo, e distanze (unità) fino a cui fanno pieno danno e oltre cui non ne fanno più. */
  pellets?: number
  falloff?: [number, number]
  /** Proiettili lanciati insieme a ogni pressione del grilletto. */
  salvo?: number
  /** I missili inseguono l'ostile agganciato; `needsLock`: senza aggancio non partono. */
  homing?: boolean
  needsLock?: boolean
  /** Tiro a parabola: sale e ricade sul punto mirato, non sotto `minRange`. */
  arc?: boolean
  minRange?: number
  /** Moltiplicatore del danno contro gli scudi. */
  shieldBonus?: number
  /** Oltre `from` unità il danno si moltiplica per `factor`. */
  longRange?: { from: number; factor: number }
  /** Punti dello scudo: assorbe i colpi cinetici ed esplosivi che arrivano dal davanti. */
  shield?: number
  /** Getto di fiamme: niente tracciante, il colpo vive solo fino alla gittata. */
  flame?: boolean
  /**
   * Colpo a carica: fa pieno danno se dall'ultimo sono passati almeno `time` secondi,
   * altrimenti in proporzione, mai sotto la quota `min`.
   */
  charge?: { time: number; min: number }
  /** Granata a grappolo: in discesa si apre in `count` bombette sparse entro `spread` unità. */
  cluster?: { count: number; spread: number }
}

export interface ReactorPart extends BasePart {
  category: 'reactor'
  heat: number
  coreColor: string
  /** Seconds for a full reactor spin-up. */
  spinUp: number
}

/** Aspetto del gruppo sensori sullo scafo. */
export type ElectronicsStyle = 'mast' | 'dome' | 'array'

/**
 * Elettronica di bordo: radar, telemetro laser, calcolatore di tiro,
 * stabilizzazione delle armi e guerra elettronica in un solo modulo.
 */
export interface ElectronicsPart extends BasePart {
  category: 'electronics'
  style: ElectronicsStyle
  /** Portata del radar, m: oltre, gli ostili non compaiono su bussola e minimappa. */
  sensorRange: number
  /** Errore del telemetro laser, quota della distanza (0,01 = 1%). */
  rangingError: number
  /** Stabilizzazione delle armi in marcia, 0-1: quanto della dispersione da movimento annulla. */
  stabilization: number
  /** Disturbo elettronico, 0-1: allarga l'errore di mira degli ostili. */
  ecm: number
  /** Canali del collegamento dati con la base. */
  datalink: number
  /** Cablaggio, km: serve alla distinta e alla scheda. */
  wiring: number
}

export type Part = ChassisPart | LegsPart | ArmsPart | WeaponPart | ReactorPart | ElectronicsPart

/* -------------------------------------------------------------------------- */
/* Loadout                                                                    */
/* -------------------------------------------------------------------------- */

export interface Loadout {
  chassisId: string
  legsId: string
  armsId: string
  reactorId: string
  /** Elettronica di bordo. I salvataggi precedenti non l'hanno: la riempie `withElectronics`. */
  electronicsId: string
  weapons: Partial<Record<MountId, string | null>>
  paint: PaintScheme
  callsign: string
  role: string
  /** Chi lo pilota. Lo tiene allineato lo store dell'equipaggio; assente = nessun bonus. */
  pilotId?: string
  /** Cambia quando cambiano i livelli dei pezzi o del pilota: fa ricalcolare la scheda. */
  tune?: number
  /** Mech di serie: i potenziamenti dell'officina non lo riguardano (gli ostili). */
  stock?: boolean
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
  electronics?: ElectronicsPart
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
  /** Momentum of one full firing cycle, N·s. */
  totalRecoil: number
  /** Combined rating 0-100 (leg quality + static tip-over angle − penalties). */
  stability: number
  /** 0-100: how centred the centre of mass sits inside the support polygon. */
  balance: number
  /** Centre of mass in the mecha frame (origin on the ground under the hips). */
  com: Vec3
  /** Static tip-over angle towards the nearest edge of the support polygon, degrees. */
  tipAngle: number
  /** Recoil of a full cycle over the impulse that would topple the frame backwards. */
  recoilTipRatio: number
  /** Static suspension deflection under the current mass, metres. */
  rideSag: number
  /** True when the suspension rests on its bump stops. */
  bottomedOut: boolean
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

/** `station`: la vista dall'alto dell'intera base, non solo del capannone. */
export type CameraMode = 'bay' | 'overview' | 'station'

export interface BayLayout {
  id: BayId
  name: string
  position: Vec3
  yaw: number
  /** Classe di telaio che la baia può ospitare. */
  mechClass: MechClass
  /** Raggio della piattaforma girevole, metri. */
  platformRadius: number
  /** Distanza del bersaglio di collaudo lungo l'asse della baia, metri. */
  targetDistance: number
}

export interface ProjectileEvent {
  bayId: BayId
  origin: Vec3
  /** Initial velocity, m/s. */
  velocity: Vec3
  /** Multiplier on world gravity: 1 for shells, 0 for beams and powered missiles. */
  gravityScale: number
  damage: number
  /** Momentum delivered to whatever the projectile hits, N·s. */
  momentum: number
  color: string
  size: number
  kind: WeaponClass
  /** Chi ha sparato, in missione: decide che cosa il colpo può colpire. */
  owner?: 'player' | 'enemy'
  /** Punto mirato al lancio: un missile ci si dirige con il suo autodirettore. */
  target?: Vec3
  /** Raggio dell'esplosione all'impatto, m; zero o assente per i colpi pieni. */
  blast?: number
  /** Missile che insegue l'ostile con questo id, o il pilota di questo posto (da soli, il primo). */
  homingId?: number
  homingSeat?: number
  /** Danno pieno fino alla prima distanza percorsa, nullo oltre la seconda (pallettoni). */
  falloff?: [number, number]
  /** Oltre `from` di volo il danno si moltiplica per `factor`. */
  longRange?: { from: number; factor: number }
  /** Moltiplicatore del danno contro gli scudi. */
  shieldBonus?: number
  /** Secondi di volo massimi; assente = quelli della sua classe. */
  life?: number
  /** Colpo di un appoggio alleato: fa danno come quelli del pilota ma non entra nella sua mira. */
  support?: boolean
  /** L'esplosione di questo colpo ostile investe anche il pilota, se è nel suo raggio. */
  splashPlayer?: boolean
  /** Lingua di fuoco: si disegna con le fiamme, non con il tracciante. */
  flame?: boolean
  /** Granata a grappolo: si apre in bombette quando ricade. */
  cluster?: { count: number; spread: number }
  /** Bombetta uscita da una granata a grappolo: non è un colpo sparato, non fa il rumore dello sparo. */
  bomblet?: boolean
  /**
   * Colpo di un'arma da fanteria (il pilota a piedi o il pilota rivale): decide il suono
   * dello sparo e conta nel suo libretto. 'grenade' è una granata lanciata a mano: non suona.
   */
  infantry?: 'carbine' | 'shotgun' | 'pistol' | 'knife' | 'grenade'
  /** Sparato da un reparto o da un caccia alleato: in squadra l'abbattimento non è di nessun pilota. */
  ally?: boolean
  /** Colpo di un compagno di squadra, arrivato dalla rete: si vede e si sente, ma il danno lo conta il suo computer. */
  remote?: boolean
  /** Sparato dal pilota rivale: i suoi colpi non toccano il proprio mech. */
  rival?: boolean
}

export interface ImpactEvent {
  position: Vec3
  color: string
  scale?: number
  /** Cosa è stato colpito: decide il suono. */
  surface?: 'target' | 'floor' | 'mech' | 'blade'
}
