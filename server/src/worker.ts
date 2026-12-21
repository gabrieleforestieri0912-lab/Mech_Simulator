import { DurableObject } from 'cloudflare:workers'
import { CLOSE, CODE_ALPHABET, CODE_LENGTH, MAX_PACKET, SILENCE_MS, normalizeCode, parseClient } from '../../src/net/protocol'
import { admit, apply, dismiss, expired, pace, snapshot, type RoomState, type Stamp } from './room'

/* ============================================================================
 * Server dei collaboratori: una stanza, un oggetto
 * Inoltra e basta: non conosce la missione e non salva nulla.
 * ========================================================================== */

/** Ogni quanto la stanza si controlla da sola. */
const SWEEP_MS = 15000

interface Env {
  ROOM: DurableObjectNamespace<Room>
  ENTRY_LIMIT: RateLimit
  HOST_LIMIT: RateLimit
}

interface Line {
  socket: WebSocket
  stamps: Stamp[]
  heardAt: number
}

/** Accetta il socket e lo chiude subito: è l'unico modo di dire il motivo a un browser. */
function refuse(code: number): Response {
  const { 0: client, 1: server } = new WebSocketPair()
  server.accept()
  server.close(code)
  return new Response(null, { status: 101, webSocket: client })
}

export class Room extends DurableObject<Env> {
  private room: RoomState = { code: '', seats: [], setup: null, started: false }
  private lines = new Map<number, Line>()
  private openedAt = 0
  private restedAt = 0
  /** Uno stato cambiato da chi andava troppo in fretta: si rispedisce con il messaggio successivo. */
  private stale = false

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const host = url.pathname.startsWith('/host/')
    // Codice già in uso: chi ospita ne chiede un altro.
    if (host && this.room.seats.length > 0) return new Response(null, { status: 409 })
    if (host) this.room = { code: url.pathname.split('/')[2], seats: [], setup: null, started: false }
    if (host) this.openedAt = this.restedAt = Date.now()
    const result = admit(this.room, host, url.searchParams.get('v') ?? '')
    if ('close' in result) return refuse(result.close)

    const { seat } = result.seat
    const { 0: client, 1: socket } = new WebSocketPair()
    // shortcut: niente ibernazione, i ping ogni 3 s la impedirebbero comunque.
    socket.accept()
    const line: Line = { socket, stamps: [], heardAt: Date.now() }
    this.lines.set(seat, line)
    if (host) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS)
    socket.addEventListener('message', ({ data }) => this.hear(seat, line, data))
    const gone = () => this.drop(seat, line, 1000)
    socket.addEventListener('close', gone)
    socket.addEventListener('error', gone)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  /** Giro di controllo: chi tace da solo in una stanza non lo scoprirebbe nessuno, e una stanza dimenticata costa. */
  override async alarm(): Promise<void> {
    const now = Date.now()
    this.sweep(now)
    if (expired(this.room, now, this.openedAt, this.restedAt)) this.shut(CLOSE.expired)
    if (this.lines.size > 0) await this.ctx.storage.setAlarm(now + SWEEP_MS)
  }

  private sweep(now: number): void {
    for (const [seat, line] of [...this.lines]) if (now - line.heardAt > SILENCE_MS) this.drop(seat, line, CLOSE.silent)
  }

  private shut(code: number): void {
    for (const line of this.lines.values()) hangUp(line.socket, code)
    this.lines.clear()
    this.room.seats = []
  }

  private hear(seat: number, line: Line, data: string | ArrayBuffer): void {
    if (this.lines.get(seat) !== line) return
    const now = Date.now()
    const rate = pace(line.stamps, now, typeof data === 'string' ? data.length : 0)
    if (typeof data !== 'string' || data.length > MAX_PACKET || rate === 'abuse') {
      this.drop(seat, line, CLOSE.abuse)
      return
    }
    line.heardAt = now
    this.sweep(now)
    const message = parseClient(data)
    if (message?.t === 'field') {
      // Lo stato dopo dice tutto anche di quello saltato, tranne che uno se n'è andato.
      if (rate === 'skip' && !message.data.gone) return
      const text = JSON.stringify({ t: 'field', from: seat, data: message.data })
      for (const [other, entry] of this.lines) if (other !== seat) send(entry.socket, text)
      return
    }
    if (message && apply(this.room, seat, message)) {
      if (message.t === 'end') this.restedAt = now
      this.stale = true
    }
    // Chi va troppo in fretta viene ascoltato, ma non fa rispedire lo stato a tutti ogni volta.
    if (this.stale && rate === 'ok') this.broadcast()
  }

  private drop(seat: number, line: Line, code: number): void {
    // Il posto può essere già di un altro: la chiusura di un vecchio socket arriva in ritardo.
    if (this.lines.get(seat) !== line) return
    this.lines.delete(seat)
    hangUp(line.socket, code)
    if (dismiss(this.room, seat) === 'open') {
      this.broadcast()
      return
    }
    this.shut(CLOSE.hostLeft)
  }

  private broadcast(): void {
    this.stale = false
    for (const [seat, { socket }] of this.lines) send(socket, JSON.stringify(snapshot(this.room, seat)))
  }
}

function send(socket: WebSocket, text: string): void {
  try {
    socket.send(text)
  } catch {
    // Linea già caduta: la toglie il suo evento di chiusura, o il silenzio.
  }
}

function hangUp(socket: WebSocket, code: number): void {
  try {
    socket.close(code)
  } catch {
    // Già chiuso dall'altra parte.
  }
}

function randomCode(): string {
  let code = ''
  // Si scartano i valori oltre l'ultimo multiplo intero: ogni lettera è ugualmente probabile.
  const ceiling = 256 - (256 % CODE_ALPHABET.length)
  while (code.length < CODE_LENGTH) {
    const [value] = crypto.getRandomValues(new Uint8Array(1))
    if (value < ceiling) code += CODE_ALPHABET[value % CODE_ALPHABET.length]
  }
  return code
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const [, action, text] = url.pathname.split('/')
    const known = action === 'host' ? !text : action === 'join' && Boolean(text)
    if (!known || request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 404 })
    const { success } = await (action === 'host' ? env.HOST_LIMIT : env.ENTRY_LIMIT).limit({ key: request.headers.get('CF-Connecting-IP') ?? 'locale' })
    if (!success) return refuse(CLOSE.abuse)

    const enter = (path: string, code: string) => {
      const target = new URL(url)
      target.pathname = path
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request(target, request))
    }
    if (action === 'join') {
      const code = normalizeCode(text)
      return code ? enter(`/join/${code}`, code) : refuse(CLOSE.missing)
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = randomCode()
      const response = await enter(`/host/${code}`, code)
      if (response.status !== 409) return response
    }
    return refuse(1013)
  }
} satisfies ExportedHandler<Env>
