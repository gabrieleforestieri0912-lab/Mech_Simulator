import type { Vec3 } from '@/types/mecha'

/* ============================================================================
 * Come si muovono le macchine dell'hangar: funzioni del tempo, senza stato.
 * Il carroponte porta una turbina da una piazzola all'altra e ritorno, sempre
 * sopra i mech; i bracci robot raggiungono il punto che stanno saldando.
 * ========================================================================== */

/** Le due piazzole a terra, dietro il Titan: (x, z), unità. */
export const PADS: Array<[number, number]> = [
  [-9.8, -19.6],
  [9.8, -19.6]
]
/** Quota del gancio in viaggio e con il carico posato, unità. */
export const HOOK_HIGH = 12.1
export const HOOK_LOW = 2.12
/** Secondi di ogni fase: scende, aggancia, sale, trasla, scende, sgancia, sale vuoto, resta in attesa. */
const PHASES = [9, 3, 11, 18, 11, 3, 9, 6]
const LAP = PHASES.reduce((sum, seconds) => sum + seconds, 0)

export interface CranePose {
  x: number
  z: number
  hook: number
  /** Dove sta il carico se non è appeso, altrimenti null. */
  resting: [number, number] | null
  /** Quanto oscilla il gancio lungo x, radianti. */
  sway: number
  moving: boolean
}

const ease = (t: number): number => t * t * (3 - 2 * t)

export function craneAt(time: number): CranePose {
  const lap = Math.floor(time / LAP)
  let t = time - lap * LAP
  let phase = 0
  while (phase < PHASES.length - 1 && t >= PHASES[phase]) t -= PHASES[phase++]
  const k = ease(Math.min(1, t / PHASES[phase]))
  const [from, to] = lap % 2 === 0 ? [PADS[0], PADS[1]] : [PADS[1], PADS[0]]
  const over = phase < 3 ? 0 : phase > 3 ? 1 : k
  const down = [k, 1, 1 - k, 0, k, 1, 1 - k, 0][phase]
  // In viaggio il carico resta indietro alla partenza e scappa avanti all'arrivo, poi si calma.
  const way = Math.sign(to[0] - from[0])
  const u = t / PHASES[phase]
  const sway = phase === 3 ? way * 0.075 * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI) : phase === 4 ? way * 0.012 * Math.sin(t * 1.6) * Math.min(1, t) * Math.exp(-t * 0.5) : 0
  return {
    x: from[0] + (to[0] - from[0]) * over,
    // La trave si scosta in avanti a metà strada, per passare sopra la torretta del Titan.
    z: from[1] + (to[1] - from[1]) * over + 5.2 * Math.sin(over * Math.PI) ** 2,
    hook: HOOK_HIGH + (HOOK_LOW - HOOK_HIGH) * down,
    resting: phase < 2 ? from : phase > 4 ? to : null,
    sway,
    moving: phase !== 7 && phase !== 1 && phase !== 5
  }
}

/** Lunghezza di braccio e avambraccio del robot e quota della spalla sulla base, metri: come in `macchine.py`. */
export const LINK = 5
export const TORSO = 1.15
export const SHOULDER = TORSO + 1.3

export interface ArmPose {
  yaw: number
  /** Inclinazione dalla verticale di braccio e avambraccio, in avanti positiva. */
  upper: number
  fore: number
}

/** I giunti che portano la punta in `target`, metri dalla base del robot. Fuori portata si tende verso il punto. */
export function armPose([x, y, z]: Vec3): ArmPose {
  const flat = Math.hypot(x, z)
  const height = y - SHOULDER
  const distance = Math.min(LINK * 2 - 0.02, Math.max(1.2, Math.hypot(flat, height)))
  const tilt = Math.atan2(flat, height)
  const bend = Math.acos(distance / (2 * LINK))
  return { yaw: Math.atan2(x, z), upper: tilt - bend, fore: tilt + bend }
}
