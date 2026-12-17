import type { LegPose } from './legKinematics'
import type { LegRig } from './rig'

/* ============================================================================
 * Andatura
 * Che cosa fa ogni piede mentre il mech marcia. In appoggio il piede è fermo
 * sul terreno, quindi rispetto allo scafo scorre all'indietro alla velocità
 * di marcia; in volo torna avanti. La cadenza nasce da lì: più si va veloci,
 * più il passo si allunga e poi si infittisce, ma la suola non slitta.
 * Scrive solo la posa del modello: la fisica dei pad non cambia.
 * ========================================================================== */

/** Durata di un ciclo completo a passo lento, secondi. */
const SLOW_PERIOD = 1.15
/** Oltre questa cadenza le gambe frullerebbero: un mech pesante allunga, non corre. */
const MIN_PERIOD = 0.62
/** Quota del ciclo in cui il piede è in volo: cresce con la velocità. */
const SWING: [number, number] = [0.3, 0.44]
/** Passo massimo, in frazioni dell'altezza dell'anca: oltre, la gamba non ci arriva. */
const MAX_STRIDE = 0.84
/** Alzata del piede in volo, alla scala di progetto. */
const STEP_HEIGHT = 0.26
/** Quota finale dell'appoggio in cui il tallone si stacca e si spinge con le dita. */
const PUSH_OFF = 0.72
/** Inclinazione del piede alla spinta e all'attacco del tallone, radianti. */
const TOE_OFF_PITCH = 0.42
const HEEL_STRIKE_PITCH = -0.16
/** Ondeggiare dello scafo sulla ralla: spostamento laterale, abbassamento (design) e rollio. */
const SWAY = { side: 0.035, drop: 0.028, roll: 0.02 }

export interface Gait {
  /** Cicli percorsi. */
  cycle: number
  /** Quanto il mech sta camminando, 0-1: entra ed esce con gradualità. */
  activity: number
  swing: number
  /** Profilo di alzata 0-1 per gamba: zero in appoggio. */
  lift: Float32Array
}

export function createGait(legCount: number): Gait {
  return { cycle: 0, activity: 0, swing: SWING[0], lift: new Float32Array(legCount) }
}

const smooth = (t: number): number => t * t * (3 - 2 * t)

/**
 * @param speed velocità lungo l'asse dello scafo, m/s (negativa = indietro)
 * @param turn rotazione attorno alla verticale, rad/s
 * @param hipHeight altezza dell'anca in metri reali
 * @param scale metri reali per unità di progetto: la posa è in unità di progetto
 */
export function stepGait(gait: Gait, pose: LegPose, legs: readonly LegRig[], speed: number, turn: number, hipHeight: number, scale: number, walking: boolean, dt: number): void {
  gait.activity += ((walking ? 1 : 0) - gait.activity) * Math.min(1, dt * 7)
  if (gait.activity < 0.02) {
    gait.activity = 0
    gait.cycle = 0
    gait.lift.fill(0)
    pose.lift.fill(0)
    pose.stride.fill(0)
    pose.pitch.fill(0)
    pose.sway.fill(0)
    pose.effort = 0
    return
  }

  const reach = legs.reduce((max, leg) => Math.max(max, Math.abs(leg.hip[0])), 0)
  const pace = Math.abs(speed) + Math.abs(turn) * reach
  const strideMax = hipHeight * MAX_STRIDE
  // Il passo si allunga fino al massimo, poi aumenta la cadenza.
  const quick = Math.min(1, pace / (strideMax * 2))
  gait.swing = SWING[0] + (SWING[1] - SWING[0]) * quick
  const stance = 1 - gait.swing
  const period = Math.min(SLOW_PERIOD, Math.max(MIN_PERIOD, strideMax / Math.max(0.01, pace * stance)))
  gait.cycle += dt / period

  for (const leg of legs) {
    const phase = (gait.cycle + leg.gaitPhase) % 1
    // Velocità del terreno sotto quest'anca: in virata il piede esterno fa più strada.
    const ground = speed - turn * leg.hip[0]
    const stride = Math.max(-strideMax, Math.min(strideMax, ground * period * stance)) / scale
    const direction = ground < 0 ? -1 : 1
    const effort = Math.min(1, Math.abs(stride) / 0.5)
    let place: number
    let lift = 0
    let pitch = 0
    if (phase < gait.swing) {
      const t = phase / gait.swing
      place = -0.5 + smooth(t)
      lift = Math.sin(Math.PI * t) ** 0.8
      // Dalla punta che lascia il terreno al tallone che lo cerca.
      pitch = (TOE_OFF_PITCH * (1 - smooth(Math.min(1, t * 2))) + HEEL_STRIKE_PITCH * smooth(Math.max(0, t * 2 - 1))) * effort
    } else {
      const t = (phase - gait.swing) / stance
      place = 0.5 - t
      if (t > PUSH_OFF) pitch = TOE_OFF_PITCH * smooth((t - PUSH_OFF) / (1 - PUSH_OFF)) * effort
      else if (t < 0.12) pitch = HEEL_STRIKE_PITCH * (1 - t / 0.12) * effort
    }
    gait.lift[leg.index] = gait.activity > 0.05 ? lift : 0
    pose.lift[leg.index] = lift * STEP_HEIGHT * gait.activity
    pose.stride[leg.index] = place * stride * gait.activity
    pose.pitch[leg.index] = pitch * direction * gait.activity
  }

  // Lo scafo si carica sulla gamba in appoggio e scende a ogni cambio di piede.
  const beat = (gait.cycle - gait.swing / 2) * Math.PI * 2
  const load = gait.activity * Math.min(1, 0.35 + pace * 0.2)
  pose.effort = load
  pose.sway[0] = Math.cos(beat) * SWAY.side * load
  pose.sway[1] = -(0.5 - 0.5 * Math.cos(beat * 2)) * SWAY.drop * load
  pose.sway[2] = -Math.cos(beat) * SWAY.roll * load
}
