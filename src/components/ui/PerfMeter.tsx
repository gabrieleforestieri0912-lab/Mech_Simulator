import { useEffect, useRef, useState } from 'react'
import { QUALITY_LABEL, nextQualityPreference, useQualityStore } from '@/store/useQualityStore'
import { KeyHint } from './primitives'

/**
 * Telemetria del renderer: FPS reali misurati con requestAnimationFrame più il
 * selettore di qualità grafica. Il pulsante cicla AUTO → ALTA → BASSA e la
 * scelta viene ricordata fra le sessioni.
 */
export function PerfMeter() {
  const preference = useQualityStore((state) => state.preference)
  const tier = useQualityStore((state) => state.tier)
  const renderer = useQualityStore((state) => state.renderer)
  const setPreference = useQualityStore((state) => state.setPreference)
  const [fps, setFps] = useState<number | null>(null)
  const frames = useRef(0)
  const windowStart = useRef(0)

  useEffect(() => {
    let handle = 0
    windowStart.current = performance.now()
    frames.current = 0

    const tick = () => {
      frames.current += 1
      const now = performance.now()
      const elapsed = now - windowStart.current
      if (elapsed >= 1000) {
        setFps(Math.round((frames.current * 1000) / elapsed))
        frames.current = 0
        windowStart.current = now
      }
      handle = requestAnimationFrame(tick)
    }

    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [])

  const tone = fps === null ? 'text-slate-500/70' : fps >= 45 ? 'text-holo' : fps >= 24 ? 'text-amber-300' : 'text-danger'

  return (
    <span className="pointer-events-auto flex items-center gap-2">
      <span className="flex items-center gap-1 font-tech text-[8px] uppercase tracking-[0.12em] text-slate-500/65">
        <span className={`tabular-nums ${tone}`}>{fps === null ? '—' : fps}</span>
        FPS
      </span>
      <button
        type="button"
        className="flex items-center gap-1 border border-holo/20 bg-black/40 px-2 py-0.5 font-tech text-[8px] uppercase tracking-[0.12em] text-slate-300 transition-colors hover:border-holo/50 hover:text-holo"
        onClick={() => setPreference(nextQualityPreference(preference))}
        title={`Qualità ${QUALITY_LABEL[preference].toLowerCase()} — livello attivo: ${tier === 'high' ? 'alta' : 'bassa'}\nRenderer: ${renderer}\nClicca (o premi Q) per cambiare`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${tier === 'high' ? 'bg-holo' : 'bg-amber-400'}`} />
        QUALITÀ {QUALITY_LABEL[preference]}
        <KeyHint>Q</KeyHint>
      </button>
    </span>
  )
}
