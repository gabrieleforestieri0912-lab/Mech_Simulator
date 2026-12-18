import { formatDecimal, formatNumber } from './format'

/* ============================================================================
 * Scala del mondo
 * La scena 3D e la fisica lavorano su un modello: un'unità vale 3,3 metri, così
 * un mech standard da 5 unità è alto 15-18 m, uno leggero circa 11 e un Titan
 * 27-29: cinque o sei piani, tre o quattro, otto o dieci. La fisica resta quella
 * del modello, che è stabile e tarata; qui si converte ciò che si legge sullo schermo.
 * Le velocità si convertono come le lunghezze: un mech che in un secondo copre
 * la propria altezza va a una sessantina di chilometri l'ora.
 * ========================================================================== */

/** Metri veri per unità della scena. */
export const WORLD_SCALE = 3.3
/** Una persona, in unità della scena. */
export const PERSON = 1.8 / WORLD_SCALE
const SPEED_SCALE = WORLD_SCALE

/** Lunghezza in unità della scena, scritta in metri o chilometri veri. */
export function formatLength(units: number): string {
  const metres = units * WORLD_SCALE
  // Sotto i dieci metri contano i decimetri: il baricentro di un mech si sposta di poco.
  if (Math.abs(metres) < 10) return `${formatDecimal(Math.abs(metres) < 0.05 ? 0 : metres)} m`
  return Math.abs(metres) < 1000 ? `${formatNumber(metres)} m` : `${formatDecimal(metres / 1000)} km`
}

/** Velocità in unità al secondo, in km/h veri. */
export function worldKmh(unitsPerSecond: number): number {
  return Math.round(unitsPerSecond * SPEED_SCALE * 3.6)
}
