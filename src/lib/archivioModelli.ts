/* I file 3D importati, così come sono arrivati: stanno in IndexedDB perché in localStorage non ci starebbero. */
// shortcut: i file restano su questo computer e non seguono una partita esportata; servirà un pacchetto unico quando si vorranno spostare.

const ARCHIVIO = 'mech-simulator-modelli'
const TABELLA = 'file'

function apri(): Promise<IDBDatabase> {
  return new Promise((risolvi, rifiuta) => {
    const richiesta = indexedDB.open(ARCHIVIO, 1)
    richiesta.onupgradeneeded = () => richiesta.result.createObjectStore(TABELLA)
    richiesta.onsuccess = () => risolvi(richiesta.result)
    richiesta.onerror = () => rifiuta(richiesta.error)
  })
}

async function esegui<T>(modo: IDBTransactionMode, fai: (tabella: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const archivio = await apri()
  try {
    return await new Promise<T>((risolvi, rifiuta) => {
      const transazione = archivio.transaction(TABELLA, modo)
      const richiesta = fai(transazione.objectStore(TABELLA))
      // Si risponde a transazione chiusa: prima, una scrittura può ancora fallire per spazio.
      transazione.oncomplete = () => risolvi(richiesta.result)
      transazione.onabort = transazione.onerror = () => rifiuta(transazione.error ?? richiesta.error)
    })
  } finally {
    archivio.close()
  }
}

export const leggiModello = (id: string): Promise<ArrayBuffer | undefined> => esegui('readonly', (tabella) => tabella.get(id))
export const scriviModello = (id: string, dati: ArrayBuffer): Promise<unknown> => esegui('readwrite', (tabella) => tabella.put(dati, id))
export const togliModello = (id: string): Promise<unknown> => esegui('readwrite', (tabella) => tabella.delete(id))
