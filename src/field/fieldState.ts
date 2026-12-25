import * as THREE from 'three'
import { create } from 'zustand'
import { getMountAvailability, resolveLoadout } from '@/data/partsCatalog'
import { getBayLayout } from '@/data/bays'
import type { MechRig } from '@/sim/rig'
import type { BayId, Loadout, MountId, WeaponPart } from '@/types/mecha'
import { buildFieldLayout, type FieldLayout } from './fieldMap'
import type { Difficulty, FieldMode, MapId } from './missions'
import { SMOKE_CHARGES, type SmokeCloud } from './smoke'
import { createEjection, type EjectionState } from './ejection'
import { createFoot, type FootState } from './infantry'
import type { UnitState } from './units'
import type { DepotStay } from './depot'

/* ============================================================================
 * Stato della missione sul campo
 * Due livelli: uno store piccolo per ciò che cambia di rado e decide cosa si
 * monta (fase, modalità, esito), e un oggetto mutabile per tutto ciò che
 * cambia a ogni passo fisico (posizione, mira, munizioni, danni, vento). La
 * plancia legge l'oggetto mutabile a 10 Hz: niente React a 60 Hz.
 * ========================================================================== */

export type { Difficulty, FieldMode, MapId } from './missions'
export type FieldPhase = 'idle' | 'drop' | 'combat' | 'ejecting' | 'over'
/** Com'è finita: vinta, pilota espulso, interrotta, pilota caduto a piedi, ritirata con il mech perduto. */
export type FieldResult = 'won' | 'ejected' | 'aborted' | 'fallen' | 'withdrawn'

/** Missione persa: collaudo bocciato e squadra di recupero, comunque sia andata. */
export function isLoss(result: FieldResult): boolean {
  return result !== 'won' && result !== 'aborted'
}
export type Zone = 'core' | 'tank' | 'legs' | 'arms' | 'structure'
export type CameraView = 'cockpit' | 'chase'

/** Durata dello sgancio: avvicinamento, discesa e rilascio, secondi. */
export const DROP_SECONDS = 9
/** Quota iniziale del mecha appeso sotto l'elicottero, metri. */
export const DROP_ALTITUDE = 46
/** Da qui in poi lo sgancio si vede dal posto di guida: l'arrivo si guarda da fuori. */
export const DROP_INSIDE_FROM = 0.36
/** Sotto questa integrità il mecha non combatte più ed espelle il pilota. */
export const EJECT_THRESHOLD = 0.15
/** Distanza entro cui un deposito rifornisce, metri. */
export const DEPOT_RADIUS = 11
/** Rifornimenti per deposito. */
export const DEPOT_USES = 2

export const ZONE_LABEL: Record<Zone, string> = {
  core: 'Nucleo',
  tank: 'Serbatoio',
  legs: 'Gambe',
  arms: 'Braccia',
  structure: 'Struttura'
}

export interface WeaponState {
  mount: MountId
  weapon: WeaponPart
  ammo: number
  capacity: number
  /** Salute dell'arma 0-1: sotto 0,35 si inceppa più spesso, a 0 è distrutta. */
  health: number
  jammedUntil: number
  nextShot: number
  /** Calore della canna o delle bobine: 1 = surriscaldata, oltre si deforma a ogni colpo. */
  heat: number
  /** Fusa dal calore: non spara più. */
  melted: boolean
  /** Sganciata dal pilota: non c'è più. */
  ejected: boolean
  /** Avvisi di calore già dati, per non ripeterli a ogni colpo. */
  heatWarned: number
  /** Colpi nel caricatore inserito: `ammo` li comprende. */
  clip: number
  /** Fine della ricarica in corso, orologio della missione; zero se non ricarica. */
  reloadUntil: number
  /** Inizio del fuoco continuo e ultima pressione del grilletto: servono all'accelerazione. */
  spinSince: number
  lastPull: number
  /** Punti che restano allo scudo, e quelli di partenza; zero per le armi. */
  shield: number
  shieldMax: number
}

/** Da qui in su l'ostile è un mech speciale del catalogo: `SPECIAL_FOES` di `mechCatalog.ts`, nell'ordine. Il primo è il ragno. */
export const SPIDER = 7
export type EnemySource = BayId | 7 | 8 | 9 | 10 | 11 | 12 | 13

