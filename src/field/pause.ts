import { travel } from '@/lib/passage'
import { inSquad } from '@/net/role'
import { loading } from '@/store/useBootStore'
import { useHangarStore } from '@/store/useHangarStore'
import { licenzaBloccata } from '@/store/useLicenzaStore'
import { usePauseStore, type PauseView } from '@/store/usePauseStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { field, useFieldStore } from './fieldState'
import { stranded } from './outcomes'

/* ============================================================================
 * Pausa di missione
 * Il menu si apre con Esc, quando si perde il puntatore o il fuoco della
 * finestra e al posto dell'abbandono con un tasto solo. Da soli il mondo si
 * ferma finché è aperto; in squadra non può, e la missione continua.
 * ========================================================================== */

/** Il mech della baia scelta è sul campo. */
export function inMission(): boolean {
  const { bays, activeBay } = useHangarStore.getState()
  return bays[activeBay - 1]?.testMode ?? false
}

/** Si può aprire il menu adesso? Non dietro la licenza o la copertina, né a missione finita. */
export function canPause(): boolean {
  if (!useHangarStore.getState().booted || !inMission() || licenzaBloccata() || loading()) return false
  // Chi in squadra è fuori combattimento aspetta gli altri: la missione per lui non è finita.
  return useFieldStore.getState().phase !== 'over' || (inSquad() && field.outcome === null && !field.abandoned)
}

export function openPause(view: PauseView = 'menu'): boolean {
  if (!canPause()) return false
  usePauseStore.getState().show(view)
  // Il mouse serve al menu.
  if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
  return true
}

/** La missione è ferma: menu di pausa, guida o opzioni, da soli. In squadra il mondo va avanti. */
export function missionHeld(): boolean {
  if (!inMission() || inSquad()) return false
  return usePauseStore.getState().view !== null || useHangarStore.getState().helpOpen || useSettingsStore.getState().open
}

/** Lascia la missione, dopo la conferma. */
export function abandonMission(): void {
  usePauseStore.getState().close()
  if (inMission()) travel(useHangarStore.getState().activeBay)
}

/** Ritirata di chi è a piedi con il mech perduto: la esegue la regia al passo successivo. */
export function retreat(): void {
  usePauseStore.getState().close()
  if (useFieldStore.getState().phase === 'combat' && stranded()) field.retreat = true
}
