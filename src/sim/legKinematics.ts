/* ============================================================================
 * Cinematica inversa delle gambe
 * Catena a tre segmenti nel piano sagittale della gamba: anca → ginocchio →
 * garretto → caviglia. Il metatarso ha inclinazione fissa rispetto al suolo,
 * coscia e stinco si risolvono con la legge del coseno.
 *
 * Coordinate 2D del piano gamba: `y` verso l'alto, `z` in avanti (o verso
 * l'esterno per le gambe a granchio). L'anca è l'origine.
 * Gli angoli sono misurati dalla verticale verso il basso, positivi verso +z.
 * ========================================================================== */

export interface LegKinematics {
  thigh: number
  shin: number
  /** Lunghezza del metatarso (garretto → caviglia). */
  meta: number
  /** Inclinazione del metatarso sull'orizzontale, radianti. */
  metaPitch: number
  /** Altezza della caviglia sopra il punto di contatto col suolo. */
  ankleHeight: number
  /** Verso del ginocchio: 1 (o assente) in avanti, -1 all'indietro (zampa inversa). */
  bend?: 1 | -1
}

export interface LegSolution {
  thighAngle: number
  shinAngle: number
  metaAngle: number
  kneeY: number
  kneeZ: number
  hockY: number
  hockZ: number
  ankleY: number
  ankleZ: number
}

export function createLegSolution(): LegSolution {
  return { thighAngle: 0, shinAngle: 0, metaAngle: 0, kneeY: 0, kneeZ: 0, hockY: 0, hockZ: 0, ankleY: 0, ankleZ: 0 }
}

const EPSILON = 1e-3

/**
 * Risolve la posa per portare la caviglia in (`ankleY`, `ankleZ`).
 * Se il bersaglio è fuori portata la gamba si distende al massimo verso di esso
 * e la caviglia resta sospesa: è ciò che si vede quando il piede si stacca.
 * Scrive in `out` per non allocare a ogni frame.
 */
export function solveLeg(kin: LegKinematics, ankleY: number, ankleZ: number, out: LegSolution): LegSolution {
  // Il garretto sta sopra e dietro la caviglia, lungo il metatarso.
  const metaAngle = Math.PI / 2 - kin.metaPitch
  const targetHockY = ankleY + kin.meta * Math.cos(metaAngle)
  const targetHockZ = ankleZ - kin.meta * Math.sin(metaAngle)

  const distance = Math.hypot(targetHockY, targetHockZ)
  const reach = Math.min(kin.thigh + kin.shin - EPSILON, Math.max(Math.abs(kin.thigh - kin.shin) + EPSILON, distance))
  const toward = Math.atan2(targetHockZ, -targetHockY)
  const cosHip = (kin.thigh * kin.thigh + reach * reach - kin.shin * kin.shin) / (2 * kin.thigh * reach)
  const thighAngle = toward + (kin.bend ?? 1) * Math.acos(Math.min(1, Math.max(-1, cosHip)))

  const kneeY = -kin.thigh * Math.cos(thighAngle)
  const kneeZ = kin.thigh * Math.sin(thighAngle)

  // Punto realmente raggiunto dal garretto (coincide col bersaglio se in portata).
  const scale = distance > EPSILON ? reach / distance : 1
  const reachedY = targetHockY * scale
  const reachedZ = targetHockZ * scale
  const shinAngle = Math.atan2(reachedZ - kneeZ, -(reachedY - kneeY))

  out.thighAngle = thighAngle
  out.shinAngle = shinAngle
  out.metaAngle = metaAngle
  out.kneeY = kneeY
  out.kneeZ = kneeZ
  out.hockY = kneeY - kin.shin * Math.cos(shinAngle)
  out.hockZ = kneeZ + kin.shin * Math.sin(shinAngle)
  out.ankleY = out.hockY - kin.meta * Math.cos(metaAngle)
  out.ankleZ = out.hockZ + kin.meta * Math.sin(metaAngle)
  return out
}

/* -------------------------------------------------------------------------- */
/* Canale di posa                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Stato delle gambe condiviso tra fisica e renderer senza passare da React:
 * la simulazione lo scrive a ogni passo, i modelli lo leggono in `useFrame`.
 */
export interface LegPose {
  /** Schiacciamento della sospensione per gamba, metri. */
  compression: Float32Array
  /** Sollevamento del piede durante il passo, metri. */
  lift: Float32Array
  /** Dove sono i piedi nel mondo: x, z e direzione per gamba. Valgono solo se `planted`. */
  feet: Float32Array
  /** I piedi li guida l'andatura; altrimenti stanno sotto le anche (mech fermo in hangar). */
  planted: boolean
  /** Inclinazione del piede: positiva con la punta in basso (spinta), negativa all'attacco del tallone. */
  pitch: Float32Array
  /** Moto dello scafo sulla ralla: laterale, verticale (unità di progetto) e rollio (radianti). */
  sway: Float32Array
  /** Sforzo delle gambe 0-1: lo leggono ventole e scarichi. */
  effort: number
  /** Verticale del mondo espressa nel sistema del telaio (per tenere i piedi piatti). */
  up: [number, number, number]
}

export function createLegPose(legCount: number, restCompression: number): LegPose {
  return {
    compression: new Float32Array(legCount).fill(restCompression),
    lift: new Float32Array(legCount),
    feet: new Float32Array(legCount * 3),
    planted: false,
    pitch: new Float32Array(legCount),
    sway: new Float32Array(3),
    effort: 0,
    up: [0, 1, 0]
  }
}

/** Riporta il canale alla posa statica (mecha fermo in hangar). */
export function resetLegPose(pose: LegPose, restCompression: number): void {
  pose.compression.fill(restCompression)
  pose.lift.fill(0)
  pose.planted = false
  pose.pitch.fill(0)
  pose.sway.fill(0)
  pose.effort = 0
  pose.up[0] = 0
  pose.up[1] = 1
  pose.up[2] = 0
}
