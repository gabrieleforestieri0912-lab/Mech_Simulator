import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { SPECIAL_FOES } from '@/data/mechCatalog'
import { SPIDER, type EnemySource, type Zone } from '@/field/fieldState'
import { TANK_MODELS, type UnitKind, type UnitTeam } from '@/field/units'
import { ALL_MOUNTS, fitsMount, getArms, getChassis, getElectronics, getLegs, getReactor, getWeapon, normalizeLoadout } from '@/data/partsCatalog'
import { FOOT_WEAPONS, type FootWeaponId } from '@/field/pilotKit'
import { PAINT_SCHEMES } from '@/lib/palette'
import type { BayId, Loadout, MountId, PaintScheme, ProjectileEvent, Vec3 } from '@/types/mecha'
import { NAME_LIMIT } from './protocol'

/* ============================================================================
 * Pacchetto dal campo
 * Quello che ogni pilota manda di sé quindici volte al secondo. Tutte le
 * coordinate sono rispetto al centro della mappa: ognuno la monta attorno alla
 * propria baia. Ciò che arriva non è fidato: numeri finiti, limiti, catalogo.
 * ========================================================================== */

/** Una richiesta a chi ospita, senza il numero (vedi `claims.ts`). */
export type ClaimBody =
  | { k: 'enemy'; id: number; wave: number; zone: Zone; mount: MountId | null; damage: number; from: Vec3 | null; shieldBonus?: number }
  | { k: 'unit'; id: number; damage: number }
  /** Una lama contro un edificio: i colpi che volano li vede già chi ospita. */
  | { k: 'blast'; at: Vec3; damage: number; radius: number }
  | { k: 'smoke'; at: Vec3; bearing: number }
  | { k: 'depot'; index: number }
export type Claim = ClaimBody & { n: number }

export interface WorldEnemy {
  id: number
  /** Mech di serie da cui viene: il resto si ricava da qui e dal numero. */
  source: EnemySource
  /** Quota, unità: sopra zero è ancora appeso al suo elicottero. */
  up: number
  at: [x: number, z: number, heading: number]
  aim: Vec3
  /** Quota della corazza, 0-1. */
  hp: number
  shield: number
  /** Armi perse o rotte. */
  lost: Array<[mount: MountId, off: boolean]>
  alive: boolean
  /** Ha appena visto un pilota: compare su bussola e minimappa. */
  seen: boolean
  /** Posto di chi l'ha abbattuto; zero se è vivo. */
  by: number
}

export interface WorldUnit {
  id: number
  kind: UnitKind
  team: UnitTeam
  model: number
  at: [x: number, z: number, heading: number]
  hp: number
  moving: boolean
  shotAt: number
}

/** La battaglia intera, da chi ospita: sempre completa, mai differenze. */
export interface WorldState {
  /** Ultima richiesta applicata, per posto. */
  acks: Array<[seat: number, n: number]>
  wave: number
  /** Istante dell'ondata successiva, negativo se non è attesa. */
  nextWaveAt: number
  objectives: number[]
  depots: number[]
  enemies: WorldEnemy[]
  units: WorldUnit[]
  /** Edifici a terra, e quelli che hanno già perso i piani alti. */
  fallen: number[]
  crumbled: Array<[index: number, stage: number]>
  smoke: Array<[x: number, z: number, born: number]>
  flight: { side: 'ally' | 'hostile'; origin: Vec3; direction: Vec3; startedAt: number } | null
  /** Armi ostili che hanno appena sparato. */
  flashes: Array<[id: number, mount: MountId]>
  outcome: 'won' | 'lost' | null
}

export interface MatePacket {
  /** Orologio vero di chi manda, secondi: serve a interpolare. */
  sent: number
  /** Orologio della missione. */
  time: number
  phase: 'drop' | 'combat' | 'ejecting' | 'over'
  mech: [x: number, y: number, z: number, heading: number, vx: number, vz: number]
  aim: Vec3
  /** Integrità del mech, 0-1. */
  integrity: number
  /** Disturbo elettronico, e se il mech va da solo: servono agli ostili per scegliere a chi mirare. */
  ecm: number
  autopilot: boolean
  /** In grado di combattere, o arrivato in fondo alla missione. */
  standing: boolean
  /** Massa del mech, tonnellate: quanto pesa contro un muro. */
  tons: number
  foot: { at: Vec3; heading: number; weapon: FootWeaponId; speed: number; down: boolean } | null
  wind: [direction: number, speed: number]
  /** Tutti i bersagli abbattuti che conosce, non solo gli ultimi: un pacchetto perso non conta. */
  down: number[]
  shots: ProjectileEvent[]
  /** Attacchi che hanno appena sparato: vampa e rinculo della canna. */
  flashes: MountId[]
  claims: Claim[]
  /** Solo da chi ospita. */
  world: WorldState | null
}

