import { CLOSE, IDLE_MS, LIFETIME_MS, MAX_BYTES, MAX_FLOOD, MAX_PILOTS, MAX_RATE, type ClientMessage, type Profile, type RoomSnapshot, type Setup } from '../../src/net/protocol'

/* Regole della stanza, senza rete: chi entra, chi esce, quando si parte. */

export interface Seat {
  seat: number
  host: boolean
  version: string
  profile: Profile
}

export interface RoomState {
  code: string
  seats: Seat[]
  setup: Setup | null
  started: boolean
}

export function admit(room: RoomState, host: boolean, version: string): { seat: Seat } | { close: number } {
  if (!host) {
    const owner = room.seats.find((entry) => entry.host)
    if (!owner) return { close: CLOSE.missing }
    if (owner.version !== version) return { close: CLOSE.version }
    if (room.started) return { close: CLOSE.started }
    if (room.seats.length >= MAX_PILOTS) return { close: CLOSE.full }
  }
  let free = 1
  while (room.seats.some((entry) => entry.seat === free)) free += 1
  const seat: Seat = { seat: free, host, version, profile: { name: 'Pilota', callsign: 'Mech', ready: false, busy: false, loadout: null } }
  room.seats.push(seat)
  room.seats.sort((a, b) => a.seat - b.seat)
  return { seat }
}

/** Applica un messaggio; true se lo stato è cambiato e va rispedito a tutti. */
export function apply(room: RoomState, seat: number, message: ClientMessage): boolean {
  const self = room.seats.find((entry) => entry.seat === seat)
  if (!self) return false
  if (message.t === 'profile') {
    self.profile = message.profile
    return true
  }
  if (!self.host) return false
  if (message.t === 'setup' && !room.started) {
    room.setup = message.setup
    return true
  }
  if (message.t === 'start' && !room.started && room.setup && room.seats.length > 1 && room.seats.every((entry) => entry.profile.ready)) {
    room.started = true
    return true
  }
  if (message.t === 'end' && room.started) {
    room.started = false
    for (const entry of room.seats) entry.profile = { ...entry.profile, ready: false }
    return true
  }
  return false
}

/** Toglie un pilota; 'closed' se era chi ospitava, e con lui finisce la stanza. */
export function dismiss(room: RoomState, seat: number): 'closed' | 'open' {
  const self = room.seats.find((entry) => entry.seat === seat)
  room.seats = room.seats.filter((entry) => entry !== self)
  return self?.host ? 'closed' : 'open'
}

export function snapshot(room: RoomState, you: number): RoomSnapshot {
  return { t: 'room', code: room.code, you, pilots: room.seats.map(({ seat, host, profile }) => ({ seat, host, ...profile })), setup: room.setup, started: room.started }
}

/** Segna un messaggio all'istante `now`: oltre il ritmo si saltano gli stati dal campo, molto oltre si chiude. */
export function pace(stamps: Stamp[], now: number, size = 0): 'ok' | 'skip' | 'abuse' {
  while (stamps.length > 0 && now - stamps[0].at >= 1000) stamps.shift()
  stamps.push({ at: now, size })
  if (stamps.length > MAX_FLOOD) return 'abuse'
  return stamps.length > MAX_RATE || stamps.reduce((sum, stamp) => sum + stamp.size, 0) > MAX_BYTES ? 'skip' : 'ok'
}

export interface Stamp {
  at: number
  size: number
}

/** La stanza va chiusa: ferma da troppo senza partire, o aperta da troppo. `restedAt`: quando si è aperta o è finita l'ultima missione. */
export function expired(room: RoomState, now: number, openedAt: number, restedAt: number): boolean {
  return now - openedAt > LIFETIME_MS || (!room.started && now - restedAt > IDLE_MS)
}
