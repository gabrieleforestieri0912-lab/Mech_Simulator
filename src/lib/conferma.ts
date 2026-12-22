import { formatCredits } from './format'

/* ============================================================================
 * Cosa sta per succedere
 * I riassunti delle spese e delle azioni che non si annullano, e il perché un
 * comando è spento. Funzioni pure: le usano la finestra di conferma e le
 * righe sotto i pulsanti (tests/conferma.test.ts).
 * ========================================================================== */

/** Sotto questa spesa, e senza altre conseguenze, basta un clic. */
export const CONFIRM_THRESHOLD = 20_000

export interface Conferma {
  title: string
  confirmLabel: string
  rows: Array<[label: string, value: string]>
  /** Conseguenze oltre alla spesa: ognuna obbliga a confermare. */
  effects: string[]
}

export function needsConfirm(cost: number, effects: readonly string[] = []): boolean {
  return cost >= CONFIRM_THRESHOLD || effects.length > 0
}

export function spendSummary({ title, confirmLabel, cost, credits, delivery, effects = [] }: { title: string; confirmLabel: string; cost: number; credits: number; delivery?: string; effects?: string[] }): Conferma {
  const rows: Conferma['rows'] = [
    ['Costo', formatCredits(cost)],
    ['Saldo dopo', formatCredits(credits - cost)]
  ]
  if (delivery) rows.push(['Consegna', delivery])
  return { title, confirmLabel, rows, effects }
}

/** "Mancano 40.000 cr", oppure niente se la cassa basta. */
export function missingCredits(price: number, credits: number): string | null {
  // Arrotondato per eccesso: con la cassa a 999,6 e il prezzo a 1.000 manca ancora 1 cr, non zero.
  return credits < price ? `Mancano ${formatCredits(Math.ceil(price - credits))}` : null
}

export function reputationReason(needed: number, have: number): string | null {
  return have < needed ? `Serve reputazione ${needed} (oggi ${have})` : null
}

/** Che fine fa il mech di una baia quando ne arriva uno nuovo dal catalogo; niente se la baia è vuota. */
export function replaceEffect(bayName: string, wearStatus: 'recovering' | 'assess' | 'repairing' | 'empty' | undefined): string | null {
  if (wearStatus === 'empty') return null
  if (wearStatus === undefined) return `Il mech in ${bayName} verrà smontato alla consegna: i pezzi tornano in magazzino`
  if (wearStatus === 'assess') return `Il mech danneggiato in ${bayName} verrà rottamato alla consegna`
  return `Il mech in ${bayName}, non ancora rientrato in servizio, verrà sostituito: i suoi pezzi non tornano in magazzino`
}
