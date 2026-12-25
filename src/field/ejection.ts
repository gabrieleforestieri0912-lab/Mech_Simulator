import * as THREE from 'three'
import { WORLD_SCALE } from '@/lib/scale'
import { launchChute, type ChuteInput, type ChuteState } from '@/sim/parachute'

/* ============================================================================
 * Espulsione del pilota
 * Il seggiolino parte a razzo sopra il mech, si apre il paracadute, il pilota
 * scende piano dondolando mentre arriva l'elicottero di recupero; l'elicottero
 * si ferma sopra di lui, lo tira su con il verricello e lo porta via. Questa
 * traiettoria è funzione del tempo. Nel lancio voluto invece il pilota vola e
 * governa la vela: `flight` è lo stato della fisica (`sim/parachute.ts`), che
 * avanza in `bailout.ts`. Camera, paracadute e corpo leggono `field.eject`.
 * ========================================================================== */

/** Tempi dell'espulsione, secondi dall'inizio. */
export const EJECTION = {
  /** Il razzo del seggiolino brucia fino a qui. */
  rocket: 1.7,
  /** Il paracadute comincia ad aprirsi e ha finito. */
  chuteOpens: 1.4,
  chuteOpen: 2.3,
  /** L'elicottero compare lontano, e arriva sopra il pilota. */
  heliAppears: 2.4,
  heliArrives: 7.6,
  /** Il verricello aggancia il pilota e lo porta sotto la pancia dell'elicottero. */
  winchStarts: 8.2,
  winchEnds: 10.3,
  /** Il pilota è a bordo: fine della missione. */
  done: 12
} as const

/** Quota guadagnata con il razzo, unità della scena. */
const ROCKET_HEIGHT = 30
/** Discesa sotto il paracadute, unità al secondo. */
const SINK_RATE = 1.1
/** A che distanza compare l'elicottero, e quanto sta sopra il pilota quando lo aggancia. */
const HELI_DISTANCE = 230
const HELI_ABOVE = 9
/** Il pilota appeso al verricello, sotto il baricentro dell'elicottero. */
export const WINCH_DROP = 2.7

export type EjectionStage = 'rocket' | 'chute' | 'winch' | 'carried'

export interface EjectionState {
  active: boolean
  /** Orologio della missione all'inizio. */
  at: number
  /** Da dove parte il seggiolino, e verso dove guardava il mech. */
  origin: THREE.Vector3
  heading: number
  /** Dove sono gli occhi del pilota e il baricentro dell'elicottero. */
  pilot: THREE.Vector3
  heli: THREE.Vector3
  /** Direzione di volo dell'elicottero, radianti. */
  heliYaw: number
  stage: EjectionStage
  /** Paracadute: 0 chiuso, 1 aperto. */
  chute: number
  /** Lancio voluto: niente elicottero, il pilota scende fino a terra e resta in campo. */
  bailout: boolean
  /** Il volo sotto la vela, e i comandi del pilota. */
  flight: ChuteState | null
  input: ChuteInput
  /** La vela rimasta a terra dopo l'ultimo atterraggio. */
  landed: { at: number; position: THREE.Vector3; heading: number } | null
}

export function createEjection(): EjectionState {
  return { active: false, at: 0, origin: new THREE.Vector3(), heading: 0, pilot: new THREE.Vector3(), heli: new THREE.Vector3(), heliYaw: 0, stage: 'rocket', chute: 0, bailout: false, flight: null, input: { steer: 0, flare: 0, dive: 0 }, landed: null }
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

const hover = new THREE.Vector3()

/** Gli occhi del pilota in piedi, sopra il suolo: un metro e sessantacinque. */
export const EYE_HEIGHT = 1.65 / 3.3

/** Il pilota sotto il paracadute a `t` secondi: sale con il razzo, poi scende dondolando. */
function underChute(t: number, origin: THREE.Vector3, heading: number, out: THREE.Vector3): THREE.Vector3 {
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)
  // Il razzo spinge forte all'inizio e si spegne: la salita rallenta fino al culmine.
  const climb = 1 - (1 - Math.min(1, t / EJECTION.rocket)) ** 3
  const hanging = Math.max(0, t - EJECTION.rocket)
  // Il seggiolino parte un poco all'indietro, via dal muso; poi il vento porta il paracadute.
  const back = 4 * climb + 0.35 * hanging
  const sway = Math.sin(hanging * 0.9) * 0.55 * Math.min(1, hanging)
  return out.set(origin.x - sin * back + cos * sway, origin.y + ROCKET_HEIGHT * climb - SINK_RATE * hanging, origin.z - cos * back - sin * sway)
}

