import { create } from 'zustand'
import { progettoValido, registraProgetto, togliProgetto, type Progetto } from '@/data/progetti'
import { scriviModello, togliModello } from '@/lib/archivioModelli'

/* ============================================================================
 * Progetti 3D importati. L'elenco sta in localStorage e si registra qui, al
 * caricamento del modulo: gli store dell'hangar e dell'azienda lo importano,
 * così i pezzi esistono già quando rileggono i mech salvati.
 * ========================================================================== */

const CHIAVE = 'mechsim.progetti.v1'

function leggi(): Progetto[] {
  try {
    const salvati: unknown = JSON.parse(globalThis.localStorage?.getItem(CHIAVE) ?? '[]')
    return Array.isArray(salvati) ? salvati.filter(progettoValido).filter(registraProgetto) : []
  } catch {
    return []
  }
}

interface ProgettiStore {
  progetti: Progetto[]
  /** Archivia il file e mette il progetto nel catalogo. Rifiuta se non c'è spazio: allora non resta nulla a metà. */
  aggiungi: (progetto: Progetto, dati: ArrayBuffer) => Promise<void>
  togli: (id: string) => Promise<void>
}

export const useProgettiStore = create<ProgettiStore>()((set, get) => ({
  progetti: leggi(),

  aggiungi: async (progetto, dati) => {
    await scriviModello(progetto.id, dati)
    const progetti = [...get().progetti, progetto]
    try {
      if (!registraProgetto(progetto)) throw new Error('Il modello di serie scelto non esiste')
      localStorage.setItem(CHIAVE, JSON.stringify(progetti))
    } catch (errore) {
      togliProgetto(progetto.id)
      await togliModello(progetto.id).catch(() => undefined)
      throw errore
    }
    set({ progetti })
  },

  togli: async (id) => {
    const progetti = get().progetti.filter((progetto) => progetto.id !== id)
    localStorage.setItem(CHIAVE, JSON.stringify(progetti))
    togliProgetto(id)
    set({ progetti })
    await togliModello(id)
  }
}))
