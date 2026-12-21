import { DurableObject } from 'cloudflare:workers'
import { CLOSE, CODE_ALPHABET, CODE_LENGTH, MAX_PACKET, SILENCE_MS, normalizeCode, parseClient } from '../../src/net/protocol'
import { admit, apply, dismiss, pace, snapshot, type RoomState } from './room'

/* ============================================================================
 * Server dei collaboratori: una stanza, un oggetto
 * Inoltra e basta: non conosce la missione e non salva nulla.
 * ========================================================================== */

interface Env {
  ROOM: DurableObjectNamespace<Room>
  ENTRY_LIMIT: RateLimit
}

interface Line {
  socket: WebSocket
  stamps: number[]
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

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const host = url.pathname.startsWith('/host/')
    // Codice già in uso: chi ospita ne chiede un altro.
    if (host && this.room.seats.length > 0) return new Response(null, { status: 409 })
    if (host) this.room = { code: url.pathname.split('/')[2], seats: [], setup: null, started: false }
    const result = admit(this.room, host, url.searchParams.get('v') ?? '')
    if ('close' in result) return refuse(result.close)

    const { seat } = result.seat
    const { 0: client, 1: socket } = new WebSocketPair()
    // shortcut: niente ibernazione, i ping ogni 3 s la impedirebbero comunque.
    socket.accept()
    const line: Line = { socket, stamps: [], heardAt: Date.now() }
    this.lines.set(seat, line)
    socket.addEventListener('message', ({ data }) => this.hear(seat, line, data))
    const gone = () => this.drop(seat, line, 1000)
    socket.addEventListener('close', gone)
    socket.addEventListener('error', gone)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  private hear(seat: number, line: Line, data: string | ArrayBuffer): void {
    if (this.lines.get(seat) !== line) return
    const now = Date.now()
    const rate = pace(line.stamps, now)
    if (typeof data !== 'string' || data.length > MAX_PACKET || rate === 'abuse') {
      this.drop(seat, line, CLOSE.abuse)
      return
    }
    line.heardAt = now
    // Gli altri mandano ping di continuo: basta guardare chi tace quando arriva un messaggio.
    for (const [other, entry] of [...this.lines]) if (now - entry.heardAt > SILENCE_MS) this.drop(other, entry, CLOSE.silent)
    const message = parseClient(data)
    if (message?.t === 'field') {
      // Lo stato dopo dice tutto anche di quello saltato, tranne che uno se n'è andato.
      if (rate === 'skip' && !message.data.gone) return
      const text = JSON.stringify({ t: 'field', from: seat, data: message.data })
      for (const [other, entry] of this.lines) if (other !== seat) send(entry.socket, text)
      return
    }
    if (message && apply(this.room, seat, message)) this.broadcast()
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
    for (const entry of this.lines.values()) hangUp(entry.socket, CLOSE.hostLeft)
    this.lines.clear()
    this.room.seats = []
  }

  private broadcast(): void {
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
    const { success } = await env.ENTRY_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'locale' })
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
