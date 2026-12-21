import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { ALL_MOUNTS, fitsMount, getArms, getChassis, getElectronics, getLegs, getReactor, getWeapon, normalizeLoadout } from '@/data/partsCatalog'
import { FOOT_WEAPONS, type FootWeaponId } from '@/field/pilotKit'
import { PAINT_SCHEMES } from '@/lib/palette'
import type { Loadout, MountId, PaintScheme, ProjectileEvent, Vec3 } from '@/types/mecha'
import { NAME_LIMIT } from './protocol'

/* ============================================================================
 * Pacchetto dal campo
 * Quello che ogni pilota manda di sé quindici volte al secondo. Tutte le
 * coordinate sono rispetto al centro della mappa: ognuno la monta attorno alla
 * propria baia. Ciò che arriva non è fidato: numeri finiti, limiti, catalogo.
 * ========================================================================== */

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
  foot: { at: Vec3; heading: number; weapon: FootWeaponId; speed: number; down: boolean } | null
  wind: [direction: number, speed: number]
  /** Tutti i bersagli abbattuti che conosce, non solo gli ultimi: un pacchetto perso non conta. */
  down: number[]
  shots: ProjectileEvent[]
  /** Attacchi che hanno appena sparato: vampa e rinculo della canna. */
  flashes: MountId[]
}

/** Colpi, volate e bersagli al massimo per pacchetto. */
export const PACKET_LIMIT = 64
/** Oltre il bordo della mappa, con margine: più in là non c'è nulla. */
const REACH = 400
const PHASES = ['drop', 'combat', 'ejecting', 'over'] as const
const SHOT_KINDS = ['ballistic', 'missile', 'energy'] as const

type Fields = Record<string, unknown>
const fieldsOf = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {})
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, PACKET_LIMIT) : [])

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
function shotFrom(value: unknown): ProjectileEvent | null {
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
    owner: 'player',
    remote: true,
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

export function parsePacket(raw: Fields): MatePacket | null {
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
    foot: footFrom(raw.foot),
    wind: wind as MatePacket['wind'],
    down: listOf(raw.down).filter((id): id is number => Number.isInteger(id)),
    shots: listOf(raw.shots).flatMap((shot) => shotFrom(shot) ?? []),
    flashes: ALL_MOUNTS.filter((mount) => listOf(raw.flashes).includes(mount))
  }
}
