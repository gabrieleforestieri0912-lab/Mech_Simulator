import type { LegPose } from './legKinematics'
import type { LegRig } from './rig'

/* ============================================================================
 * Andatura
 * Ogni piede è piantato in un punto del terreno e ci resta, qualunque cosa
 * faccia lo scafo sopra di lui: avanza, arretra, va di lato, gira sul posto.
 * Quando tocca a lui si alza e va a posarsi dove servirà: sotto l'anca, mezzo
 * passo più in là nella direzione del moto. Per questo la suola non può
 * slittare, e se il mech si ferma i piedi tornano sotto di lui con un passo
 * vero, non scivolando.
 * Scrive solo la posa del modello: la fisica dei pad non cambia.
 * ========================================================================== */

/** Durata di un ciclo completo a passo lento, secondi. */
const SLOW_PERIOD = 1.15
/** Oltre questa cadenza le gambe frullerebbero: un mech pesante allunga, non corre. */
const MIN_PERIOD = 0.62
/** Quota del ciclo in cui il piede è in volo: cresce con la velocità. */
const SWING: [number, number] = [0.3, 0.44]
/** Corsa massima del piede in appoggio avanti-indietro, in frazioni dell'altezza dell'anca. */
const MAX_STRIDE = 0.84
/** Di lato la corsa è corta: verso l'interno il piede incontrerebbe l'altra gamba. */
const MAX_SIDE = 0.34
/** Alzata del piede in volo, alla scala di progetto. */
const STEP_HEIGHT = 0.26
/** Quota finale dell'appoggio in cui il tallone si stacca e si spinge con le dita. */
const PUSH_OFF = 0.72
/** Inclinazione del piede quando lascia il terreno e quando lo cerca: in avanti e all'indietro, radianti. */
const PITCH = { forward: { off: 0.42, strike: -0.16 }, back: { off: -0.1, strike: 0.2 } }
/** Da fermo si corregge un piede solo se è fuori posto più di così: unità di progetto e radianti. */
const REST_SLACK = { distance: 0.07, yaw: 0.12 }
/** Ondeggiare dello scafo sulla ralla: spostamento laterale, abbassamento (design) e rollio. */
const SWAY = { side: 0.035, drop: 0.028, roll: 0.02 }

/** Moto dello scafo nel mondo in questo istante. */
export interface GaitMotion {
  x: number
  z: number
  heading: number
  /** Velocità nel mondo, unità al secondo, e rotazione attorno alla verticale, rad/s. */
  vx: number
  vz: number
  turn: number
}

interface Footfall {
  x: number
  z: number
  yaw: number
  /** Da dove si è alzato. */
  fromX: number
  fromZ: number
  fromYaw: number
  flying: boolean
  /** In questo giro il suo turno di volo è già stato valutato. */
  decided: boolean
}

export interface Gait {
  /** Cicli percorsi. */
  cycle: number
  /** Quanto il mech sta camminando, 0-1: entra ed esce con gradualità. */
  activity: number
  swing: number
  stepping: boolean
  /** Profilo di alzata 0-1 per gamba: zero in appoggio. */
  lift: Float32Array
  feet: Footfall[]
  ready: boolean
}

export function createGait(legCount: number): Gait {
  return {
    cycle: 0,
    activity: 0,
    swing: SWING[0],
    stepping: false,
    lift: new Float32Array(legCount),
    feet: Array.from({ length: legCount }, () => ({ x: 0, z: 0, yaw: 0, fromX: 0, fromZ: 0, fromYaw: 0, flying: false, decided: false })),
    ready: false
  }
}

const smooth = (t: number): number => t * t * (3 - 2 * t)
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * @param hipHeight altezza dell'anca in metri reali
 * @param scale metri reali per unità di progetto: la posa è in unità di progetto, i piedi nel mondo
 */
