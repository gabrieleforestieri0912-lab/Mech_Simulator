import { create } from 'zustand'
import { sound } from '@/audio/engine'

/* ============================================================================
 * Audio: acceso o spento, con il volume. La scelta viene ricordata.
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
    window.localStorage.setItem(PREF_KEY, JSON.stringify(preference))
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
