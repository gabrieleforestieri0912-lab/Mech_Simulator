import { useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { ALL_MOUNTS, MOUNT_LABELS, getMountPositions, getPart, getWeapon } from '@/data/partsCatalog'
import { formatKg, formatNumber } from '@/lib/format'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { EquipSlot, MountId, Part } from '@/types/mecha'
import { readPartDrag } from './drag'
import { Divider, Panel, TierBadge } from './primitives'

type CoreCategory = 'chassis' | 'legs' | 'arms' | 'reactor'

const CORE_SLOTS: Array<{ slot: EquipSlot; category: CoreCategory; label: string }> = [
  { slot: 'chassis', category: 'chassis', label: 'TELAIO' },
  { slot: 'legs', category: 'legs', label: 'GAMBE' },
  { slot: 'arms', category: 'arms', label: 'BRACCIA' },
  { slot: 'reactor', category: 'reactor', label: 'REATTORE' }
]

const CORE_IDS: Record<CoreCategory, 'chassisId' | 'legsId' | 'armsId' | 'reactorId'> = {
  chassis: 'chassisId',
  legs: 'legsId',
  arms: 'armsId',
  reactor: 'reactorId'
} as const

/**
 * Pannello di assemblaggio: moduli primari (telaio, gambe, braccia, reattore)
 * e i quattro hardpoint. Ogni riga accetta drag & drop dall'arsenale.
 */
export function LoadoutPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const setCategory = useHangarStore((state) => state.setInventoryCategory)
  const equipPart = useHangarStore((state) => state.equipPart)
  const unequipPart = useHangarStore((state) => state.unequipPart)
  const pushLog = useHangarStore((state) => state.pushLog)
  const [dropMount, setDropMount] = useState<MountId | null>(null)

  const mountPositions = useMemo(() => getMountPositions(bay.loadout), [bay.loadout])
  const weaponCount = ALL_MOUNTS.filter((mount) => Boolean(bay.loadout.weapons[mount])).length

  const handleDrop = (event: DragEvent<HTMLElement>, mount: MountId) => {
    event.preventDefault()
    setDropMount(null)
    const partId = readPartDrag(event)
    if (!partId) return
    if (partId === bay.loadout.weapons[mount]) return
    equipPart(bayId, partId, mount)
  }

  return (
    <Panel
      title="Assemblaggio"
      subtitle="Moduli primari // 4 hardpoint"
      right={<span className="chip">{weaponCount} / 4 SLOT</span>}
      className="shrink-0"
      bodyClassName="!px-2.5 !py-2.5"
    >
      {/* Moduli primari ---------------------------------------------------- */}
      <div className="space-y-1">
        {CORE_SLOTS.map(({ slot, category, label }) => {
          const part = getPart(bay.loadout[CORE_IDS[category]])
          const empty = !part
          return (
            <div key={slot} className="flex items-stretch gap-1">
              <button
                type="button"
                onClick={() => setCategory(category)}
                className="group flex min-w-0 flex-1 items-center gap-2 border border-slate-500/15 bg-black/25 px-2 py-1.5 text-left transition-colors hover:border-holo/45 hover:bg-holo/[0.04]"
                title={part ? `${part.name} — ${part.description}` : `Seleziona un modulo ${label.toLowerCase()}`}
              >
                <span className="w-[58px] shrink-0 font-tech text-[8px] uppercase tracking-[0.12em] text-slate-500/75">
                  {label}
                </span>
                <span className={`min-w-0 flex-1 truncate font-display text-[11.5px] font-semibold tracking-[0.04em] ${empty ? 'text-danger/80' : 'text-slate-200'}`}>
                  {part ? part.name : 'NON INSTALLATO'}
                </span>
                {part ? <TierBadge tier={part.tier} /> : <span className="font-tech text-[8px] text-danger/70">!</span>}
              </button>
              {category === 'arms' && part ? (
                <button
                  type="button"
                  onClick={() => unequipPart(bayId, 'arms')}
                  className="shrink-0 border border-danger/30 bg-danger/[0.06] px-2 font-tech text-[11px] text-rose-200/80 transition-colors hover:border-danger/70 hover:text-rose-100"
                  title="Smonta le braccia"
                  aria-label="Smonta le braccia"
                >
                  ×
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <Divider />

      {/* Hardpoint --------------------------------------------------------- */}
      <div className="flex items-center justify-between">
        <span className="section-label">Hardpoint armi</span>
        <span className="font-tech text-[7.5px] uppercase tracking-[0.1em] text-slate-500/65">drop qui</span>
      </div>
      <div className="mt-1 space-y-1">
        {ALL_MOUNTS.map((mount) => {
          const weapon = getWeapon(bay.loadout.weapons[mount] ?? null)
          const available = mountPositions[mount].available
          const hovering = dropMount === mount
          return (
            <div
              key={mount}
              role="button"
              tabIndex={0}
              data-filled={Boolean(weapon)}
              data-drop={hovering ? (available ? 'true' : 'invalid') : undefined}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = available ? 'copy' : 'none'
                setDropMount(mount)
              }}
              onDragLeave={() => setDropMount((current) => (current === mount ? null : current))}
              onDrop={(event) => handleDrop(event, mount)}
              onClick={() => {
                if (!available) {
                  pushLog('warning', `${MOUNT_LABELS[mount].label}: installa prima le braccia.`)
                  return
                }
                if (weapon) unequipPart(bayId, mount)
                else setCategory('weapon')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  if (weapon) unequipPart(bayId, mount)
                  else setCategory('weapon')
                }
              }}
              className="hardpoint-row flex cursor-pointer items-center gap-2 px-2 py-1.5"
              title={
                available
                  ? weapon
                    ? `${weapon.name} — clicca per smontare`
                    : 'Hardpoint libero — trascina un\'arma o clicca per aprire l\'arsenale'
                  : 'Hardpoint non disponibile: serve un modulo braccia'
              }
            >
              <span className="w-[52px] shrink-0 font-tech text-[7.5px] uppercase leading-tight tracking-[0.1em] text-slate-500/75">
                {MOUNT_LABELS[mount].short}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`truncate font-display text-[11px] font-semibold tracking-[0.04em] ${weapon ? 'text-slate-100' : available ? 'text-slate-500/70' : 'text-danger/60'}`}>
                  {weapon ? weapon.name : available ? 'SLOT LIBERO' : 'RICHIEDE BRACCIA'}
                </p>
                {weapon ? (
                  <p className="mt-0.5 truncate font-tech text-[7.5px] uppercase tracking-[0.08em] text-slate-500/70">
                    {weapon.weaponClass.toUpperCase()} // {formatNumber(weapon.damage)} DMG // {weapon.rateOfFire.toFixed(1)}/s
                  </p>
                ) : null}
              </div>
              {weapon ? (
                <span className="shrink-0 font-tech text-[8px] uppercase tracking-[0.08em] text-amber-200/75">
                  {formatKg(weapon.weight)}
                </span>
              ) : (
                <span className={`shrink-0 font-tech text-[13px] leading-none ${available ? 'text-holo/55' : 'text-danger/45'}`}>
                  {available ? '+' : '×'}
                </span>
              )}
            </div>
          )
        })}
      </div>

      <p className="mt-1.5 font-tech text-[8px] uppercase leading-relaxed tracking-[0.08em] text-slate-500/60">
        Trascina un&apos;arma su uno slot libero. Le armi installate tornano nell&apos;arsenale con un clic.
      </p>

      {/* Sintesi equipaggiamento ------------------------------------------ */}
      <PartSummary part={getPart(bay.loadout.chassisId)} label="Telaio" />
    </Panel>
  )
}

function PartSummary({ part, label }: { part: Part | undefined; label: string }) {
  if (!part) return null
  return (
    <div className="mt-2 flex items-center justify-between border-t border-slate-500/10 pt-1.5">
      <span className="font-tech text-[7.5px] uppercase tracking-[0.1em] text-slate-500/60">
        {label} // {part.manufacturer}
      </span>
      <span className="font-tech text-[7.5px] uppercase tracking-[0.1em] text-slate-500/60">
        {formatKg(part.weight)} · {formatNumber(part.armor)} HP
      </span>
    </div>
  )
}