export function stepGait(gait: Gait, pose: LegPose, legs: readonly LegRig[], motion: GaitMotion, hipHeight: number, scale: number, walking: boolean, dt: number): void {
  const { x, z, heading, vx, vz, turn } = motion
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)
  const forward = vx * sin + vz * cos
  const aside = vx * cos - vz * sin
  const strideMax = hipHeight * MAX_STRIDE
  const sideMax = hipHeight * MAX_SIDE
  const reach = legs.reduce((max, leg) => Math.max(max, Math.abs(leg.hip[0])), 0)

  /** Punto sotto l'anca di `leg`, con lo scafo in (px, pz) girato di `yaw`. */
  const homeX = (leg: LegRig, px: number, yaw: number) => px + leg.hip[0] * Math.cos(yaw) + leg.hip[2] * Math.sin(yaw)
  const homeZ = (leg: LegRig, pz: number, yaw: number) => pz - leg.hip[0] * Math.sin(yaw) + leg.hip[2] * Math.cos(yaw)

  // All'inizio, e quando lo scafo viene spostato di peso, i piedi si rimettono sotto di lui.
  const lost = legs.some((leg) => Math.hypot(gait.feet[leg.index].x - homeX(leg, x, heading), gait.feet[leg.index].z - homeZ(leg, z, heading)) > strideMax * 2)
  if (!gait.ready || lost) {
    for (const leg of legs) Object.assign(gait.feet[leg.index], { x: homeX(leg, x, heading), z: homeZ(leg, z, heading), yaw: heading, flying: false, decided: false })
    gait.ready = true
    gait.stepping = false
  }

  const astray = (leg: LegRig): boolean => {
    const foot = gait.feet[leg.index]
    return Math.hypot(foot.x - homeX(leg, x, heading), foot.z - homeZ(leg, z, heading)) > REST_SLACK.distance * scale || Math.abs(wrap(foot.yaw - heading)) > REST_SLACK.yaw
  }

  // Si cammina finché il pilota lo chiede, e poi quanto basta a rimettere i piedi sotto le anche.
  const flying = gait.feet.some((foot) => foot.flying)
  const needed = walking || flying || legs.some(astray)
  if (needed && !gait.stepping) {
    // Parte per primo il piede rimasto più indietro rispetto a dove si va.
    const lag = (leg: LegRig) => (gait.feet[leg.index].x - homeX(leg, x, heading)) * vx + (gait.feet[leg.index].z - homeZ(leg, z, heading)) * vz + turn * leg.hip[0] * 1e-3
    const first = legs.reduce((best, leg) => (lag(leg) < lag(best) ? leg : best), legs[0])
    gait.cycle = first ? (1 - first.gaitPhase) % 1 : 0
    for (const foot of gait.feet) foot.decided = false
  }
  gait.stepping = needed
  gait.activity += ((needed ? 1 : 0) - gait.activity) * Math.min(1, dt * 5)

  // Il passo si allunga fino al massimo consentito in quella direzione, poi aumenta la cadenza.
  const spin = Math.abs(turn) * reach
  const pace = Math.hypot(forward, aside) + spin
  const demand = Math.hypot((Math.abs(forward) + spin) / strideMax, aside / sideMax)
  const quick = Math.min(1, demand / 2)
  gait.swing = SWING[0] + (SWING[1] - SWING[0]) * quick
  const stance = 1 - gait.swing
  // Una gamba più corta oscilla più in fretta, come un pendolo: il telaio leggero fa passi più fitti.
  const period = Math.min(SLOW_PERIOD, Math.max(MIN_PERIOD * Math.min(1, Math.sqrt(scale)), 1 / Math.max(1e-3, demand * stance)))
  if (needed) gait.cycle += dt / period

  const gaitPitch = forward < -0.05 ? PITCH.back : PITCH.forward
  // Di lato il piede resta piatto: si rulla solo per quanto si va avanti o indietro.
  const roll = Math.min(1, (Math.abs(forward) * period * stance) / (0.5 * scale))
  for (const leg of legs) {
    const foot = gait.feet[leg.index]
    const phase = (((gait.cycle + leg.gaitPhase) % 1) + 1) % 1
    let lift = 0
    let pitch = 0
    if (needed && phase < gait.swing) {
      if (!foot.decided) {
        foot.decided = true
        foot.flying = walking || astray(leg)
        foot.fromX = foot.x
        foot.fromZ = foot.z
        foot.fromYaw = foot.yaw
      }
      if (foot.flying) {
        const t = phase / gait.swing
        // Dove sarà l'anca quando il piede tocca terra, più mezza corsa d'appoggio.
        const ahead = (1 - t) * gait.swing * period + (stance * period) / 2
        const yaw = heading + turn * ahead
        const targetX = homeX(leg, x + vx * ahead, yaw)
        const targetZ = homeZ(leg, z + vz * ahead, yaw)
        const k = smooth(t)
        foot.x = foot.fromX + (targetX - foot.fromX) * k
        foot.z = foot.fromZ + (targetZ - foot.fromZ) * k
        foot.yaw = foot.fromYaw + wrap(yaw - foot.fromYaw) * k
        lift = Math.sin(Math.PI * t) ** 0.8
        pitch = gaitPitch.off * (1 - smooth(Math.min(1, t * 2))) + gaitPitch.strike * smooth(Math.max(0, t * 2 - 1))
      }
    } else {
      foot.flying = false
      foot.decided = false
      const t = (phase - gait.swing) / stance
      if (walking && t > PUSH_OFF) pitch = gaitPitch.off * smooth((t - PUSH_OFF) / (1 - PUSH_OFF))
      else if (walking && t < 0.12) pitch = gaitPitch.strike * (1 - t / 0.12)
    }
    gait.lift[leg.index] = lift
    // Un passetto di assestamento si alza meno di una falcata.
    const length = Math.hypot(foot.x - foot.fromX, foot.z - foot.fromZ) / scale
    pose.lift[leg.index] = lift * STEP_HEIGHT * (walking ? 1 : Math.min(1, 0.45 + length))
    pose.pitch[leg.index] += (pitch * roll * gait.activity - pose.pitch[leg.index]) * Math.min(1, dt * 30)
    pose.feet[leg.index * 3] = foot.x
    pose.feet[leg.index * 3 + 1] = foot.z
    pose.feet[leg.index * 3 + 2] = foot.yaw
  }
  pose.planted = true

  // Lo scafo si carica sulla gamba in appoggio e scende a ogni cambio di piede.
  const beat = (gait.cycle - gait.swing / 2) * Math.PI * 2
  const load = gait.activity * Math.min(1, 0.2 + pace * 0.22)
  const ease = Math.min(1, dt * 12)
  pose.effort = load
  pose.sway[0] += (Math.cos(beat) * SWAY.side * load - pose.sway[0]) * ease
  pose.sway[1] += (-(0.5 - 0.5 * Math.cos(beat * 2)) * SWAY.drop * load - pose.sway[1]) * ease
  pose.sway[2] += (-Math.cos(beat) * SWAY.roll * load - pose.sway[2]) * ease
}
