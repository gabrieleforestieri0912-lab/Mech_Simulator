import { create } from 'zustand'

/* ============================================================================
 * Avvio
 * A che punto è la preparazione della scena dietro la copertina: modelli e
 * texture, compilazione della grafica, primi fotogrammi. La copertina si toglie
 * solo quando l'hangar gira liscio (vedi `SceneWarmup`).
 * ========================================================================== */

export type BootStage = 'assets' | 'compile' | 'settle' | 'ready'

interface BootState {
  stage: BootStage
  /** Avanzamento complessivo, 0-1. */
  progress: number
  setStage: (stage: BootStage, progress: number) => void
}

export const useBootStore = create<BootState>()((set) => ({
  stage: 'assets',
  progress: 0,
  setStage: (stage, progress) => set((state) => (state.stage === stage && Math.abs(state.progress - progress) < 0.01 ? state : { stage, progress }))
}))

export const BOOT_STAGE_LABEL: Record<BootStage, string> = {
  assets: 'Carico modelli e texture',
  compile: 'Preparo la grafica',
  settle: "Accendo l'hangar",
  ready: 'Pronto'
}
