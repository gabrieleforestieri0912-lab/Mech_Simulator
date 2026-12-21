/* ============================================================================
 * Risoluzione adattiva
 * Una finestra di misura al secondo: dagli fps misurati a quanti pixel
 * disegnare. Sotto i 60 si rinuncia alla nitidezza fino in fondo; fra i 60 e la
 * frequenza dello schermo solo un poco, perché un'immagine sgranata si nota più
 * di qualche fotogramma. Se scendere non serve, il freno è la CPU: si torna su.
 * ========================================================================== */

export interface Resolution {
  dpr: number
  /** Finestre lente di fila, e finestre d'attesa prima di riprovare a salire. */
  slow: number
  cooldown: number
  /** Livello che non ha retto, e per quante finestre ricordarselo. */
  ceiling: number
  ceilingAge: number
  raised: boolean
  /** Fps e risoluzione prima dell'ultima discesa, da confrontare con la finestra dopo. */
  trial: { fps: number; dpr: number } | null
  /** Finestre in cui non si scende più, perché non serviva. */
  held: number
}

/** Gli fps che si difendono a ogni costo. */
export const COMFORT_FPS = 60
const DPR_MIN = 0.65
/** Quota della risoluzione piena sotto cui non si scende per superare i 60. */
const SHARP_SHARE = 0.85
const STEP_DOWN = 0.1
const STEP_UP = 0.05
/** Un livello è raggiunto al 92%: il resto è rumore della misura. */
const REACHED = 0.92
/** Finestre di attesa prima di riprovare a salire. */
const RAISE_COOLDOWN = 5
/** Per quante finestre si ricorda un tentativo andato male. */
const MEMORY = 45
/**
 * Finestre lente consecutive prima di abbassare. Un cambio di baia ne rallenta
 * una, la raffica di un Titan due: passa da solo.
 */
const SLOW_WINDOWS = 3
/** Guadagno minimo perché una discesa valga l'immagine che costa. */
const WORTH = 1.03

export function fullResolution(max: number): Resolution {
  return { dpr: max, slow: 0, cooldown: 0, ceiling: max, ceilingAge: 0, raised: false, trial: null, held: 0 }
}

/** Aggiorna `state` con gli fps di una finestra. `target`: dove si vuole arrivare. */
export function adapt(state: Resolution, fps: number, target: number, max: number): void {
  if (state.ceilingAge > 0 && --state.ceilingAge === 0) state.ceiling = max
  if (state.held > 0) state.held -= 1

  if (state.trial) {
    const { fps: before, dpr } = state.trial
    state.trial = null
    if (fps < before * WORTH) {
      state.dpr = dpr
      state.held = MEMORY
      state.slow = 0
      return
    }
  }

  const uncomfortable = fps < Math.min(target, COMFORT_FPS) * REACHED
  const floor = uncomfortable ? DPR_MIN : Math.max(DPR_MIN, max * SHARP_SHARE)
  const slow = fps < target * REACHED
  state.slow = slow ? state.slow + 1 : 0

  // Subito dopo un rialzo basta una finestra lenta per tornare indietro.
  if (state.slow >= (state.raised ? 1 : SLOW_WINDOWS) && state.dpr > floor && state.held === 0) {
    if (state.raised) {
      state.ceiling = Math.max(DPR_MIN, state.dpr - STEP_UP)
      state.ceilingAge = MEMORY
    }
    state.trial = { fps, dpr: state.dpr }
    state.dpr = Math.max(floor, state.dpr - STEP_DOWN)
    state.cooldown = RAISE_COOLDOWN
    state.raised = false
    // La prossima finestra misura il livello nuovo: contano solo quelle dopo.
    state.slow = SLOW_WINDOWS - 1
  } else if (slow) {
    // Una sola finestra lenta può essere un cambio di scena: si aspetta la conferma.
    state.raised = false
  } else if (state.cooldown > 0) {
    state.cooldown -= 1
    state.raised = false
  } else if (state.dpr < state.ceiling) {
    state.dpr = Math.min(state.ceiling, state.dpr + STEP_UP)
    state.raised = true
    state.cooldown = 1
  } else {
    state.raised = false
  }
}