export interface EnemyState {
  id: number
  loadout: Loadout
  position: THREE.Vector3
  heading: number
  hp: number
  maxHp: number
  zones: Record<Zone, number>
  alive: boolean
  /** Ultima volta che l'utente l'ha visto o colpito: compare in minimappa per qualche secondo. */
  spottedAt: number
  aimPoint: THREE.Vector3
  route: Array<[number, number]>
  nextShot: Partial<Record<MountId, number>>
  state: 'patrol' | 'engage' | 'retreat'
  /** Contraccolpo dei colpi presi e non ancora mostrati, radianti: lo consuma il modello. */
  jolt: number
  /** Punti dello scudo che regge, zero se non ne ha. */
  shield: number
  /** Armi perse o rotte: vedi `weaponLoss.ts`. */
  lost: Partial<Record<MountId, 'off' | 'broken'>>
  /** Mech da cui viene: quello di serie di una baia, o il ragno. */
  source: EnemySource
  /** Posto del pilota che l'ha abbattuto; zero se è vivo. */
  by: number
  /** Quando i cavi dell'elicottero lo sganciano, orologio della missione, e dove (nel mondo): vedi `delivery.ts`. */
  arrives: number
  landing: [x: number, z: number]
  /** Rubato dal pilota: fuori dalle file nemiche, senza relitto (vedi `hijack.ts`). */
  captured?: boolean
}

export interface TargetState {
  id: number
  base: THREE.Vector3
  position: THREE.Vector3
  alive: boolean
  rail?: { axis: 'x' | 'z'; amplitude: number; speed: number }
}

