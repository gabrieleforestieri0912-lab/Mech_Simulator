import { useEffect, useState } from 'react'
import { closesForAll } from '@/field/mission'
import { field, useFieldStore } from '@/field/fieldState'
import { formatNumber } from '@/lib/format'
import type { WeaponPart } from '@/types/mecha'

/* ============================================================================
 * Barra di missione
 * Al posto di baie e materiali d'officina: quello che il mech ha a bordo.
 * Munizioni per tipo, batteria, carburante, lamiere e bulloni per le
 * riparazioni, e il tempo di missione. Si aggiorna quattro volte al secondo.
 * ========================================================================== */

const AMMO_KIND: Record<WeaponPart['weaponClass'], string | null> = {
  ballistic: 'Proiettili',
  missile: 'Missili',
  energy: 'Cariche a energia',
  melee: null,
  shield: null
}

export function MissionBar() {
  const [, setTick] = useState(0)
  const phase = useFieldStore((state) => state.phase)
  useEffect(() => {
    const handle = window.setInterval(() => setTick((value) => value + 1), 250)
    return () => window.clearInterval(handle)
  }, [])

  const player = field.player
  const kinds = new Map<string, { ammo: number; capacity: number }>()
  for (const state of player.weapons) {
    const kind = AMMO_KIND[state.weapon.weaponClass]
    if (!kind || state.ejected) continue
    const entry = kinds.get(kind) ?? { ammo: 0, capacity: 0 }
    entry.ammo += state.ammo
    entry.capacity += state.capacity
    kinds.set(kind, entry)
  }
  const minutes = Math.floor(field.time / 60)
  const seconds = Math.floor(field.time % 60)

  return (
    <div className="resource-bar mission-bar" data-guida="rientro">
      <div className="flex shrink-0 items-center gap-3">
        <span className="num text-label text-fg" title="Tempo di missione">
          {phase === 'drop' ? 'Sgancio' : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`}
        </span>
      </div>
      <dl className="flex min-w-0 items-center gap-5 overflow-hidden">
        {[...kinds.entries()].map(([kind, entry]) => (
          <Gauge key={kind} label={kind} value={`${formatNumber(entry.ammo)} / ${formatNumber(entry.capacity)}`} level={entry.ammo / Math.max(1, entry.capacity)} />
        ))}
        <Gauge label="Batteria" value={`${Math.round(player.battery * 100)}%`} level={player.battery} />
        <Gauge label="Carburante" value={`${Math.round(player.fuel * 100)}%`} level={player.fuel} />
        <Gauge label="Lamiere" value={String(player.plates)} level={player.plates > 0 ? 1 : 0} />
        <Gauge label="Bulloni" value={String(player.bolts)} level={player.bolts >= 8 ? 1 : 0} />
      </dl>
      <span className="shrink-0 text-label text-fg-3">{closesForAll() ? 'T due volte: chiude la missione a tutti' : 'T per abbandonare'}</span>
    </div>
  )
}

function Gauge({ label, value, level }: { label: string; value: string; level: number }) {
  const status = level <= 0.05 ? 'crit' : level < 0.25 ? 'warn' : 'neutral'
  return (
    <div className="flex shrink-0 items-center gap-2">
      <dt className="text-label text-fg-3">{label}</dt>
      <dd className="num text-label" data-status={status}>
        {value}
      </dd>
      <span className="mission-gauge" aria-hidden>
        <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, level))})` }} data-status={status} />
      </span>
    </div>
  )
}
