import { useEffect } from 'react'
import * as THREE from 'three'
import { create } from 'zustand'
import { playerIntegrity } from '@/field/damage'
import { resolveLoadout } from '@/data/partsCatalog'
import { fellTarget, field, pushMessage, useFieldStore, type SquadEntry } from '@/field/fieldState'
import { fireBus, shotBus } from '@/lib/events'
import { muzzleName } from '@/lib/names'
import { computeMechRig, type MechRig } from '@/sim/rig'
import { fieldLine, useRoomStore } from '@/store/useRoomStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Loadout, MountId, ProjectileEvent, Vec3 } from '@/types/mecha'
import { applyClaim, applyWorld, moveWorld, resetBattle, writeWorld } from './battle'
import { acceptClaims, pendingClaims, resetClaims } from './claims'
import { PACKET_LIMIT, cleanLoadout, parsePacket, type MatePacket } from './packet'
import { leading, ownSeat } from './role'

/* ============================================================================
 * Compagni in campo
 * Ognuno comanda il proprio mech e ne manda lo stato agli altri; chi riceve lo
 * mostra con un attimo di ritardo, fra due pacchetti già arrivati, così la rete
 * a scatti non si vede. I colpi viaggiano una volta sola, da chi li ha sparati.
 * ========================================================================== */

/** Ritardo con cui si mostrano i compagni, secondi: copre gli scatti della rete. */
export const DELAY = 0.12
const SEND_EVERY = 1 / 15
/** Richieste per pacchetto: le altre aspettano la conferma delle prime. Così il pacchetto resta lontano dal limite. */
const CLAIMS_SENT = 100
const KEPT = 20
/** Finiti i pacchetti il mech prosegue per tanto, poi si ferma. */
const COAST = 0.25
/** Senza pacchetti per tanto non si mostra più. */
const LOST_AFTER = 3
/** Quanto può crescere lo scarto fra gli orologi, secondi al secondo. */
const LAG_DRIFT = 0.005
/** Di quanto l'orologio della missione può correre o rallentare per seguire chi ospita. */
const CLOCK_SLEW = 0.1

export interface Mate {
  seat: number
  name: string
  loadout: Loadout
  rig: MechRig
  packets: MatePacket[]
  /** Scarto fra il nostro orologio e il suo, con il viaggio più breve visto finora. */
  lag: number
  heardAt: number
  /** Spari ricevuti, da far partire quando il mech a schermo arriva a quell'istante. */
  pending: Array<Pick<MatePacket, 'sent' | 'shots' | 'flashes' | 'world'>>
  /** Com'è a schermo in questo fotogramma, nel mondo: lo aggiorna `stepMates`. */
  seen: MateView
  shown: boolean
}

export interface MateView {
  position: THREE.Vector3
  heading: number
  vx: number
  vz: number
  aim: THREE.Vector3
  integrity: number
  foot: MatePacket['foot']
}

export function blankView(): MateView {
  return { position: new THREE.Vector3(), heading: 0, vx: 0, vz: 0, aim: new THREE.Vector3(), integrity: 1, foot: null }
}

export const mates = new Map<number, Mate>()
/** Posti dei compagni da montare: cambia solo quando uno entra in campo o ne esce. */
export const useMates = create<{ seats: number[] }>(() => ({ seats: [] }))

/** Numero di baia finto per i pezzi di un compagno: le sue volate non sono quelle del pilota né degli ostili. */
export function mateBay(seat: number): BayId {
  return (200 + seat) as BayId
}

export function createMate(seat: number, name: string, loadout: Loadout): Mate {
  return { seat, name, loadout, rig: computeMechRig(loadout, resolveLoadout(loadout)), packets: [], lag: Infinity, heardAt: -Infinity, pending: [], seen: blankView(), shown: false }
}

