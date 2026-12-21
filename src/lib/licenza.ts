/**
 * Stato della licenza e prova: solo logica del tempo, nessun accesso a file, rete o Electron.
 * Firma della chiave e file di stato stanno nel processo principale; qui si decide soltanto
 * che cosa mostrare, dati l'ora e quello che il programma ricorda.
 */

/** Giorni di prova dal primo avvio. */
export const GIORNI_PROVA = 7
/** Giorni in cui una chiave vale senza rete, dall'ultimo controllo riuscito. */
export const GIORNI_SENZA_RETE = 30
/**
 * Spento finché non c'è il server di controllo: senza server nessuno resta bloccato.
 * Prima di accenderlo: il confronto con `ultimoControllo` deve usare l'ora vera del computer, non max(ora, ultimoVisto);
 * altrimenti un solo avvio con l'orologio molto avanti lascerebbe per sempre in `da-verificare` anche chi ha pagato.
 */
export const CONTROLLO_ONLINE_ATTIVO: boolean = false
/** Indirizzo della pagina di acquisto; vuoto finché non esiste. */
export const PAGINA_ACQUISTO = ''

const GIORNO = 86_400_000

/** Contenuto firmato di una chiave di licenza. */
export interface DatiChiave {
  v: 1
  id: string
  /** Momento del rilascio, in millisecondi. */
  rilasciata: number
  email?: string
}

export interface InputLicenza {
  /** Ora del computer, in millisecondi. */
  ora: number
  /** Il momento più recente in cui il programma è stato avviato. */
  ultimoVisto: number
  /** Primo avvio in assoluto; nullo se la prova non è ancora cominciata. */
  primoAvvio: number | null
  chiave: DatiChiave | null
  /** Ultimo controllo online riuscito. */
  ultimoControllo: number | null
  revocata: boolean
  controlloAttivo: boolean
}

export type StatoLicenza =
  | { tipo: 'prova'; giorniRimasti: number }
  | { tipo: 'scaduta' }
  | { tipo: 'attiva' }
  | { tipo: 'da-verificare' }
  | { tipo: 'revocata' }

/** Il tempo non torna indietro: vale il più recente fra l'ora e l'ultimo avvio visto. */
export function valutaLicenza(input: InputLicenza): StatoLicenza {
  const ora = Math.max(input.ora, input.ultimoVisto)

  if (input.chiave !== null) {
    if (input.revocata) return { tipo: 'revocata' }
    if (input.controlloAttivo && input.ultimoControllo !== null && ora - input.ultimoControllo > GIORNI_SENZA_RETE * GIORNO) {
      return { tipo: 'da-verificare' }
    }
    return { tipo: 'attiva' }
  }

  if (input.primoAvvio === null) return { tipo: 'prova', giorniRimasti: GIORNI_PROVA }
  const giorniRimasti = Math.ceil(GIORNI_PROVA - Math.max(0, ora - input.primoAvvio) / GIORNO)
  return giorniRimasti <= 0 ? { tipo: 'scaduta' } : { tipo: 'prova', giorniRimasti }
}

/** Toglie spazi, a capo e caratteri invisibili da una chiave incollata; le lettere restano com'erano. */
export function normalizzaChiave(testo: string): string {
  return testo.replace(/[\s\u00AD\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
}

/** Vero quando il simulatore non deve partire finché la licenza non è a posto. */
export function bloccato(stato: StatoLicenza): boolean {
  return stato.tipo === 'scaduta' || stato.tipo === 'da-verificare' || stato.tipo === 'revocata'
}
