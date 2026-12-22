import { useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { ALL_MOUNTS, MOUNT_LABELS, getMountAvailability, getPart, getWeapon } from '@/data/partsCatalog'
import { formatDecimal, formatTons, formatNumber } from '@/lib/format'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { EquipSlot, MountId } from '@/types/mecha'
import { Thumb } from '../thumbs/Thumb'
import { readPartDrag } from './drag'
import { CloseIcon, PlusIcon } from './icons'
import { WEAPON_CLASS_LABEL, makerName } from './labels'
import { Divider, Meta, Panel, SectionLabel, Tier } from './primitives'

type CoreCategory = 'chassis' | 'legs' | 'arms' | 'reactor' | 'electronics'

const CORE_SLOTS: Array<{ slot: EquipSlot; category: CoreCategory; label: string }> = [
  { slot: 'chassis', category: 'chassis', label: 'Telaio' },
  { slot: 'legs', category: 'legs', label: 'Gambe' },
  { slot: 'arms', category: 'arms', label: 'Braccia' },
  { slot: 'reactor', category: 'reactor', label: 'Reattore' },
  { slot: 'electronics', category: 'electronics', label: 'Elettronica' }
]

const CORE_IDS: Record<CoreCategory, 'chassisId' | 'legsId' | 'armsId' | 'reactorId' | 'electronicsId'> = {
  chassis: 'chassisId',
  legs: 'legsId',
  arms: 'armsId',
  reactor: 'reactorId',
  electronics: 'electronicsId'
} as const

/**
 * Montaggio: i quattro moduli primari (telaio, gambe, braccia, reattore) e i
 * quattro hardpoint. Ogni hardpoint accetta un'arma trascinata dall'arsenale.
 */
export function LoadoutPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const setCategory = useHangarStore((state) => state.setInventoryCategory)
  const requestInstall = useCompanyStore((state) => state.requestInstall)
  const requestUnequip = useCompanyStore((state) => state.requestUnequip)
  const pushLog = useHangarStore((state) => state.pushLog)
  const [dropMount, setDropMount] = useState<MountId | null>(null)

  const mountAvailable = useMemo(() => getMountAvailability(bay.loadout), [bay.loadout])
  const weaponCount = ALL_MOUNTS.filter((mount) => Boolean(bay.loadout.weapons[mount])).length
  const chassis = getPart(bay.loadout.chassisId)

  const handleDrop = (event: DragEvent<HTMLElement>, mount: MountId) => {
    event.preventDefault()
    setDropMount(null)
    const partId = readPartDrag(event)
    if (!partId) return
    if (partId === bay.loadout.weapons[mount]) return
    requestInstall(bayId, partId, mount)
  }

  const activate = (mount: MountId) => {
    if (!mountAvailable[mount]) {
      pushLog('warning', `${MOUNT_LABELS[mount].label}: installa prima le braccia`)
      return
    }
    if (bay.loadout.weapons[mount]) requestUnequip(bayId, mount)
    else setCategory('weapon')
  }

  return (
    <Panel title="Montaggio" right={<Meta>{weaponCount} / 4 armi</Meta>} className="shrink-0">
      <SectionLabel>Moduli primari</SectionLabel>
      <div className="mt-2 space-y-1">
        {CORE_SLOTS.map(({ slot, category, label }) => {
          const part = getPart(bay.loadout[CORE_IDS[category]])
          return (
            <div key={slot} className="flex items-stretch gap-1">
              <button
                type="button"
                onClick={() => setCategory(category)}
                className="row row-action flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2 text-left"
                title={part ? `${part.name}: apri ${label.toLowerCase()} nell'arsenale` : `Scegli ${label.toLowerCase()} dall'arsenale`}
              >
                <Thumb subject={part ? { kind: 'part', partId: part.id } : null} alt={part?.name ?? label} className="h-9 w-12 shrink-0" />
                {/* Il tipo sopra il nome: di fianco toglierebbe al nome metà della riga. */}
                <span className="min-w-0 flex-1">
                  <span className="label block">{label}</span>
                  <span className={`line-clamp-2 text-body ${part ? 'font-medium text-fg' : 'text-crit'}`}>{part ? part.name : 'Non installato'}</span>
                </span>
                {part ? <Tier tier={part.tier} /> : null}
              </button>
              {category === 'arms' && part ? (
                <button
                  type="button"
                  onClick={() => requestUnequip(bayId, 'arms')}
                  className="btn btn-quiet btn-icon h-12 w-9"
                  title="Smonta le braccia"
                  aria-label="Smonta le braccia"
                >
                  <CloseIcon />
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <Divider />

      <SectionLabel>Hardpoint</SectionLabel>
      <div className="mt-2 space-y-1" data-guida="attacchi">
        {ALL_MOUNTS.map((mount) => {
          const weapon = getWeapon(bay.loadout.weapons[mount] ?? null)
          const available = mountAvailable[mount]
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
              onClick={() => activate(mount)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  activate(mount)
                }
              }}
              className="row row-action hardpoint-row flex min-h-12 cursor-pointer items-center gap-3 px-2"
              title={
                available
                  ? weapon
                    ? `${weapon.name}: clic per smontare`
                    : "Hardpoint libero: trascina un'arma o fai clic per aprire le armi"
                  : 'Hardpoint non disponibile senza braccia'
              }
            >
              <Thumb subject={weapon ? { kind: 'part', partId: weapon.id } : null} alt={weapon?.name ?? MOUNT_LABELS[mount].label} className="h-9 w-12 shrink-0" />
              <span className="label w-16 shrink-0">{MOUNT_LABELS[mount].short}</span>
              <div className="min-w-0 flex-1">
                <p className={`line-clamp-2 text-body ${weapon ? 'font-medium text-fg' : 'text-fg-3'}`}>
                  {weapon ? weapon.name : available ? 'Libero' : 'Servono le braccia'}
                </p>
                {weapon ? (
                  <p className="num text-meta text-fg-3">
                    {WEAPON_CLASS_LABEL[weapon.weaponClass]} · danno {formatNumber(weapon.damage)} · {formatDecimal(weapon.rateOfFire)}/s
                  </p>
                ) : null}
              </div>
              {weapon ? (
                <span className="num shrink-0 text-label text-fg-2">{formatTons(weapon.weight)}</span>
              ) : available ? (
                <span className="text-fg-3">
                  <PlusIcon />
                </span>
              ) : null}
            </div>
          )
        })}
      </div>

      <p className="mt-3 text-label text-fg-3">
        Trascina un&apos;arma su un hardpoint libero. Un clic su un&apos;arma montata la smonta.
      </p>

      {chassis ? (
        <>
          <Divider />
          <div className="flex items-baseline justify-between gap-2">
            <span className="label truncate">Telaio di {makerName(chassis)}</span>
            <span className="num shrink-0 text-label text-fg-2">
              {formatTons(chassis.weight)} · corazza {formatNumber(chassis.armor)}
            </span>
          </div>
        </>
      ) : null}
    </Panel>
  )
}