/** Colpi, volate e bersagli al massimo per pacchetto. */
export const PACKET_LIMIT = 64
/** Oltre il bordo della mappa, con margine: più in là non c'è nulla. */
const REACH = 400
const PHASES = ['drop', 'combat', 'ejecting', 'over'] as const
const SHOT_KINDS = ['ballistic', 'missile', 'energy'] as const

type Fields = Record<string, unknown>
const fieldsOf = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {})
const listOf = (value: unknown, limit = PACKET_LIMIT): unknown[] => (Array.isArray(value) ? value.slice(0, limit) : [])
const whole = (value: unknown, low: number, high: number): number | null => (Number.isInteger(value) ? within(value, low, high) : null)
/** Indici interi non negativi, uno per volta: quelli sbagliati si saltano. */
const indices = (value: unknown, limit: number): number[] => listOf(value, limit).filter((entry): entry is number => whole(entry, 0, 1e5) !== null)

function within(value: unknown, low: number, high: number): number | null {
  return typeof value === 'number' && value >= low && value <= high ? value : null
}

function numbers(value: unknown, count: number, limit: number): number[] | null {
  return Array.isArray(value) && value.length === count && value.every((entry) => within(entry, -limit, limit) !== null) ? (value as number[]) : null
}

/** Il mech ricevuto, se è fatto di pezzi del catalogo che stanno insieme; altrimenti uno di serie. */
export function cleanLoadout(raw: unknown): Loadout {
  const from = fieldsOf(raw) as Partial<Loadout>
  const weapons: Loadout['weapons'] = {}
  for (const mount of ALL_MOUNTS) weapons[mount] = fieldsOf(from.weapons)[mount] as string | null
  const known = (id: unknown): id is string => typeof id === 'string'
  const callsign = known(from.callsign) ? from.callsign.slice(0, NAME_LIMIT) : 'Mech'
  const fits = (mount: MountId) => {
    const id = weapons[mount]
    if (!id) return true
    const weapon = known(id) ? getWeapon(id) : undefined
    return weapon !== undefined && fitsMount(from as Loadout, mount, weapon)
  }
  const sound =
    known(from.chassisId) && getChassis(from.chassisId) && known(from.legsId) && getLegs(from.legsId) && known(from.armsId) && (from.armsId === '' || getArms(from.armsId)) &&
    known(from.reactorId) && getReactor(from.reactorId) && known(from.electronicsId) && getElectronics(from.electronicsId) && ALL_MOUNTS.every(fits)
  if (!sound) return { ...DEFAULT_LOADOUTS[1], callsign, pilotId: undefined, stock: true }
  const paint = known(from.paint) && Object.hasOwn(PAINT_SCHEMES, from.paint) ? (from.paint as PaintScheme) : 'gunmetal'
  return normalizeLoadout({ chassisId: from.chassisId as string, legsId: from.legsId as string, armsId: from.armsId as string, reactorId: from.reactorId as string, electronicsId: from.electronicsId as string, weapons, paint, callsign, role: '', stock: true })
}

