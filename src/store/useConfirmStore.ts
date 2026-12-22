import { create } from 'zustand'
import { needsConfirm, type Conferma } from '@/lib/conferma'
import { useHangarStore } from './useHangarStore'

/** La domanda in attesa di risposta, con ciò che fa il «sì». Non si salva. */
export interface Pending extends Conferma {
  onConfirm: () => void
}

export const useConfirmStore = create<{ pending: Pending | null; ask: (pending: Pending) => void; close: () => void }>()((set) => ({
  pending: null,
  ask: (pending) => set({ pending }),
  close: () => set({ pending: null })
}))

// Una missione che parte (anche di squadra, senza che nessuno tocchi nulla qui) chiude la domanda rimasta aperta.
const inMissione = (bays: Array<{ testMode: boolean }>) => bays.some((bay) => bay.testMode)
useHangarStore.subscribe((state, prima) => {
  if (inMissione(state.bays) && !inMissione(prima.bays)) useConfirmStore.getState().close()
})

/** Chiede conferma, oppure fa subito se la spesa è piccola e non ha altre conseguenze. */
export function confirmSpend(cost: number, summary: Conferma, action: () => void): void {
  if (needsConfirm(cost, summary.effects)) useConfirmStore.getState().ask({ ...summary, onConfirm: action })
  else action()
}
