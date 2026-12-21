import { useMemo } from 'react'
import { getBayLayout } from '@/data/bays'
import { MECH_CATALOG, offerPrice } from '@/data/mechCatalog'
import { getPart } from '@/data/partsCatalog'
import { CLEARANCE_MISSIONS, CLEARANCE_NAMES, CLEARANCE_REQUIREMENTS, LABOR_RATE, MISSIONI_TITAN, baysAtLevel, titanReason, LENDERS, MARKET, TEST_FEE, TITAN_LICENSE_REPUTATION, lotPrice, testReward } from '@/lib/economy'
import { formatNumber } from '@/lib/format'
import { MATERIALS, MATERIAL_IDS, billValue, emptyBill, formatMaterial, type Bill } from '@/lib/production'
import { INTACT, WEAR_LABEL, partAt, planRepair, scrapYield, type WearKey } from '@/lib/repair'
import { computeBuildLevel } from '@/lib/stats'
import { formatSimDate, formatSimSpan, useCompanyStore, type BayWear, type CompanyView, type Job } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { Thumb } from '../thumbs/Thumb'
import type { BayId, MountId } from '@/types/mecha'
import { Drones, Pilots, SupportShip, Upgrades } from './CrewPanels'
import { MissionHistory } from './MissionDebrief'
import { KeyHint, SectionLabel } from './primitives'

/* ============================================================================
 * Pannello dell'azienda: quattro schede sopra la scena, aperte dalla barra
 * delle risorse. Mercato per ordinare materiali, officina per i lavori e il
 * magazzino dei moduli, prestiti dalle altre aziende, licenze e collaudi.
 * ========================================================================== */

const TABS: Array<{ id: CompanyView; label: string }> = [
  { id: 'market', label: 'Mercato' },
  { id: 'workshop', label: 'Officina' },
  { id: 'upgrades', label: 'Potenziamenti' },
  { id: 'catalog', label: 'Catalogo mech' },
  { id: 'pilots', label: 'Piloti' },
  { id: 'drones', label: 'Droni' },
  { id: 'ship', label: 'Nave appoggio' },
  { id: 'loans', label: 'Prestiti' },
  { id: 'licenses', label: 'Licenze' },
  { id: 'missions', label: 'Missioni' }
]

