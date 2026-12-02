import { getPalette } from '@/lib/palette'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'
import { Dot } from './primitives'

/** Cinque postazioni selezionabili; il tasto attivo è evidenziato e mostra il callsign. */
export function BaySelector() {
  const bays = useHangarStore((state) => state.bays)
  const activeBay = useHangarStore((state) => state.activeBay)
  const setActiveBay = useHangarStore((state) => state.setActiveBay)

  return (
    <nav aria-label="Selezione baia" className="flex items-center gap-1.5">
      {bays.map((bay) => {
        const palette = getPalette(bay.loadout.paint)
        const active = bay.id === activeBay
        return (
          <button
            key={bay.id}
            type="button"
            onClick={() => setActiveBay(bay.id as BayId)}
            data-active={active}
            className="bay-tab"
            title={`${bay.loadout.callsign} — ${bay.loadout.role}`}
            style={active ? { borderColor: `${palette.glow}aa`, boxShadow: `0 0 20px ${palette.glow}22, inset 0 0 18px ${palette.glow}12` } : undefined}
          >
            <span className="bay-num" style={{ color: palette.glow }}>
              {String(bay.id).padStart(2, '0')}
            </span>
            <span className="flex min-w-0 flex-col items-start">
              <span className="bay-callsign truncate">{bay.loadout.callsign}</span>
              <span className="font-tech text-[7.5px] leading-none tracking-[0.14em] text-slate-500/70">
                {bay.testMode ? 'LIVE TEST' : active ? 'ONLINE' : 'STANDBY'}
              </span>
            </span>
            {bay.testMode ? <span className="live-dot ml-auto" /> : null}
          </button>
        )
      })}
    </nav>
  )
}

/** Badge compatto con lo stato della baia in primo piano. */
export function ActiveBayBadge() {
  const bay = useHangarStore((state) => state.bays[state.activeBay - 1])
  const palette = getPalette(bay.loadout.paint)

  return (
    <div className="flex items-center gap-2 border border-slate-500/20 bg-black/30 px-2.5 py-1.5">
      <Dot tone={bay.testMode ? 'danger' : 'holo'} pulse={bay.testMode} />
      <div className="leading-none">
        <p className="font-display text-[12px] font-semibold tracking-[0.12em] text-slate-100">{bay.loadout.callsign}</p>
        <p className="mt-0.5 font-tech text-[8px] uppercase tracking-[0.14em]" style={{ color: palette.glow }}>
          {bay.testMode ? 'TEST FISICO ATTIVO' : 'ASSETTO STATICO'}
        </p>
      </div>
    </div>
  )
}
