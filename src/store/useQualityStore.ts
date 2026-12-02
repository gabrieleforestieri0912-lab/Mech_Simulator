import { create } from 'zustand'

/* ============================================================================
 * Qualità grafica adattiva.
 *
 * L'hangar è pensato per girare su qualunque macchina: le GPU integrate non
 * reggono SSAO + shadow map 2K + DPR 1.8, quindi il renderer parte in modalità
 * "low" (nessun SSAO, shadow map più piccole, DPR ridotto) e sale in "high"
 * solo quando la scheda video è in grado di sostenere il costo.
 *
 * L'operatore può sempre forzare il livello dal pulsante QUALITÀ nella barra
 * superiore; la scelta viene ricordata in locale.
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

interface QualityStore {
  preference: QualityPreference
  detected: QualityTier
  tier: QualityTier
  renderer: string
  setPreference: (preference: QualityPreference) => void
  setDetected: (renderer: string) => void
}

export const useQualityStore = create<QualityStore>((set, get) => ({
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

export const QUALITY_LABEL: Record<QualityPreference, string> = {
  auto: 'AUTO',
  high: 'ALTA',
  low: 'BASSA'
}

/** Ciclo auto → alta → bassa usato dal pulsante in barra. */
export function nextQualityPreference(current: QualityPreference): QualityPreference {
  if (current === 'auto') return 'high'
  if (current === 'high') return 'low'
  return 'auto'
}
