import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  CONTROLLO_ONLINE_ATTIVO,
  normalizzaChiave,
  valutaLicenza,
  type DatiChiave,
  type StatoLicenza,
} from '../src/lib/licenza'
import { CHIAVE_PUBBLICA_PEM } from './chiavePubblica'

/**
 * Firma e verifica delle chiavi di licenza (Ed25519, `node:crypto`) e file di stato della licenza.
 * Formato del testo: `MECH-<dati JSON in base64url>.<firma in base64url>`; la firma copre
 * esattamente i byte dei dati così come sono nel testo, quindi non serve alcuna canonicalizzazione.
 */

const PREFISSO = 'MECH-'
const BASE64URL = /^[A-Za-z0-9_-]+$/

export type EsitoVerifica = { ok: true; dati: DatiChiave } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }

/** Usata solo dallo strumento per emettere le chiavi (chiave privata in formato PEM). */
export function firmaChiave(dati: DatiChiave, chiavePrivataPem: string): string {
  const byteDati = Buffer.from(JSON.stringify(dati), 'utf8')
  const firma = sign(null, byteDati, createPrivateKey(chiavePrivataPem))
  return `${PREFISSO}${byteDati.toString('base64url')}.${firma.toString('base64url')}`
}

/** Non lancia mai: ogni errore diventa un motivo, anche un testo che non è una stringa. Normalizza il testo, quindi spazi e a capo incollati non contano. */
export function verificaChiave(testo: unknown, chiavePubblicaPem: string): EsitoVerifica {
  if (typeof testo !== 'string') return { ok: false, motivo: 'formato' }
  const pulito = normalizzaChiave(testo)
  if (!pulito.startsWith(PREFISSO)) return { ok: false, motivo: 'formato' }
  const parti = pulito.slice(PREFISSO.length).split('.')
  if (parti.length !== 2) return { ok: false, motivo: 'formato' }
  const [parteDati, parteFirma] = parti
  if (!BASE64URL.test(parteDati) || !BASE64URL.test(parteFirma)) return { ok: false, motivo: 'formato' }

  const byteDati = Buffer.from(parteDati, 'base64url')
  let firmaValida = false
  try {
    firmaValida = verify(null, byteDati, createPublicKey(chiavePubblicaPem), Buffer.from(parteFirma, 'base64url'))
  } catch {
    // Chiave pubblica vuota o rovinata: nessuna chiave si verifica.
    firmaValida = false
  }
  if (!firmaValida) return { ok: false, motivo: 'firma' }

  let letti: unknown
  try {
    letti = JSON.parse(byteDati.toString('utf8'))
  } catch {
    return { ok: false, motivo: 'formato' }
  }
  if (typeof letti !== 'object' || letti === null) return { ok: false, motivo: 'formato' }
  const { v, id, rilasciata, email } = letti as Record<string, unknown>
  if (v !== 1) return { ok: false, motivo: typeof v === 'number' ? 'versione' : 'formato' }
  if (typeof id !== 'string' || typeof rilasciata !== 'number') return { ok: false, motivo: 'formato' }
  const dati: DatiChiave = { v: 1, id, rilasciata }
  if (typeof email === 'string') dati.email = email
  return { ok: true, dati }
}

/** Ciò che il programma ricorda della licenza fra un avvio e l'altro. */
export interface FileLicenza {
  primoAvvio: number | null
  ultimoVisto: number
  /** Testo della chiave, già normalizzato. */
  chiave: string | null
  ultimoControllo: number | null
  revocata: boolean
}

const NOME_FILE = 'licenza.json'

function valoriIniziali(): FileLicenza {
  return { primoAvvio: null, ultimoVisto: 0, chiave: null, ultimoControllo: null, revocata: false }
}

const numeroOppureNullo = (x: unknown): x is number | null => x === null || (typeof x === 'number' && Number.isFinite(x))

/** File mancante, illeggibile, non JSON o di forma sbagliata: valori iniziali (la prova riparte da oggi). Non lancia mai. */
export async function leggiFile(cartella: string): Promise<FileLicenza> {
  let letto: unknown
  try {
    letto = JSON.parse(await readFile(join(cartella, NOME_FILE), 'utf8'))
  } catch {
    return valoriIniziali()
  }
  if (typeof letto !== 'object' || letto === null) return valoriIniziali()
  const { primoAvvio, ultimoVisto, chiave, ultimoControllo, revocata } = letto as Record<string, unknown>
  if (
    !numeroOppureNullo(primoAvvio) ||
    typeof ultimoVisto !== 'number' ||
    !Number.isFinite(ultimoVisto) ||
    !(chiave === null || typeof chiave === 'string') ||
    !numeroOppureNullo(ultimoControllo) ||
    typeof revocata !== 'boolean'
  ) {
    return valoriIniziali()
  }
  return { primoAvvio, ultimoVisto, chiave, ultimoControllo, revocata }
}

