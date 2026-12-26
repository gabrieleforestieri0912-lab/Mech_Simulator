import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

/*
 * Le regole del guscio Electron: cosa si apre fuori, quali permessi web si danno, quale pagina può
 * parlare con il processo principale e quali scorciatoie tacciono nell'app impacchettata.
 * Nessun import da electron, così `tests/guscio.test.ts` le prova con Node.
 */

/**
 * I soli siti che il programma apre nel browser del sistema. Un collegamento nuovo (in `src/data/credits.ts`,
 * nella schermata della licenza o negli aggiornamenti) va aggiunto qui, altrimenti il clic non fa nulla.
 */
export const HOST_ESTERNI: readonly string[] = [
  // Release del repository dei pacchetti (electron/updates.ts).
  'github.com',
  // Pagina di acquisto (PAGINA_ACQUISTO in src/lib/licenza.ts, oggi vuota) e pagamento.
  'buy.stripe.com',
  'checkout.stripe.com',
  // Sito di vendita: indirizzo provvisorio di `sito/`.
  'gabrieleforestieri0912-lab.github.io',
  // Crediti di modelli e suoni nella guida (src/data/credits.ts).
  'sketchfab.com',
  'bigsoundbank.com',
  'archive.org',
  'creativecommons.org',
  'opengameart.org',
  'freesound.org',
  'kenney.nl'
]

/** L'indirizzo da aprire, sempre in https, oppure `null` se il sito non è in elenco. */
export function indirizzoEsterno(url: string): string | null {
  let indirizzo: URL
  try {
    indirizzo = new URL(url)
  } catch {
    return null
  }
  if (indirizzo.protocol !== 'https:' && indirizzo.protocol !== 'http:') return null
  if (indirizzo.username || indirizzo.password || indirizzo.port) return null
  if (!HOST_ESTERNI.includes(indirizzo.hostname)) return null
  // Il collegamento alla licenza CC BY è scritto in http, come lo vuole la licenza: si apre comunque cifrato.
  indirizzo.protocol = 'https:'
  return indirizzo.href
}

/** Ciò che la pagina usa davvero: aggancio del puntatore, schermo intero e «copia» (rapporto d'errore, codice stanza). */
export const PERMESSI_AMMESSI: ReadonlySet<string> = new Set(['pointerLock', 'fullscreen', 'clipboard-sanitized-write'])

/** La pagina è quella dell'app: il server di sviluppo, oppure il file `index.html` del pacchetto. */
export function paginaDellApp(url: string, fileApp: string, urlSviluppo?: string): boolean {
  try {
    const indirizzo = new URL(url)
    if (urlSviluppo) return indirizzo.origin === new URL(urlSviluppo).origin
    if (indirizzo.protocol !== 'file:') return false
    const uguale = (percorso: string): string => (process.platform === 'win32' ? resolve(percorso).toLowerCase() : resolve(percorso))
    return uguale(fileURLToPath(indirizzo)) === uguale(fileApp)
  } catch {
    return false
  }
}

export interface Tasto {
  type: string
  key: string
  control: boolean
  meta: boolean
  alt: boolean
}

/** Ricarica e zoom: nell'app venduta farebbero perdere la missione o sfalsare l'interfaccia. F11 non è qui. */
export function scorciatoiaBloccata({ type, key, control, meta, alt }: Tasto): boolean {
  if (type !== 'keyDown') return false
  if (key === 'F5') return true
  // Con Alt è AltGr sulle tastiere italiane: sono caratteri, non scorciatoie.
  if ((!control && !meta) || alt) return false
  return ['r', '+', '*', '-', '_', '=', '0'].includes(key.toLowerCase())
}
