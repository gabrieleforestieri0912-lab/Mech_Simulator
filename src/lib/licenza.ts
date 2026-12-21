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
 * I 30 giorni senza rete si contano con l'ora vera del computer, non con la più alta mai vista: un solo avvio
 * con l'orologio molto avanti non lascia in `da-verificare` chi ha pagato. Chi riporta indietro l'orologio
 * guadagna tempo senza rete, ma solo finché non si collega: è il prezzo accettato di una protezione leggera.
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

/**
 * La prova non torna indietro: vale il più recente fra l'ora e l'ultimo avvio visto.
 * Con una chiave i 30 giorni senza rete si contano invece con l'ora vera (vedi `CONTROLLO_ONLINE_ATTIVO`).
 */
export function valutaLicenza(input: InputLicenza): StatoLicenza {
  if (input.chiave !== null) {
    if (input.revocata) return { tipo: 'revocata' }
    if (input.controlloAttivo && input.ultimoControllo !== null && input.ora - input.ultimoControllo > GIORNI_SENZA_RETE * GIORNO) {
      return { tipo: 'da-verificare' }
    }
    return { tipo: 'attiva' }
  }

  const ora = Math.max(input.ora, input.ultimoVisto)
  if (input.primoAvvio === null) return { tipo: 'prova', giorniRimasti: GIORNI_PROVA }
  const giorniRimasti = Math.ceil(GIORNI_PROVA - Math.max(0, ora - input.primoAvvio) / GIORNO)
  return giorniRimasti <= 0 ? { tipo: 'scaduta' } : { tipo: 'prova', giorniRimasti }
}

/** Il testo di una chiave vera è lungo qualche centinaio di caratteri: oltre questo limite non vale la pena nemmeno controllarlo. */
export const LUNGHEZZA_MASSIMA_CHIAVE = 4096

/** Il testo arriva dalla finestra: accettabile solo se è una stringa non assurdamente lunga. */
export function testoChiaveAccettabile(testo: unknown): testo is string {
  return typeof testo === 'string' && testo.length <= LUNGHEZZA_MASSIMA_CHIAVE
}

/**
 * Toglie spazi, a capo e caratteri invisibili da una chiave incollata e riporta il prefisso `MECH-` in maiuscolo
 * (chi lo scrive a mano lo scrive come capita); il resto, firma compresa, resta com'era.
 */
export function normalizzaChiave(testo: string): string {
  const pulito = testo.replace(/[\s\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '')
  return pulito.replace(/^mech-/i, 'MECH-')
}

/** Vero quando il simulatore non deve partire finché la licenza non è a posto. */
export function bloccato(stato: StatoLicenza): boolean {
  return stato.tipo === 'scaduta' || stato.tipo === 'da-verificare' || stato.tipo === 'revocata'
}
