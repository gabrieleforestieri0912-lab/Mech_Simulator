import { ownSeat } from '@/net/role'
import { hijack } from './hijack'
import { field } from './fieldState'

/** Ostili messi fuori combattimento dal pilota di qui, compresi i mech che ha portato via. */
export function playerKills(): number {
  return (field.tally[ownSeat()] ?? 0) + hijack.captured
}
