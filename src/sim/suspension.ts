import type { LegType, LegsPart } from '@/types/mecha'

/* ============================================================================
 * Sospensioni delle gambe
 * Ogni punto di appoggio (pad) è un attuatore molla-smorzatore che spinge sul
 * terreno. Tutte le grandezze sono SI: N, N/m, N·s/m, metri.
 * Modulo puro: lo usano sia le statistiche della UI sia il motore fisico.
 * ========================================================================== */

export const GRAVITY = 9.81

/** Numero di pad per tipo di locomozione (2 per piede bipede, 3 per cingolo). */
export const PAD_COUNT: Record<LegType, number> = { biped: 4, reverse: 4, quad: 4, tracks: 6 }

/** Schiacciamento della sospensione al carico nominale `maxLoad`, metri. */
const RATED_DEFLECTION: Record<LegType, number> = { biped: 0.22, reverse: 0.24, quad: 0.18, tracks: 0.1 }

/** Corsa disponibile oltre la quale il telaio poggia sui fine corsa rigidi. */
const TRAVEL_FACTOR = 1.4
/** Picco che un attuatore regge oltre il carico nominale prima di saturare. */
const PEAK_FORCE_FACTOR = 1.6
/** Estensione massima della gamba quando il piede non tocca terra, metri. */
export const SUSPENSION_DROOP = 0.2
/** Con il reattore in deficit gli attuatori non scendono sotto questa quota. */
const MIN_AUTHORITY = 0.4
/** Oltre la targa le gambe si irrigidiscono quanto basta a tenere lo schiacciamento entro questa quota della corsa. */
const OVERLOAD_SAG = 0.7
/** Oltre la targa il picco degli attuatori resta questo multiplo del peso: abbastanza margine per camminare. */
const OVERLOAD_PEAK = 2.2

/**
 * Controllo attivo dell'assetto. Un telaio alto su molle passive è un pendolo
 * inverso: come ogni macchina su gambe, resta dritto perché gli attuatori
 * allungano le gambe dal lato che scende. Il controllo modifica solo il
 * comando di lunghezza dei pad: le forze restano reazioni del terreno,
 * mai negative e mai oltre il picco dell'attuatore.
 */
const LEVELLING = {
  /** Rigidezza d'assetto voluta, in multipli della coppia che tende a ribaltare il telaio. */
  margin: 4,
  /** Oltre questo guadagno il comando supererebbe ciò che un attuatore sa inseguire. */
  maxGain: 4,
  /** Velocità con cui l'errore residuo viene assorbito dal trim, 1/s. */
  trimRate: 1.5,
  /** Trim massimo, in frazione della corsa. */
  trimLimit: 0.6
} as const

export interface LevellingSpec {
  /** Allungamento comandato per metro di dislivello del pad. */
  gain: number
  /** Smorzamento aggiuntivo su rollio e beccheggio, in multipli di quello del pad. */
  damping: number
  /** Velocità di accumulo del trim, 1/s. */
  trimRate: number
  /** Trim massimo, metri. */
  trimLimit: number
}

/**
 * Quanto controllo d'assetto serve a questo telaio: un bipede alto e stretto ne
 * ha bisogno al massimo, un cingolato largo e basso sta dritto da solo.
 * @param pads posizione dei pad nel sistema del telaio
 * @param mass massa sostenuta, kg
 * @param comHeight altezza del baricentro da terra, metri
 */
export function computeLevelling(
  spec: SuspensionSpec,
  pads: ReadonlyArray<{ x: number; z: number }>,
  mass: number,
  comHeight: number
): LevellingSpec {
  let roll = 0
  let pitch = 0
  for (const pad of pads) {
    roll += pad.x * pad.x
    pitch += pad.z * pad.z
  }
  const passive = spec.stiffness * spec.authority * Math.min(roll, pitch)
  const toppling = mass * GRAVITY * Math.max(0, comHeight)
  const gain = passive > 0 ? Math.min(LEVELLING.maxGain, Math.max(0, (LEVELLING.margin * toppling) / passive - 1)) : 0
  return {
    gain,
    // Smorzamento in proporzione alla rigidezza aggiunta: il rapporto di smorzamento resta quello del pad.
    damping: Math.sqrt(1 + gain) - 1,
    trimRate: LEVELLING.trimRate,
    trimLimit: spec.travel * LEVELLING.trimLimit
  }
}

