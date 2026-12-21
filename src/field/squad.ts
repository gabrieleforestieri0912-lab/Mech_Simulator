import * as THREE from 'three'
import { mates } from '@/net/mates'
import { inSquad, ownSeat } from '@/net/role'
import { field, useFieldStore } from './fieldState'
import { footCentre } from './infantry'

/* I piloti in campo, visti dagli ostili: il proprio e i compagni, nel mech o a piedi. */

export interface FieldPilot {
  seat: number
  /** Centro dello scafo, o del pilota a piedi, nel mondo. */
  at: THREE.Vector3
  onFoot: boolean
  /** Disturbo elettronico del suo mech. */
  ecm: number
  /** Un mech lasciato fermo dal suo pilota non è un bersaglio per i mech ostili. */
  manned: boolean
}

export function activePilots(): FieldPilot[] {
  const pilots: FieldPilot[] = []
  const { phase } = useFieldStore.getState()
  const { player, foot, playerRig } = field
  if (phase !== 'ejecting' && phase !== 'over') {
    const walking = foot.active && foot.hp > 0
    pilots.push({ seat: ownSeat(), at: new THREE.Vector3(player.position.x, player.position.y + (playerRig?.hull.centerY ?? 3), player.position.z), onFoot: false, ecm: player.sensors.ecm, manned: !walking || field.autopilot })
    if (walking) pilots.push({ seat: ownSeat(), at: footCentre(new THREE.Vector3()), onFoot: true, ecm: player.sensors.ecm, manned: true })
  }
  if (!inSquad()) return pilots
  for (const mate of mates.values()) {
    const last = mate.packets.at(-1)
    if (!mate.shown || last?.phase !== 'combat') continue
    const { position, foot: walker } = mate.seen
    const walking = walker !== null && !walker.down
    pilots.push({ seat: mate.seat, at: new THREE.Vector3(position.x, position.y + mate.rig.hull.centerY, position.z), onFoot: false, ecm: last.ecm, manned: !walking || last.autopilot })
    if (walking) pilots.push({ seat: mate.seat, at: new THREE.Vector3(walker.at[0] + field.centre.x, walker.at[1] + 0.3, walker.at[2] + field.centre.z), onFoot: true, ecm: last.ecm, manned: true })
  }
  return pilots
}

/** Un altro pilota diventa il bersaglio solo se è più vicino di almeno un quarto: chi oscilla fra due non spara a nessuno. */
const SWITCH = 0.75

/** A chi può mirare un mech ostile: un punto per pilota, il mech che va da solo o lui a piedi, il più vicino dei due. */
export function marksFrom(from: THREE.Vector3): FieldPilot[] {
  const bySeat = new Map<number, FieldPilot>()
  for (const pilot of activePilots()) {
    const other = bySeat.get(pilot.seat)
    if (pilot.manned && (!other || pilot.at.distanceTo(from) < other.at.distanceTo(from))) bySeat.set(pilot.seat, pilot)
  }
  return [...bySeat.values()]
}

/** Il pilota visibile più vicino, con un poco di costanza verso quello di prima. */
export function choosePilot(from: THREE.Vector3, current: number | null, pilots: FieldPilot[], visible: (pilot: FieldPilot) => boolean): FieldPilot | null {
  const seen = pilots.filter(visible)
  if (seen.length === 0) return null
  const nearest = nearestPilot(from, seen)!
  const kept = seen.find((pilot) => pilot.seat === current)
  return kept && nearest.at.distanceTo(from) > kept.at.distanceTo(from) * SWITCH ? kept : nearest
}

export function nearestPilot(from: THREE.Vector3, pilots: FieldPilot[]): FieldPilot | null {
  return pilots.reduce<FieldPilot | null>((best, pilot) => (!best || pilot.at.distanceTo(from) < best.at.distanceTo(from) ? pilot : best), null)
}
