import { create } from 'zustand'

/* ============================================================================
 * Caricamento
 * A che punto è la preparazione della scena dietro la copertina: all'avvio, e
 * ogni volta che si va sul campo o si torna in hangar. La copertina si toglie
 * solo quando la scena gira liscia (vedi `SceneWarmup`).
 * ========================================================================== */

/** `cover`: la copertina sta salendo sul luogo di prima, la scena nuova non c'è ancora. */
export type BootStage = 'cover' | 'assets' | 'mount' | 'compile' | 'settle' | 'ready'
export type BootReason = 'boot' | 'enter' | 'exit'

/** Passi con cui la scena si monta all'avvio, uno per fotogramma (vedi `SceneContent`). */
export const MOUNT_STEPS = 14

interface BootState {
  reason: BootReason
  stage: BootStage
  /** Avanzamento complessivo, 0-1. */
  progress: number
  /** Quando è cominciato, `performance.now()`. */
  since: number
  /** Quanti passi della scena sono montati. */
  mounted: number
  begin: (reason: BootReason) => void
  mountNext: () => void
  setStage: (stage: BootStage, progress: number) => void
}

export const useBootStore = create<BootState>()((set) => ({
  reason: 'boot',
  stage: 'assets',
  progress: 0,
  since: performance.now(),
  mounted: 0,
  begin: (reason) => set({ reason, stage: 'cover', progress: 0, since: performance.now() }),
  mountNext: () => set((state) => ({ mounted: state.mounted + 1 })),
  // La barra non torna mai indietro, anche quando un controllo ricomincia da capo.
  setStage: (stage, progress) =>
    set((state) => (state.stage === stage && progress - state.progress < 0.01 ? state : { stage, progress: Math.max(state.progress, progress) }))
}))

/** Una copertina è a schermo: comandi e orologio della missione aspettano. */
export function loading(): boolean {
  return useBootStore.getState().stage !== 'ready'
}

/**
 * Dietro la copertina, finché la scena si monta e gli shader si compilano, non si
 * disegna: il fotogramma si fermerebbe ad aspettarli uno per uno.
 */
export function drawingHeld(stage: BootStage): boolean {
  return stage === 'mount' || stage === 'compile'
}

const LABEL: Record<BootReason, Record<BootStage, string>> = {
  boot: { cover: '', assets: 'Carico modelli e texture', mount: "Monto l'hangar", compile: 'Preparo la grafica', settle: "Accendo l'hangar", ready: 'Pronto' },
  enter: { cover: 'Lascio la baia', assets: '', mount: 'Preparo il campo', compile: 'Preparo la grafica', settle: 'Porto il mech in volo', ready: 'Pronto' },
  exit: { cover: 'Lascio il campo', assets: '', mount: "Rimonto l'hangar", compile: 'Preparo la grafica', settle: "Accendo l'hangar", ready: 'Pronto' }
}

export function loadingLabel(reason: BootReason, stage: BootStage): string {
  return LABEL[reason][stage]
}