export interface FieldRuntime {
  time: number
  /** Centro della mappa nel mondo: la piazzola di sgancio sulla baia in collaudo. */
  centre: THREE.Vector3
  layout: FieldLayout
  /** `strafe`: di lato, positivo a sinistra. `jump` è una richiesta: la consuma il mech al passo fisico successivo. */
  input: { forward: number; strafe: number; turn: number; trigger: boolean; fireAll: boolean; repair: boolean; jump: boolean }
  /** Gruppo d'armi selezionato: 0 = tutte, altrimenti il mount. */
  selection: MountId | 'all'
  /**
   * Sguardo del pilota rispetto allo scafo. `holdUntil`: fino a quell'istante (orologio della
   * missione) il mech non insegue lo sguardo, perché sta finendo una virata data con A/D.
   */
  look: { yaw: number; pitch: number; holdUntil: number }
  /** Prima o terza persona: la scelta sta nello store, perché la legge anche la barra in alto. */
  readonly view: CameraView
  /** Cortine fumogene aperte, di chiunque. */
  smoke: SmokeCloud[]
  /** Posto di guida: dove sono gli occhi del pilota, senza sobbalzi, e se la camera è lì. */
  /** `alarm`: mech in condizioni critiche con il pilota seduto dentro (vedi `alarm.ts`). */
  cabin: { active: boolean; alarm: boolean; position: THREE.Vector3; heading: number }
  player: {
    position: THREE.Vector3
    /** Velocità dello scafo dopo l'ultimo passo di fisica, unità al secondo. */
    velocity: THREE.Vector3
    heading: number
    speed: number
    /** Punto del mondo su cui cade il mirino. */
    aimPoint: THREE.Vector3
    range: number
    hp: number
    maxHp: number
    zones: Record<Zone, number>
    /** Perdita del serbatoio, frazione d'integrità al secondo. */
    leak: number
    weapons: WeaponState[]
    /** Peso delle munizioni a bordo, kg. */
    ammoMass: number
    massKg: number
    /** Il telaio è a terra: non combatte più. */
    fallen: boolean
    /** Il pilota chiede di muoversi ma gli attuatori delle gambe sono già al limite. */
    stalled: boolean
    /** Elettronica di bordo: portata del radar, errore del telemetro, stabilizzazione, disturbo. */
    sensors: Sensors
    /** Distanza letta dal telemetro, con il suo errore. Zero se il laser non torna. */
    rangeReading: number
    /** Carburante del reattore, 0-1 del serbatoio. */
    fuel: number
    /** Capacità del serbatoio, kg. */
    fuelCapacity: number
    /** Batteria di bordo, 0-1: armi a energia, elettronica, marcia a reattore spento. */
    battery: number
    /** Ricambi a bordo per le riparazioni in campo. */
    plates: number
    bolts: number
    /** Riparazione in campo in corso, 0-1. */
    repair: number
    /** Massa di carburante e ricambi a bordo, kg. */
    cargoMass: number
    /** Ultimo colpo subito per zona e per arma, orologio della missione: la visiera lo fa lampeggiare. */
    hitAt: Partial<Record<Zone | MountId, number>>
    lastHit: { at: number; label: string }
    /** Da dove sono arrivati gli ultimi colpi: la visiera ne mostra la direzione. */
    incoming: Array<{ at: number; x: number; z: number }>
    /** Ultimo colpo andato a segno su un ostile. */
    strike: { at: number; kill: boolean }
    /** Ostile inquadrato o appena colpito, e quando. */
    marked: { id: number; at: number }
    /**
     * Ostile agganciato: le armi puntano lui, con l'anticipo, ovunque guardi il pilota.
     * `screen` è dove sta sullo schermo (coordinate normalizzate, −1…1) per la visiera.
     */
    lock: { id: number; since: number } | null
    /** Salve di fumogeni rimaste. */
    smokeCharges: number
    /** Il pilota tiene l'ottica: campo stretto e tiro più raccolto. */
    aiming: boolean
    /** Da dove e verso dove guarda la canna di ogni arma, nel mondo: la scrivono i servocomandi, la legge il mirino. */
    barrels: Partial<Record<MountId, { from: THREE.Vector3; dir: THREE.Vector3 }>>
  }
  wind: { direction: number; speed: number; drift: number }
  /** Rig del mecha del pilota, alla scala reale: serve a localizzare i colpi. */
  playerRig: MechRig | null
  enemyRigs: Map<number, MechRig>
  /**
   * Sgancio. `hoist` è la posa nel mondo del mech appeso sotto l'elicottero, oscillazioni
   * comprese: la scrive il modello appeso, la leggono i cavi per agganciarsi ai suoi golfari.
   */
  drop: { progress: number; released: boolean; hoist: THREE.Matrix4 }
  enemies: EnemyState[]
  /** Ostili abbattuti nelle ondate precedenti, già tolti dalla scena. */
  downed: number
  /** Istante dell'ondata successiva; negativo se non è attesa. */
  nextWaveAt: number
  /** Chi è partito in squadra, vuoto da soli, e gli ostili abbattuti per posto. */
  squad: Array<{ seat: number; name: string; callsign: string }>
  tally: Record<number, number>
  /** Esito della battaglia, deciso da chi la conduce. */
  outcome: 'won' | 'lost' | null
  /** La stanza si è chiusa a missione in corso. */
  abandoned: boolean
  /** Edifici da demolire nell'incursione: indici nelle impronte della mappa. */
  objectives: number[]
  targets: TargetState[]
  depotUses: number[]
  /** Sosta in corso su un deposito: indice e secondi accumulati. */
  resupply: { current: DepotStay }
  stats: MissionStats
  messages: Array<{ id: number; at: number; text: string; level: 'info' | 'warning' | 'critical' }>
  ejectAt: number
  /** Espulsione del pilota in corso: traiettoria sua e dell'elicottero di recupero. */
  eject: EjectionState
  /** Il mech va da solo: cerca l'ostile più vicino, lo tiene a distanza di tiro e spara. */
  autopilot: boolean
  /** Richiesta di ritirata dal menu: la esegue la regia. */
  retreat: boolean
  /** Da quando il pilota è a piedi con il mech fuori uso, orologio della missione; -1 se non lo è. */
  strandedSince: number
  /** Il pilota sceso a terra col paracadute: dove sta, dove guarda, salute e fucile. */
  foot: FootState
  /** Soldati e carri armati, alleati e nemici: vedi `units.ts`. */
  units: UnitState[]
  /** Drone di scorta e nave appoggio: vedi `support.ts`. */
  escort: EscortState
  air: AirState
}