/**
 * Posizioni a `t` secondi dall'espulsione. L'elicottero arriva da dietro il mech,
 * si ferma sopra il punto in cui sarà il pilota al momento dell'aggancio, lo
 * tira su e riparte nella direzione da cui guardava il mech, prendendo quota.
 */
export function ejectionPose(t: number, state: EjectionState): void {
  const { origin, heading, pilot, heli } = state
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)

  // Punto di volo stazionario: sopra il pilota al momento dell'aggancio.
  underChute(EJECTION.winchStarts, origin, heading, hover)
  hover.y += HELI_ABOVE
  if (t < EJECTION.winchEnds) {
    const arriving = 1 - smooth((t - EJECTION.heliAppears) / (EJECTION.heliArrives - EJECTION.heliAppears))
    heli.set(hover.x - sin * HELI_DISTANCE * arriving, hover.y + 26 * arriving, hover.z - cos * HELI_DISTANCE * arriving)
    state.heliYaw = heading
  } else {
    // Con il pilota a bordo abbassa il muso e se ne va, sempre più in fretta.
    const run = t - EJECTION.winchEnds
    heli.set(hover.x + sin * run * run * 1.8, hover.y + run * 2.4, hover.z + cos * run * run * 1.8)
    state.heliYaw = heading
  }

  if (t < EJECTION.winchStarts) {
    underChute(t, origin, heading, pilot)
    state.stage = t < EJECTION.rocket ? 'rocket' : 'chute'
  } else if (t < EJECTION.winchEnds) {
    // Il verricello: dal punto in cui pendeva fino sotto la pancia dell'elicottero.
    underChute(EJECTION.winchStarts, origin, heading, pilot)
    const lift = smooth((t - EJECTION.winchStarts) / (EJECTION.winchEnds - EJECTION.winchStarts))
    pilot.set(pilot.x + (heli.x - pilot.x) * lift, pilot.y + (heli.y - WINCH_DROP - pilot.y) * lift, pilot.z + (heli.z - pilot.z) * lift)
    state.stage = 'winch'
  } else {
    pilot.set(heli.x, heli.y - WINCH_DROP, heli.z)
    state.stage = 'carried'
  }

  // Il paracadute si apre poco prima che il razzo finisca e si sgancia quando il verricello tira.
  state.chute = Math.min(smooth((t - EJECTION.chuteOpens) / (EJECTION.chuteOpen - EJECTION.chuteOpens)), 1 - smooth((t - EJECTION.winchStarts) / 0.5))
}

/** Il pilota si lancia da `origin` (unità della scena) con la velocità di ciò che lascia, in m/s. */
export function launchPilot(state: EjectionState, origin: THREE.Vector3, velocity: THREE.Vector3, heading: number, now: number): void {
  state.active = true
  state.bailout = true
  state.at = now
  state.heading = heading
  state.origin.copy(origin)
  state.pilot.copy(origin)
  state.heli.set(origin.x, -500, origin.z)
  state.stage = 'rocket'
  state.chute = 0
  state.landed = null
  state.input = { steer: 0, flare: 0, dive: 0 }
  state.flight = launchChute(origin.clone().multiplyScalar(WORLD_SCALE), velocity, heading)
}
