import { useMemo } from 'react'
import { getBayLayout } from '@/data/bays'
import { ALL_MOUNTS, CATEGORY_META, MOUNT_LABELS, getMountAvailability, partsFor } from '@/data/partsCatalog'
import { formatCredits, formatDecimal, formatNumber, formatPower, formatTons, titleCase } from '@/lib/format'
import { onTablistKey } from '@/lib/focus'
import { formatLength } from '@/lib/scale'
import { LABOR_RATE, productionMinutes, type CertifiedBays } from '@/lib/economy'
import { laborHours } from '@/lib/production'
import { formatSimSpan, partCanBeProduced, useCompanyStore } from '@/store/useCompanyStore'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import { useProgettiStore } from '@/store/useProgettiStore'
import type { Part, PartCategory } from '@/types/mecha'
import { Thumb } from '../thumbs/Thumb'
import { writePartDrag } from './drag'
import { SearchIcon } from './icons'
import { ARM_STYLE_LABEL, LEG_TYPE_LABEL, WEAPON_CLASS_LABEL, makerName, weaponSummary } from './labels'
import { Dot, EmptyState, Meta, Panel, Tier } from './primitives'

const CATEGORY_ORDER: PartCategory[] = ['weapon', 'legs', 'chassis', 'arms', 'reactor', 'electronics']

/* ============================================================================
 * Arsenale: catalogo della classe della baia attiva, filtrabile per categoria
 * e per testo. Ogni scheda si installa con un clic o si trascina su un
 * hardpoint; le armi offrono anche la scelta diretta dell'attacco.
 * ========================================================================== */

