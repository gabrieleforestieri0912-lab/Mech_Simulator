import { create } from 'zustand'

/** Cosa mostra il menu di pausa: chiuso, i comandi principali, l'elenco dei tasti o una conferma. */
export type PauseView = 'menu' | 'keys' | 'abandon' | 'retreat'

interface PauseState {
  view: PauseView | null
  /** Quando si è aperto, `performance.now()`: l'Esc che libera il puntatore non deve richiuderlo. */
  openedAt: number
  show: (view: PauseView) => void
  close: () => void
}

export const usePauseStore = create<PauseState>()((set, get) => ({
  view: null,
  openedAt: -Infinity,
  show: (view) => set({ view, openedAt: get().view === null ? performance.now() : get().openedAt }),
  close: () => set({ view: null })
}))