/** Un colpo di un compagno: solo ciò che serve a farlo volare, vedere e sentire. */
function shotFrom(value: unknown, hostile: boolean): ProjectileEvent | null {
  const raw = fieldsOf(value)
  const origin = numbers(raw.origin, 3, REACH)
  const velocity = numbers(raw.velocity, 3, 5000)
  const kind = SHOT_KINDS.find((id) => id === raw.kind)
  const gravityScale = within(raw.gravityScale, 0, 10)
  const damage = within(raw.damage, 0, 20000)
  const momentum = within(raw.momentum, 0, 1e6)
  const size = within(raw.size, 0, 10)
  const color = typeof raw.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(raw.color) ? raw.color : null
  if (!origin || !velocity || !kind || gravityScale === null || damage === null || momentum === null || size === null || !color) return null
  const cluster = fieldsOf(raw.cluster)
  const falloff = numbers(raw.falloff, 2, 5000)
  const far = fieldsOf(raw.longRange)
  const farFrom = within(far.from, 0, 5000)
  const factor = within(far.factor, 0, 10)
  const infantry = (['carbine', 'shotgun', 'pistol', 'knife', 'grenade'] as const).find((id) => id === raw.infantry)
  return {
    bayId: 1,
    origin: origin as Vec3,
    velocity: velocity as Vec3,
    gravityScale,
    damage,
    momentum,
    color,
    size,
    kind,
    // Colpi ostili solo da chi ospita: è lui che muove gli ostili.
    owner: hostile && raw.owner === 'enemy' ? 'enemy' : 'player',
    remote: true,
    support: raw.support === true || undefined,
    splashPlayer: (hostile && raw.splashPlayer === true) || undefined,
    // Il danno lo conta chi è colpito: servono la caduta con la distanza e il bonus contro gli scudi.
    falloff: (falloff as [number, number] | null) ?? undefined,
    longRange: farFrom !== null && factor !== null ? { from: farFrom, factor } : undefined,
    shieldBonus: within(raw.shieldBonus, 0, 10) ?? undefined,
    homingSeat: whole(raw.homingSeat, 1, 4) ?? undefined,
    target: (numbers(raw.target, 3, REACH) as Vec3 | null) ?? undefined,
    blast: within(raw.blast, 0, 30) ?? undefined,
    life: within(raw.life, 0, 30) ?? undefined,
    flame: raw.flame === true || undefined,
    bomblet: raw.bomblet === true || undefined,
    // Basta sapere che si apre: le bombette arrivano come colpi loro.
    cluster: within(cluster.count, 1, 20) === null ? undefined : { count: 1, spread: 0 },
    infantry
  }
}

function footFrom(value: unknown): MatePacket['foot'] {
  const raw = fieldsOf(value)
  const at = numbers(raw.at, 3, REACH)
  const heading = within(raw.heading, -1e4, 1e4)
  const speed = within(raw.speed, 0, 20)
  if (!at || heading === null || speed === null) return null
  const weapon = typeof raw.weapon === 'string' && Object.hasOwn(FOOT_WEAPONS, raw.weapon) ? (raw.weapon as FootWeaponId) : 'carbine'
  return { at: at as Vec3, heading, weapon, speed, down: raw.down === true }
}

const ZONES: Zone[] = ['core', 'tank', 'legs', 'arms', 'structure']

function claimFrom(value: unknown): Claim | null {
  const raw = fieldsOf(value)
  const n = whole(raw.n, 1, 1e9)
  if (n === null) return null
  const damage = within(raw.damage, 0, 20000)
  const id = whole(raw.id, 0, 1e6)
  const at = numbers(raw.at, 3, REACH) as Vec3 | null
  if (raw.k === 'enemy') {
    const zone = ZONES.find((entry) => entry === raw.zone)
    const wave = whole(raw.wave, 0, 10)
    if (id === null || damage === null || !zone || wave === null) return null
    return { n, k: 'enemy', id, wave, zone, mount: ALL_MOUNTS.find((mount) => mount === raw.mount) ?? null, damage, from: numbers(raw.from, 3, REACH) as Vec3 | null, shieldBonus: within(raw.shieldBonus, 0, 10) ?? undefined }
  }
  if (raw.k === 'unit') return id === null || damage === null ? null : { n, k: 'unit', id, damage }
  if (raw.k === 'blast') {
    const radius = within(raw.radius, 0, 30)
    return !at || damage === null || radius === null ? null : { n, k: 'blast', at, damage, radius }
  }
  if (raw.k === 'smoke') {
    const bearing = within(raw.bearing, -1e4, 1e4)
    return !at || bearing === null ? null : { n, k: 'smoke', at, bearing }
  }
  const index = whole(raw.index, 0, 20)
  return raw.k === 'depot' && index !== null ? { n, k: 'depot', index } : null
}

function enemyFrom(value: unknown): WorldEnemy | null {
  const raw = fieldsOf(value)
  const id = whole(raw.id, 0, 20)
  const source = whole(raw.source, 1, SPIDER + SPECIAL_FOES.length - 1)
  const at = numbers(raw.at, 3, REACH)
  const aim = numbers(raw.aim, 3, 2000)
  const hp = within(raw.hp, 0, 1)
  const shield = within(raw.shield, 0, 1e6)
  if (id === null || source === null || !at || !aim || hp === null || shield === null) return null
  const lost = listOf(raw.lost, 4).flatMap((entry) => {
    const [name, off] = Array.isArray(entry) ? entry : []
    const mount = ALL_MOUNTS.find((other) => other === name)
    return mount ? [[mount, off === true] as [MountId, boolean]] : []
  })
  return { id, source: source as EnemySource, up: within(raw.up, 0, 200) ?? 0, at: at as WorldEnemy['at'], aim: aim as Vec3, hp, shield, lost, alive: raw.alive === true, seen: raw.seen === true, by: whole(raw.by, 0, 4) ?? 0 }
}

