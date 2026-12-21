import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MESSAGGIO_MASSIMO, TRACCIA_MASSIMA, anonimizza } from '../src/lib/errorReport'

/*
 * Registro degli errori: `errori.log` nella cartella dati dell'app, una riga per evento con la data ISO.
 * Nessun import da electron: la cartella arriva da fuori, così la prova lo usa con una cartella temporanea.
 */

export const NOME_REGISTRO = 'errori.log'
/** Oltre questa dimensione si riparte da un file nuovo. */
export const TETTO_REGISTRO = 512 * 1024
/** Quanto del registro vecchio si tiene quando si riparte: l'ultimo pezzo, cioè i fatti più recenti. */
export const CODA_TENUTA = TETTO_REGISTRO / 4
/** Lunghezza massima del testo che la pagina può mandare in un solo messaggio. */
export const LUNGHEZZA_MASSIMA_EVENTO = TRACCIA_MASSIMA + MESSAGGIO_MASSIMO

/** Le scritture una dopo l'altra: due errori vicini non devono sovrapporsi mentre il file viene ridotto. */
let inCoda: Promise<unknown> = Promise.resolve()

const inUnaRiga = (testo: string): string => testo.replace(/\s*\r?\n\s*/g, ' | ').trim()

/** Aggiunge una riga al registro; se il file supererebbe il tetto, tiene solo la parte finale di quello vecchio. */
export function scriviRegistro(cartella: string, evento: string, ora: number, tetto: number = TETTO_REGISTRO): Promise<void> {
  const riga = `${new Date(ora).toISOString()} ${inUnaRiga(anonimizza(evento))}\n`
  const lavoro = inCoda.then(async () => {
    await mkdir(cartella, { recursive: true })
    const percorso = join(cartella, NOME_REGISTRO)
    const dimensione = await stat(percorso).then((info) => info.size, () => 0)
    if (dimensione + Buffer.byteLength(riga) <= tetto) {
      await appendFile(percorso, riga, 'utf8')
      return
    }
    const vecchio = await readFile(percorso)
    const finale = vecchio.subarray(Math.max(0, vecchio.length - Math.min(CODA_TENUTA, Math.floor(tetto / 4)))).toString('utf8')
    // Si riparte da una riga intera: il pezzo tagliato a metà non si legge.
    const aCapo = finale.indexOf('\n')
    const tenuto = aCapo === -1 ? '' : finale.slice(aCapo + 1)
    await writeFile(percorso, tenuto + riga, 'utf8')
  })
  // Una scrittura andata male non deve bloccare quelle dopo: chi chiama la vede, la coda va avanti.
  inCoda = lavoro.catch(() => undefined)
  return lavoro
}

/** Quello che arriva dalla pagina: solo stringhe, al massimo `LUNGHEZZA_MASSIMA_EVENTO` caratteri. Altro viene ignorato. */
export function scriviEventoPagina(cartella: string, testo: unknown, ora: number): Promise<boolean> {
  if (typeof testo !== 'string' || testo.trim() === '') return Promise.resolve(false)
  return scriviRegistro(cartella, `[finestra] ${testo.slice(0, LUNGHEZZA_MASSIMA_EVENTO)}`, ora).then(() => true)
}
