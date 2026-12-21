/*
 * Testo dei rapporti di errore e piccole regole sugli avvisi. Tutto puro: nessun import da node, da electron o dalla pagina,
 * così lo usano sia la finestra (schermata dell'errore, avviso) sia il processo principale (registro) e le prove.
 */

/** Oltre questa lunghezza la traccia viene tagliata: il rapporto si incolla in un messaggio, non in un file. */
export const TRACCIA_MASSIMA = 4000
/** Lunghezza massima del messaggio dell'errore nel rapporto e nel registro. */
export const MESSAGGIO_MASSIMO = 1000
/** L'avviso a schermo per un errore non bloccante compare al massimo una volta ogni tanto. */
export const INTERVALLO_AVVISI_MS = 10_000
/** Lo stesso errore ripetuto in questo tempo finisce nel registro una volta sola (un errore dentro il ciclo di disegno arriva a decine al secondo). */
export const INTERVALLO_DUPLICATI_MS = 2_000

export interface DatiRapporto {
  versione: string
  messaggio: string
  traccia?: string
  pagina?: string
}

/*
 * Il nome dell'utente sta nei percorsi dei file: C:\Users\Mario\..., /Users/mario/..., /home/mario/...
 * Prima si prova con il nome seguito da un separatore, poi con il nome fino a fine riga o a un apice, una parentesi,
 * i due punti. Il nome può contenere spazi (nome e cognome): meglio nascondere di più che lasciare il cognome.
 * La lettera dell'unità non può stare dentro una parola (`file:///Users/...` non è un'unità «e:»).
 */
const PERCORSI: Array<[RegExp, string]> = [
  [/(?<![A-Za-z])[A-Za-z]:[\\/]+Users[\\/]+[^\\/:*?"<>|\r\n]+(?=[\\/])/gi, '~'],
  [/(?<![A-Za-z])[A-Za-z]:[\\/]+Users[\\/]+[^\\/:*?"<>|\r\n'")\]]+/gi, '~'],
  [/\/Users\/[^/:*?"<>|\r\n]+(?=\/)/g, '~'],
  [/\/Users\/[^/:*?"<>|\r\n'")\]]+/g, '~'],
  [/\/home\/[^/:*?"<>|\r\n]+(?=\/)/g, '~'],
  [/\/home\/[^/:*?"<>|\r\n'")\]]+/g, '~']
]

/** Toglie il nome dell'utente dai percorsi, nelle forme di Windows, macOS e Linux (anche dentro un indirizzo `file:///`). */
export function anonimizza(testo: string): string {
  return PERCORSI.reduce((corrente, [regola, sostituto]) => corrente.replace(regola, sostituto), testo)
}

const taglia = (testo: string, massimo: number): string => (testo.length > massimo ? testo.slice(0, massimo) : testo)

/**
 * Il testo che l'utente può incollare in un messaggio: versione, pagina, messaggio e traccia, niente altro.
 * Non lancia mai, qualunque cosa riceva: serve proprio quando qualcosa è già andato storto.
 */
export function buildErrorReport(dati: DatiRapporto): string {
  const versione = typeof dati?.versione === 'string' && dati.versione.trim() !== '' ? dati.versione.trim() : 'sconosciuta'
  const messaggio = typeof dati?.messaggio === 'string' && dati.messaggio.trim() !== '' ? dati.messaggio.trim() : 'nessun messaggio'
  const righe = ['Rapporto di errore di Mech Simulator', `Versione: ${versione}`]
  if (typeof dati?.pagina === 'string' && dati.pagina !== '') righe.push(`Pagina: ${anonimizza(dati.pagina)}`)
  righe.push(`Messaggio: ${anonimizza(taglia(messaggio, MESSAGGIO_MASSIMO))}`)
  if (typeof dati?.traccia === 'string' && dati.traccia.trim() !== '') {
    const traccia = anonimizza(dati.traccia.trim())
    righe.push('', 'Traccia:', taglia(traccia, TRACCIA_MASSIMA), ...(traccia.length > TRACCIA_MASSIMA ? ['[traccia tagliata]'] : []))
  }
  return righe.join('\n')
}

/** Si può mostrare un avviso adesso? `ultimo` è l'istante dell'ultimo mostrato, o null se non ce n'è stato nessuno. */
export function avvisoConsentito(ultimo: number | null, ora: number, intervallo: number = INTERVALLO_AVVISI_MS): boolean {
  return ultimo === null || ora - ultimo >= intervallo || ora < ultimo
}

/** Un errore uguale a quello appena scritto, entro `intervallo`, non si scrive di nuovo. */
export function eventoNuovo(ultimo: { chiave: string; ora: number } | null, chiave: string, ora: number, intervallo: number = INTERVALLO_DUPLICATI_MS): boolean {
  return ultimo === null || ultimo.chiave !== chiave || ora - ultimo.ora >= intervallo || ora < ultimo.ora
}
