import { useCallback, useEffect, useRef, useState } from 'react'
import { useHangarStore } from '@/store/useHangarStore'

const BOOT_LINES: Array<{ threshold: number; text: string }> = [
  { threshold: 8, text: 'BUS DATI // handshake con il kernel hangar' },
  { threshold: 24, text: 'ARSENALE // 25 moduli certificati caricati' },
  { threshold: 44, text: 'RAPIER // inizializzazione world e collider' },
  { threshold: 62, text: 'BALISTICA // bus proiettili e bersagli online' },
  { threshold: 80, text: 'TELEMETRIA // 5 baie sincronizzate' },
  { threshold: 96, text: 'AEGIS FOUNDRY // controllo concesso' }
]

/** Sequenza di avvio dell'hangar: progresso reale, righe diagnostiche e skip. */
export function BootScreen() {
  const setBooted = useHangarStore((state) => state.setBooted)
  const [progress, setProgress] = useState(0)
  const [hidden, setHidden] = useState(false)
  const finished = useRef(false)

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    setProgress(1)
    setBooted(true)
    window.setTimeout(() => setHidden(true), 480)
  }, [setBooted])

  useEffect(() => {
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      if (finished.current) return
      const value = Math.min(1, (now - start) / 2100)
      setProgress(value)
      if (value >= 1) finish()
      else frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [finish])

  if (hidden) return null

  const percent = Math.round(progress * 100)

  return (
    <div
      className="absolute inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#03080a]"
      onClick={finish}
      role="presentation"
    >
      <div className="boot-grid pointer-events-none absolute inset-0 opacity-70" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-holo/[0.06] to-transparent" />
      <div className="absolute left-6 top-6 h-8 w-8 border-l border-t border-holo/40" />
      <div className="absolute right-6 top-6 h-8 w-8 border-r border-t border-holo/40" />
      <div className="absolute bottom-6 left-6 h-8 w-8 border-b border-l border-holo/40" />
      <div className="absolute bottom-6 right-6 h-8 w-8 border-b border-r border-holo/40" />

      <div className="relative flex w-[min(560px,86vw)] flex-col items-center">
        <div className="logo-mark mb-6" style={{ width: 76, height: 76, fontSize: 38 }}>
          A
        </div>
        <h1 className="font-display text-[clamp(24px,4vw,42px)] font-bold uppercase leading-none tracking-[0.28em] text-slate-100">
          Aegis <span className="text-holo">Foundry</span>
        </h1>
        <p className="mt-2 font-tech text-[9px] uppercase tracking-[0.28em] text-slate-500/80">
          Mechbay control // sector 07 // classified
        </p>

        <div className="mt-9 w-full">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-tech text-[9px] uppercase tracking-[0.18em] text-holo/80">Avvio sistema</span>
            <span className="font-tech text-[10px] tracking-[0.12em] text-slate-300">{percent}%</span>
          </div>
          <div className="relative h-2 border border-holo/25 bg-black/70">
            <div
              className="boot-bar relative h-full bg-gradient-to-r from-holo/40 via-holo/80 to-holo transition-[width] duration-150"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div className="mt-5 h-[112px] w-full space-y-1 overflow-hidden">
          {BOOT_LINES.map((line) => {
            const active = percent >= line.threshold
            return (
              <p
                key={line.text}
                className={`font-tech text-[9px] uppercase leading-relaxed tracking-[0.12em] transition-opacity ${
                  active ? 'text-slate-300/85 opacity-100' : 'text-slate-600/40 opacity-40'
                }`}
              >
                <span style={{ color: active ? '#5eead4' : '#334155' }}>{active ? '[ OK ]' : '[ .. ]'}</span>{' '}
                {line.text}
              </p>
            )
          })}
        </div>

        <p className="mt-3 font-tech text-[8px] uppercase tracking-[0.16em] text-slate-600/70">
          Clic per saltare la sequenza
        </p>
      </div>
    </div>
  )
}
