import { create } from 'zustand'
import { createEmitter } from '@/lib/events'
import { CLOSE, PING_MS, parseServer, type ClientMessage, type FieldMessage, type Profile, type RoomSnapshot } from '@/net/protocol'

/* ============================================================================
 * Collegamento alla stanza dei collaboratori
 * Solo la linea e l'ultimo stato ricevuto: che cosa farne lo decide
 * `net/squad.ts`. Senza stanza non si apre nessuna connessione.
 * ========================================================================== */

/** Server pubblico delle stanze. Cambiarlo lascia senza server chi ha una versione già installata; vuoto spegne la modalità. */
const PUBLIC_RELAY = 'wss://mech-simulator-relay.mech-simulator.workers.dev'

/** In sviluppo risponde `npm run relay`; `VITE_RELAY_URL` impone un altro indirizzo. */
export function relayUrl(dev: boolean, override?: string): string {
  return override ?? (dev ? 'ws://localhost:8787' : PUBLIC_RELAY)
}

export const RELAY_URL: string = relayUrl(import.meta.env?.DEV ?? true, import.meta.env?.VITE_RELAY_URL)
const OPEN_TIMEOUT_MS = 8000

const REASONS: Record<number, string> = {
  [CLOSE.missing]: 'Nessuna stanza con questo codice',
  [CLOSE.full]: 'La stanza è piena: al massimo quattro piloti',
  [CLOSE.started]: 'La missione è già partita',
  [CLOSE.expired]: 'Stanza scaduta: era aperta da troppo tempo',
  [CLOSE.version]: 'Versioni diverse: aggiornate tutti Mech Simulator',
  [CLOSE.hostLeft]: 'Chi ospitava è uscito: stanza chiusa',
  [CLOSE.abuse]: 'Troppi tentativi: riprova fra un minuto'
}

export function closeReason(code: number): string {
  return REASONS[code] ?? 'Server dei collaboratori non raggiungibile. Il collaudo da solo funziona come sempre'
}

/** Pacchetti dal campo degli altri piloti: troppi per passare dallo store. */
export const fieldLine = createEmitter<FieldMessage>()

interface RoomStore {
  status: 'off' | 'connecting' | 'open'
  room: RoomSnapshot | null
  error: string | null
  open: (target: { code: string } | 'host', version: string, profile: Profile) => void
  send: (message: ClientMessage) => void
  leave: () => void
}

let socket: WebSocket | null = null
let ping: ReturnType<typeof setInterval> | undefined
let patience: ReturnType<typeof setTimeout> | undefined

/** Lascia la linea in corso: da qui in poi i suoi eventi non contano più. */
function hangUp(): void {
  const old = socket
  socket = null
  clearInterval(ping)
  clearTimeout(patience)
  old?.close()
}

export const useRoomStore = create<RoomStore>((set, get) => ({
  status: 'off',
  room: null,
  error: null,

  open: (target, version, profile) => {
    hangUp()
    set({ status: 'connecting', room: null, error: null })
    const line = new WebSocket(`${RELAY_URL}/${target === 'host' ? 'host' : `join/${target.code}`}?v=${encodeURIComponent(version)}`)
    socket = line
    const lost = (code: number) => {
      if (socket !== line) return
      hangUp()
      set({ status: 'off', room: null, error: closeReason(code) })
    }
    patience = setTimeout(() => lost(0), OPEN_TIMEOUT_MS)
    line.onopen = () => {
      if (socket !== line) return
      get().send({ t: 'profile', profile })
      ping = setInterval(() => get().send({ t: 'ping' }), PING_MS)
    }
    line.onmessage = ({ data }) => {
      const message = socket === line && typeof data === 'string' ? parseServer(data) : null
      if (message?.t === 'field') fieldLine.emit(message)
      if (message?.t !== 'room') return
      clearTimeout(patience)
      set({ status: 'open', room: message })
    }
    line.onclose = ({ code }) => lost(code)
  },

  send: (message) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  },

  leave: () => {
    hangUp()
    set({ status: 'off', room: null, error: null })
  }
}))
