import { useMemo } from 'react'
import type { DragEvent } from 'react'
import { ALL_MOUNTS, CATEGORY_META, MOUNT_LABELS, PARTS_BY_CATEGORY, getMountPositions } from '@/data/partsCatalog'
import { formatKg, formatMW, formatNumber, TIER_COLOR } from '@/lib/format'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { Part, PartCategory, WeaponPart } from '@/types/mecha'
import { readPartDrag, writePartDrag } from './drag'
import { EmptyState, Panel, TierBadge } from './primitives'

const CATEGORY_ORDER: PartCategory[] = ['weapon', 'legs', 'chassis', 'arms', 'reactor']

/* ============================================================================
 * Arsenale: catalogo filtrabile per categoria. Ogni scheda è trascinabile e
 * cliccabile; le armi espongono anche i quattro hardpoint con le coordinate.
 * ========================================================================== */

export function InventoryPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const category = useHangarStore((state) => state.inventoryCategory)
  const setCategory = useHangarStore((state) => state.setInventoryCategory)
  const search = useHangarStore((state) => state.inventorySearch)
  const setSearch = useHangarStore((state) => state.setInventorySearch)
  const equipPart = useHangarStore((state) => state.equipPart)

  const parts = useMemo(() => {
    const list = PARTS_BY_CATEGORY[category]
    const query = search.trim().toLowerCase()
    if (!query) return list
    return list.filter((part) =>
      `${part.name} ${part.manufacturer} ${part.description} ${part.id}`.toLowerCase().includes(query)
    )
  }, [category, search])

  const equippedIds = useMemo(() => {
    const ids = new Set<string>()
    ids.add(bay.loadout.chassisId)
    ids.add(bay.loadout.legsId)
    ids.add(bay.loadout.armsId)
    ids.add(bay.loadout.reactorId)
    for (const mount of ALL_MOUNTS) {
      const id = bay.loadout.weapons[mount]
      if (id) ids.add(id)
    }
    return ids
  }, [bay.loadout])

  const mountPositions = useMemo(() => getMountPositions(bay.loadout), [bay.loadout])

  const handleEquip = (part: Part) => {
    if (bay.testMode || equippedIds.has(part.id)) return
    equipPart(bayId, part.id)
  }

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    const partId = readPartDrag(event)
    if (!partId) return
    equipPart(bayId, partId)
  }

  return (
    <Panel
      title="Arsenale modulare"
      subtitle="25 moduli certificati // drag & drop"
      scroll
      bodyClassName="!px-2.5 !py-2.5"
      right={<span className="chip">{parts.length} MODULI</span>}
      className="min-h-0 flex-1"
    >
      <div className="mb-2 flex items-stretch gap-0.5">
        {CATEGORY_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            className="tab"
            data-active={category === item}
            onClick={() => setCategory(item)}
            title={CATEGORY_META[item].label}
          >
            {CATEGORY_META[item].short}
            <span className="tab-count">{PARTS_BY_CATEGORY[item].length}</span>
          </button>
        ))}
      </div>

      <div className="relative mb-2">
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-tech text-[11px] text-holo/60">
          ⌕
        </span>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="CERCA MODULO / COSTRUTTORE..."
          className="search-input"
          spellCheck={false}
        />
      </div>

      {bay.testMode ? (
        <div className="mb-2 border border-amber-400/35 bg-amber-400/[0.06] px-2 py-1.5">
          <p className="font-tech text-[9px] uppercase leading-relaxed tracking-[0.1em] text-amber-200/85">
            Blocchi di sicurezza attivi. Termina il test fisico per modificare l&apos;armatura.
          </p>
        </div>
      ) : (
        <p className="mb-2 font-tech text-[8px] uppercase tracking-[0.12em] text-slate-500/70">
          Clic = installa · trascina su un hardpoint
        </p>
      )}

      <div
        className={`space-y-1.5 ${bay.testMode ? 'pointer-events-none opacity-45' : ''}`}
        onDragOver={(event) => {
          if (bay.testMode) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={handleDrop}
      >
        {parts.map((part) => (
          <article
            key={part.id}
            draggable={!bay.testMode}
            onDragStart={(event) => writePartDrag(event, part.id)}
            onClick={() => handleEquip(part)}
            data-equipped={equippedIds.has(part.id)}
            className="part-card p-2.5"
            title={part.description}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <TierBadge tier={part.tier} />
                  <h3 className="truncate font-display text-[12.5px] font-semibold leading-none tracking-[0.05em] text-slate-100">
                    {part.name}
                  </h3>
                </div>
                <p className="mt-1 truncate font-tech text-[8px] uppercase tracking-[0.13em] text-slate-500/75">
                  {part.manufacturer}
                </p>
              </div>
              {equippedIds.has(part.id) ? <span className="chip chip-amber shrink-0">IN USO</span> : null}
            </div>

            <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-slate-400/80">{part.description}</p>

            <div className="mt-1.5 grid grid-cols-4 gap-1">
              <MiniStat label="PESO" value={formatKg(part.weight)} />
              <MiniStat label="POTENZA" value={formatMW(part.power)} />
              <MiniStat label="CORAZZA" value={formatNumber(part.armor)} />
              <MiniStat label={part.category === 'weapon' ? 'DMG' : part.category === 'legs' ? 'LIMITE' : 'COSTO'} value={heroValue(part)} />
            </div>

            {part.category === 'weapon' ? (
              <div className="mt-1.5 flex items-center gap-1">
                <span className="font-tech text-[7.5px] uppercase tracking-[0.1em] text-slate-500/70">SLOT</span>
                {ALL_MOUNTS.map((mount) => {
                  const mountInfo = mountPositions[mount]
                  const isHere = bay.loadout.weapons[mount] === part.id
                  return (
                    <button
                      key={mount}
                      type="button"
                      disabled={!mountInfo.available || bay.testMode}
                      onClick={(event) => {
                        event.stopPropagation()
                        equipPart(bayId, part.id, mount)
                      }}
                      title={`${MOUNT_LABELS[mount].label} [${mountInfo.position.map((value) => value.toFixed(2)).join(' / ')}]`}
                      className={`flex-1 border px-0.5 py-[2px] font-tech text-[7.5px] leading-none tracking-[0.04em] transition-colors ${
                        isHere
                          ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                          : mountInfo.available
                            ? 'border-slate-500/25 text-slate-400 hover:border-holo/60 hover:text-holo'
                            : 'cursor-not-allowed border-slate-600/15 text-slate-600 line-through'
                      }`}
                    >
                      {MOUNT_LABELS[mount].short}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className={`border px-1 py-[1px] font-tech text-[7.5px] tracking-[0.08em] ${TIER_COLOR[part.tier]}`}>
                  {CATEGORY_META[part.category].label}
                </span>
                <span className="font-tech text-[7.5px] uppercase tracking-[0.08em] text-slate-500/65">
                  {categoryBadge(part)}
                </span>
              </div>
            )}
          </article>
        ))}

        {parts.length === 0 ? (
          <EmptyState>
            Nessun modulo corrisponde a “{search}”.
            <br />
            Prova con un altro nome o costruttore.
          </EmptyState>
        ) : null}
      </div>
    </Panel>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border border-slate-500/10 bg-black/30 px-1 py-0.5">
      <p className="truncate font-tech text-[6.5px] leading-none tracking-[0.1em] text-slate-500/70">{label}</p>
      <p className="mt-0.5 truncate font-tech text-[8.5px] leading-none text-slate-200">{value}</p>
    </div>
  )
}

function heroValue(part: Part): string {
  switch (part.category) {
    case 'weapon':
      return formatNumber(part.damage)
    case 'legs':
      return `${(part.maxLoad / 1000).toFixed(0)}t`
    case 'reactor':
      return `${part.power.toFixed(1)}MW`
    case 'chassis':
      return `${part.hardpoints.length} HP`
    case 'arms':
      return `${part.recoilAbsorb.toFixed(2)}`
    default:
      return '—'
  }
}

function categoryBadge(part: Part): string {
  switch (part.category) {
    case 'chassis':
      return `${part.style.toUpperCase()} // TORSO ${part.silhouette.torso.map((value) => value.toFixed(1)).join('×')}`
    case 'legs':
      return `${part.legType.toUpperCase()} // HIP ${part.hipHeight.toFixed(2)}m // STAB ${part.stability}`
    case 'arms':
      return `${part.style.toUpperCase()} // LUNGH ${part.length.toFixed(2)}m`
    case 'reactor':
      return `${part.heat}°C // SPIN-UP ${part.spinUp.toFixed(1)}s`
    case 'weapon':
      return weaponSummary(part)
    default:
      return ''
  }
}

function weaponSummary(part: WeaponPart): string {
  return `${part.weaponClass.toUpperCase()} // ${part.rateOfFire.toFixed(1)} colpi/s // ${part.range}m`
}