/** Ciò che si conta durante una missione, nelle unità della scena. */
export interface MissionStats {
  /** Colpi sparati dal pilota, e quelli finiti su un ostile o un bersaglio. */
  shots: number
  hits: number
  damageDealt: number
  damageTaken: number
  distance: number
  topSpeed: number
  buildings: number
  repairs: number
  smoke: number
}

const noStats = (): MissionStats => ({ shots: 0, hits: 0, damageDealt: 0, damageTaken: 0, distance: 0, topSpeed: 0, buildings: 0, repairs: 0, smoke: 0 })

export interface Sensors {
  range: number
  rangingError: number
  stabilization: number
  ecm: number
}

/** Senza modulo il mech ha solo gli occhi del pilota e un telemetro a vista. */
export const BARE_SENSORS: Sensors = { range: 90, rangingError: 0.15, stabilization: 0, ecm: 0 }

/** Fin dove il casco e i mezzi riconoscono un mech, unità. */
const HELMET_RANGE = 190

/** Un ostile compare su bussola e minimappa se è nel raggio del radar o se il pilota lo ha visto da poco. */
export function detected(enemy: EnemyState): boolean {
  if (!enemy.alive) return false
  if (field.time - enemy.spottedAt < 6) return true
  if (enemy.position.distanceTo(field.player.position) <= field.player.sensors.range) return true
  // Fuori dal mech c'è la visiera del casco, o quella del mezzo.
  return field.foot.active && enemy.position.distanceTo(field.foot.position) <= HELMET_RANGE
}

function fullZones(): Record<Zone, number> {
  return { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 }
}

/** Piazzole di partenza sulla mappa, una per posto della squadra: libere da edifici e bersagli su entrambe le mappe. */
export const PADS: Array<[x: number, z: number]> = [[0, 0], [-12, 0], [0, 14], [-12, 14]]

/**
 * Centro della mappa nel mondo. Il mech parte sempre dalla sua baia: a spostarsi è la
 * mappa, così sgancio, elicotteri e fisica non sanno nulla delle piazzole.
 */
export function mapCentre(bayId: BayId, pad: number): { x: number; z: number } {
  const [x, , z] = getBayLayout(bayId).position
  const [px, pz] = PADS[pad] ?? PADS[0]
  return { x: x - px, z: z - pz }
}

/** Abbatte un bersaglio del poligono, chiunque sia stato; se è già a terra non succede nulla. */
export function fellTarget(id: number, what = 'Bersaglio abbattuto'): void {
  const target = field.targets.find((entry) => entry.id === id)
  if (!target?.alive) return
  target.alive = false
  const left = field.targets.filter((entry) => entry.alive).length
  pushMessage(left > 0 ? `${what}, ne restano ${left}` : 'Tutti i bersagli abbattuti')
}

const layoutCache: Partial<Record<MapId, FieldLayout>> = {}
/** Pianta della mappa scelta. La scelta si fa in hangar: durante una missione non cambia. */
export function fieldLayout(): FieldLayout {
  const { map } = useFieldStore.getState()
  return (layoutCache[map] ??= buildFieldLayout(map))
}

/** Stato di missione del drone di scorta e della nave appoggio. */
export interface EscortState {
  drone: 'repair' | 'gun' | 'shield' | null
  dronePosition: THREE.Vector3
  droneShot: number
  /** Livello della nave, e danno già speso in salve: la carica è il danno fatto da allora. */
  ship: { shells: number; damage: number; charge: number }
  spent: number
  /** Granate in arrivo: quando, e su quale ostile o punto. */
  incoming: Array<{ at: number; enemyId: number; x: number; z: number }>
  calledAt: number
}

/** Una pattuglia di caccia che attraversa il campo in fila, da un bordo all'altro. */
export interface AirFlight {
  side: 'ally' | 'hostile'
  /** Punto da cui parte il capofila e direzione di volo, in pianta. */
  origin: THREE.Vector3
  direction: THREE.Vector3
  startedAt: number
  /** Razzi già lasciati da ogni caccia, e gli ostili a cui sono destinati. */
  released: number[]
  targets: number[]
  /** Metri di scia già lasciati da ogni caccia. */
  trail: number[]
  /** Se è ostile, il posto del pilota che va a colpire. */
  seat: number
}