export function receive(mate: Mate, packet: MatePacket, now: number): void {
  const last = mate.packets.at(-1)
  if (last && packet.sent <= last.sent) return
  const lag = now - packet.sent
  mate.lag = last ? Math.min(lag, mate.lag + (now - mate.heardAt) * LAG_DRIFT) : lag
  mate.heardAt = now
  mate.packets.push(packet)
  if (mate.packets.length > KEPT) mate.packets.shift()
}

/** Dove mostrare il compagno in questo istante, in coordinate della mappa; false se non è in campo. */
export function view(mate: Mate, now: number, out: MateView): boolean {
  const { packets } = mate
  if (packets.length === 0 || now - mate.heardAt > LOST_AFTER) return false
  const at = now - mate.lag - DELAY
  let index = packets.length - 1
  while (index > 0 && packets[index].sent > at) index -= 1
  const a = packets[index]
  const b = packets[index + 1]
  if (a.phase === 'drop') return false
  const [ax, ay, az, heading, vx, vz] = a.mech
  out.integrity = a.integrity
  out.foot = a.foot
  if (b) {
    const t = THREE.MathUtils.clamp((at - a.sent) / (b.sent - a.sent), 0, 1)
    out.position.set(ax + (b.mech[0] - ax) * t, ay + (b.mech[1] - ay) * t, az + (b.mech[2] - az) * t)
    out.heading = heading + Math.atan2(Math.sin(b.mech[3] - heading), Math.cos(b.mech[3] - heading)) * t
    out.vx = vx
    out.vz = vz
    out.aim.set(...a.aim).lerp(scratch.set(...b.aim), t)
    if (a.foot && b.foot) out.foot = { ...a.foot, at: a.foot.at.map((value, axis) => value + ((b.foot?.at[axis] ?? value) - value) * t) as Vec3 }
    return true
  }
  const late = Math.max(0, at - a.sent)
  const coast = Math.min(late, COAST)
  out.position.set(ax + vx * coast, ay, az + vz * coast)
  out.heading = heading
  out.vx = late > COAST ? 0 : vx
  out.vz = late > COAST ? 0 : vz
  out.aim.set(...a.aim)
  return true
}
const scratch = new THREE.Vector3()

/** Oltre questo ritardo l'orologio non si rincorre: si salta. Capita ai computer lenti, che perdono fotogrammi. */
const CLOCK_JUMP = 1

/** L'orologio della missione, avvicinato a quello di chi ospita. Nello sgancio chi è indietro recupera subito. */
export function syncClock(time: number, hostTime: number, delta: number, dropping: boolean): number {
  if (hostTime > time + (dropping ? 0 : CLOCK_JUMP)) return hostTime
  const slew = CLOCK_SLEW * delta
  return time + THREE.MathUtils.clamp(hostTime - time, -slew, slew)
}

/* -------------------------------------------------------------------------- */
/* Invio                                                                      */
/* -------------------------------------------------------------------------- */

const outbox = { shots: [] as ProjectileEvent[], flashes: new Set<MountId>(), hostile: new Map<string, [id: number, mount: MountId]>(), sentAt: 0 }

const round = (value: number) => Math.round(value * 1000) / 1000
function toMap([x, y, z]: Vec3): Vec3 {
  return [round(x - field.centre.x), round(y), round(z - field.centre.z)]
}
function toWorld([x, y, z]: Vec3): Vec3 {
  return [x + field.centre.x, y, z + field.centre.z]
}

