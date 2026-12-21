import assert from 'node:assert/strict'
import './localStorage'
import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { getBayLayout } from '@/data/bays'
import { PADS, fellTarget, field, mapCentre, useFieldStore } from '@/field/fieldState'
import { fireBus, shotBus } from '@/lib/events'
import { blankView, collect, createMate, linkMates, mates, receive, mateClock, musterMates, stepMates, syncClock, view, useMates } from '@/net/mates'
import { cleanLoadout, parsePacket, type MatePacket } from '@/net/packet'
import { parseClient, parseServer, type RoomPilot } from '@/net/protocol'
import { fieldLine, useRoomStore } from '@/store/useRoomStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { ProjectileEvent } from '@/types/mecha'

/* Compagni in campo: pacchetti, interpolazione, orologio, colpi e bersagli comuni. `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const packetAt = (sent: number, x: number, extra: Partial<MatePacket> = {}): MatePacket => ({
  sent, time: sent, phase: 'combat', mech: [x, 0, 0, 0, 10, 0], aim: [0, 3, 50], integrity: 1, foot: null, wind: [0, 4], down: [], shots: [], flashes: [], ...extra
})
const shot: ProjectileEvent = { bayId: 3, origin: [1, 2, 3], velocity: [0, 0, 200], gravityScale: 1, damage: 50, momentum: 900, color: '#ffcc00', size: 0.5, kind: 'ballistic', owner: 'player' }

test("un equipaggiamento sconosciuto diventa un mech di serie, uno buono resta com'è", () => {
  for (const loadout of Object.values(DEFAULT_LOADOUTS)) {
    const clean = cleanLoadout(JSON.parse(JSON.stringify(loadout)))
    assert.equal(clean.chassisId, loadout.chassisId)
    assert.deepEqual(clean.weapons.leftHand ?? null, loadout.weapons.leftHand ?? null)
    assert.equal(clean.stock, true)
    assert.equal(clean.pilotId, undefined)
  }
  const stock = DEFAULT_LOADOUTS[1].chassisId
  const good = DEFAULT_LOADOUTS[3]
  for (const bad of [null, 7, {}, { ...good, chassisId: 'x' }, { ...good, chassisId: 'constructor' }, { ...good, weapons: { leftHand: 'x' } }, { ...good, weapons: 5, legsId: null }]) assert.equal(cleanLoadout(bad).chassisId, stock)
  assert.equal(cleanLoadout({ ...good, callsign: 'a'.repeat(50) }).callsign.length, 20)
  assert.equal(cleanLoadout({ ...good, armsId: '', weapons: {} }).chassisId, good.chassisId, 'un mech senza braccia è lecito')
})

test('un pacchetto con numeri impossibili si scarta, un colpo sbagliato no', () => {
  const read = (extra: object) => parsePacket(JSON.parse(JSON.stringify({ ...packetAt(1, 5), ...extra })))
  assert.deepEqual(read({})?.mech, [5, 0, 0, 0, 10, 0])
  assert.equal(read({ mech: [null, 0, 0, 0, 0, 0] }), null, 'NaN e infinito in JSON diventano null')
  assert.equal(parsePacket({ ...packetAt(1, NaN) } as never), null)
  assert.equal(parsePacket({ ...packetAt(1, Infinity) } as never), null)
  assert.equal(read({ mech: [900, 0, 0, 0, 0, 0] }), null)
  assert.equal(read({ integrity: 2 }), null)
  const mixed = read({ shots: [shot, { ...shot, damage: -1 }, { ...shot, kind: 'x' }, { ...shot, owner: 'enemy', homingSeat: 9 }] })
  assert.equal(mixed?.shots.length, 2)
  assert.ok(mixed?.shots.every((entry) => entry.owner === 'player' && entry.remote && entry.homingSeat === undefined))
  assert.equal(read({ shots: Array(100).fill(shot), down: Array(100).fill(1) })?.shots.length, 64)
  const line = { t: 'field', data: { a: 1 } }
  assert.deepEqual(parseClient(JSON.stringify(line)), line)
  assert.deepEqual(parseServer(JSON.stringify({ ...line, from: 2 })), { ...line, from: 2 })
  assert.equal(parseServer(JSON.stringify(line)), null)
})

test('da soli la mappa sta sulla baia; in squadra ognuno è sulla sua piazzola', () => {
  const bay = getBayLayout(3).position
  assert.deepEqual(mapCentre(3, 0), { x: bay[0], z: bay[2] })
  for (const [pad, id] of [[0, 1], [1, 4], [2, 2], [3, 6]] as const) {
    const centre = mapCentre(id, pad)
    const at = getBayLayout(id).position
    assert.deepEqual([at[0] - centre.x, at[2] - centre.z].map((value) => Math.round(value * 1e6) / 1e6), PADS[pad])
    assert.ok(Math.max(Math.abs(centre.x), Math.abs(centre.z)) + 240 < 300, 'il terreno solido copre la mappa')
  }
})

const out = blankView()
const mate = () => createMate(2, 'Falco', DEFAULT_LOADOUTS[2])

test('fra due pacchetti si interpola, dalla parte corta per la direzione', () => {
  const one = mate()
  receive(one, packetAt(10, 0, { mech: [0, 0, 0, 3.1, 0, 0] }), 100)
  receive(one, packetAt(10.1, 1, { mech: [1, 0, 0, -3.1, 0, 0] }), 100.1)
  assert.equal(view(one, 100.05 + 0.12, out), true)
  assert.ok(Math.abs(out.position.x - 0.5) < 1e-6, `x ${out.position.x}`)
  assert.ok(Math.abs(Math.cos(out.heading) + 1) < 1e-3, 'passa da π, non da zero')
})

test('con la rete a scatti il mech scorre senza tornare indietro', () => {
  const one = mate()
  // Numeri fissi al posto del caso: ritardi fra 0 e 100 ms, consegna in ordine come fa il socket.
  const arrivals: Array<{ at: number; packet: MatePacket }> = []
  for (let k = 0; k < 150; k += 1) {
    const sent = k / 15
    const at = Math.max(sent + 0.04 + ((k * 37) % 101) / 1000, arrivals[k - 1]?.at ?? 0)
    arrivals.push({ at, packet: packetAt(sent, sent * 8, { mech: [sent * 8, 0, 0, 0, 8, 0] }) })
  }
  let last = -Infinity
  let worst = 0
  for (let now = 0; now < 10; now += 1 / 60) {
    while (arrivals.length > 0 && arrivals[0].at <= now) receive(one, arrivals.shift()!.packet, now)
    if (!view(one, now, out)) continue
    if (now > 1) {
      assert.ok(out.position.x >= last - 1e-6, `torna indietro a ${now}`)
      worst = Math.max(worst, out.position.x - last)
    }
    last = out.position.x
  }
  assert.ok(worst < 0.5, `salto di ${worst}`)
})

test('se i pacchetti mancano prosegue poco, si ferma, e dopo tre secondi sparisce', () => {
  const one = mate()
  receive(one, packetAt(0, 0), 50)
  assert.equal(view(one, 50.12 + 0.2, out), true)
  assert.ok(Math.abs(out.position.x - 2) < 1e-6)
  view(one, 51.5, out)
  assert.ok(Math.abs(out.position.x - 2.5) < 1e-6)
  assert.equal(out.vx, 0, 'fermo: le gambe non camminano')
  assert.equal(view(one, 53.1, out), false)
  const dropping = mate()
  receive(dropping, packetAt(0, 0, { phase: 'drop' }), 50)
  assert.equal(view(dropping, 50.2, out), false, 'durante lo sgancio non si vede')
})

test("l'orologio segue chi ospita senza strappi e senza tornare indietro", () => {
  assert.ok(Math.abs(syncClock(10, 10.5, 1 / 60, false) - (10 + 0.1 / 60)) < 1e-9)
  assert.ok(syncClock(10, 9, 1 / 60, false) > 10 - 1 / 60, 'rallenta, ma il fotogramma resta in avanti')
  assert.equal(syncClock(10, 13, 1 / 60, false), 13, 'un computer lento non resta indietro per sempre')
  assert.equal(syncClock(3, 5, 1 / 60, true), 5, 'nello sgancio si recupera subito')
  assert.equal(syncClock(5, 3, 1 / 60, true) < 5, true)
})

test('i colpi propri partono una volta, quelli ricevuti non rimbalzano', () => {
  const stop = linkMates()
  const pilot = (seat: number, name: string): RoomPilot => ({ seat, host: seat === 1, name, callsign: 'X', ready: true, busy: false, loadout: { ...DEFAULT_LOADOUTS[2] } })
  useRoomStore.setState({ status: 'open', room: { t: 'room', code: 'K7M4QX', you: 1, pilots: [pilot(1, 'Vega'), pilot(2, 'Falco')], setup: null, started: true } })
  useHangarStore.setState({ activeBay: 4 })
  const centre = mapCentre(4, 0)
  field.centre.set(centre.x, 0, centre.z)
  field.targets = [3, 5, 7].map((id) => ({ id, base: new THREE.Vector3(), position: new THREE.Vector3(), alive: true }))
  field.messages = []
  musterMates()
  useFieldStore.setState({ phase: 'combat' })
  assert.deepEqual(useMates.getState().seats, [2])

  fireBus.emit({ ...shot, origin: [centre.x + 1, 2, centre.z + 3] })
  fireBus.emit({ ...shot, owner: 'enemy' })
  shotBus.emit('muzzle-bay4-leftHand')
  shotBus.emit('muzzle-bay102-leftHand')
  const first = collect(1)
  assert.deepEqual(first.shots.map((entry) => entry.owner), ['player', 'enemy'], 'chi ospita manda anche i colpi ostili')
  assert.deepEqual(first.shots[0].origin.map((value) => Math.round(value * 100) / 100), [1, 2, 3], 'coordinate della mappa')
  assert.deepEqual(first.flashes, ['leftHand'])
  assert.equal(collect(2).shots.length, 0)

  const heard: ProjectileEvent[] = []
  const off = fireBus.on((event) => heard.push(event))
  const data = JSON.parse(JSON.stringify(packetAt(1, 5, { shots: [{ ...shot, target: [0, 1, 9] }], down: [3, 5] })))
  fieldLine.emit({ t: 'field', from: 2, data })
  assert.equal(heard.length, 0, 'parte quando il mech a schermo arriva a quel punto')
  stepMates(mateClock() + 0.2, 1 / 60)
  collect(2.5)
  assert.equal(heard.length, 1)
  assert.ok(heard[0].remote)
  assert.deepEqual(heard[0].origin, [centre.x + 1, 2, centre.z + 3])
  assert.deepEqual(heard[0].target, [centre.x, 1, centre.z + 9])
  assert.equal(collect(3).shots.length, 0, 'non rimbalza')
  assert.deepEqual(field.targets.map((target) => target.alive), [false, false, true])
  const said = field.messages.length
  assert.ok(field.messages[0].text.startsWith('Falco ha abbattuto un bersaglio'))
  fieldLine.emit({ t: 'field', from: 2, data })
  assert.equal(field.messages.length, said, 'i bersagli già a terra non si contano due volte')
  assert.deepEqual(collect(4).down, [3, 5])
  fieldLine.emit({ t: 'field', from: 9, data })
  fieldLine.emit({ t: 'field', from: 2, data: { rotto: true } })
  assert.equal(mates.size, 1, 'mittenti sconosciuti e pacchetti rotti non contano')

  fieldLine.emit({ t: 'field', from: 2, data: { gone: true } })
  assert.deepEqual(useMates.getState().seats, [])
  assert.equal(field.messages[0].text, 'Falco è rientrato')
  stepMates(5, 1 / 60)
  off()
  useFieldStore.setState({ phase: 'idle' })
  useRoomStore.getState().leave()
  stop()
})

test('chi si scollega sparisce, e finita la missione non resta nessuno', () => {
  const stop = linkMates()
  const pilot = (seat: number): RoomPilot => ({ seat, host: seat === 1, name: `P${seat}`, callsign: 'X', ready: true, busy: false, loadout: null })
  const room = { t: 'room' as const, code: 'K7M4QX', you: 1, pilots: [pilot(1), pilot(2), pilot(3)], setup: null, started: true }
  useRoomStore.setState({ status: 'open', room })
  musterMates()
  useFieldStore.setState({ phase: 'drop' })
  assert.deepEqual(useMates.getState().seats, [2, 3])
  useRoomStore.setState({ room: { ...room, pilots: [pilot(1), pilot(3)] } })
  assert.deepEqual(useMates.getState().seats, [3])
  assert.equal(field.messages[0].text, 'P2 si è scollegato')
  const said = field.messages.length
  useRoomStore.setState({ room: null })
  assert.deepEqual(useMates.getState().seats, [])
  assert.equal(field.messages.length, said, 'se cade la nostra linea non si accusano gli altri')
  useFieldStore.setState({ phase: 'idle' })
  assert.deepEqual(useMates.getState().seats, [])
  useRoomStore.getState().leave()
  stop()
})

test('un bersaglio cade una volta sola', () => {
  field.targets = [{ id: 1, base: new THREE.Vector3(), position: new THREE.Vector3(), alive: true }]
  field.messages = []
  fellTarget(1)
  fellTarget(1)
  assert.deepEqual(field.messages.map((message) => message.text), ['Tutti i bersagli abbattuti'])
})