export interface AirState {
  nextAt: number
  flight: AirFlight | null
}

function createAir(): AirState {
  return { nextAt: Infinity, flight: null }
}

function createEscort(): EscortState {
  return { drone: null, dronePosition: new THREE.Vector3(), droneShot: 0, ship: { shells: 3, damage: 400, charge: 2600 }, spent: 0, incoming: [], calledAt: -100 }
}

export const field: FieldRuntime = {
  time: 0,
  centre: new THREE.Vector3(),
  get layout() {
    return fieldLayout()
  },
  input: { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false },
  selection: 'all',
  look: { yaw: 0, pitch: 0, holdUntil: 0 },
  get view() {
    return useFieldStore.getState().view
  },
  smoke: [],
  cabin: { active: false, alarm: false, position: new THREE.Vector3(), heading: 0 },
  player: {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    aimPoint: new THREE.Vector3(),
    range: 0,
    hp: 1,
    maxHp: 1,
    zones: fullZones(),
    leak: 0,
    weapons: [],
    ammoMass: 0,
    massKg: 0,
    fallen: false,
    stalled: false,
    sensors: { ...BARE_SENSORS },
    rangeReading: 0,
    fuel: 1,
    fuelCapacity: 900,
    battery: 1,
    plates: 0,
    bolts: 0,
    repair: 0,
    cargoMass: 0,
    hitAt: {},
    lastHit: { at: -100, label: '' },
    incoming: [],
    strike: { at: -100, kill: false },
    marked: { id: -1, at: -100 },
    lock: null,
    smokeCharges: SMOKE_CHARGES,
    aiming: false,
    barrels: {}
  },
  wind: { direction: 0, speed: 4, drift: 0 },
  playerRig: null,
  enemyRigs: new Map(),
  drop: { progress: 0, released: false, hoist: new THREE.Matrix4() },
  enemies: [],
  downed: 0,
  nextWaveAt: -1,
  squad: [],
  tally: {},
  outcome: null,
  abandoned: false,
  objectives: [],
  targets: [],
  depotUses: [],
  resupply: { current: { depot: -1, held: 0, served: false } },
  stats: noStats(),
  messages: [],
  ejectAt: 0,
  eject: createEjection(),
  autopilot: false,
  retreat: false,
  strandedSince: -1,
  foot: createFoot(),
  units: [],
  escort: createEscort(),
  air: createAir()
}

/* -------------------------------------------------------------------------- */
/* Munizioni                                                                  */
/* -------------------------------------------------------------------------- */

/** Colpi in un caricatore: dichiarati, o un paio di secondi di fuoco per le armi che non lo dichiarano. */
export function magazineOf(weapon: WeaponPart): number {
  if (weapon.magazine) return weapon.magazine
  return Math.max(2, Math.round(weapon.rateOfFire * 6))
}

/** Secondi per cambiare caricatore. */
export function reloadOf(weapon: WeaponPart): number {
  return weapon.reload ?? 6
}

/** Caricatori a bordo a pieno carico, oltre a quello inserito. */
const SPARE_MAGAZINES: Record<WeaponPart['weaponClass'], number> = { ballistic: 6, missile: 5, energy: 6, melee: 0, shield: 0 }

/** Colpi a pieno carico. Le armi del catalogo a caricatori ne portano un numero intero. */
export function ammoCapacity(weapon: WeaponPart): number {
  if (weapon.weaponClass === 'melee' || weapon.weaponClass === 'shield') return Infinity
  if (weapon.magazine) return weapon.magazine * (1 + SPARE_MAGAZINES[weapon.weaponClass])
  if (weapon.weaponClass === 'energy') return Math.round(Math.max(12, weapon.rateOfFire * 45))
  if (weapon.weaponClass === 'missile') return Math.round(Math.max(8, weapon.rateOfFire * 50))
  return Math.round(Math.max(16, weapon.rateOfFire * (weapon.rateOfFire >= 4 ? 25 : 60)))
}