/** Il pacchetto da mandare adesso; svuota i colpi in attesa. */
export function collect(now: number): MatePacket {
  const { player, foot, wind } = field
  const { phase, result } = useFieldStore.getState()
  const packet: MatePacket = {
    sent: round(now),
    time: round(field.time),
    phase: phase === 'idle' ? 'over' : phase,
    mech: [...toMap(player.position.toArray()), round(player.heading), round(player.velocity.x), round(player.velocity.z)],
    aim: toMap(player.aimPoint.toArray()),
    integrity: round(playerIntegrity()),
    ecm: player.sensors.ecm,
    autopilot: field.autopilot,
    standing: phase === 'drop' || phase === 'combat' || result === 'won',
    tons: round(player.massKg / 1000),
    foot: foot.active ? { at: toMap(foot.position.toArray()), heading: round(foot.heading + field.look.yaw), weapon: foot.weapon, speed: round(foot.speed), down: foot.hp <= 0 } : null,
    wind: [round(wind.direction), round(wind.speed)],
    down: field.targets.filter((target) => !target.alive).map((target) => target.id),
    shots: outbox.shots.map((shot) => ({ ...shot, origin: toMap(shot.origin), velocity: shot.velocity.map(round) as Vec3, target: shot.target && toMap(shot.target) })),
    flashes: [...outbox.flashes],
    claims: leading() ? [] : pendingClaims().slice(0, CLAIMS_SENT),
    world: leading() ? writeWorld([...outbox.hostile.values()]) : null
  }
  outbox.shots = []
  outbox.flashes.clear()
  outbox.hostile.clear()
  return packet
}

/** Secondi veri: l'orologio della missione rallenta con i fotogrammi, questo no. */
export const mateClock = () => performance.now() / 1000

/** Fa partire i colpi dei compagni insieme al loro mech, che si vede con un attimo di ritardo. */
function releaseShots(now: number): void {
  for (const mate of mates.values()) {
    while (mate.pending.length > 0 && mate.pending[0].sent <= now - mate.lag - DELAY) {
      const { shots, flashes, world } = mate.pending.shift()!
      const bayId = mateBay(mate.seat)
      for (const mount of flashes) shotBus.emit(muzzleName(bayId, mount))
      for (const [id, mount] of world?.flashes ?? []) shotBus.emit(muzzleName(ENEMY_BAY + id, mount))
      for (const shot of shots) fireBus.emit({ ...shot, bayId, origin: toWorld(shot.origin), target: shot.target && toWorld(shot.target) })
    }
  }
}

/** Le volate degli ostili si chiamano così: da 100 in su (vedi `Enemies`). */
export const ENEMY_BAY = 100

/** Un passo della squadra: si segue l'orologio di chi ospita e si manda il proprio stato. */
export function stepMates(now: number, delta: number): void {
  for (const mate of mates.values()) {
    mate.shown = view(mate, now, mate.seen)
    mate.seen.position.x += field.centre.x
    mate.seen.position.z += field.centre.z
    mate.seen.aim.x += field.centre.x
    mate.seen.aim.z += field.centre.z
  }
  releaseShots(now)
  const { room, send } = useRoomStore.getState()
  if (!room) return
  const host = room.pilots.find((pilot) => pilot.host)
  const lead = host && mates.get(host.seat)
  const last = lead?.packets.at(-1)
  if (lead && last && now - lead.heardAt < LOST_AFTER) {
    field.time = syncClock(field.time, last.time + now - lead.lag - last.sent, delta, useFieldStore.getState().phase === 'drop')
    ;[field.wind.direction, field.wind.speed] = last.wind
    if (!leading()) moveWorld(now - lead.lag - DELAY)
  }
  if (now - outbox.sentAt < SEND_EVERY) return
  outbox.sentAt = now
  send({ t: 'field', data: { ...collect(now) } })
}

/* -------------------------------------------------------------------------- */
/* Ricezione                                                                  */
/* -------------------------------------------------------------------------- */

const publish = () => useMates.setState({ seats: [...mates.keys()] })

/** Posizioni dei compagni in campo, nel mondo: per bussola e minimappa. */
export function matePositions(): THREE.Vector3[] {
  return [...mates.values()].flatMap((mate) => (mate.shown ? mate.seen.position : []))
}

/** La squadra per il rapporto; niente da soli. `standing`: com'è finita per il pilota di questo computer. */
export function squadReport(standing: boolean): SquadEntry[] | undefined {
  if (field.squad.length === 0) return undefined
  const own = ownSeat()
  return field.squad.map((entry) => ({ ...entry, kills: field.tally[entry.seat] ?? 0, standing: mates.has(entry.seat) ? (mates.get(entry.seat)?.packets.at(-1)?.standing ?? false) : entry.seat === own && standing }))
}

