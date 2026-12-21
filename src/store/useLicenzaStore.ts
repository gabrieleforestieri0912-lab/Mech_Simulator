import { create } from 'zustand'
import { bloccato, type StatoLicenza } from '@/lib/licenza'
import type { MotivoRifiuto } from '@/vite-env'

/* ============================================================================
 * Licenza vista dalla finestra. Lo stato lo decide il processo principale (prova, chiave, scadenza):
 * qui si legge una volta all'avvio e si aggiorna quando una chiave viene accettata.
 * Nel browser di sviluppo `window.aegis` non esiste: lo stato resta nullo e non blocca mai nulla.
 * ========================================================================== */

const NON_RIESCO = 'Non riesco a controllare la chiave.'

const MESSAGGIO: Record<MotivoRifiuto, string> = {
  formato: 'La chiave non è scritta nel modo giusto: controlla di averla incollata per intero.',
  firma: 'Questa chiave non è valida per il simulatore.',
  versione: 'Questa chiave è di una versione diversa del simulatore.',
  scrittura: 'Non riesco a salvare la licenza: controlla che la cartella dei dati si possa scrivere.'
}

interface LicenzaStore {
  /** Nullo finché non è stato letto, e sempre nullo fuori dall'app. */
  stato: StatoLicenza | null
  /** Vero quando `carica()` ha finito, bene o male: distingue «ancora in lettura» da «lettura non riuscita». */
  caricata: boolean
  carica: () => Promise<void>
  /** `null` se la chiave è stata accettata, altrimenti il messaggio per il campo. */
  attiva: (testo: string) => Promise<string | null>
}

/** I messaggi della licenza verso il processo principale; assenti nell'anteprima del browser. */
const ponte = () => (typeof window === 'undefined' ? undefined : window.aegis?.licenza)

export const useLicenzaStore = create<LicenzaStore>()((set) => ({
  stato: null,
  caricata: false,

  carica: async () => {
    const licenza = ponte()
    if (!licenza) return
    try {
      set({ stato: await licenza.stato(), caricata: true })
    } catch {
      // Senza risposta resta quello che c'era: meglio non bloccare chi ha pagato per un messaggio perso.
      set({ caricata: true })
    }
  },

  attiva: async (testo) => {
    const licenza = ponte()
    if (!licenza) return NON_RIESCO
    try {
      const esito = await licenza.attiva(testo)
      if (esito.ok) {
        set({ stato: esito.stato })
        return null
      }
      return MESSAGGIO[esito.motivo] ?? NON_RIESCO
    } catch {
      return NON_RIESCO
    }
  }
}))

/** Vero quando il simulatore non deve partire finché la licenza non è a posto. Letta fuori da React: scorciatoie e partenza in missione. */
export function licenzaBloccata(): boolean {
  const { stato } = useLicenzaStore.getState()
  return stato !== null && bloccato(stato)
}
