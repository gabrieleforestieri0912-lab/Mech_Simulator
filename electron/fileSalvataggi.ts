import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { rinominaConRiprova } from './licenza'

/*
 * File delle partite: uno per partita nella cartella `partite`.
 * Nessun import da electron: la cartella arriva da fuori, così la prova lo usa con una cartella temporanea.
 */

export interface PartitaLetta {
  id: string
  text: string
  /** Il file c'è ma non si è potuto leggere: chi ripristina o riscrive deve saperlo. */
  illeggibile?: boolean
}

/** Tutte le partite: un file guasto o tenuto da un altro programma si annota e si segna illeggibile, senza fermare le altre. */
export async function elencaPartite(cartella: string, registra: (evento: string) => void): Promise<PartitaLetta[]> {
  const nomi = await readdir(cartella).catch((errore: NodeJS.ErrnoException) => {
    if (errore.code === 'ENOENT') return [] as string[]
    throw errore
  })
  const json = nomi.filter((nome) => nome.endsWith('.json'))
  const letti = await Promise.allSettled(json.map(async (nome) => ({ id: nome.slice(0, -5), text: await readFile(join(cartella, nome), 'utf8') })))
  return letti.flatMap((esito, indice): PartitaLetta[] => {
    if (esito.status === 'fulfilled') return [esito.value]
    registra(`Partita illeggibile, saltata: ${json[indice]}: ${String(esito.reason)}`)
    return [{ id: json[indice].slice(0, -5), text: '', illeggibile: true }]
  })
}

let provvisori = 0

/** Prima accanto, poi al suo posto: un'interruzione a metà non rovina il file che c'era. */
export async function scriviPartita(cartella: string, id: string, testo: string, rinomina: typeof rename = rename): Promise<void> {
  await mkdir(cartella, { recursive: true })
  const percorso = join(cartella, `${id}.json`)
  // Un nome per scrittura: due salvataggi vicini non si scambiano il file provvisorio.
  const provvisorio = `${percorso}.${process.pid}.${Date.now()}.${(provvisori += 1)}.tmp`
  try {
    await writeFile(provvisorio, testo, 'utf8')
    await rinominaConRiprova(provvisorio, percorso, rinomina)
  } catch (errore) {
    await rm(provvisorio, { force: true }).catch(() => undefined)
    throw errore
  }
}