/** Massa di un colpo completo (proiettile, bossolo o contenitore, cariche), kg. */
export function roundMass(weapon: WeaponPart): number {
  if (weapon.weaponClass === 'melee') return 0
  if (weapon.weaponClass === 'energy') return 4
  if (weapon.weaponClass === 'missile') return Math.max(25, weapon.projectileMass * 1.4)
  return weapon.projectileMass * 2.2
}

export function loadoutWeapons(loadout: Loadout, load: number): WeaponState[] {
  const resolved = resolveLoadout(loadout)
  const available = getMountAvailability(loadout)
  return (Object.keys(resolved.weapons) as MountId[])
    .filter((mount) => available[mount] && resolved.weapons[mount])
    .map((mount) => {
      const weapon = resolved.weapons[mount] as WeaponPart
      const capacity = ammoCapacity(weapon)
      const ammo = Number.isFinite(capacity) ? Math.round(capacity * load) : Infinity
      return {
        mount,
        weapon,
        capacity,
        ammo,
        clip: Math.min(magazineOf(weapon), ammo),
        reloadUntil: 0,
        spinSince: 0,
        lastPull: -1,
        shield: weapon.shield ?? 0,
        shieldMax: weapon.shield ?? 0,
        health: 1,
        jammedUntil: 0,
        nextShot: 0,
        heat: 0,
        melted: false,
        ejected: false,
        heatWarned: 0
      }
    })
}

/**
 * Il caricatore è pronto a sparare: se è vuoto parte la ricarica, se la ricarica è
 * finita entra quello nuovo. Vale per il pilota e per gli ostili.
 */
export function chambered(state: WeaponState, now: number): boolean {
  if (state.reloadUntil > now) return false
  if (state.reloadUntil > 0) {
    state.reloadUntil = 0
    state.clip = Math.min(magazineOf(state.weapon), state.ammo)
  }
  if (state.clip > 0) return true
  if (state.ammo > 0) state.reloadUntil = now + reloadOf(state.weapon)
  return false
}

/** Toglie `count` colpi dal caricatore; vuoto, comincia subito a ricaricare. Restituisce i colpi davvero partiti. */
export function spendRounds(state: WeaponState, count: number, now: number): number {
  if (!Number.isFinite(state.ammo)) return count
  const fired = Math.min(count, state.clip)
  state.clip -= fired
  state.ammo -= fired
  if (state.clip <= 0 && state.ammo > 0) state.reloadUntil = now + reloadOf(state.weapon)
  return fired
}

/** Cadenza in questo istante: dopo qualche secondo di fuoco continuo le canne vanno a regime. */
export function currentRate(state: WeaponState, now: number): number {
  const { spinUp, rateOfFire } = state.weapon
  // Un grilletto lasciato per più di un quarto di secondo riparte da capo.
  if (now - state.lastPull > 0.25) state.spinSince = now
  state.lastPull = now
  return spinUp && now - state.spinSince >= spinUp.after ? rateOfFire * spinUp.factor : rateOfFire
}

export function ammoMassOf(weapons: WeaponState[]): number {
  return weapons.reduce((sum, state) => sum + (Number.isFinite(state.ammo) ? state.ammo * roundMass(state.weapon) : 0), 0)
}

/* -------------------------------------------------------------------------- */
/* Calore, carburante, batteria, ricambi                                      */
/* -------------------------------------------------------------------------- */

/** Secondi di fuoco continuo dopo cui un'arma arriva al surriscaldamento. */
const SECONDS_TO_OVERHEAT: Record<WeaponPart['weaponClass'], number> = { ballistic: 9, missile: 12, energy: 6, melee: 30, shield: 30 }
/** Calore di un caricatore intero sparato di fila: la ricarica lascia raffreddare, senza arrivare al surriscaldamento. */
const MAGAZINE_HEAT = 0.6
/** Raffreddamento, quota di calore persa al secondo. */
export const HEAT_COOLING = 0.08
/** Salute persa da un colpo sparato con l'arma oltre il surriscaldamento. */
export const MELT_DAMAGE = 0.07
/** Carica della batteria spesa da un colpo a energia. */
export const ENERGY_SHOT_COST = 0.012

