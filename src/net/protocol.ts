/* ============================================================================
 * Messaggi fra l'app e il server della stanza
 * Un file solo per entrambi, quindi senza import `@/`. Ciò che arriva dalla
 * rete si ricostruisce campo per campo: quello che non si riconosce non passa.
 * ========================================================================== */

export const MAX_PILOTS = 4
/** Peso massimo di un messaggio, byte. */
export const MAX_PACKET = 65536
/** Messaggi al secondo per pilota. */
export const MAX_RATE = 40
/** Oltre questi la linea si chiude. Più alto di dieci secondi di pacchetti: dopo un vuoto arrivano tutti insieme. */
export const MAX_FLOOD = 200
/** Caratteri al secondo per pilota: oltre, gli stati dal campo si saltano. Chi ospita ne manda al massimo la metà. */
export const MAX_BYTES = 600000
/** Una stanza che non parte si chiude, e nessuna resta aperta più a lungo di così. */
export const IDLE_MS = 30 * 60000
export const LIFETIME_MS = 8 * 3600000
/** Senza messaggi per tanto il pilota è considerato uscito. */
export const SILENCE_MS = 10000
export const PING_MS = 3000
export const NAME_LIMIT = 20
/** Caratteri di un equipaggiamento scritto in JSON. */
const LOADOUT_LIMIT = 2048
/** Senza I, L, O, 0 e 1: a voce e a schermo si confondono. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

/** Motivi di chiusura: il browser legge il codice del socket, non gli errori HTTP. */
export const CLOSE = { missing: 4404, full: 4403, silent: 4408, started: 4409, hostLeft: 4410, expired: 4411, version: 4426, abuse: 4429 } as const

const MODES = ['range', 'skirmish', 'waves', 'raid'] as const
const MAPS = ['district', 'industrial'] as const
const DIFFICULTIES = ['easy', 'normal', 'hard'] as const

export interface Setup {
  mode: (typeof MODES)[number]
  map: (typeof MAPS)[number]
  difficulty: (typeof DIFFICULTIES)[number]
}

export interface Profile {
  name: string
  /** Nominativo del mech scelto. */
  callsign: string
  ready: boolean
  /** Il mech è in officina: non può partire. */
  busy: boolean
  /** Pezzi e armi del mech. Li controlla chi li riceve (`net/packet.ts`): qui il catalogo non c'è. */
  loadout: Record<string, unknown> | null
}

export interface RoomPilot extends Profile {
  seat: number
  host: boolean
}

export type ClientMessage = { t: 'profile'; profile: Profile } | { t: 'setup'; setup: Setup } | { t: 'start' } | { t: 'end' } | { t: 'ping' } | { t: 'field'; data: Fields }

/** Dal campo: lo stato di un altro pilota, che il server inoltra senza guardarci dentro. */
export interface FieldMessage {
  t: 'field'
  from: number
  data: Fields
}

export interface RoomSnapshot {
  t: 'room'
  code: string
  /** Posto di chi riceve. */
  you: number
  pilots: RoomPilot[]
  setup: Setup | null
  started: boolean
}

/** Il codice come lo si scrive a mano, con spazi, trattini o minuscole; null se non può essere un codice. */
export function normalizeCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '')
  return code.length === CODE_LENGTH && [...code].every((letter) => CODE_ALPHABET.includes(letter)) ? code : null
}

export function showCode(code: string): string {
  return `${code.slice(0, 3)}-${code.slice(3)}`
}

type Fields = Record<string, unknown>

function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : null
}

function parseFields(text: string): Fields | null {
  try {
    return fieldsOf(JSON.parse(text))
  } catch {
    return null
  }
}

function label(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  // Caratteri di controllo e segni che invertono la scrittura: in un nome servono solo a ingannare.
  return value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, NAME_LIMIT).trim() || fallback
}

function profileFrom(value: unknown): Profile | null {
  const raw = fieldsOf(value)
  if (!raw || typeof raw.ready !== 'boolean' || typeof raw.busy !== 'boolean') return null
  const loadout = fieldsOf(raw.loadout)
  return {
    name: label(raw.name, 'Pilota'),
    callsign: label(raw.callsign, 'Mech'),
    ready: raw.ready && !raw.busy,
    busy: raw.busy,
    loadout: loadout && JSON.stringify(loadout).length <= LOADOUT_LIMIT ? loadout : null
  }
}

function setupFrom(value: unknown): Setup | null {
  const raw = fieldsOf(value)
  const mode = MODES.find((id) => id === raw?.mode)
  const map = MAPS.find((id) => id === raw?.map)
  const difficulty = DIFFICULTIES.find((id) => id === raw?.difficulty)
  return mode && map && difficulty ? { mode, map, difficulty } : null
}

export function parseClient(text: string): ClientMessage | null {
  const raw = parseFields(text)
  if (!raw) return null
  if (raw.t === 'start' || raw.t === 'end' || raw.t === 'ping') return { t: raw.t }
  if (raw.t === 'profile') {
    const profile = profileFrom(raw.profile)
    return profile && { t: 'profile', profile }
  }
  if (raw.t === 'field') {
    const data = fieldsOf(raw.data)
    return data && { t: 'field', data }
  }
  if (raw.t === 'setup') {
    const setup = setupFrom(raw.setup)
    return setup && { t: 'setup', setup }
  }
  return null
}

export function parseServer(text: string): RoomSnapshot | FieldMessage | null {
  const raw = parseFields(text)
  if (raw?.t === 'field') {
    const data = fieldsOf(raw.data)
    return data && Number.isInteger(raw.from) ? { t: 'field', from: raw.from as number, data } : null
  }
  if (!raw || raw.t !== 'room' || typeof raw.code !== 'string' || typeof raw.started !== 'boolean' || !Array.isArray(raw.pilots)) return null
  const code = normalizeCode(raw.code)
  if (!code || raw.pilots.length > MAX_PILOTS) return null
  const pilots: RoomPilot[] = []
  for (const entry of raw.pilots) {
    const pilot = fieldsOf(entry)
    const profile = profileFrom(entry)
    if (!pilot || !profile || !Number.isInteger(pilot.seat) || typeof pilot.host !== 'boolean') return null
    pilots.push({ seat: pilot.seat as number, host: pilot.host, ...profile })
  }
  const you = pilots.find((pilot) => pilot.seat === raw.you)
  if (!you) return null
  return { t: 'room', code, you: you.seat, pilots, setup: setupFrom(raw.setup), started: raw.started }
}
