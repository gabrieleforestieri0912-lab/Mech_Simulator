import { useMemo } from 'react'
import { computeBuildStats, isPhysicallyUnstable } from '@/lib/stats'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import { Dot, Meter, Panel } from './primitives'

/**
 * Controlli di collaudo: avvio/arresto della simulazione Rapier, motori,
 * fuoco, stress test e bersaglio corazzato con integrità in tempo reale.
 */
export function TestPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const toggleTestMode = useHangarStore((state) => state.toggleTestMode)
  const toggleEngine = useHangarStore((state) => state.toggleEngine)
  const triggerFire = useHangarStore((state) => state.triggerFire)
  const triggerStress = useHangarStore((state) => state.triggerStress)
  const resetTarget = useHangarStore((state) => state.resetTarget)

  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const unstable = isPhysicallyUnstable(stats)
  const armed = stats.weaponCount > 0
  const destroyed = bay.targetHp <= 0

  if (!bay.testMode) {
    return (
      <Panel
        title="Collaudo fisico"
        subtitle="Rapier // balistica // stress"
        right={<span className="chip chip-slate">STANDBY</span>}
        className="shrink-0"
        bodyClassName="!px-2.5 !py-2.5"
      >
        <div className="flex items-start gap-2">
          <span className="mt-[3px]">
            <Dot tone={unstable ? 'danger' : 'holo'} />
          </span>
          <p className="text-[10.5px] leading-relaxed text-slate-400/85">
            {unstable
              ? 'La configurazione supera i limiti di stabilità: al via il telaio potrebbe collassare o ribaltarsi. È comunque possibile collaudarla.'
              : 'La configurazione è entro i limiti. Il test attiva gravità, attriti, rinculo e baricentro reali.'}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1">
          <Readout label="STABILITÀ" value={`${Math.round(stats.stability)}%`} danger={stats.stability < 58} />
          <Readout label="CARICO" value={`${Math.round(stats.loadRatio * 100)}%`} danger={stats.isOverweight} />
          <Readout label="ARMI" value={`${stats.weaponCount}`} danger={!armed} />
        </div>
        <button
          type="button"
          onClick={() => toggleTestMode(bayId)}
          className={`btn mt-2 w-full py-2 ${unstable ? 'btn-danger' : 'btn-primary'}`}
        >
          {unstable ? 'Avvia collaudo a rischio' : 'Avvia collaudo fisico'}
          <span className="kbd ml-1">T</span>
        </button>
        <p className="mt-1.5 text-center font-tech text-[8px] uppercase tracking-[0.1em] text-slate-500/60">
          I blocchi di sicurezza impediscono modifiche durante il test
        </p>
      </Panel>
    )
  }

  return (
    <Panel
      title="Collaudo fisico"
      subtitle="Simulazione attiva"
      right={
        <span className="chip chip-danger flex items-center gap-1.5">
          <span className="live-dot" /> LIVE
        </span>
      }
      className="shrink-0 border-danger/30"
      bodyClassName="!px-2.5 !py-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="font-tech text-[9px] uppercase tracking-[0.12em] text-rose-200/80">
          {bay.engineOn ? 'GAIT PROCEDURALE ATTIVO' : 'MOTORI A REGIME MINIMO'}
        </span>
        <button type="button" className="btn btn-ghost px-2 py-1" onClick={() => toggleEngine(bayId)}>
          Motori <span className="kbd ml-1">M</span>
        </button>
      </div>

      <div className="mt-2">
        <Meter
          label="Integrità bersaglio"
          value={bay.targetHp}
          max={1000}
          display={`${Math.round(bay.targetHp)} / 1000`}
          tone={destroyed ? 'danger' : bay.targetHp / 1000 > 0.6 ? 'holo' : 'amber'}
          hint={destroyed ? 'BERSAGLIO NEUTRALIZZATO — sostituire la corazza' : 'Impatto continuo consentito'}
        />
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => triggerFire(bayId)}
          disabled={!armed}
          title={armed ? 'Ciclo di fuoco su tutti gli hardpoint' : 'Nessun armamento installato'}
        >
          Fuoco <span className="kbd">F</span>
        </button>
        <button type="button" className="btn btn-danger" onClick={() => triggerStress(bayId)}>
          Stress <span className="kbd">S</span>
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => resetTarget(bayId)} title="Sostituisci il bersaglio corazzato">
          Target <span className="kbd">R</span>
        </button>
      </div>

      <button type="button" className="btn mt-2 w-full" onClick={() => toggleTestMode(bayId)}>
        Termina collaudo <span className="kbd ml-1">T</span>
      </button>
    </Panel>
  )
}

function Readout({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="border border-slate-500/12 bg-black/30 px-1.5 py-1">
      <p className="font-tech text-[7px] uppercase tracking-[0.1em] text-slate-500/65">{label}</p>
      <p className={`mt-0.5 font-display text-[12px] font-semibold leading-none ${danger ? 'text-danger' : 'text-slate-200'}`}>
        {value}
      </p>
    </div>
  )
}
