import assert from 'node:assert/strict'
import { CLOSE, normalizeCode, parseClient, parseServer, showCode, type ClientMessage } from '@/net/protocol'
import { admit, apply, dismiss, overRate, snapshot, type RoomState } from '../server/src/room'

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
  assert.equal(parseServer('{"t":"room","code":"K7M4QX","you":1,"pilots":"x","setup":null,"started":false}'), null)
  const room = { t: 'room', code: 'K7M4QX', you: 1, pilots: [{ seat: 1, host: true, name: 'Vega', callsign: 'WRAITH', ready: true, busy: false }], setup: { mode: 'raid', map: 'district', difficulty: 'hard' }, started: false }
  assert.deepEqual(parseServer(JSON.stringify({ ...room, altro: 1 })), room)
  assert.equal(parseServer(JSON.stringify({ ...room, you: 2 })), null, 'il proprio posto deve esserci')
})

const fresh = (): RoomState => ({ code: 'K7M4QX', seats: [], setup: null, started: false })
const ready = (name: string): ClientMessage => ({ t: 'profile', profile: { name, callsign: 'WRAITH', ready: true, busy: false } })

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

test('il limite di messaggi scatta al quarantunesimo nello stesso secondo', () => {
  const stamps: number[] = []
  for (let k = 0; k < 40; k += 1) assert.equal(overRate(stamps, 1000), false)
  assert.equal(overRate(stamps, 1000), true)
  assert.equal(overRate(stamps, 2001), false)
})
