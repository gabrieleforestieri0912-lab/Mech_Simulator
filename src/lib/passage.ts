import { loading, useBootStore } from '@/store/useBootStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import type { BayId } from '@/types/mecha'

/** Il tempo perché la copertina salga prima di cambiare scena, ms: è la dissolvenza di `.cover-in`. */
const COVER_TIME = 180

/**
 * Porta il mech sul campo, o lo riporta in hangar, dietro la schermata di
 * caricamento. Da soli il cambio aspetta che la copertina sia salita; in squadra
 * è immediato, perché la partenza è comune e la battaglia non si ferma.
 */
export function travel(bayId: BayId): void {
  const { booted, bays, toggleTestMode } = useHangarStore.getState()
  if (!booted) {
    toggleTestMode(bayId)
    return
  }
  const squad = useRoomStore.getState().room !== null
  if (loading() && !squad) return
  const { begin, setStage } = useBootStore.getState()
  begin(bays[bayId - 1].testMode ? 'exit' : 'enter')
  const swap = (): void => {
    toggleTestMode(bayId)
    setStage('mount', 0.1)
  }
  if (squad) swap()
  else setTimeout(swap, COVER_TIME)
}
