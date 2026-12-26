import { BAY_LAYOUTS } from '@/data/bays'
import type { BayId, Vec3 } from '@/types/mecha'

/** Da dove arrivano i lavori che si sentono e si vedono: saldature in quota e martellate. */
export interface Job {
  bay: BayId
  kind: 'weld' | 'hammer' | 'ratchet'
  at: Vec3
}
export const JOBS: Job[] = BAY_LAYOUTS.flatMap(({ id, mechClass }, index) => {
  const k = mechClass === 'titan' ? 1.6 : 1
  const side = index % 2 ? 1 : -1
  return [
    // Sul pezzo di corazza che sta sul banco, a 1,75 m dalla piattaforma: vedi `banco` in `macchine.py`.
    { bay: id, kind: 'weld' as const, at: (mechClass === 'titan' ? [side * 3.4, 0.53, 3.4] : [side * 1.9, 0.53, 3]) as Vec3 },
    { bay: id, kind: index % 2 ? ('hammer' as const) : ('ratchet' as const), at: [-side * 1.7 * k, 0.6, 0.4 * k] as Vec3 }
  ]
})
export const JOB_SHIFT = { work: 4.5, rest: 8 }
export const JOB_BEAT = { weld: 0.4, hammer: 1.3, ratchet: 0.7 }

/** Il lavoro è nel suo turno: chi lo fa vedere (il braccio robot) e chi lo fa sentire (`HangarCrew`) leggono la stessa ora. */
export const jobWorking = (index: number, now: number): boolean => (now + index * 5.3) % (JOB_SHIFT.work + JOB_SHIFT.rest) < JOB_SHIFT.work

/** Il punto in cui si lavora: una saldatura corre lungo il cordone. */
export function jobPoint({ kind, at: [x, y, z] }: Job, now: number): Vec3 {
  return [kind === 'weld' ? x + 0.38 * Math.sin(now * 0.55) : x, y, z]
}
