import { useMemo } from 'react'
import { resolveLoadout } from '@/data/partsCatalog'
import { formatNumber, formatTons } from '@/lib/format'
import { PAINT_SCHEMES } from '@/lib/palette'
import { computeBuildStats } from '@/lib/stats'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { PaintScheme, WarningSeverity } from '@/types/mecha'
import { Divider, Meter, Panel, StatCell } from './primitives'

const SEVERITY_META: Record<WarningSeverity, { label: string; className: string; dot: string }> = {
  info: { label: 'INFO', className: 'border-cyan-400/25 bg-cyan-400/[0.05] text-cyan-200/85', dot: '#7dd3fc' },
  warning: { label: 'ATTENZIONE', className: 'border-amber-400/30 bg-amber-400/[0.06] text-amber-200/90', dot: '#fbbf24' },
  critical: { label: 'CRITICO', className: 'border-danger/35 bg-danger/[0.08] text-rose-200/90', dot: '#f87171' }
}

/** Riepilogo tecnico della build: identità, livrea, masse, energia e anomalie. */
export function BuildPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const setCallsign = useHangarStore((state) => state.setCallsign)
  const setPaint = useHangarStore((state) => state.setPaint)
  const saveBuild = useHangarStore((state) => state.saveBuild)
  const loadBuild = useHangarStore((state) => state.loadBuild)
  const resetBay = useHangarStore((state) => state.resetBay)

  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const totalCost = useMemo(() => {
    const resolved = resolveLoadout(bay.loadout)
    const parts = [resolved.chassis, resolved.legs, resolved.arms, resolved.reactor, ...Object.values(resolved.weapons)]
    return parts.reduce((sum, part) => sum + (part?.cost ?? 0), 0)
  }, [bay.loadout])

  const criticalCount = stats.warnings.filter((warning) => warning.severity === 'critical').length

  return (
    <Panel
      title="Build attiva"
      subtitle={`${bay.loadout.role} // BAY ${String(bayId).padStart(2, '0')}`}
      right={
        <span className={`chip ${criticalCount > 0 ? 'chip-danger' : 'chip-amber'}`}>
          {stats.weaponCount} ARMI
        </span>
      }
      className="shrink-0"
      bodyClassName="!px-2.5 !py-2.5"
    >
      {/* Identità ----------------------------------------------------------- */}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="section-label">Callsign</span>
          <input
            value={bay.loadout.callsign}
            maxLength={20}
            spellCheck={false}
            onChange={(event) => setCallsign(bayId, event.target.value)}
            className="mt-1 w-full border border-slate-500/25 bg-black/40 px-2 py-1.5 font-display text-[14px] font-semibold uppercase tracking-[0.14em] text-slate-100 transition-colors focus:border-holo/60 focus:outline-none"
            aria-label="Callsign del mecha"
          />
        </label>
        <div className="shrink-0 border border-slate-500/15 bg-black/30 px-2 py-1.5 text-right">
          <p className="font-tech text-[7.5px] uppercase leading-none tracking-[0.14em] text-slate-500/70">COSTO</p>
          <p className="mt-1 font-display text-[13px] font-semibold leading-none text-amber-200">
            {formatNumber(totalCost)} <span className="font-tech text-[8px] font-normal text-slate-500">CR</span>
          </p>
        </div>
      </div>

      {/* Livrea ------------------------------------------------------------ */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="section-label">Livrea</span>
        <span className="font-tech text-[8px] uppercase tracking-[0.12em] text-slate-500/70">
          {PAINT_SCHEMES[bay.loadout.paint]?.name ?? 'GUNMETAL'}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        {(Object.keys(PAINT_SCHEMES) as PaintScheme[]).map((scheme) => {
          const definition = PAINT_SCHEMES[scheme]
          return (
            <button
              key={scheme}
              type="button"
              className="paint-swatch"
              data-active={bay.loadout.paint === scheme}
              onClick={() => setPaint(bayId, scheme)}
              title={definition.name}
              aria-label={`Livrea ${definition.name}`}
              style={{
                background: `linear-gradient(135deg, ${definition.primary} 0%, ${definition.primary} 44%, ${definition.secondary} 46%, ${definition.secondary} 100%)`,
                borderColor: bay.loadout.paint === scheme ? definition.glow : undefined
              }}
            />
          )
        })}
      </div>

      <Divider />

      {/* Bilanciamento ------------------------------------------------------ */}
      <div className="space-y-2.5">
        <Meter
          label="Carico strutturale"
          value={stats.totalWeight}
          max={Math.max(1, stats.maxLoad)}
          display={`${formatTons(stats.totalWeight)} / ${formatTons(stats.maxLoad)}`}
          tone={stats.isOverweight ? 'danger' : stats.loadRatio > 0.9 ? 'amber' : 'holo'}
          hint={stats.isOverweight ? 'Oltre il limite delle gambe' : `Margine ${Math.max(0, Math.round((1 - stats.loadRatio) * 100))}%`}
        />
        <Meter
          label="Bilancio energetico"
          value={stats.powerDraw}
          max={Math.max(0.1, stats.powerOutput)}
          display={`${stats.powerDraw.toFixed(1)} / ${stats.powerOutput.toFixed(1)} MW`}
          tone={stats.powerDeficit ? 'danger' : 'ice'}
          hint={stats.powerDeficit ? `Deficit ${Math.abs(stats.powerBalance).toFixed(1)} MW` : `Riserva ${stats.powerBalance.toFixed(1)} MW`}
        />
        <div className="grid grid-cols-2 gap-2">
          <Meter
            label="Stabilità"
            value={stats.stability}
            max={100}
            display={`${Math.round(stats.stability)}%`}
            tone={stats.stability < 58 ? 'danger' : stats.stability < 75 ? 'amber' : 'holo'}
            height={5}
          />
          <Meter
            label="Baricentro"
            value={stats.balance}
            max={100}
            display={`${Math.round(stats.balance)}%`}
            tone={stats.balance < 58 ? 'danger' : stats.balance < 72 ? 'amber' : 'holo'}
            height={5}
          />
        </div>
      </div>

      {/* Numeri chiave ----------------------------------------------------- */}
      <div className="mt-2 grid grid-cols-3 gap-1">
        <StatCell label="Massa" value={formatTons(stats.totalWeight)} />
        <StatCell label="Corazza" value={formatNumber(stats.totalArmor)} tone="ice" />
        <StatCell label="Rinculo" value={formatNumber(stats.totalRecoil)} unit="Ns" tone="amber" />
        <StatCell label="Altezza" value={stats.height.toFixed(1)} unit="m" />
        <StatCell label="Com" value={`${stats.com[0].toFixed(2)} / ${stats.com[2].toFixed(2)}`} unit="m" tone="slate" />
        <StatCell label="Moduli" value={`${4 + stats.weaponCount}`} unit="pz" tone="holo" />
      </div>

      {/* Anomalie ---------------------------------------------------------- */}
      <div className="mt-2.5">
        <div className="flex items-center justify-between">
          <span className="section-label">Diagnostica</span>
          <span className="font-tech text-[8px] uppercase tracking-[0.1em] text-slate-500/70">
            {stats.warnings.length === 0 ? 'NOMINALE' : `${stats.warnings.length} EVENTI`}
          </span>
        </div>
        <div className="mt-1 space-y-1">
          {stats.warnings.length === 0 ? (
            <p className="border border-holo/15 bg-holo/[0.04] px-2 py-1.5 font-tech text-[8.5px] uppercase tracking-[0.08em] text-holo/75">
              Tutti i parametri entro i limiti operativi.
            </p>
          ) : (
            stats.warnings.slice(0, 4).map((warning) => {
              const meta = SEVERITY_META[warning.severity]
              return (
                <div
                  key={warning.id}
                  className={`flex items-start gap-1.5 border px-2 py-1 ${meta.className}`}
                  title={warning.message}
                >
                  <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: meta.dot }} />
                  <div className="min-w-0">
                    <span className="font-tech text-[7px] uppercase tracking-[0.12em] opacity-70">{meta.label}</span>
                    <p className="text-[9.5px] leading-snug">{warning.message}</p>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Azioni ------------------------------------------------------------ */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button type="button" className="btn" onClick={() => saveBuild(bayId)} title="Salva la build in locale">
          Salva
        </button>
        <button type="button" className="btn" onClick={() => loadBuild(bayId)} title="Carica la build salvata">
          Carica
        </button>
        <button type="button" className="btn btn-danger" onClick={() => resetBay(bayId)} title="Ripristina la configurazione di fabbrica">
          Reset
        </button>
      </div>
    </Panel>
  )
}
