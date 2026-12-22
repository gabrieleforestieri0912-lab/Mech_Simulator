import { create } from 'zustand'
import { needsConfirm, type Conferma } from '@/lib/conferma'

/** La domanda in attesa di risposta, con ciò che fa il «sì». Non si salva. */
export interface Pending extends Conferma {
  onConfirm: () => void
}

export const useConfirmStore = create<{ pending: Pending | null; ask: (pending: Pending) => void; close: () => void }>()((set) => ({
  pending: null,
  ask: (pending) => set({ pending }),
  close: () => set({ pending: null })
}))

/** Chiede conferma, oppure fa subito se la spesa è piccola e non ha altre conseguenze. */
export function confirmSpend(cost: number, summary: Conferma, action: () => void): void {
  if (needsConfirm(cost, summary.effects)) useConfirmStore.getState().ask({ ...summary, onConfirm: action })
  else action()
}
