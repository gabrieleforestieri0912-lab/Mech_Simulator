/* ============================================================================
 * Allarme d'integrità
 * Suona e accende le luci rosse in cabina prima che scatti l'espulsione
 * (`EJECT_THRESHOLD`). Due soglie: con una sola, attorno al limite si
 * accenderebbe e spegnerebbe a ogni colpo e a ogni riparazione.
 * ========================================================================== */

export const ALARM_ON = 0.3
export const ALARM_OFF = 0.35
/** Secondi di un ciclo di luce e cicala: mezzo hertz, lontano dai lampeggi pericolosi per chi è fotosensibile. */
export const ALARM_PERIOD = 2

/** Se il mech è in condizioni critiche, sapendo se lo era già. */
export function isCritical(before: boolean, integrity: number): boolean {
  return integrity <= (before ? ALARM_OFF : ALARM_ON)
}

/** Forza delle luci rosse, 0-1: cresce e cala piano; fissa per chi ha chiesto meno movimento. */
export function alarmGlow(seconds: number, reducedMotion: boolean): number {
  return reducedMotion ? 0.7 : 0.6 - 0.4 * Math.cos((seconds / ALARM_PERIOD) * Math.PI * 2)
}
