import type { Part } from '@/types/mecha'

/* ============================================================================
 * Messa a punto
 * Un pezzo di catalogo esce dalla fabbrica sempre uguale. Due cose lo cambiano:
 * il livello a cui l'officina ha portato quel modello, e chi siede in cabina.
 * Qui c'è solo il calcolo, senza stato: chi sa i livelli e i piloti si registra
 * con `setTuning`, e `resolveLoadout` passa da qui per ogni mech della casa.
 * I mech di serie degli ostili (`stock`) restano quelli di fabbrica.
 * ========================================================================== */

export const MAX_PART_LEVEL = 6

/** Moltiplicatori che un pilota porta al mech su cui siede. */
export interface PilotPerks {
  key: string
  damage: number
  reload: number
  armor: number
  sensors: number
  shield: number
  reactor: number
  magazine: number
}

export const NO_PERKS: PilotPerks = { key: '-', damage: 1, reload: 1, armor: 1, sensors: 1, shield: 1, reactor: 1, magazine: 1 }

/** Quanto rende ogni livello oltre il primo, per voce. */
export const LEVEL_GAIN = { damage: 0.06, shield: 0.08, armor: 0.07, load: 0.04, power: 0.05, sensors: 0.06 }

export interface Tuning {
  level: (partId: string) => number
  perks: (pilotId: string | undefined) => PilotPerks
}

let tuning: Tuning | null = null
export function setTuning(next: Tuning | null): void {
  tuning = next
}
export function getTuning(): Tuning | null {
  return tuning
}

const cache = new Map<string, Part>()

/** Il pezzo al livello dato, in mano a quel pilota. Lo stesso oggetto a parità di ingressi. */
export function tunePart<P extends Part>(part: P, level: number, perks: PilotPerks): P {
  const k = Math.max(0, Math.min(MAX_PART_LEVEL, level) - 1)
  if (k === 0 && perks === NO_PERKS) return part
  const key = `${part.id}|${k}|${perks.key}`
  const ready = cache.get(key)
  if (ready) return ready as P
  const armor = Math.round(part.armor * (1 + LEVEL_GAIN.armor * k) * perks.armor)
  let tuned: Part = part
  switch (part.category) {
    case 'weapon':
      tuned = {
        ...part,
        damage: Math.round(part.damage * (1 + LEVEL_GAIN.damage * k) * perks.damage * 10) / 10,
        shield: part.shield ? Math.round(part.shield * (1 + LEVEL_GAIN.shield * k) * perks.shield) : part.shield,
        reload: perks.reload === 1 ? part.reload : Math.round((part.reload ?? 6) * perks.reload * 10) / 10,
        magazine: part.magazine && perks.magazine !== 1 ? Math.round(part.magazine * perks.magazine) : part.magazine
      }
      break
    case 'legs':
      tuned = { ...part, armor, maxLoad: Math.round(part.maxLoad * (1 + LEVEL_GAIN.load * k)) }
      break
    case 'reactor':
      tuned = { ...part, power: Math.round(part.power * (1 + LEVEL_GAIN.power * k) * perks.reactor * 100) / 100 }
      break
    case 'electronics':
      tuned = { ...part, sensorRange: Math.round(part.sensorRange * (1 + LEVEL_GAIN.sensors * k) * perks.sensors) }
      break
    default:
      tuned = { ...part, armor }
  }
  cache.set(key, tuned)
  return tuned as P
}
