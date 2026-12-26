import { bayLabel, getBayLayout } from '@/data/bays'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { bayRole } from './labels'
import { Dot } from './primitives'

/** Le sei postazioni: cinque standard e la baia Titan. */
export function BaySelector() {
  const bays = useHangarStore((state) => state.bays)
  const activeBay = useHangarStore((state) => state.activeBay)
  const setActiveBay = useHangarStore((state) => state.setActiveBay)
  const wear = useCompanyStore((state) => state.wear)

  return (
    <nav aria-label="Baie" className="flex min-w-0 items-center gap-1">
      {bays.map((bay) => {
        const active = bay.id === activeBay
        const layout = getBayLayout(bay.id)
        const empty = wear[bay.id]?.status === 'empty'
        return (
          <button
            key={bay.id}
            type="button"
            onClick={() => setActiveBay(bay.id)}
            data-active={active}
            aria-current={active ? 'true' : undefined}
            className="bay-tab min-w-0"
            title={`${layout.name}: ${empty ? 'vuota' : `${bay.loadout.callsign}, ${bayRole(bay.id).toLowerCase()}${bay.testMode ? ' (in collaudo)' : ''}`} (tasto ${bay.id})`}
          >
            <span className="bay-num">{bayLabel(bay.id)}</span>
            <span className="hidden min-w-0 max-w-[80px] truncate text-body font-medium xl:block">{empty ? 'Vuota' : bay.loadout.callsign}</span>
            {bay.testMode ? <Dot status="crit" /> : null}
          </button>
        )
      })}
    </nav>
  )
}
