import assert from 'node:assert/strict'
import './localStorage'
import { CLOSE, normalizeCode, parseClient, parseServer, showCode, type ClientMessage, type Profile, type RoomPilot, type RoomSnapshot, type Setup } from '@/net/protocol'
import { canStart, host, join, linkSquad, ownProfile } from '@/net/squad'
import { useFieldStore } from '@/field/fieldState'
import { mates, musterMates } from '@/net/mates'
import { loading, useBootStore } from '@/store/useBootStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { RELAY_URL, closeReason, relayUrl, useRoomStore } from '@/store/useRoomStore'
import { admit, apply, dismiss, expired, pace, snapshot, type RoomState, type Stamp } from '../server/src/room'

/* Stanza dei collaboratori: messaggi, regole del server, collegamento, partenza: `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

test('il codice si legge comunque lo si scriva', () => {
  assert.equal(normalizeCode(' k7m-4qx '), 'K7M4QX')
  assert.equal(normalizeCode('k7m 4qx'), 'K7M4QX')
  assert.equal(normalizeCode('K7M4Q'), null)
  assert.equal(normalizeCode('K7M4Q0'), null, "lo zero non è nell'alfabeto")
  assert.equal(showCode('K7M4QX'), 'K7M-4QX')
})

test('i messaggi non validi si scartano', () => {
  assert.equal(parseClient('{'), null)
  assert.equal(parseClient('null'), null)
  assert.equal(parseClient('{"t":"altro"}'), null)
  assert.equal(parseClient('{"t":"setup","setup":{"mode":"x","map":"district","difficulty":"easy"}}'), null)
  const profileOf = (profile: object) => {
    const message = parseClient(JSON.stringify({ t: 'profile', profile: { name: 'Vega', callsign: 'WRAITH', ready: true, busy: false, ...profile } }))
    return message?.t === 'profile' ? message.profile : null
  }
  assert.equal(profileOf({ name: ` ${'a'.repeat(50)}` })?.name, 'a'.repeat(20))
  assert.equal(profileOf({ name: '  ' })?.name, 'Pilota')
  assert.equal(profileOf({ name: 'Ve\u0000ga\n' })?.name, 'Vega')
  assert.equal(profileOf({ busy: true })?.ready, false, 'in officina non si è pronti')
  assert.equal(profileOf({ ready: 'sì' }), null)
  assert.equal(profileOf({ loadout: { x: 'a'.repeat(3000) } })?.loadout, null)
  assert.equal(parseServer('{"t":"room","code":"K7M4QX","you":1,"pilots":"x","setup":null,"started":false}'), null)
  const room = { t: 'room', code: 'K7M4QX', you: 1, pilots: [{ seat: 1, host: true, name: 'Vega', callsign: 'WRAITH', ready: true, busy: false, loadout: { chassisId: 'x' } }], setup: { mode: 'raid', map: 'district', difficulty: 'hard' }, started: false }
  assert.deepEqual(parseServer(JSON.stringify({ ...room, altro: 1 })), room)
  assert.equal(parseServer(JSON.stringify({ ...room, you: 2 })), null, 'il proprio posto deve esserci')
})

const fresh = (): RoomState => ({ code: 'K7M4QX', seats: [], setup: null, started: false })
const ready = (name: string): ClientMessage => ({ t: 'profile', profile: { name, callsign: 'WRAITH', ready: true, busy: false, loadout: null } })

test('la stanza assegna i posti e rifiuta chi non può entrare', () => {
  const room = fresh()
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.missing })
  admit(room, true, '1')
  assert.deepEqual(admit(room, false, '2'), { close: CLOSE.version })
  for (let k = 0; k < 3; k += 1) assert.ok('seat' in admit(room, false, '1'))
  assert.deepEqual(room.seats.map((seat) => seat.seat), [1, 2, 3, 4])
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.full })
  assert.equal(dismiss(room, 2), 'open')
  const back = admit(room, false, '1')
  assert.equal('seat' in back && back.seat.seat, 2, 'il posto libero si riusa')
  assert.deepEqual(snapshot(room, 2).pilots.map((pilot) => pilot.seat), [1, 2, 3, 4], 'in ordine di posto')
  assert.equal(dismiss(room, 1), 'closed')
})

test('si parte solo in due o più, tutti pronti, e solo se lo dice chi ospita', () => {
  const room = fresh()
  admit(room, true, '1')
  apply(room, 1, ready('Vega'))
  apply(room, 1, { t: 'setup', setup: { mode: 'range', map: 'district', difficulty: 'easy' } })
  assert.equal(apply(room, 1, { t: 'start' }), false, 'da soli no')
  admit(room, false, '1')
  assert.equal(apply(room, 1, { t: 'start' }), false, 'il secondo non è pronto')
  apply(room, 2, ready('Falco'))
  assert.equal(apply(room, 2, { t: 'start' }), false, 'non ospita')
  assert.equal(apply(room, 2, { t: 'setup', setup: { mode: 'raid', map: 'district', difficulty: 'hard' } }), false)
  assert.equal(room.setup?.mode, 'range')
  assert.equal(apply(room, 1, { t: 'start' }), true)
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.started })
  assert.equal(apply(room, 1, { t: 'end' }), true)
  assert.equal(room.started, false)
  assert.ok(room.seats.every((seat) => !seat.profile.ready), 'al rientro ci si dichiara di nuovo pronti')
})

test('una stanza dimenticata scade, una missione lunga no', () => {
  const room = fresh()
  const minute = 60000
  assert.equal(expired(room, 29 * minute, 0, 0), false)
  assert.equal(expired(room, 31 * minute, 0, 0), true)
  assert.equal(expired({ ...room, started: true }, 90 * minute, 0, 0), false)
  assert.equal(expired(room, 100 * minute, 0, 80 * minute), false, 'il conto riparte dopo ogni missione')
  assert.equal(expired({ ...room, started: true }, 481 * minute, 0, 480 * minute), true)
})

test('oltre il ritmo si saltano gli stati, molto oltre si chiude', () => {
  const stamps: Stamp[] = []
  for (let k = 0; k < 40; k += 1) assert.equal(pace(stamps, 1000), 'ok')
  // Dieci secondi di pacchetti arrivati insieme dopo un vuoto di rete: nessuno viene cacciato.
  for (let k = 0; k < 150; k += 1) assert.equal(pace(stamps, 1000), 'skip')
  for (let k = 0; k < 10; k += 1) pace(stamps, 1000)
  assert.equal(pace(stamps, 1000), 'abuse')
  assert.equal(pace(stamps, 2001), 'ok')
  const heavy: Stamp[] = []
  for (let k = 0; k < 9; k += 1) assert.equal(pace(heavy, 1000, 64000), 'ok')
  assert.equal(pace(heavy, 1000, 64000), 'skip', 'anche pochi messaggi, se pesano troppo')
})

/** Socket finto: si apre, riceve e cade a comando. */
class FakeSocket {
  static all: FakeSocket[] = []
  static OPEN = 1
  readyState = 0
  sent: unknown[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  constructor(readonly url: string) {
    FakeSocket.all.push(this)
  }
  send(text: string) {
    this.sent.push(JSON.parse(text))
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
  drop(code: number) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}
Object.assign(globalThis, { WebSocket: FakeSocket })
const lastSocket = () => FakeSocket.all[FakeSocket.all.length - 1]
const me: Profile = { name: 'Vega', callsign: 'WRAITH', ready: false, busy: false, loadout: null }
const pilot = (seat: number, isReady: boolean): RoomPilot => ({ seat, host: seat === 1, ...me, ready: isReady })
const roomOf = (pilots: RoomPilot[], extra: Partial<RoomSnapshot> = {}): RoomSnapshot => ({ t: 'room', code: 'K7M4QX', you: 1, pilots, setup: null, started: false, ...extra })
const link = () => useRoomStore.getState()

test('aperto il collegamento parte il profilo e arriva la stanza', () => {
  link().open({ code: 'K7M4QX' }, '1.9.0', me)
  assert.equal(lastSocket().url, `${RELAY_URL}/join/K7M4QX?v=1.9.0`)
  assert.equal(link().status, 'connecting')
  lastSocket().open()
  assert.deepEqual(lastSocket().sent[0], { t: 'profile', profile: me })
  lastSocket().onmessage?.({ data: 'non è json' })
  assert.equal(link().room, null)
  lastSocket().receive(roomOf([pilot(1, false)]))
  assert.equal(link().status, 'open')
  assert.equal(link().room?.code, 'K7M4QX')
})

test('la caduta della linea si spiega e libera la stanza', () => {
  lastSocket().drop(1006)
  assert.equal(link().status, 'off')
  assert.equal(link().room, null)
  assert.equal(link().error, closeReason(1006))
  assert.notEqual(closeReason(4403), closeReason(1006))
})

test('uscire e rientrare: il vecchio collegamento non tocca la stanza nuova', () => {
  link().open('host', '1.9.0', me)
  const old = lastSocket()
  link().leave()
  assert.equal(link().error, null, 'uscire di propria volontà non è un errore')
  link().open('host', '1.9.0', me)
  old.receive(roomOf([pilot(1, false)]))
  old.drop(4410)
  assert.equal(link().status, 'connecting')
  assert.equal(link().error, null)
  link().leave()
  assert.equal(link().status, 'off')
})

test('si può partire solo in due o più e tutti pronti', () => {
  const setup: Setup = { mode: 'range', map: 'district', difficulty: 'easy' }
  assert.equal(canStart(roomOf([pilot(1, true)], { setup })), false)
  assert.equal(canStart(roomOf([pilot(1, true), pilot(2, false)], { setup })), false)
  assert.equal(canStart(roomOf([pilot(1, true), pilot(2, true)], { setup })), true)
  assert.equal(canStart(roomOf([pilot(1, true), pilot(2, true)], { setup: { ...setup, mode: 'raid' } })), true)
  assert.equal(canStart(roomOf([pilot(1, true), pilot(2, true)])), false, 'chi ospita non ha ancora mandato la missione')
  assert.equal(canStart(roomOf([pilot(1, true), pilot(2, true)], { setup, started: true })), false)
})

const flying = (id: number) => useHangarStore.getState().bays[id - 1].testMode

test('in squadra non si parte da soli, e fuori dalla squadra tutto è come prima', () => {
  useHangarStore.setState({ activeBay: 1 })
  useCompanyStore.setState({ wear: {} })
  useRoomStore.setState({ status: 'open', room: roomOf([pilot(1, true)]) })
  useCompanyStore.getState().requestMission(1)
  assert.equal(flying(1), false)
  assert.equal(useHangarStore.getState().toast?.message, 'In squadra si parte insieme: dichiarati pronto')
  useCompanyStore.getState().requestMission(1, true)
  assert.equal(flying(1), true)
  useCompanyStore.getState().requestMission(1)
  assert.equal(flying(1), false, 'il rientro resta libero')
  link().leave()
  useCompanyStore.getState().requestMission(1)
  assert.equal(flying(1), true)
  useCompanyStore.getState().requestMission(1)
})

test('la stanza guida il compagno: missione scelta da chi ospita, pronto che cade, partenza una volta sola', () => {
  const stop = linkSquad()
  const said = (t: string) => lastSocket().sent.filter((message) => (message as ClientMessage).t === t)
  assert.equal(join('corto'), 'Il codice ha sei caratteri, come K7M-4QX')
  assert.equal(join(' k7m-4qx'), null)
  lastSocket().open()
  const two = [pilot(1, true), pilot(2, true)]
  const setup: Setup = { mode: 'raid', map: 'industrial', difficulty: 'hard' }
  lastSocket().receive(roomOf(two, { you: 2, setup }))
  assert.equal(useFieldStore.getState().mode, 'raid')
  useFieldStore.getState().setMode('range')
  assert.equal(useFieldStore.getState().mode, 'raid', 'la missione la sceglie chi ospita')
  assert.equal(said('setup').length, 0)
  const before = said('profile').length
  useHangarStore.getState().setActiveBay(2)
  assert.deepEqual(said('profile').slice(before), [{ t: 'profile', profile: { name: 'Pilota', callsign: useHangarStore.getState().bays[1].loadout.callsign, ready: false, busy: false, loadout: (({ pilotId: _pilot, role: _role, tune: _tune, stock: _stock, ...sent }) => JSON.parse(JSON.stringify(sent)))(useHangarStore.getState().bays[1].loadout) } }])
  lastSocket().receive(roomOf(two, { you: 2, setup, started: true }))
  assert.equal(flying(2), true)
  assert.equal(useFieldStore.getState().pad, 1, 'la piazzola del posto 2')
  useCompanyStore.getState().requestMission(2)
  assert.equal(useFieldStore.getState().pad, 0)
  lastSocket().receive(roomOf([...two], { you: 2, setup, started: true }))
  assert.equal(flying(2), false, 'chi è rientrato non riparte')
  assert.equal(said('end').length, 0)
  lastSocket().drop(4410)
  assert.equal(useHangarStore.getState().toast?.message, closeReason(4410))
  stop()
})

test('chi ospita manda la missione scelta e la chiude al rientro', () => {
  const stop = linkSquad()
  const said = (t: string) => lastSocket().sent.filter((message) => (message as ClientMessage).t === t)
  host()
  lastSocket().open()
  const two = [pilot(1, true), pilot(2, true)]
  lastSocket().receive(roomOf(two))
  assert.equal(said('setup').length, 1)
  useFieldStore.getState().setMode('waves')
  const setup: Setup = { mode: 'waves', map: useFieldStore.getState().map, difficulty: useFieldStore.getState().difficulty }
  assert.deepEqual(said('setup')[1], { t: 'setup', setup })
  lastSocket().receive(roomOf(two, { setup, started: true }))
  assert.equal(flying(2), true)
  assert.equal(said('end').length, 0)
  useRoomStore.setState({ room: roomOf(two, { setup, started: true }) })
  musterMates()
  useCompanyStore.getState().requestMission(2)
  assert.equal(flying(2), true, 'chi ospita la chiuderebbe a tutti: si chiede conferma')
  assert.equal(useHangarStore.getState().toast?.message, 'Se rientri la missione finisce per tutti: premi ancora T')
  assert.equal(said('end').length, 0)
  useCompanyStore.getState().requestMission(2)
  assert.equal(flying(2), false)
  assert.equal(said('end').length, 1)
  mates.clear()
  link().leave()
  stop()
})

test('un mech finito in officina toglie il pronto', () => {
  const stop = linkSquad()
  host()
  lastSocket().open()
  lastSocket().receive(roomOf([pilot(1, true)]))
  useCompanyStore.setState({ wear: { 2: { status: 'assess', parts: {}, loadout: useHangarStore.getState().bays[1].loadout } } })
  const last = lastSocket().sent.at(-1) as ClientMessage
  assert.ok(last.t === 'profile' && last.profile.busy && !last.profile.ready)
  assert.equal(ownProfile(true).ready, false)
  link().leave()
  stop()
})

test('chi è ancora in campo non si vede cambiare la missione: la riceve al rientro', () => {
  useCompanyStore.setState({ wear: {} })
  const stop = linkSquad()
  join('K7M4QX')
  lastSocket().open()
  const two = [pilot(1, true), pilot(2, true)]
  const raid: Setup = { mode: 'raid', map: 'district', difficulty: 'hard' }
  lastSocket().receive(roomOf(two, { you: 2, setup: raid }))
  useHangarStore.setState({ helpOpen: true })
  useSettingsStore.setState({ open: true })
  lastSocket().receive(roomOf(two, { you: 2, setup: raid, started: true }))
  assert.equal(flying(2), true)
  assert.equal(useHangarStore.getState().helpOpen || useSettingsStore.getState().open, false, 'guida e opzioni non coprono la partenza')
  lastSocket().receive(roomOf(two, { you: 2, setup: { mode: 'range', map: 'industrial', difficulty: 'easy' } }))
  assert.equal(useFieldStore.getState().map, 'district')
  assert.equal(useFieldStore.getState().mode, 'raid')
  useCompanyStore.getState().requestMission(2)
  assert.equal(useFieldStore.getState().map, 'industrial')
  link().leave()
  stop()
})

test('mentre ci si collega non si parte da soli', () => {
  join('K7M4QX')
  useCompanyStore.getState().requestMission(2)
  assert.equal(flying(2), false)
  link().leave()
})

test("l'indirizzo del server: in sviluppo il proprio computer, nell'app quello pubblico", () => {
  assert.equal(relayUrl(true), 'ws://localhost:8787')
  assert.equal(relayUrl(false, 'wss://prova.example'), 'wss://prova.example')
  assert.ok(relayUrl(false) === '' || relayUrl(false).startsWith('wss://'), 'nell’app compilata mai il proprio computer, e solo cifrato')
})

// Per ultima: aspetta la dissolvenza, e un errore fa fallire il processo.
void (async () => {
  const boot = useBootStore.getState()
  useHangarStore.setState({ activeBay: 1, booted: true })
  boot.setStage('ready', 1)
  useRoomStore.setState({ status: 'open', room: roomOf([pilot(1, true)]) })
  useCompanyStore.getState().requestMission(1, true)
  assert.equal(flying(1), true, 'in squadra si parte subito')
  assert.equal(loading(), true)
  useCompanyStore.getState().requestMission(1)
  assert.equal(flying(1), false, 'e subito si rientra, anche a caricamento in corso')
  boot.setStage('ready', 1)
  link().leave()
  useCompanyStore.getState().requestMission(1)
  assert.equal(flying(1), false, 'da soli prima sale la copertina')
  useCompanyStore.getState().requestMission(1)
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(flying(1), true, 'due richieste di fila valgono una')
  boot.setStage('settle', 0.9)
  boot.setStage('settle', 0.8)
  assert.equal(useBootStore.getState().progress, 0.9, 'la barra non torna indietro')
  boot.setStage('ready', 1)
  useHangarStore.setState({ booted: false })
  useCompanyStore.getState().requestMission(1)
  console.log('ok - la schermata di caricamento: in squadra la partenza non aspetta, da soli prima si copre la scena')
})()
