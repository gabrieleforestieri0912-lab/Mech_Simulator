import type { MissionReport, MissionStats } from '@/field/fieldState'

/** Una missione nello storico: il rapporto, con chi l'ha fatta, quando e quanto ha reso. */
export interface MissionLog extends Omit<MissionReport, 'bayId' | 'weaponHealth'> {
  id: number
  callsign: string
  /** Data simulata, minuti dall'apertura. */
  time: number
  credits: number
  reputation: number
}

/** Quante se ne conservano. shortcut: i totali di carriera contano solo queste, se servissero di più vanno sommati a parte. */
export const MISSION_KEEP = 200

/** Le missioni, con l'ultima in testa. Le misure si arrotondano: nel salvataggio le cifre in più sono solo peso. */
export function logMission(missions: MissionLog[], report: MissionReport, meta: Pick<MissionLog, 'id' | 'callsign' | 'time' | 'credits' | 'reputation'>): MissionLog[] {
  const { bayId: _bay, weaponHealth: _weapons, ...rest } = report
  const round = (value: number) => Math.round(value * 100) / 100
  const zones = Object.fromEntries(Object.entries(rest.zones).map(([zone, value]) => [zone, round(value)])) as MissionLog['zones']
  const stats = Object.fromEntries(Object.entries(rest.stats).map(([key, value]) => [key, round(value)])) as unknown as MissionStats
  return [{ ...rest, ...meta, zones, stats, integrity: round(rest.integrity), duration: Math.round(rest.duration) }, ...missions].slice(0, MISSION_KEEP)
}

/** Colpi a segno su quelli sparati; niente se non si è sparato. */
export function accuracy({ shots, hits }: Pick<MissionStats, 'shots' | 'hits'>): number | null {
  return shots > 0 ? Math.min(1, hits / shots) : null
}

export function careerOf(missions: MissionLog[]) {
  const total = { won: 0, kills: 0, duration: 0, shots: 0, hits: 0, distance: 0, credits: 0 }
  for (const log of missions) {
    if (log.result === 'won') total.won += 1
    total.kills += log.kills
    total.duration += log.duration
    total.credits += log.credits
    total.shots += log.stats.shots
    total.hits += log.stats.hits
    total.distance += log.stats.distance
  }
  return total
}
