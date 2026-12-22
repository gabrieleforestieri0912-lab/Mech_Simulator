import { create } from 'zustand'
import '@/lib/guardiaSalvataggi'

/* ============================================================================
 * Qualità grafica.
 *
 * I due livelli cambiano una cosa sola, quella che su una GPU integrata pesa
 * davvero: la risoluzione massima di rendering. Luci e ombre sono le stesse.
 * Si parte da "low" e si sale quando il renderer in uso è una scheda dedicata
 * o un'integrata recente.
 *
 * Il livello si può forzare con il tasto Q; la scelta viene ricordata.
 * ========================================================================== */

export type QualityTier = 'high' | 'low'
export type QualityPreference = 'auto' | QualityTier

const PREF_KEY = 'aegis.mechbay.quality.v1'

/** Classifica la stringa del renderer WebGL riportata dal driver. */
export function classifyGpu(renderer: string): QualityTier {
  const name = (renderer || '').toLowerCase()
  if (!name || name === 'none' || name === 'unknown') return 'low'
  // Renderer software: si va sempre al minimo.
  if (/swiftshader|llvmpipe|lavapipe|basic render|software|mesa offscreen/.test(name)) return 'low'
  // GPU discrete e integrate recenti.
  if (/geforce|rtx|gtx|quadro|radeon (rx|pro|vii)|rx \d{3,4}|apple m\d|arc(tm)? |intel.*arc|adreno|mali-g[7-9]/.test(name)) {
    return 'high'
  }
  // Le integrate Intel/AMD storiche soffrono la scena piena.
  if (/intel/.test(name)) return 'low'
  if (/nvidia|radeon|apple/.test(name)) return 'high'
  return 'high'
}

/** Legge il renderer usato davvero dal contesto WebGL dell'app. */
export function readGlRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const value = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    return String(value ?? 'unknown')
  } catch {
    return 'unknown'
  }
}

function readPreference(): QualityPreference {
  if (typeof window === 'undefined') return 'auto'
  try {
    const raw = window.localStorage.getItem(PREF_KEY)
    if (raw === 'auto' || raw === 'high' || raw === 'low') return raw
  } catch {
    /* storage non disponibile */
  }
  return 'auto'
}

const initialPreference = readPreference()
// Finché il Canvas non esiste si parte dal livello prudente: l'affinamento
// avviene in onCreated sul renderer reale, senza creare contesti usa e getta.
const initialRenderer = 'unknown'
const initialDetected: QualityTier = 'low'

/** Fotogrammi disegnati dalla scena, per il contatore: con un limite sono meno dei giri dello schermo. */
export const rendered = { frames: 0 }

interface QualityStore {
  /** Quota della risoluzione piena in uso, 0-1: la regola `AdaptiveResolution`. */
  scale: number
  preference: QualityPreference
  detected: QualityTier
  tier: QualityTier
  renderer: string
  setPreference: (preference: QualityPreference) => void
  setDetected: (renderer: string) => void
}

export const useQualityStore = create<QualityStore>((set, get) => ({
  scale: 1,
  preference: initialPreference,
  detected: initialDetected,
  renderer: initialRenderer,
  tier: initialPreference === 'auto' ? initialDetected : initialPreference,

  setPreference: (preference) => {
    set({
      preference,
      tier: preference === 'auto' ? get().detected : preference
    })
    try {
      window.localStorage.setItem(PREF_KEY, preference)
    } catch {
      /* storage non disponibile */
    }
  },

  /** Affinato con il renderer reale del canvas, che può differire dalla sonda. */
  setDetected: (renderer) => {
    const detected = classifyGpu(renderer)
    const preference = get().preference
    set({
      renderer,
      detected,
      tier: preference === 'auto' ? detected : preference
    })
  }
}))

export function useQualityTier(): QualityTier {
  return useQualityStore((state) => state.tier)
}

/** Ciclo auto → alta → bassa usato dal pulsante in barra. */
export function nextQualityPreference(current: QualityPreference): QualityPreference {
  if (current === 'auto') return 'high'
  if (current === 'high') return 'low'
  return 'auto'
}
