import { useEffect } from 'react'
import { missionHeld } from '@/field/pause'
import { ADVANCE_HOURS } from '@/lib/economy'
import { formatCredits } from '@/lib/format'
import { MATERIALS, MATERIAL_IDS, formatMaterial, type MaterialId } from '@/lib/production'
import { Thumb } from '../thumbs/Thumb'
import { formatSimDate, useCompanyStore, type CompanyView } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { licenzaBloccata } from '@/store/useLicenzaStore'
import { MissionBar } from './MissionBar'

/** Fa correre l'orologio simulato mentre l'app è aperta. */
export function useCompanyClock() {
  const tick = useCompanyStore((state) => state.tick)
  useEffect(() => {
    let last = performance.now()
    const handle = window.setInterval(() => {
      const now = performance.now()
      const elapsed = (now - last) / 1000
      // `last` avanza anche da bloccati: allo sblocco non deve arrivare un salto di tempo recuperato.
      last = now
      // Con la schermata della licenza sopra l'azienda non va avanti: l'orologio simulato non corre dietro.
      if (licenzaBloccata()) return
      // Con la missione in pausa anche l'orologio dell'azienda è fermo.
      if (missionHeld()) return
      // Dopo la sospensione del computer il salto vale ore: senza tetto passerebbero mesi e scadrebbero i prestiti.
      tick(Math.min(5, elapsed))
    }, 250)
    return () => window.clearInterval(handle)
  }, [tick])
}

/**
 * Seconda barra, sotto quella delle baie: data simulata e «Avanti di 12 ore»,
 * cassa, materiali in officina, reputazione e accesso, e i pannelli
 * dell'azienda con i loro contatori.
 */
export function ResourceBar() {
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // In missione l'officina è lontana: la barra mostra ciò che il mech ha a bordo.
  return testing ? <MissionBar /> : <CompanyBar />
}

/** Nomi dei materiali nelle finestre strette, dove quelli interi non stanno. */
const BRIEF: Record<MaterialId, string> = { steel: 'Acc.', titanium: 'Tit.', electronics: 'Elet.', actuators: 'Att.', cells: 'Celle' }

function CompanyBar() {
  const clock = useCompanyStore((state) => state.clock)
  const advance = useCompanyStore((state) => state.advanceHours)
  const credits = useCompanyStore((state) => state.credits)
  const materials = useCompanyStore((state) => state.materials)
  const reputation = useCompanyStore((state) => state.reputation)
  const clearance = useCompanyStore((state) => state.clearance)
  const titanLicense = useCompanyStore((state) => state.titanLicense)
  const jobs = useCompanyStore((state) => state.jobs.length)
  const openLoans = useCompanyStore((state) => state.loans.filter((loan) => loan.status === 'open').length)
  const view = useCompanyStore((state) => state.view)
  const setView = useCompanyStore((state) => state.setView)

  const toggle = (target: CompanyView) => setView(view === target ? null : target)

  return (
    <div className="resource-bar">
      <div className="flex shrink-0 items-center gap-2">
        <span className="num w-[188px] text-label text-fg" title="Data simulata in officina">
          {formatSimDate(clock)}
        </span>
        <button
          type="button"
          className="btn btn-quiet h-7 px-2 text-label font-normal"
          onClick={() => advance(ADVANCE_HOURS)}
          aria-label={`Avanti di ${ADVANCE_HOURS} ore`}
          title={`Porta il tempo avanti di ${ADVANCE_HOURS} ore simulate: lavori e scadenze lungo il tragitto si compiono. L'orario scorre da solo alla velocità normale`}
        >
          Avanti di {ADVANCE_HOURS} ore
        </button>
      </div>

      <dl className="flex min-w-0 items-center gap-2.5 overflow-hidden">
        <Resource label="" value={formatCredits(credits)} warn={credits < 0} title="Cassa" />
        {MATERIAL_IDS.map((id) => (
          <Resource key={id} material={id} label={MATERIALS[id].short} brief={BRIEF[id]} value={formatMaterial(id, materials[id]).replace(' moduli', '').replace(' pz', '')} title={`${MATERIALS[id].name}: ${formatMaterial(id, materials[id])}. ${MATERIALS[id].description}`} />
        ))}
        <Resource label="Rep." value={String(reputation)} title="Reputazione presso esercito e fornitori, 0–100" />
        <Resource label="Accesso" value={`${clearance}${titanLicense ? ' · Titan' : ''}`} title="Livello d'accesso ai moduli" />
      </dl>

      <div className="flex shrink-0 items-center gap-1">
        <ViewButton label="Mercato" active={view === 'market'} onClick={() => toggle('market')} />
        <ViewButton label="Officina" count={jobs} active={view === 'workshop'} onClick={() => toggle('workshop')} />
        <ViewButton label="Prestiti" count={openLoans} active={view === 'loans'} onClick={() => toggle('loans')} />
        <ViewButton label="Licenze" active={view === 'licenses'} onClick={() => toggle('licenses')} />
        <ViewButton label="Missioni" active={view === 'missions'} onClick={() => toggle('missions')} />
      </div>
    </div>
  )
}

function Resource({ label, brief, value, warn = false, title, material }: { brief?: string; label: string; value: string; warn?: boolean; title?: string; material?: MaterialId }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5" title={title}>
      {material ? <Thumb subject={{ kind: 'material', material }} alt="" className="h-[18px] w-[24px] shrink-0 border-0 bg-transparent" /> : null}
      {label ? <dt className={`text-label text-fg-3 ${material ? 'resource-label' : ''}`}>{label}</dt> : null}
      {brief ? (
        <dt className="resource-brief text-label text-fg-3" aria-hidden>
          {brief}
        </dt>
      ) : null}
      <dd className={`num text-label ${warn ? 'text-crit' : 'text-fg'}`}>{value}</dd>
    </div>
  )
}

function ViewButton({ label, count, active, onClick }: { label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-quiet h-7 px-2 text-label font-normal" aria-pressed={active} data-active={active} onClick={onClick}>
      {label}
      {count ? <span className="num text-meta text-fg-3">{count}</span> : null}
    </button>
  )
}
