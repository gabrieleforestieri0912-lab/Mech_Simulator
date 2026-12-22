import { create } from 'zustand'
import '@/lib/guardiaSalvataggi'
import { sound } from '@/audio/engine'
import { useSettingsStore } from './useSettingsStore'

/* ============================================================================
 * Audio: acceso o spento, con il volume generale. La scelta viene ricordata.
 * I volumi di effetti, ambiente e allarmi stanno nelle opzioni (useSettingsStore) e
 * vengono passati al motore: il suono che esce è gruppo × generale.
 * ========================================================================== */

/** Chiave nuova: con il cambio di nome tutti ripartono con l'audio acceso, una volta. */
const PREF_KEY = 'mechsim.audio.v2'

interface AudioPreference {
  enabled: boolean
  volume: number
}

function readPreference(): AudioPreference {
  try {
    const raw = window.localStorage.getItem(PREF_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioPreference>
      return {
        enabled: parsed.enabled !== false,
        volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : 0.8
      }
    }
  } catch {
    /* storage non disponibile o valore illeggibile */
  }
  return { enabled: true, volume: 0.8 }
}

function save(preference: AudioPreference): void {
  try {
    // La versione resta scritta: un domani dice da che forma convertire.
    window.localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, ...preference }))
  } catch {
    /* storage non disponibile */
  }
}

interface AudioStore extends AudioPreference {
  toggle: () => void
  setVolume: (volume: number) => void
}

const initial = readPreference()
sound.setEnabled(initial.enabled)
sound.setVolume(initial.volume)
sound.setGroupVolumes(useSettingsStore.getState().volumes)
// Le opzioni si scrivono da sole: qui si segue solo il cambio dei volumi di gruppo.
useSettingsStore.subscribe((state, previous) => {
  if (state.volumes !== previous.volumes) sound.setGroupVolumes(state.volumes)
})

export const useAudioStore = create<AudioStore>((set, get) => ({
  ...initial,
  toggle: () => {
    const enabled = !get().enabled
    set({ enabled })
    sound.unlock()
    sound.setEnabled(enabled)
    save({ enabled, volume: get().volume })
  },
  setVolume: (volume) => {
    set({ volume })
    sound.setVolume(volume)
    save({ enabled: get().enabled, volume })
  }
}))
