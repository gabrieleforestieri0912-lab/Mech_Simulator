import { create } from 'zustand'
import '@/lib/guardiaSalvataggi'
import { PASSI_GUIDA, type SchedaMech } from '@/lib/guida'

/* ============================================================================
 * Percorso guidato: quali passi sono fatti, se è stato saltato o finito.
 * Si ricorda sul computer con una chiave propria: un archivio rovinato o di
 * un'altra forma vale come primo avvio, senza errori. Non fa parte della
 * partita, come le opzioni: resta lo stesso cambiando salvataggio.
 * ========================================================================== */

export const CHIAVE_GUIDA = 'mechsim.guida.v1'

export interface ArchivioGuida {
  fatti: string[]
  saltata: boolean
  completata: boolean
}

const IDENTIFICATIVI = PASSI_GUIDA.map((passo) => passo.id)

export const GUIDA_INIZIALE: ArchivioGuida = { fatti: [], saltata: false, completata: false }

/** Rilegge l'archivio con valori sicuri: ogni campo storto torna al suo valore di partenza. */
export function leggiArchivio(testo: string | null): ArchivioGuida {
  if (!testo) return { ...GUIDA_INIZIALE, fatti: [] }
  let letto: unknown
  try {
    letto = JSON.parse(testo)
  } catch {
    return { ...GUIDA_INIZIALE, fatti: [] }
  }
  if (typeof letto !== 'object' || letto === null || Array.isArray(letto)) return { ...GUIDA_INIZIALE, fatti: [] }
  const archivio = letto as Record<string, unknown>
  const fatti = Array.isArray(archivio.fatti) ? IDENTIFICATIVI.filter((id) => (archivio.fatti as unknown[]).includes(id)) : []
  return { fatti, saltata: archivio.saltata === true, completata: archivio.completata === true || fatti.length === IDENTIFICATIVI.length }
}

function leggi(): ArchivioGuida {
  try {
    return leggiArchivio(globalThis.localStorage?.getItem(CHIAVE_GUIDA) ?? null)
  } catch {
    return { ...GUIDA_INIZIALE, fatti: [] }
  }
}

function scrivi({ fatti, saltata, completata }: ArchivioGuida): void {
  try {
    globalThis.localStorage?.setItem(CHIAVE_GUIDA, JSON.stringify({ version: 1, fatti, saltata, completata }))
  } catch {
    /* memoria piena o non disponibile: il percorso vale per questa sessione */
  }
}

interface GuidaStore extends ArchivioGuida {
  /** Scheda aperta nella schermata del mech, per i passi che la guardano. Non si ricorda. */
  scheda: SchedaMech | null
  /** Il percorso non compare più, nemmeno dopo un riavvio. */
  salta: () => void
  /** Si ricomincia dal primo passo. */
  riavvia: () => void
  /** Il passo è fatto; uno sconosciuto o già fatto non cambia nulla. */
  segna: (id: string) => void
  setScheda: (scheda: SchedaMech | null) => void
}

export const useGuidaStore = create<GuidaStore>()((set, get) => ({
  ...leggi(),
  scheda: null,

  salta: () => {
    set({ saltata: true })
    scrivi(get())
  },

  riavvia: () => {
    set({ ...GUIDA_INIZIALE, fatti: [] })
    scrivi(get())
  },

  segna: (id) => {
    const { fatti } = get()
    if (!IDENTIFICATIVI.includes(id) || fatti.includes(id)) return
    const prossimi = IDENTIFICATIVI.filter((voce) => voce === id || fatti.includes(voce))
    set({ fatti: prossimi, completata: prossimi.length === IDENTIFICATIVI.length })
    scrivi(get())
  },

  setScheda: (scheda) => set({ scheda })
}))
