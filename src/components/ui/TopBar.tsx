import { useEffect, useState } from 'react'
import { formatTime } from '@/lib/format'
import { useHangarStore } from '@/store/useHangarStore'
import { ActiveBayBadge, BaySelector } from './BaySelector'
import { KeyHint, TierBadge } from './primitives'

/** Barra superiore: identità hangar, selettore baie, vista e orologio di sistema. */
export function TopBar() {
  const cameraMode = useHangarStore((state) => state.cameraMode)
  const setCameraMode = useHangarStore((state) => state.setCameraMode)
  const toggleHelp = useHangarStore((state) => state.toggleHelp)
  const activeBay = useHangarStore((state) => state.activeBay)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const [clock, setClock] = useState(() => formatTime())

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatTime()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <header className="topbar">
      <div className="flex min-w-0 items-center gap-3">
        <div className="logo-mark">A</div>
        <div className="min-w-0">
          <h1 className="font-display text-[19px] font-bold leading-none tracking-[0.22em] text-slate-100">
            AEGIS <span className="text-holo">FOUNDRY</span>
          </h1>
          <p className="mt-1 font-tech text-[8.5px] uppercase tracking-[0.2em] text-slate-500/80">
            MECHBAY CONTROL // SECTOR 07 // CLASSIFIED
          </p>
        </div>
        <div className="ml-1 hidden items-center gap-1.5 xl:flex">
          <TierBadge tier="IV" />
          <span className="font-tech text-[8px] uppercase tracking-[0.13em] text-slate-500/70">CLEARANCE GRANTED</span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-2">
        <BaySelector />
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden 2xl:block">
          <ActiveBayBadge />
        </div>
        <div className="flex flex-col items-end border border-slate-500/15 bg-black/25 px-2 py-1">
          <span className="font-tech text-[8px] uppercase tracking-[0.16em] text-slate-500/70">STATO BAIA {activeBay}</span>
          <span className={`font-display text-[12px] font-semibold uppercase leading-none tracking-[0.1em] ${testMode ? 'text-danger' : 'text-holo'}`}>
            {testMode ? 'COLLAUDO FISICO' : 'COSTRUZIONE'}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setCameraMode(cameraMode === 'bay' ? 'overview' : 'bay')}
          title="Alterna vista baia / panoramica (O)"
        >
          {cameraMode === 'bay' ? 'VISTA PANORAMICA' : 'VISTA BAIA'}
          <KeyHint>O</KeyHint>
        </button>
        <div className="flex flex-col items-end px-1">
          <span className="font-tech text-[14px] leading-none tracking-[0.1em] text-slate-200">{clock}</span>
          <span className="mt-0.5 font-tech text-[7.5px] uppercase tracking-[0.16em] text-slate-500/70">LOCAL TIME</span>
        </div>
        <button type="button" className="btn btn-ghost px-2.5" onClick={toggleHelp} title="Guida comandi (H)">
          ?
          <KeyHint>H</KeyHint>
        </button>
      </div>
    </header>
  )
}
