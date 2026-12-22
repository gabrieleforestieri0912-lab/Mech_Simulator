import { useEffect, useRef, useState } from 'react'
import { nextQualityPreference, rendered, useQualityStore, type QualityPreference } from '@/store/useQualityStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { KeyHint } from './primitives'

const QUALITY_NAME: Record<QualityPreference, string> = { auto: 'auto', high: 'alta', low: 'bassa' }

/**
 * Fotogrammi al secondo disegnati davvero dalla scena, e selettore
 * della qualità grafica: il pulsante cicla auto → alta → bassa e la scelta
 * viene ricordata fra le sessioni.
 */
export function PerfMeter() {
  const preference = useQualityStore((state) => state.preference)
  const tier = useQualityStore((state) => state.tier)
  const scale = useQualityStore((state) => state.scale)
  const renderer = useQualityStore((state) => state.renderer)
  const setPreference = useQualityStore((state) => state.setPreference)
  const setOptionsOpen = useSettingsStore((state) => state.setOpen)
  const showFps = useSettingsStore((state) => state.showFps)
  const [fps, setFps] = useState<number | null>(null)
  const windowStart = useRef(0)

  useEffect(() => {
    if (!showFps) return
    let handle = 0
    windowStart.current = performance.now()
    let counted = rendered.frames

    const tick = () => {
      const now = performance.now()
      const elapsed = now - windowStart.current
      if (elapsed >= 1000) {
        setFps(Math.round(((rendered.frames - counted) * 1000) / elapsed))
        counted = rendered.frames
        windowStart.current = now
      }
      handle = requestAnimationFrame(tick)
    }

    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [showFps])

  // La cifra resta neutra a regime e prende colore solo quando il frame rate cala.
  const tone = fps === null || fps >= 50 ? 'text-fg' : fps >= 30 ? 'text-warn' : 'text-crit'

  return (
    <span className="pointer-events-auto flex items-center gap-3">
      {showFps ? (
        <span className="num flex items-baseline gap-1 text-label text-fg-3" title="Fotogrammi al secondo">
          <span className={`inline-block min-w-[2ch] text-right ${tone}`}>{fps === null ? '–' : fps}</span>
          fps
        </span>
      ) : null}
      <button
        type="button"
        className="btn btn-quiet h-7 px-2 text-label font-normal"
        onClick={() => setPreference(nextQualityPreference(preference))}
        title={`Qualità ${QUALITY_NAME[preference]}, livello in uso: ${tier === 'high' ? 'alta' : 'bassa'}\nRisoluzione della scena: ${Math.round(scale * 100)}%\nScheda video: ${renderer}\nClic o tasto Q per cambiare`}
      >
        Qualità {QUALITY_NAME[preference]}
        <KeyHint>Q</KeyHint>
      </button>
      <button
        type="button"
        className="btn btn-quiet h-7 px-2 text-label font-normal"
        onClick={() => setOptionsOpen(true)}
        title="Partite salvate, volume, sensibilità, tasti e gamepad (tasto P)"
      >
        Opzioni
        <KeyHint>P</KeyHint>
      </button>
    </span>
  )
}