/** Calore aggiunto da un colpo: tarato perché il fuoco continuo arrivi a 1 nei secondi previsti per la classe. */
export function heatPerShot(weapon: WeaponPart): number {
  const rate = Math.max(0.1, weapon.rateOfFire)
  if (weapon.magazine) return MAGAZINE_HEAT / weapon.magazine + HEAT_COOLING / rate
  return 1 / (SECONDS_TO_OVERHEAT[weapon.weaponClass] * rate) + HEAT_COOLING / rate
}

/** Un kit di ricambi: due lamiere e ventiquattro bulloni, con la cassetta. */
export const SPARE_KIT = { plates: 2, bolts: 24, mass: 130 }
/** Una riparazione in campo: una lamiera, otto bulloni, quattro secondi da fermi. */
export const FIELD_REPAIR = { plates: 1, bolts: 8, seconds: 4, restore: 0.25 }
/** Serbatoio, kg di carburante per classe. */
export const FUEL_CAPACITY = { standard: 900, titan: 3600 }

let messageSequence = 0

export function pushMessage(text: string, level: 'info' | 'warning' | 'critical' = 'info'): void {
  messageSequence += 1
  field.messages = [{ id: messageSequence, at: field.time, text, level }, ...field.messages].slice(0, 6)
}

/** Massa di lamiere e bulloni, kg: la cassetta di un kit pesa il resto. */
const PLATE_MASS = 59
const BOLT_MASS = 0.5

/** Carburante e ricambi a bordo, kg. */
export function cargoMassOf(player: FieldRuntime['player']): number {
  return player.fuel * player.fuelCapacity + player.plates * PLATE_MASS + player.bolts * BOLT_MASS
}

/* -------------------------------------------------------------------------- */
/* Store della missione                                                       */
/* -------------------------------------------------------------------------- */

interface FieldStore {
  view: CameraView
  toggleView: () => void
  mode: FieldMode
  /** La battaglia scelta per «Al combattimento»: il collaudo di un mech non la cambia. */
  war: FieldMode
  difficulty: Difficulty
  map: MapId
  /** Ondata in corso, da 0: cambia quando entrano ostili nuovi e vanno montati. */
  wave: number
  /** Cresce a ogni nuovo schieramento di ostili e reparti: chi li disegna li rimonta. */
  roster: number
  /** Carico di munizioni scelto, 0,25-1. */
  ammoLoad: number
  /** Carburante imbarcato, 0,25-1 del serbatoio. */
  fuelLoad: number
  /** Kit di ricambi a bordo. */
  spareKits: number
  /** Piazzola di partenza (`PADS`): in squadra ognuno ha la sua. */
  pad: number
  phase: FieldPhase
  result: FieldResult | null
  setMode: (mode: FieldMode) => void
  setDifficulty: (difficulty: Difficulty) => void
  setMap: (map: MapId) => void
  setAmmoLoad: (load: number) => void
  setFuelLoad: (load: number) => void
  setSpareKits: (kits: number) => void
  setPhase: (phase: FieldPhase) => void
  finish: (result: FieldResult) => void
}

export const useFieldStore = create<FieldStore>((set) => ({
  view: 'cockpit',
  toggleView: () => set(({ view }) => ({ view: view === 'cockpit' ? 'chase' : 'cockpit' })),
  mode: 'skirmish',
  war: 'skirmish',
  difficulty: 'normal',
  map: 'district',
  wave: 0,
  roster: 0,
  ammoLoad: 1,
  fuelLoad: 1,
  spareKits: 2,
  pad: 0,
  phase: 'idle',
  result: null,
  setMode: (mode) => set(mode === 'range' ? { mode } : { mode, war: mode }),
  setDifficulty: (difficulty) => set({ difficulty }),
  setMap: (map) => set({ map }),
  setAmmoLoad: (ammoLoad) => set({ ammoLoad }),
  setFuelLoad: (fuelLoad) => set({ fuelLoad }),
  setSpareKits: (spareKits) => set({ spareKits }),
  setPhase: (phase) => set({ phase }),
  finish: (result) => set({ phase: 'over', result })
}))

