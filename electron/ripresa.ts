/** Entro questo tempo, un secondo crash della pagina non si risolve più ricaricando. */
export const FINESTRA_CRASH_MS = 60_000

/**
 * Cosa fare quando la pagina della finestra si è fermata. `istantiCrash` sono i crash precedenti, `ora` è quello appena avvenuto.
 * Il primo si ricarica; se ce n'è stato un altro meno di 60 secondi fa, ricaricare di nuovo darebbe un ciclo: si mostra la pagina di errore.
 */
export function decidiRipresa(istantiCrash: number[], ora: number): 'ricarica' | 'pagina-errore' {
  return istantiCrash.some((istante) => ora - istante < FINESTRA_CRASH_MS && ora >= istante) ? 'pagina-errore' : 'ricarica'
}