export interface SuspensionSpec {
  padCount: number
  /** Rigidezza di un pad a piena potenza, N/m. */
  stiffness: number
  /** Smorzamento di un pad, N·s/m. */
  damping: number
  /** Forza massima erogabile da un pad a piena potenza, N. */
  peakForce: number
  /** Corsa fino al fine corsa, metri. */
  travel: number
  /** Frazione di potenza disponibile agli attuatori, 0-1. */
  authority: number
  /** Schiacciamento statico con la massa attuale, metri (limitato alla corsa). */
  staticSag: number
  /** Vero se la massa attuale porta la sospensione a fine corsa. */
  bottomedOut: boolean
  /** Massa sul carico di targa delle gambe: oltre 1 il mech è sovraccarico e marcia più piano. */
  load: number
}

/** Rapporto di smorzamento: gambe più "stabili" hanno ammortizzatori migliori. */
function dampingRatio(stabilityRating: number): number {
  const t = Math.min(1, Math.max(0, (stabilityRating - 60) / 40))
  return 0.3 + t * 0.6
}

/** Quota di potenza che arriva agli attuatori (1 = reattore sufficiente). */
export function actuatorAuthority(powerOutput: number, powerDraw: number): number {
  if (powerDraw <= 0 || powerOutput >= powerDraw) return 1
  return MIN_AUTHORITY + (1 - MIN_AUTHORITY) * Math.max(0, powerOutput / powerDraw)
}

/**
 * @param scale metri reali per unità di progetto: un telaio più grande ha
 * sospensioni con corsa proporzionalmente più lunga.
 */
export function computeSuspension(legs: LegsPart, totalMass: number, authority = 1, scale = 1): SuspensionSpec {
  const padCount = PAD_COUNT[legs.legType]
  const ratedDeflection = RATED_DEFLECTION[legs.legType] * scale
  const ratedForce = (legs.maxLoad * GRAVITY) / padCount
  const stiffness = ratedForce / ratedDeflection
  const padMass = Math.max(1, totalMass) / padCount
  const travel = ratedDeflection * TRAVEL_FACTOR

  const padWeight = padMass * GRAVITY
  const sag = padWeight / (stiffness * authority)
  const saturated = padWeight > ratedForce * PEAK_FORCE_FACTOR * authority

  /*
   * Gambe sovraccariche o sottoalimentate: gli attuatori lavorano oltre la
   * targa invece di cedere. Il mech resta in piedi e cammina, più lento (vedi
   * `load` nel risolutore); la scheda continua a segnalare il sovraccarico.
   */
  const effectiveStiffness = Math.max(stiffness, padWeight / (OVERLOAD_SAG * travel * authority))
  const effectivePeak = Math.max(ratedForce * PEAK_FORCE_FACTOR, (padWeight * OVERLOAD_PEAK) / authority)
  const damping = 2 * dampingRatio(legs.stability) * Math.sqrt(effectiveStiffness * padMass)

  return {
    padCount,
    stiffness: effectiveStiffness,
    damping,
    peakForce: effectivePeak,
    travel,
    authority,
    staticSag: Math.min(travel, padWeight / (effectiveStiffness * authority)),
    bottomedOut: saturated || sag >= travel,
    load: legs.maxLoad > 0 ? totalMass / legs.maxLoad : 1
  }
}

/**
 * Forza normale di un pad.
 * @param compression schiacciamento attuale (m, positivo = compresso)
 * @param compressionRate velocità di schiacciamento (m/s, positivo = si comprime)
 * @param authority potenza disponibile in questo istante (0-1)
 * La molla può solo spingere: il terreno non trattiene il piede.
 */
export function padForce(spec: SuspensionSpec, compression: number, compressionRate: number, authority: number): number {
  if (compression <= 0) return 0
  const force = spec.stiffness * authority * compression + spec.damping * compressionRate
  return Math.min(spec.peakForce * authority, Math.max(0, force))
}