/** Ultimo esito di missione per baia, letto dall'azienda per certificare e mandare in riparazione. */
export interface MissionReport {
  bayId: number
  result: FieldResult
  mode: FieldMode
  map: MapId
  difficulty: Difficulty
  zones: Record<Zone, number>
  integrity: number
  weaponHealth: Partial<Record<MountId, number>>
  kills: number
  targetsDown: number
  duration: number
  stats: MissionStats
  /** Solo in squadra: chi c'era, quanti ostili ha abbattuto e se è arrivato in fondo. */
  squad?: SquadEntry[]
}

export interface SquadEntry {
  seat: number
  name: string
  callsign: string
  kills: number
  standing: boolean
}

type ReportListener = (report: MissionReport) => void
const reportListeners = new Set<ReportListener>()
export const missionBus = {
  on(listener: ReportListener): () => void {
    reportListeners.add(listener)
    return () => reportListeners.delete(listener)
  },
  emit(report: MissionReport): void {
    for (const listener of reportListeners) listener(report)
  }
}

/** Stato di modulo che deve ripartire con la missione: chi lo tiene si iscrive qui. */
const resetHooks = new Set<() => void>()
export function onRuntimeReset(hook: () => void): void {
  resetHooks.add(hook)
}

export function resetRuntime(): void {
  for (const hook of resetHooks) hook()
  field.time = 0
  field.input = { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false }
  field.selection = 'all'
  field.look = { yaw: 0, pitch: 0, holdUntil: 0 }
  field.player.zones = fullZones()
  field.player.hitAt = {}
  field.player.speed = 0
  field.player.stalled = false
  field.player.range = 0
  field.player.rangeReading = 0
  field.player.fallen = false
  field.player.lastHit = { at: -100, label: '' }
  field.player.incoming = []
  field.player.strike = { at: -100, kill: false }
  field.player.marked = { id: -1, at: -100 }
  field.player.lock = null
  field.player.smokeCharges = SMOKE_CHARGES
  field.smoke = []
  field.player.leak = 0
  field.player.fallen = false
  field.player.weapons = []
  field.player.aiming = false
  field.player.barrels = {}
  field.enemies = []
  field.downed = 0
  field.nextWaveAt = -1
  field.squad = []
  field.tally = {}
  field.outcome = null
  field.abandoned = false
  field.objectives = []
  field.targets = []
  field.messages = []
  field.stats = noStats()
  field.depotUses = fieldLayout().depots.map(() => DEPOT_USES)
  field.drop = { progress: 0, released: false, hoist: field.drop.hoist.identity() }
  field.ejectAt = 0
  field.eject.active = false
  field.eject.bailout = false
  field.eject.flight = null
  field.eject.landed = null
  field.autopilot = false
  field.retreat = false
  field.strandedSince = -1
  field.foot = createFoot()
  field.units = []
  field.escort = createEscort()
  field.air = createAir()
  field.cabin.active = false
  field.wind = { direction: Math.random() * Math.PI * 2, speed: 3 + Math.random() * 6, drift: (Math.random() - 0.5) * 0.02 }
}

/* -------------------------------------------------------------------------- */
/* Sgancio                                                                    */
/* -------------------------------------------------------------------------- */

/** Lunghezza dei due cavi fra il gancio dell'elicottero e le spalle del mecha, metri. */
export const CABLE_LENGTH = 9
/** Distanza da cui arriva l'elicottero, metri. */
const APPROACH_DISTANCE = 150

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

/**
 * Dove sta il mecha appeso, rispetto alla piazzola, a una certa frazione
 * dello sgancio: arriva in volo da dietro, si ferma sulla piazzola, scende
 * fino a terra, e lì i cavi si sganciano.
 * @param yaw orientamento della baia: l'elicottero arriva da dietro il mecha.
 * @param distance da quanto lontano arriva.
 */
export function dropPose(progress: number, yaw: number, out: THREE.Vector3, distance = APPROACH_DISTANCE): THREE.Vector3 {
  const approach = 1 - smooth(progress / 0.3)
  const altitude = progress < 0.3 ? DROP_ALTITUDE : DROP_ALTITUDE * (1 - smooth((progress - 0.3) / 0.58))
  // Durante l'avvicinamento il carico oscilla appena all'indietro.
  return out.set(-Math.sin(yaw) * distance * approach, altitude, -Math.cos(yaw) * distance * approach)
}