export function InventoryPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const category = useHangarStore((state) => state.inventoryCategory)
  const setCategory = useHangarStore((state) => state.setInventoryCategory)
  const search = useHangarStore((state) => state.inventorySearch)
  const setSearch = useHangarStore((state) => state.setInventorySearch)
  const requestInstall = useCompanyStore((state) => state.requestInstall)
  const stock = useCompanyStore((state) => state.stock)
  const clearance = useCompanyStore((state) => state.clearance)
  const titanLicense = useCompanyStore((state) => state.titanLicense)
  const certified = useCompanyStore((state) => state.certified)
  const certifiedBays = useCompanyStore((state) => state.certifiedBays)
  const reputation = useCompanyStore((state) => state.reputation)
  const jobs = useCompanyStore((state) => state.jobs)
  const mechClass = getBayLayout(bayId).mechClass

  const progetti = useProgettiStore((state) => state.progetti)
  const parts = useMemo(() => {
    const list = partsFor(category, mechClass)
    const query = search.trim().toLowerCase()
    if (!query) return list
    return list.filter((part) =>
      `${part.name} ${part.manufacturer} ${part.description} ${part.id}`.toLowerCase().includes(query)
    )
    // `progetti` non si legge qui, ma cambia i pezzi che `partsFor` trova.
  }, [category, mechClass, search, progetti])

  const equippedIds = useMemo(() => {
    const ids = new Set<string>()
    ids.add(bay.loadout.chassisId)
    ids.add(bay.loadout.legsId)
    ids.add(bay.loadout.armsId)
    ids.add(bay.loadout.reactorId)
    ids.add(bay.loadout.electronicsId)
    for (const mount of ALL_MOUNTS) {
      const id = bay.loadout.weapons[mount]
      if (id) ids.add(id)
    }
    return ids
  }, [bay.loadout])

  const mountAvailable = useMemo(() => getMountAvailability(bay.loadout), [bay.loadout])

  const handleEquip = (part: Part) => {
    if (bay.testMode || equippedIds.has(part.id)) return
    requestInstall(bayId, part.id)
  }

  return (
    <Panel
      title="Arsenale"
      subtitle={mechClass === 'titan' ? 'Solo moduli di classe Titan' : 'Moduli di classe standard'}
      right={<Meta>{parts.length === 1 ? '1 modulo' : `${parts.length} moduli`}</Meta>}
      scroll
      bodyClassName="p-2"
      className="min-h-0 flex-1"
    >
      <div className="seg grid grid-cols-3" role="tablist" aria-label="Categorie" onKeyDown={onTablistKey}>
        {CATEGORY_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={category === item}
            tabIndex={category === item ? 0 : -1}
            className="seg-item"
            data-active={category === item}
            onClick={() => setCategory(item)}
            title={`${CATEGORY_META[item].label}: ${CATEGORY_META[item].description.toLowerCase()}`}
          >
            {CATEGORY_META[item].short}
          </button>
        ))}
      </div>

      <label className="relative mt-2 block">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3">
          <SearchIcon />
        </span>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cerca per nome o costruttore"
          aria-label="Cerca nell'arsenale"
          className="field pl-9"
          spellCheck={false}
        />
      </label>

      <p className="mt-2 px-1 text-label text-fg-3">
        {bay.testMode
          ? 'Arsenale bloccato durante il collaudo'
          : "Clic per montare dal magazzino o mettere in produzione, oppure trascina un'arma su un hardpoint"}
      </p>

      <div className={`mt-2 space-y-2 ${bay.testMode ? 'pointer-events-none opacity-40' : ''}`}>
        {parts.map((part) => {
          const equipped = equippedIds.has(part.id)
          const fourth = keyFigure(part)
          return (
            <article
              key={part.id}
              draggable={!bay.testMode}
              onDragStart={(event) => writePartDrag(event, part.id)}
              onClick={() => handleEquip(part)}
              data-equipped={equipped}
              className="part-card"
              title={part.description}
            >
              <div className="flex gap-3">
                <Thumb subject={{ kind: 'part', partId: part.id }} alt={part.name} className="h-[78px] w-[104px] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="line-clamp-2 min-w-0 break-words text-body font-medium text-fg" title={part.name}>
                      {part.name}
                    </h3>
                    <Tier tier={part.tier} />
                  </div>
                  <p className="line-clamp-2 text-label text-fg-3" title={makerName(part)}>
                    {makerName(part)}
                  </p>
                  {equipped ? (
                    <span className="mt-1 flex items-center gap-2 text-label text-fg-2">
                      <Dot status="accent" />
                      In uso
                    </span>
                  ) : null}
                </div>
              </div>

              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                <Figure label="Peso" value={formatTons(part.weight)} />
                <Figure label="Potenza" value={formatPower(part.power)} />
                <Figure label="Corazza" value={formatNumber(part.armor)} />
                <Figure label={fourth.label} value={fourth.value} />
              </dl>

              <p className="num mt-2 text-meta text-fg-3" title={detailLine(part)}>
                {detailLine(part)}
              </p>
              <SupplyLine part={part} stock={stock[part.id] ?? 0} clearance={clearance} titanLicense={titanLicense} certified={certified} certifiedBays={certifiedBays} reputation={reputation} producing={jobs.some((job) => job.partId === part.id)} />

              {part.category === 'weapon' ? (
                <div className="mt-2 flex items-center gap-1">
                  {ALL_MOUNTS.map((mount) => (
                    <button
                      key={mount}
                      type="button"
                      className="slot-btn"
                      data-active={bay.loadout.weapons[mount] === part.id}
                      disabled={!mountAvailable[mount] || bay.testMode}
                      onClick={(event) => {
                        event.stopPropagation()
                        requestInstall(bayId, part.id, mount)
                      }}
                      title={
                        mountAvailable[mount]
                          ? `Monta su ${MOUNT_LABELS[mount].label.toLowerCase()}`
                          : `${MOUNT_LABELS[mount].label}: servono le braccia`
                      }
                    >
                      {MOUNT_LABELS[mount].short}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          )
        })}

        {parts.length === 0 ? (
          <EmptyState>
            {search.trim() ? `Nessun modulo per «${search.trim()}»` : 'Nessun modulo in questa categoria'}
          </EmptyState>
        ) : null}
      </div>
    </Panel>
  )
}

/** Da dove arriva il modulo: magazzino, produzione con tempi e costo, oppure accesso mancante. */
function SupplyLine({ part, stock, clearance, titanLicense, certified, certifiedBays, reputation, producing }: { part: Part; stock: number; clearance: number; titanLicense: boolean; certified: number; certifiedBays: CertifiedBays; reputation: number; producing: boolean }) {
  if (stock > 0) return <p className="mt-1 text-label text-fg-2">In magazzino: {stock}</p>
  if (producing) return <p className="mt-1 text-label text-fg-2">In produzione</p>
  const access = partCanBeProduced(part, clearance, titanLicense, certified, certifiedBays, reputation)
  if (!access.ok) return <p className="mt-1 text-label text-warn">{access.reason}</p>
  const hours = laborHours(part)
  return (
    <p className="num mt-1 text-label text-fg-3">
      Da produrre: {formatSimSpan(productionMinutes(hours))} · {formatCredits(hours * LABOR_RATE)} di manodopera
    </p>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2">
      <dt className="label truncate">{label}</dt>
      <dd className="num shrink-0 text-label text-fg">{value}</dd>
    </div>
  )
}

/** La quarta cifra della scheda: quella che distingue i moduli di una categoria. */
function keyFigure(part: Part): { label: string; value: string } {
  switch (part.category) {
    case 'weapon':
      return { label: 'Danno', value: formatNumber(part.damage) }
    case 'legs':
      return { label: 'Carico max', value: formatTons(part.maxLoad) }
    case 'reactor':
      return { label: 'Calore', value: `${formatNumber(part.heat)} °C` }
    case 'chassis':
      return { label: 'Attacchi', value: String(part.hardpoints.length) }
    case 'arms':
      return { label: 'Assorbimento', value: `${Math.round(part.recoilAbsorb * 100)}%` }
    case 'electronics':
      return { label: 'Radar', value: formatLength(part.sensorRange) }
  }
}

function detailLine(part: Part): string {
  const cost = formatCredits(part.cost)
  switch (part.category) {
    case 'weapon':
      return `${weaponSummary(part)} · ${cost}`
    case 'legs':
      return `${LEG_TYPE_LABEL[part.legType]} · anca ${formatLength(part.hipHeight)} · ${cost}`
    case 'chassis':
      return `${titleCase(part.style)} · ${cost}`
    case 'arms':
      return `${ARM_STYLE_LABEL[part.style]} · ${formatLength(part.length)} · ${cost}`
    case 'reactor':
      return `avvio ${formatDecimal(part.spinUp)} s · ${cost}`
    case 'electronics':
      return `telemetro ±${formatDecimal(part.rangingError * 100, 1)}% · stabilizzazione ${Math.round(part.stabilization * 100)}% · disturbo ${Math.round(part.ecm * 100)}% · ${cost}`
  }
}