export function CompanyPanel() {
  const view = useCompanyStore((state) => state.view)
  const setView = useCompanyStore((state) => state.setView)
  if (!view) return null

  return (
    <div className="dossier dossier-enter pointer-events-auto absolute inset-x-0 bottom-0 top-[100px] z-30 overflow-y-auto" role="dialog" aria-label="Azienda">
      <div className="mx-auto max-w-[1200px] px-8 pb-12 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="seg flex-wrap" role="tablist" aria-label="Schede dell'azienda">
            {TABS.map((tab) => (
              <button key={tab.id} type="button" role="tab" className="seg-item" aria-selected={view === tab.id} data-active={view === tab.id} onClick={() => setView(tab.id)}>
                {tab.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => setView(null)}>
            Torna all'hangar
            <KeyHint>Esc</KeyHint>
          </button>
        </div>
        <div className="mt-6">
          {view === 'market' ? <Market /> : null}
          {view === 'workshop' ? <Workshop /> : null}
          {view === 'catalog' ? <Catalog /> : null}
          {view === 'loans' ? <Loans /> : null}
          {view === 'licenses' ? <Licenses /> : null}
          {view === 'missions' ? <MissionHistory /> : null}
          {view === 'pilots' ? <Pilots /> : null}
          {view === 'drones' ? <Drones /> : null}
          {view === 'ship' ? <SupportShip /> : null}
          {view === 'upgrades' ? <Upgrades /> : null}
        </div>
      </div>
    </div>
  )
}

function Market() {
  const credits = useCompanyStore((state) => state.credits)
  const buyLot = useCompanyStore((state) => state.buyLot)
  return (
    <section>
      <SectionLabel>Ordini di materiali</SectionLabel>
      <p className="mt-1 text-label text-fg-3">I materiali si pagano all'ordine e arrivano in officina dopo i giorni di consegna del fornitore.</p>
      <table className="dossier-table mt-4 w-full">
        <thead>
          <tr>
            <th>Lotto</th>
            <th>Fornitore</th>
            <th className="text-right">Consegna</th>
            <th className="text-right">Prezzo</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {MARKET.map((lot) => {
            const price = lotPrice(lot)
            return (
              <tr key={lot.id}>
                <td>
                  <span className="flex items-center gap-3">
                    <Thumb subject={{ kind: 'material', material: lot.material }} alt={MATERIALS[lot.material].name} className="h-[48px] w-[64px] shrink-0" />
                    <span>
                      <span className="block text-fg">
                        {MATERIALS[lot.material].name}, {formatMaterial(lot.material, lot.amount)}
                      </span>
                      <span className="block text-fg-3">{MATERIALS[lot.material].description}</span>
                    </span>
                  </span>
                </td>
                <td>{lot.supplier}</td>
                <td className="num text-right">{lot.leadDays} giorni</td>
                <td className="num text-right">{formatNumber(price)} cr</td>
                <td className="text-right">
                  <button type="button" className="btn h-8" disabled={credits < price} onClick={() => buyLot(lot.id)}>
                    Ordina
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function Workshop() {
  const clock = useCompanyStore((state) => state.clock)
  const jobs = useCompanyStore((state) => state.jobs)
  const stock = useCompanyStore((state) => state.stock)
  const stocked = Object.entries(stock).filter(([, count]) => count > 0)
  const sorted = [...jobs].sort((a, b) => a.end - b.end)

  return (
    <div className="grid grid-cols-12 gap-8">
      <Repairs />
      <section className="col-span-12 lg:col-span-7">
        <SectionLabel right={jobs.length > 0 ? String(jobs.length) : undefined}>Lavori in corso</SectionLabel>
        {sorted.length === 0 ? (
          <p className="mt-2 text-label text-fg-3">Nessun lavoro. Un modulo si mette in produzione dall'arsenale, i materiali si ordinano al mercato.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {sorted.map((job) => {
              const progress = Math.min(1, Math.max(0, (clock - job.start) / Math.max(1, job.end - job.start)))
              return (
                <li key={job.id} className="job-row py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-label text-fg">
                      {JOB_KIND[job.kind]}: {job.label}
                      {job.install ? <span className="text-fg-3"> · per {getBayLayout(job.install.bayId).name}</span> : null}
                    </span>
                    <span className="num text-label text-fg-2">fra {formatSimSpan(job.end - clock)}</span>
                  </div>
                  <div className="meter-track mt-2">
                    <div className="meter-fill" data-status="neutral" style={{ transform: `scaleX(${progress})` }} />
                  </div>
                  <p className="num mt-1 text-meta text-fg-3">pronto {formatSimDate(job.end)}</p>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section className="col-span-12 lg:col-span-5">
        <SectionLabel>Magazzino moduli</SectionLabel>
        {stocked.length === 0 ? (
          <p className="mt-2 text-label text-fg-3">Vuoto. I moduli smontati dai mecha e quelli prodotti finiscono qui.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {stocked.map(([id, count]) => (
              <li key={id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-label text-fg">{getPart(id)?.name ?? id}</span>
                <span className="num text-label text-fg-2">{count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const JOB_KIND: Record<Job['kind'], string> = {
  production: 'Produzione',
  delivery: 'Consegna',
  recovery: 'Recupero',
  repair: 'Officina',
  purchase: 'Acquisto',
  paint: 'Verniciatura',
  upgrade: 'Potenziamento'
}

/** Materiali di una distinta in una riga: "Acciaio 1,2 t · Elettronica 4". */
export function BillLine({ bill }: { bill: Bill }) {
  const items = MATERIAL_IDS.filter((id) => bill[id] > 0.005)
  if (items.length === 0) return <p className="mt-1 text-label text-fg-3">Nessun materiale</p>
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-fg-2">
      {items.map((id) => (
        <span key={id} className="flex items-center gap-1.5" title={MATERIALS[id].description}>
          <Thumb subject={{ kind: 'material', material: id }} alt="" className="h-[18px] w-[24px] shrink-0 border-0 bg-transparent" />
          <span className="num">
            {MATERIALS[id].short} {formatMaterial(id, bill[id])}
          </span>
        </span>
      ))}
    </p>
  )
}

function wearName(key: WearKey, partId: string): string {
  const part = getPart(partId)?.name ?? partId
  return key in WEAR_LABEL ? `${WEAR_LABEL[key as keyof typeof WEAR_LABEL]} · ${part}` : part
}

const MOUNT_LABEL: Record<MountId, string> = {
  leftShoulder: 'spalla sinistra',
  rightShoulder: 'spalla destra',
  leftHand: 'mano sinistra',
  rightHand: 'mano destra'
}

/** Perizia dei mech danneggiati: pezzo per pezzo, riparazione o riciclo e ricambio. */
function Repairs() {
  const wear = useCompanyStore((state) => state.wear)
  const entries = (Object.entries(wear) as Array<[string, BayWear | undefined]>).filter(([, entry]) => entry && entry.status !== 'empty')
  if (entries.length === 0) return null
  return (
    <section className="col-span-12">
      <SectionLabel right={String(entries.length)}>Mech danneggiati</SectionLabel>
      <div className="mt-2 space-y-6">
        {entries.map(([id, entry]) => (entry ? <RepairCard key={id} bayId={Number(id) as BayId} wear={entry} /> : null))}
      </div>
    </section>
  )
}

function RepairCard({ bayId, wear }: { bayId: BayId; wear: BayWear }) {
  const stock = useCompanyStore((state) => state.stock)
  const materials = useCompanyStore((state) => state.materials)
  const credits = useCompanyStore((state) => state.credits)
  const startRepair = useCompanyStore((state) => state.startRepair)
  const scrapMech = useCompanyStore((state) => state.scrapMech)
  const plan = useMemo(() => planRepair(wear.loadout, wear.parts, stock), [wear, stock])
  const salvage = useMemo(() => scrapYield(wear.loadout, wear.parts), [wear])
  const short = MATERIAL_IDS.filter((id) => materials[id] + plan.recycled[id] + 1e-6 < plan.materials[id])
  const labor = plan.hours * LABOR_RATE
  const status = { recovering: 'in arrivo con la squadra di recupero', assess: 'in attesa di perizia', repairing: 'in riparazione', empty: 'rottamato' }[wear.status]

  return (
    <div className="rounded-[12px] border border-line p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-ui text-fg">
          {wear.loadout.callsign} <span className="text-fg-3">· {getBayLayout(bayId).name}</span>
        </p>
        <p className="text-label text-fg-2">{status}</p>
      </div>
      <table className="dossier-table mt-3 w-full table-fixed">
        <thead>
          <tr>
            <th>Pezzo</th>
            <th className="w-[200px]">Salute</th>
            <th className="w-[300px]">Intervento</th>
            <th className="w-[64px] text-right">Ore</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(wear.parts).map(([key, health]) => {
            const line = plan.lines.find((entry) => entry.key === key)
            const partId = line?.partId ?? partAt(wear.loadout, key as WearKey) ?? ''
            if (!partId) return null
            const value = health ?? 1
            const name = key in WEAR_LABEL ? wearName(key as WearKey, partId) : `${getPart(partId)?.name ?? partId} · ${MOUNT_LABEL[key as MountId]}`
            return (
              <tr key={key}>
                <td className="text-fg">
                  <span className="flex items-center gap-2">
                    <Thumb subject={{ kind: 'part', partId }} alt={name} className="h-[30px] w-[40px] shrink-0" />
                    <span className="truncate">{name}</span>
                  </span>
                </td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="meter-track flex-1">
                      <div className="meter-fill" data-status={value <= 0.15 ? 'crit' : value < 0.5 ? 'warn' : 'neutral'} style={{ transform: `scaleX(${value})` }} />
                    </div>
                    <span className="num w-9 text-right text-fg-2">{Math.round(value * 100)}%</span>
                  </div>
                </td>
                <td className="text-fg-2">
                  {value >= INTACT || !line ? 'Nessuno' : line.action === 'repair' ? 'Riparazione' : line.fromStock ? 'Riciclo, ricambio dal magazzino' : 'Riciclo, ricambio da produrre'}
                </td>
                <td className="num text-right text-fg-2">{line ? line.hours : 0}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {wear.status === 'assess' ? (
        <div className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <p className="label">Riparazione</p>
            <BillLine bill={plan.materials} />
            <p className="num mt-1 text-label text-fg-3">
              {plan.hours} ore, {formatNumber(labor)} cr di manodopera
              {MATERIAL_IDS.some((id) => plan.recycled[id] > 0.005) ? ', i rottami riciclati entrano nel conto' : ''}
            </p>
            {short.length > 0 ? <p className="mt-1 text-label text-crit">Mancano: {short.map((id) => MATERIALS[id].short).join(', ')}</p> : null}
            <button type="button" className="btn btn-primary mt-3 w-full" disabled={short.length > 0 || credits < labor} onClick={() => startRepair(bayId)}>
              Ripara
            </button>
          </div>
          <div>
            <p className="label">Rottamazione</p>
            <BillLine bill={salvage} />
            <p className="mt-1 text-label text-fg-3">Tutto il mech si ricicla e la baia resta vuota</p>
            <button type="button" className="btn mt-3 w-full" onClick={() => scrapMech(bayId)}>
              Rottama e ricicla
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Mech finiti di altre aziende, consegnati in una baia dopo i giorni d'attesa. */
function Catalog() {
  const credits = useCompanyStore((state) => state.credits)
  const titanLicense = useCompanyStore((state) => state.titanLicense)
  const clearance = useCompanyStore((state) => state.clearance)
  const reputation = useCompanyStore((state) => state.reputation)
  const certified = useCompanyStore((state) => state.certified)
  const jobs = useCompanyStore((state) => state.jobs)
  const orderMech = useCompanyStore((state) => state.orderMech)
  const activeBay = useHangarStore((state) => state.activeBay)
  const empty = useCompanyStore((state) => state.wear[activeBay]?.status === 'empty')
  const damaged = useCompanyStore((state) => state.wear[activeBay]?.status === 'assess')
  const layout = getBayLayout(activeBay)

  return (
    <section>
      <SectionLabel>Mech in vendita da altre aziende</SectionLabel>
      <p className="mt-1 text-label text-fg-3">
        Si pagano all'ordine e arrivano montati in {layout.name}, la baia selezionata nella barra in alto.{' '}
        {empty ? 'La baia è vuota.' : damaged ? "Il mech danneggiato che c'è adesso verrà rottamato alla consegna." : "Il mech che c'è adesso torna smontato in magazzino."}
      </p>
      <table className="dossier-table mt-4 w-full">
        <thead>
          <tr>
            <th>Modello</th>
            <th>Produttore</th>
            <th className="text-right">Livello</th>
            <th className="text-right">Consegna</th>
            <th className="text-right">Prezzo</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {MECH_CATALOG.map((offer) => {
            const price = offerPrice(offer)
            const fits = offer.mechClass === layout.mechClass
            const licensed = offer.mechClass !== 'titan' || titanLicense
            const pending = jobs.some((job) => job.kind === 'purchase' && job.bayId === activeBay)
            const reason = !fits ? (offer.mechClass === 'titan' ? 'Solo baia Titan' : 'Non per la baia Titan') : !licensed ? titanReason(clearance, reputation, certified) : pending ? 'Già un mech in arrivo' : null
            return (
              <tr key={offer.id}>
                <td>
                  <span className="flex items-center gap-3">
                    <Thumb subject={{ kind: 'mech', loadout: offer.loadout }} alt={offer.model} className="h-[90px] w-[120px] shrink-0" />
                    <span>
                      <span className="block text-fg">{offer.model}</span>
                      <span className="block text-fg-3">{offer.description}</span>
                    </span>
                  </span>
                </td>
                <td>{offer.maker}</td>
                <td className="num text-right">{computeBuildLevel(offer.loadout)}</td>
                <td className="num text-right">{offer.leadDays} giorni</td>
                <td className="num text-right">{formatNumber(price)} cr</td>
                <td className="text-right">
                  {reason ? (
                    <span className="text-label text-fg-3">{reason}</span>
                  ) : (
                    <button type="button" className="btn h-8" disabled={credits < price} onClick={() => orderMech(offer.id, activeBay)}>
                      Ordina per {layout.name}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function lotOf(lot: Partial<Bill>): Bill {
  const bill = emptyBill()
  for (const id of MATERIAL_IDS) bill[id] = lot[id] ?? 0
  return bill
}

function Loans() {
  const clock = useCompanyStore((state) => state.clock)
  const reputation = useCompanyStore((state) => state.reputation)
  const credits = useCompanyStore((state) => state.credits)
  const loans = useCompanyStore((state) => state.loans)
  const blacklist = useCompanyStore((state) => state.blacklist)
  const takeLoan = useCompanyStore((state) => state.takeLoan)
  const repayLoan = useCompanyStore((state) => state.repayLoan)

  return (
    <div className="grid grid-cols-12 gap-8">
      <section className="col-span-12 lg:col-span-7">
        <SectionLabel>Aziende disposte a prestare</SectionLabel>
        <p className="mt-1 text-label text-fg-3">I materiali arrivano subito. Alla scadenza il valore più il sovrapprezzo viene addebitato in crediti; se la cassa non basta il prestito resta insoluto.</p>
        <ul className="mt-3 space-y-3">
          {LENDERS.map((lender) => {
            const lot = lotOf(lender.lot)
            const due = Math.round(billValue(lot) * (1 + lender.interest))
            const open = loans.some((loan) => loan.lenderId === lender.id && loan.status === 'open')
            const banned = (blacklist[lender.id] ?? 0) > clock
            const blocked = reputation < lender.minReputation
            return (
              <li key={lender.id} className="rounded-control border border-line p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-body font-medium text-fg">{lender.name}</span>
                  <span className="num text-label text-fg-3">
                    +{Math.round(lender.interest * 100)}% · {lender.termDays} giorni · reputazione ≥ {lender.minReputation}
                  </span>
                </div>
                <p className="mt-1 text-label text-fg-2">{lender.terms}</p>
                <p className="num mt-2 text-label text-fg">
                  {MATERIAL_IDS.filter((id) => lot[id] > 0)
                    .map((id) => `${MATERIALS[id].short} ${formatMaterial(id, lot[id])}`)
                    .join(' · ')}
                </p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="num text-label text-fg-3">da restituire {formatNumber(due)} cr</span>
                  <button type="button" className="btn h-8" disabled={open || banned || blocked} onClick={() => takeLoan(lender.id)}>
                    {open ? 'Prestito aperto' : banned ? 'Rifiutato dopo un insoluto' : blocked ? 'Reputazione insufficiente' : 'Chiedi il prestito'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </section>
      <section className="col-span-12 lg:col-span-5">
        <SectionLabel>Prestiti</SectionLabel>
        {loans.length === 0 ? (
          <p className="mt-2 text-label text-fg-3">Nessun prestito acceso.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {[...loans].reverse().map((loan) => {
              const lender = LENDERS.find((entry) => entry.id === loan.lenderId)
              return (
                <li key={loan.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-label text-fg">{lender?.name}</span>
                    <span className={`num text-label ${loan.status === 'defaulted' ? 'text-crit' : 'text-fg-2'}`}>
                      {loan.status === 'open' ? `scade fra ${formatSimSpan(loan.due - clock)}` : loan.status === 'paid' ? 'rimborsato' : 'insoluto'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="num text-meta text-fg-3">
                      {formatNumber(loan.amountDue)} cr · scadenza {formatSimDate(loan.due, false)}
                    </span>
                    {loan.status === 'open' ? (
                      <button type="button" className="btn h-7 px-2 text-label" disabled={credits < loan.amountDue} onClick={() => repayLoan(loan.id)}>
                        Rimborsa ora
                      </button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function Licenses() {
  const clearance = useCompanyStore((state) => state.clearance)
  const reputation = useCompanyStore((state) => state.reputation)
  const titanLicense = useCompanyStore((state) => state.titanLicense)
  const tests = useCompanyStore((state) => state.tests)
  const certified = useCompanyStore((state) => state.certified)
  const certifiedBays = useCompanyStore((state) => state.certifiedBays)

  return (
    <div className="grid grid-cols-12 gap-8">
      <section className="col-span-12 lg:col-span-6">
        <SectionLabel>Accesso ai moduli</SectionLabel>
        <ol className="mt-2 divide-y divide-line">
          {[2, 3, 4].map((level) => (
            <li key={level} className="flex items-baseline justify-between gap-3 py-3">
              <span>
                <span className="block text-label text-fg">{CLEARANCE_NAMES[level]}</span>
                <span className="block text-label text-fg-3">
                  {level === 2
                    ? 'Concesso all\'apertura dell\'officina'
                    : `Certifica in collaudo ${CLEARANCE_REQUIREMENTS[level].bays} mecha di livello ${CLEARANCE_REQUIREMENTS[level].level} o più, in baie diverse (oggi ${baysAtLevel(certifiedBays, CLEARANCE_REQUIREMENTS[level].level)}). Servono ${CLEARANCE_MISSIONS[level]} missioni superate (finora ${certified})`}
                </span>
              </span>
              <span className={`text-label ${clearance >= level ? 'text-fg' : 'text-fg-3'}`}>{clearance >= level ? 'ottenuto' : 'da ottenere'}</span>
            </li>
          ))}
          <li className="flex items-baseline justify-between gap-3 py-3">
            <span>
              <span className="block text-label text-fg">Licenza Titan</span>
              <span className="block text-label text-fg-3">Accesso di livello 4, reputazione {TITAN_LICENSE_REPUTATION} (oggi {reputation}) e {MISSIONI_TITAN} missioni superate (finora {certified})</span>
            </span>
            <span className={`text-label ${titanLicense ? 'text-fg' : 'text-fg-3'}`}>{titanLicense ? 'ottenuta' : 'da ottenere'}</span>
          </li>
        </ol>
        <div className="mt-6">
          <SectionLabel>Come si certifica un collaudo</SectionLabel>
          <ul className="mt-2 space-y-1 text-label text-fg-2">
            <li>La missione si chiude con successo, senza espulsione</li>
            <li>La build non ha avvisi critici, per esempio un deficit di potenza</li>
            <li>Ogni collaudo avviato costa {formatNumber(TEST_FEE)} cr di campo, munizioni e sicurezza</li>
            <li>
              Un mecha di livello 3 certificato paga {formatNumber(testReward(3, false).credits)} cr e porta {testReward(3, false).reputation} punti di reputazione; un Titan due volte e mezzo. Missione e difficoltà cambiano la paga
            </li>
          </ul>
        </div>
      </section>
      <section className="col-span-12 lg:col-span-6">
        <SectionLabel right={tests.length > 0 ? String(tests.length) : undefined}>Registro dei collaudi</SectionLabel>
        {tests.length === 0 ? (
          <p className="mt-2 text-label text-fg-3">Nessun collaudo concluso. Parti in missione con T: conta se la completi senza espulsione.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {tests.map((test) => (
              <li key={test.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-label text-fg">
                    {test.callsign} · livello {test.level}
                  </span>
                  <span className={`text-label ${test.passed ? 'text-fg' : 'text-warn'}`}>{test.passed ? 'certificato' : 'non certificato'}</span>
                </div>
                <p className="mt-1 text-label text-fg-3">
                  {getBayLayout(test.bayId).name} · {formatSimDate(test.time)} · {test.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