/** I compagni che possono ancora combattere, uno per uno; chi deve ancora farsi sentire conta. */
export function mateFighters(): boolean[] {
  return [...mates.values()].map((mate) => {
    const phase = mate.packets.at(-1)?.phase ?? 'drop'
    return phase === 'drop' || phase === 'combat'
  })
}

function removeMate(mate: Mate, message: string): void {
  mates.delete(mate.seat)
  publish()
  pushMessage(message)
}

function hear(from: number, data: Record<string, unknown>): void {
  const mate = mates.get(from)
  if (!mate) return
  const fromHost = useRoomStore.getState().room?.pilots.some((pilot) => pilot.seat === from && pilot.host) ?? false
  if (data.gone === true) {
    if (fromHost && field.outcome === null) field.abandoned = true
    removeMate(mate, `${mate.name} è rientrato`)
    return
  }
  const packet = parsePacket(data, fromHost)
  if (!packet) return
  if (leading()) acceptClaims(from, packet.claims, applyClaim)
  else if (packet.world) applyWorld(packet.world, packet.sent)
  receive(mate, packet, mateClock())
  for (const id of packet.down) fellTarget(id, `${mate.name} ha abbattuto un bersaglio`)
  if (packet.shots.length + packet.flashes.length + (packet.world?.flashes.length ?? 0) > 0) mate.pending.push(packet)
}

/** Alla partenza, prima di schierare gli ostili: chi c'è in squadra, e nessun residuo della missione di prima. */
export function musterMates(): void {
  const { room } = useRoomStore.getState()
  outbox.shots = []
  outbox.flashes.clear()
  outbox.hostile.clear()
  resetClaims()
  resetBattle()
  mates.clear()
  field.squad = (room?.pilots ?? []).map(({ seat, name, callsign }) => ({ seat, name, callsign }))
  for (const pilot of room?.pilots ?? []) if (pilot.seat !== room?.you) mates.set(pilot.seat, createMate(pilot.seat, pilot.name, cleanLoadout(pilot.loadout)))
  publish()
}

export function linkMates(): () => void {
  const flying = () => useFieldStore.getState().phase !== 'idle' && useRoomStore.getState().room !== null
  const stops = [
    fieldLine.on(({ from, data }) => hear(from, data)),
    fireBus.on((shot) => {
      // I colpi ostili li manda chi muove gli ostili.
      if ((shot.owner === 'player' || (shot.owner === 'enemy' && leading())) && !shot.remote && flying() && outbox.shots.length < PACKET_LIMIT) outbox.shots.push(shot)
    }),
    shotBus.on((name) => {
      const own = `muzzle-bay${useHangarStore.getState().activeBay}-`
      if (!flying()) return
      if (name.startsWith(own)) outbox.flashes.add(name.slice(own.length) as MountId)
      const hostile = /^muzzle-bay1(\d\d)-(\w+)$/.exec(name)
      if (hostile && leading()) outbox.hostile.set(name, [Number(hostile[1]), hostile[2] as MountId])
    }),
    useFieldStore.subscribe((state, before) => {
      if (state.phase === before.phase) return
      const { room, send } = useRoomStore.getState()
      if (state.phase === 'idle') {
        if (room) send({ t: 'field', data: { gone: true } })
        mates.clear()
        publish()
        return
      }
    }),
    useRoomStore.subscribe(({ room }, before) => {
      // La linea caduta è la nostra: lo dice già l'avviso del collegamento.
      if (!room) {
        if (useFieldStore.getState().phase !== 'idle' && before.room && field.outcome === null) field.abandoned = true
        if (mates.size === 0) return
        mates.clear()
        publish()
        return
      }
      for (const mate of [...mates.values()]) if (!room.pilots.some((pilot) => pilot.seat === mate.seat)) removeMate(mate, `${mate.name} si è scollegato`)
    })
  ]
  return () => stops.forEach((stop) => stop())
}

export function useMateLink(): void {
  useEffect(linkMates, [])
}

