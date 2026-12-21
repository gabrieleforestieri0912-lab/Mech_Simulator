import assert from 'node:assert/strict'
import { normalizeCode, parseClient, parseServer, showCode } from '@/net/protocol'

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