/** Su Windows un antivirus o l'indicizzazione possono tenere il file per un attimo: la rinomina si ritenta. */
export async function rinominaConRiprova(da: string, a: string, rinomina: typeof rename = rename): Promise<void> {
  for (let tentativo = 1; ; tentativo++) {
    try {
      await rinomina(da, a)
      return
    } catch (errore) {
      const codice = (errore as NodeJS.ErrnoException).code
      const passeggero = codice === 'EPERM' || codice === 'EBUSY' || codice === 'EACCES'
      if (!passeggero || tentativo >= 8) throw errore
      await new Promise((risolvi) => setTimeout(risolvi, 15 * tentativo))
    }
  }
}

/** Scrive su un file temporaneo nella stessa cartella e lo rinomina sopra `licenza.json`: mai un file a metà. */
export async function scriviFile(cartella: string, file: FileLicenza): Promise<void> {
  await mkdir(cartella, { recursive: true })
  const temporaneo = join(cartella, `${NOME_FILE}.${process.pid}.tmp`)
  try {
    await writeFile(temporaneo, JSON.stringify(file), 'utf8')
    await rinominaConRiprova(temporaneo, join(cartella, NOME_FILE))
  } catch (errore) {
    // Se anche la pulizia fallisce, l'errore che interessa è quello della scrittura, non questo.
    await rm(temporaneo, { force: true }).catch(() => {})
    throw errore
  }
}

function valutaDaFile(file: FileLicenza, ora: number, pubblica: string): StatoLicenza {
  // Una chiave salvata che non si verifica più (altra chiave pubblica, file rovinato) conta come nessuna chiave.
  const verifica = file.chiave === null ? null : verificaChiave(file.chiave, pubblica)
  return valutaLicenza({
    ora,
    ultimoVisto: file.ultimoVisto,
    primoAvvio: file.primoAvvio,
    chiave: verifica !== null && verifica.ok ? verifica.dati : null,
    ultimoControllo: file.ultimoControllo,
    revocata: file.revocata,
    controlloAttivo: CONTROLLO_ONLINE_ATTIVO,
  })
}

/**
 * Tutte le operazioni sul file passano da qui, una dopo l'altra: due chiamate sovrapposte
 * non condividono il file temporaneo e non si sovrascrivono con una lettura vecchia.
 * Una chiamata che fallisce non blocca quelle dopo.
 */
let coda: Promise<unknown> = Promise.resolve()
function inCoda<T>(operazione: () => Promise<T>): Promise<T> {
  const risultato = coda.then(operazione)
  coda = risultato.catch(() => undefined)
  return risultato
}

const uguali = (a: FileLicenza, b: FileLicenza): boolean =>
  a.primoAvvio === b.primoAvvio &&
  a.ultimoVisto === b.ultimoVisto &&
  a.chiave === b.chiave &&
  a.ultimoControllo === b.ultimoControllo &&
  a.revocata === b.revocata

/**
 * Stato della licenza all'avvio: registra il primo avvio e l'ora più recente vista, poi valuta.
 * Se il file non si può scrivere (cartella bloccata, disco pieno) lo stato viene comunque calcolato e restituito:
 * la prova allora riparte da oggi a ogni avvio, ma l'avvio non fallisce.
 */
export function statoCorrente(cartella: string, ora: number, pubblica: string = CHIAVE_PUBBLICA_PEM): Promise<StatoLicenza> {
  return inCoda(async () => {
    const letto = await leggiFile(cartella)
    const file: FileLicenza = { ...letto, primoAvvio: letto.primoAvvio ?? ora, ultimoVisto: Math.max(ora, letto.ultimoVisto) }
    if (!uguali(file, letto)) {
      try {
        await scriviFile(cartella, file)
      } catch {
        // Lo stato non dipende dalla scrittura: si valuta lo stesso.
      }
    }
    return valutaDaFile(file, ora, pubblica)
  })
}

/**
 * Verifica e salva la chiave incollata dall'utente; se è rifiutata il file non cambia. Il testo arriva dalla finestra, quindi non ci si fida del tipo.
 * Se la chiave è valida ma il file non si può scrivere, la promessa è RIFIUTATA con l'errore di scrittura: non si risponde mai `ok: true`
 * senza aver salvato. Chi chiama (Task 5, il messaggio IPC) deve trasformare l'errore in un testo per l'utente.
 */
export function attivaChiave(
  cartella: string,
  testo: string,
  ora: number,
  pubblica: string = CHIAVE_PUBBLICA_PEM,
): Promise<{ ok: true; stato: StatoLicenza } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }> {
  return inCoda(async () => {
    if (typeof testo !== 'string') return { ok: false, motivo: 'formato' } as const
    const esito = verificaChiave(testo, pubblica)
    if (!esito.ok) return { ok: false, motivo: esito.motivo } as const
    const letto = await leggiFile(cartella)
    const file: FileLicenza = {
      ...letto,
      chiave: normalizzaChiave(testo),
      ultimoControllo: ora,
      revocata: false,
      ultimoVisto: Math.max(ora, letto.ultimoVisto),
    }
    await scriviFile(cartella, file)
    return { ok: true, stato: valutaDaFile(file, ora, pubblica) } as const
  })
}
