import { useMemo } from 'react'
import { getBayLayout } from '@/data/bays'
import { LABOR_RATE } from '@/lib/economy'
import { spendSummary } from '@/lib/conferma'
import { formatCredits } from '@/lib/format'
import { confirmSpend } from '@/store/useConfirmStore'
import { planRepair } from '@/lib/repair'
import { formatSimDate, useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { Thumb } from '../thumbs/Thumb'
import { BillLine } from './CompanyPanel'

/**
 * Baia vuota. Se il mech è stato rottamato o venduto si ricostruisce in casa con
 * i suoi stessi pezzi; se non c'è mai stato, si compra dal catalogo o si importa.
 */
export function EmptyBayCard() {
  const bayId = useHangarStore((state) => state.activeBay)
  const wear = useCompanyStore((state) => state.wear[bayId])
  const stock = useCompanyStore((state) => state.stock)
  const incoming = useCompanyStore((state) => state.jobs.find((job) => job.kind === 'purchase' && job.bayId === bayId))
  const rebuildMech = useCompanyStore((state) => state.rebuildMech)
  const setView = useCompanyStore((state) => state.setView)
  const plan = useMemo(() => (wear && !wear.never ? planRepair(wear.loadout, {}, stock, true) : null), [wear, stock])
  if (!wear || wear.status !== 'empty') return null

  return (
    <div className="pointer-events-auto absolute bottom-[80px] left-1/2 z-20 w-[460px] -translate-x-1/2">
      <div className="panel p-5">
        <p className="text-label text-fg-3">{getBayLayout(bayId).name}</p>
        <h2 className="mt-1 text-figure font-medium text-fg">Baia vuota</h2>
        {plan ? <Thumb subject={{ kind: 'mech', loadout: wear.loadout }} alt={wear.loadout.callsign} className="mt-3 h-[150px] w-full opacity-60" /> : null}
        <p className="mt-2 text-label text-fg-2">
          {plan
            ? `${wear.loadout.callsign} non c'è più. Si può ricostruire in officina con gli stessi pezzi, oppure comprare un mech finito da un'altra azienda.`
            : "Qui non c'è ancora un mech. Comprane uno finito da un'altra azienda, oppure importa il progetto 3D della tua."}
        </p>
        {incoming ? (
          <p className="mt-3 text-label text-fg">
            In arrivo: {incoming.label}, consegna il {formatSimDate(incoming.end, false)}
          </p>
        ) : null}
        {plan ? (
          <div className="mt-4">
            <p className="label">Ricostruzione</p>
            <BillLine bill={plan.materials} />
            <p className="num mt-1 text-label text-fg-3">
              {plan.hours} ore di lavoro, {formatCredits(plan.hours * LABOR_RATE)} di manodopera
            </p>
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          {plan ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const cost = plan.hours * LABOR_RATE
              const credits = useCompanyStore.getState().credits
              confirmSpend(cost, spendSummary({ title: `Ricostruire ${wear.loadout.callsign}?`, confirmLabel: 'Ricostruisci', cost, credits, delivery: `${plan.hours} ore di officina` }), () => rebuildMech(bayId))
            }}
          >
            Ricostruisci
          </button>
          ) : (
            <button type="button" className="btn" onClick={() => setView('projects')}>
              Progetti 3D
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setView('catalog')}>
            Catalogo mech
          </button>
        </div>
      </div>
    </div>
  )
}
