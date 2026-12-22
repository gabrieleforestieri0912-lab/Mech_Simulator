import { ownSeat } from '@/net/role'
import { hijack } from './hijack'
import { playerIntegrity } from './damage'
import { EJECT_THRESHOLD, field, type FieldPhase, type FieldResult } from './fieldState'

/** Ostili messi fuori combattimento dal pilota di qui, compresi i mech che ha portato via. */
export function playerKills(): number {
  return (field.tally[ownSeat()] ?? 0) + hijack.captured
}

/** A piedi (o appeso al paracadute) con il mech fuori uso e nessun altro mech proprio da riprendere. */
export function stranded(): boolean {
  if (!field.foot.active && !field.eject.bailout) return false
  if (playerIntegrity() > EJECT_THRESHOLD) return false
  return hijack.parked.every((entry) => entry.snapshot.hp <= entry.snapshot.maxHp * EJECT_THRESHOLD)
}

/** L'esito di chi lascia la missione a metà: un'espulsione in corso o un mech perduto non si cancellano così. */
export function abandonResult(phase: FieldPhase, lost: boolean): FieldResult {
  if (phase === 'ejecting') return 'ejected'
  return lost ? 'withdrawn' : 'aborted'
}
