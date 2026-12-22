import { useMemo } from 'react'
import { resolveLoadout } from '@/data/partsCatalog'
import { missingCredits, spendSummary } from '@/lib/conferma'
import { formatCredits, formatDecimal, formatNumber, formatTons } from '@/lib/format'
import { WORLD_SCALE, formatLength } from '@/lib/scale'
import { PAINT_SCHEMES } from '@/lib/palette'
import { computeBuildStats } from '@/lib/stats'
import { confirmSpend, useConfirmStore } from '@/store/useConfirmStore'
import { bayBlock, formatSimSpan, paintJob, useCompanyStore } from '@/store/useCompanyStore'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { PaintScheme, WarningSeverity } from '@/types/mecha'
import { bayRole } from './labels'
import { Divider, Dot, Meta, Meter, Panel, Reason, SectionLabel, Stat, type Status } from './primitives'

const SEVERITY_STATUS: Record<WarningSeverity, Status> = {
  info: 'neutral',
  warning: 'warn',
  critical: 'crit'
}

function paintName(scheme: PaintScheme): string {
  return PAINT_SCHEMES[scheme]?.name ?? scheme
}

/** La build della baia attiva: nome, livrea, carico, energia, cifre e avvisi. */
export function BuildPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const setCallsign = useHangarStore((state) => state.setCallsign)
  const requestPaint = useCompanyStore((state) => state.requestPaint)
  const painting = useCompanyStore((state) => state.jobs.find((job) => job.kind === 'paint' && job.bayId === bay.id))
  const clock = useCompanyStore((state) => state.clock)
  const saveBuild = useHangarStore((state) => state.saveBuild)
  const requestRestore = useCompanyStore((state) => state.requestRestore)

  const credits = useCompanyStore((state) => state.credits)

  // Si chiede conferma solo per ciò che l'azienda accetterebbe; il resto lo spiega lei con il suo avviso.
  const free = () => {
    const { wear, jobs, clock: now } = useCompanyStore.getState()
    return !bay.testMode && !bayBlock(bayId, wear[bayId], jobs, now)
  }
  const askPaint = (scheme: PaintScheme) => {
    const { hours, cost } = paintJob(bay.loadout)
    if (bay.loadout.paint === scheme || !free() || credits < cost) return requestPaint(bayId, scheme)
    confirmSpend(
      cost,
      spendSummary({ title: `Riverniciare in ${paintName(scheme).toLowerCase()}?`, confirmLabel: 'Vernicia', cost, credits, delivery: `${hours} ore di officina`, effects: [`${bay.loadout.callsign} resta fermo finché la verniciatura non è finita`] }),
      () => requestPaint(bayId, scheme)
    )
  }
  const askFactory = () => {
    if (!free()) return requestRestore(bayId, 'factory')
    useConfirmStore.getState().ask({
      title: `Ripristinare ${bay.loadout.callsign} come di fabbrica?`,
      confirmLabel: 'Ripristina',
      rows: [],
      effects: ['I moduli diversi da quelli di fabbrica tornano in magazzino; quelli di fabbrica che mancano si prendono da lì', 'Il nominativo torna quello di fabbrica; la livrea non cambia'],
      onConfirm: () => requestRestore(bayId, 'factory')
    })
  }

  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const { totalCost, moduleCount } = useMemo(() => {
    const resolved = resolveLoadout(bay.loadout)
    const parts = [resolved.chassis, resolved.legs, resolved.arms, resolved.reactor, resolved.electronics, ...Object.values(resolved.weapons)]
    return { totalCost: parts.reduce((sum, part) => sum + (part?.cost ?? 0), 0), moduleCount: parts.filter(Boolean).length }
  }, [bay.loadout])

  const loadStatus: Status = stats.isOverweight ? 'crit' : stats.loadRatio > 0.9 ? 'warn' : 'neutral'
  const stabilityStatus: Status = stats.stability < 58 ? 'crit' : stats.stability < 75 ? 'warn' : 'neutral'
  const balanceStatus: Status = stats.balance < 58 ? 'crit' : stats.balance < 72 ? 'warn' : 'neutral'

  return (
    <Panel
      title="Build"
      subtitle={bayRole(bayId)}
      right={<Meta>{formatCredits(totalCost)}</Meta>}
      className="shrink-0"
    >
      <label className="block">
        <span className="label">Nominativo</span>
        <input
          value={bay.loadout.callsign}
          maxLength={20}
          spellCheck={false}
          onChange={(event) => setCallsign(bayId, event.target.value)}
          className="field mt-2 font-medium"
          aria-label="Nominativo del mech"
        />
      </label>

      <div className="mt-4">
        <SectionLabel right={paintName(bay.loadout.paint)}>Livrea</SectionLabel>
        <div className="mt-2 flex items-center gap-3">
          {(Object.keys(PAINT_SCHEMES) as PaintScheme[]).map((scheme) => {
            const definition = PAINT_SCHEMES[scheme]
            return (
              <button
                key={scheme}
                type="button"
                className="paint-swatch flex overflow-hidden"
                data-active={bay.loadout.paint === scheme}
                aria-pressed={bay.loadout.paint === scheme}
                data-pending={painting?.paint === scheme}
                onClick={() => askPaint(scheme)}
                title={`${paintName(scheme)}: ${paintJob(bay.loadout).hours} ore d'officina, ${formatCredits(paintJob(bay.loadout).cost)}`}
                aria-label={`Livrea ${paintName(scheme)}`}
              >
                <span className="h-full flex-1" style={{ background: definition.primary }} />
                <span className="h-full flex-1" style={{ background: definition.secondary }} />
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-label text-fg-3">
          {painting
            ? `In verniciatura: ${paintName(painting.paint ?? bay.loadout.paint).toLowerCase()}, pronta fra ${formatSimSpan(painting.end - clock)}`
            : `Una livrea nuova: ${paintJob(bay.loadout).hours} ore d'officina, ${formatCredits(paintJob(bay.loadout).cost)}. Le armi tengono la loro finitura`}
        </p>
        {painting ? null : <Reason>{missingCredits(paintJob(bay.loadout).cost, credits)}</Reason>}
      </div>

      <Divider />

      <div className="space-y-4">
        <Meter
          label="Carico sulle gambe"
          value={stats.totalWeight}
          max={Math.max(1, stats.maxLoad)}
          display={`${formatTons(stats.totalWeight)} / ${formatTons(stats.maxLoad)}`}
          status={loadStatus}
          hint={
            stats.isOverweight
              ? `${Math.round((stats.loadRatio - 1) * 100)}% oltre il limite`
              : `Margine ${Math.max(0, Math.round((1 - stats.loadRatio) * 100))}%`
          }
        />
        <Meter
          label="Energia assorbita"
          value={stats.powerDraw}
          max={Math.max(0.1, stats.powerOutput)}
          display={`${formatDecimal(stats.powerDraw)} / ${formatDecimal(stats.powerOutput)} MW`}
          status={stats.powerDeficit ? 'crit' : 'neutral'}
          hint={
            stats.powerDeficit
              ? `Deficit ${formatDecimal(Math.abs(stats.powerBalance))} MW`
              : `Riserva ${formatDecimal(stats.powerBalance)} MW`
          }
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-4">
        <Stat label="Stabilità" value={String(Math.round(stats.stability))} unit="%" status={stabilityStatus} />
        <Stat label="Equilibrio" value={String(Math.round(stats.balance))} unit="%" status={balanceStatus} />
        <Stat label="Corazza" value={formatNumber(stats.totalArmor)} />
        <Stat label="Rinculo" value={formatDecimal(stats.totalRecoil / 1000)} unit="kN·s" />
        <Stat label="Altezza" value={formatNumber(stats.height * WORLD_SCALE)} unit="m" />
        <Stat label="Moduli" value={String(moduleCount)} />
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <span className="label">Baricentro</span>
        <span className="num text-label text-fg-2">
          X {formatLength(stats.com[0])} · Z {formatLength(stats.com[2])}
        </span>
      </div>

      <Divider />

      <SectionLabel right={stats.warnings.length === 0 ? undefined : String(stats.warnings.length)}>Avvisi</SectionLabel>
      {stats.warnings.length === 0 ? (
        <p className="mt-2 text-label text-fg-2">Nessun avviso, la build è nei limiti</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {stats.warnings.map((warning) => (
            <li key={warning.id} className="flex items-baseline gap-2 text-label text-fg-2">
              <span className="translate-y-[-1px]">
                <Dot status={SEVERITY_STATUS[warning.severity]} />
              </span>
              <span className={warning.severity === 'critical' ? 'text-fg' : undefined}>{warning.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" className="btn" onClick={() => saveBuild(bayId)} title="Salva la build su questo computer">
          Salva
        </button>
        <button type="button" className="btn" onClick={() => requestRestore(bayId, 'saved')} title="Carica l'ultima build salvata per questa baia">
          Carica
        </button>
        <button type="button" className="btn" onClick={askFactory} title="Torna alla configurazione di fabbrica">
          Ripristina
        </button>
      </div>
    </Panel>
  )
}
