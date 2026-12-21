import { inSquad, leading } from '@/net/role'
import { useRoomStore } from '@/store/useRoomStore'
import { field, useFieldStore } from './fieldState'
import { WAVES, type FieldMode } from './missions'

/* Regole di una missione in corso: se la battaglia va avanti e com'è finita. */

/** Ostili e reparti combattono. Da soli finché il pilota è in campo; in squadra finché non c'è un esito. */
export function battleOn(): boolean {
  const { phase } = useFieldStore.getState()
  if (!inSquad()) return phase === 'combat'
  return phase !== 'idle' && phase !== 'drop' && field.outcome === null && !field.abandoned
}

/** Chi ospita conduce la battaglia: se rientra lui, con altri ancora in stanza, finisce per tutti. */
export function closesForAll(): boolean {
  return (useRoomStore.getState().room?.pilots.length ?? 0) > 1 && leading() && field.outcome === null && !field.abandoned
}

export interface BattleTally {
  mode: FieldMode
  wave: number
  /** Ancora in piedi, uno per uno. */
  targets: boolean[]
  enemies: boolean[]
  objectives: boolean[]
  /** Piloti ancora in grado di combattere. */
  pilots: boolean[]
}

export function outcomeOf({ mode, wave, targets, enemies, objectives, pilots }: BattleTally): 'won' | 'lost' | 'next-wave' | null {
  const cleared = (list: boolean[]) => list.length > 0 && !list.includes(true)
  const lost = !pilots.includes(true)
  if (mode === 'range' && cleared(targets)) return 'won'
  if (mode === 'raid' && cleared(objectives)) return 'won'
  if (mode === 'skirmish' && cleared(enemies)) return 'won'
  if (mode === 'waves' && cleared(enemies)) {
    if (wave >= WAVES.length - 1) return 'won'
    return lost ? 'lost' : 'next-wave'
  }
  return lost ? 'lost' : null
}