function unitFrom(value: unknown): WorldUnit | null {
  const raw = fieldsOf(value)
  const id = whole(raw.id, 0, 1e6)
  const at = numbers(raw.at, 3, REACH)
  const hp = within(raw.hp, 0, 1)
  const shotAt = within(raw.shotAt, -1000, 1e6)
  if (id === null || !at || hp === null || shotAt === null) return null
  return { id, kind: raw.kind === 'tank' ? 'tank' : 'soldier', team: raw.team === 'ally' ? 'ally' : 'enemy', model: whole(raw.model, 0, TANK_MODELS.length - 1) ?? 0, at: at as WorldUnit['at'], hp, moving: raw.moving === true, shotAt }
}

function flightFrom(value: unknown): WorldState['flight'] {
  const raw = fieldsOf(value)
  const origin = numbers(raw.origin, 3, 2000)
  const direction = numbers(raw.direction, 3, 1.01)
  const startedAt = within(raw.startedAt, 0, 1e6)
  if (!origin || !direction || startedAt === null) return null
  return { side: raw.side === 'hostile' ? 'hostile' : 'ally', origin: origin as Vec3, direction: direction as Vec3, startedAt }
}

function worldFrom(value: unknown): WorldState | null {
  const raw = fieldsOf(value)
  const wave = whole(raw.wave, 0, 10)
  const nextWaveAt = within(raw.nextWaveAt, -1, 1e6)
  if (wave === null || nextWaveAt === null) return null
  const pairs = (entry: unknown, limit: number, high: number) => listOf(entry, limit).flatMap((pair) => (numbers(pair, 2, 1e9) && whole((pair as number[])[0], 0, 1e5) !== null && whole((pair as number[])[1], 0, high) !== null ? [pair as [number, number]] : []))
  return {
    acks: pairs(raw.acks, 4, 1e9),
    wave,
    nextWaveAt,
    objectives: indices(raw.objectives, 10),
    depots: indices(raw.depots, 20),
    enemies: listOf(raw.enemies, 6).flatMap((entry) => enemyFrom(entry) ?? []),
    units: listOf(raw.units, 24).flatMap((entry) => unitFrom(entry) ?? []),
    fallen: indices(raw.fallen, 1000),
    crumbled: pairs(raw.crumbled, 1000, 2),
    smoke: listOf(raw.smoke, 40).flatMap((entry) => (numbers(entry, 3, 1e6) ? [entry as [number, number, number]] : [])),
    flight: flightFrom(raw.flight),
    flashes: listOf(raw.flashes).flatMap((entry) => {
      const [id, mount] = Array.isArray(entry) ? entry : []
      const known = ALL_MOUNTS.find((name) => name === mount)
      return whole(id, 0, 20) !== null && known ? [[id as number, known] as [number, MountId]] : []
    }),
    outcome: raw.outcome === 'won' || raw.outcome === 'lost' ? raw.outcome : null
  }
}

/** `fromHost`: solo chi ospita può mandare la battaglia e i colpi ostili. */
export function parsePacket(raw: Fields, fromHost = false): MatePacket | null {
  const sent = within(raw.sent, 0, 1e9)
  const time = within(raw.time, 0, 1e6)
  const phase = PHASES.find((id) => id === raw.phase)
  const mech = numbers(raw.mech, 6, REACH)
  const aim = numbers(raw.aim, 3, 2000)
  const integrity = within(raw.integrity, 0, 1)
  const wind = numbers(raw.wind, 2, 1000)
  if (sent === null || time === null || !phase || !mech || !aim || integrity === null || !wind) return null
  return {
    sent,
    time,
    phase,
    mech: mech as MatePacket['mech'],
    aim: aim as Vec3,
    integrity,
    ecm: within(raw.ecm, 0, 5) ?? 0,
    autopilot: raw.autopilot === true,
    standing: raw.standing === true,
    tons: within(raw.tons, 0, 500) ?? 30,
    foot: footFrom(raw.foot),
    wind: wind as MatePacket['wind'],
    down: listOf(raw.down).filter((id): id is number => Number.isInteger(id)),
    shots: listOf(raw.shots).flatMap((shot) => shotFrom(shot, fromHost) ?? []),
    flashes: ALL_MOUNTS.filter((mount) => listOf(raw.flashes).includes(mount)),
    claims: listOf(raw.claims, 200).flatMap((entry) => claimFrom(entry) ?? []),
    world: fromHost ? worldFrom(raw.world) : null
  }
}
