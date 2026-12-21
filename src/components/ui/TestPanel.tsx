import { useMemo } from 'react'
import { ownPilot } from '@/net/squad'
import { FUEL_CAPACITY, SPARE_KIT, ammoMassOf, loadoutWeapons, roundMass, useFieldStore } from '@/field/fieldState'
import { DIFFICULTIES, MAPS, MISSIONS, missionOf, missionReward, type Difficulty, type MapId } from '@/field/missions'
import { getBayLayout } from '@/data/bays'
import { formatDecimal, formatNumber } from '@/lib/format'
import { computeBuildStats, isPhysicallyUnstable } from '@/lib/stats'
import { bayBlock, useCompanyStore } from '@/store/useCompanyStore'
import { useActiveBay } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import { Dot, KeyHint, Panel, Stat } from './primitives'
import { SquadPanel } from './SquadPanel'

/**
 * Collaudo: avvio e arresto della simulazione fisica, motori, fuoco, stress
 * test e bersaglio corazzato con l'integrità residua.
 */
export function TestPanel() {
  const bay = useActiveBay()
  const bayId = bay.id
  const requestMission = useCompanyStore((state) => state.requestMission)
  const setView = useCompanyStore((state) => state.setView)
  const wear = useCompanyStore((state) => state.wear[bayId])
  const jobs = useCompanyStore((state) => state.jobs)
  const clock = useCompanyStore((state) => state.clock)
  const blocked = bayBlock(bayId, wear, jobs, clock)
  const mode = useFieldStore((state) => state.mode)
  const setMode = useFieldStore((state) => state.setMode)
  const { difficulty, setDifficulty, map, setMap } = useFieldStore()
  const ammoLoad = useFieldStore((state) => state.ammoLoad)
  const setAmmoLoad = useFieldStore((state) => state.setAmmoLoad)
  const fuelLoad = useFieldStore((state) => state.fuelLoad)
  const setFuelLoad = useFieldStore((state) => state.setFuelLoad)
  const spareKits = useFieldStore((state) => state.spareKits)
  const setSpareKits = useFieldStore((state) => state.setSpareKits)
  const { room, status } = useRoomStore()
  // In squadra la missione la sceglie chi ospita.
  const locked = room !== null && (room.started || !ownPilot(room)?.host)
  const tank = FUEL_CAPACITY[getBayLayout(bayId).mechClass]

  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const weapons = useMemo(() => loadoutWeapons(bay.loadout, ammoLoad), [bay.loadout, ammoLoad])
  const ammoMass = ammoMassOf(weapons)
  const cargo = fuelLoad * tank + spareKits * SPARE_KIT.mass
  const total = stats.totalWeight + ammoMass + cargo
  const unstable = isPhysicallyUnstable(stats)
  const critical = stats.warnings.some((warning) => warning.severity === 'critical')

  // In missione il pannello lascia il posto alla plancia.
  if (bay.testMode) return null

  return (
    <Panel title="Collaudo sul campo" subtitle="Area di 1,6 × 1,6 km" className="shrink-0">
      <SquadPanel />
      <p className="label">Missione</p>
      <div className="seg mt-2 grid grid-cols-2" role="radiogroup" aria-label="Tipo di missione">
        {MISSIONS.map((entry) => (
          <button key={entry.id} type="button" role="radio" aria-checked={mode === entry.id} className="seg-item" data-active={mode === entry.id} disabled={locked || (room !== null && entry.id !== 'range')} onClick={() => setMode(entry.id)}>
            {entry.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-label text-fg-3">{missionOf(mode).description}</p>

      <p className="label mt-4">Mappa</p>
      <div className="seg mt-2" role="radiogroup" aria-label="Mappa">
        {(Object.keys(MAPS) as MapId[]).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={map === id} className="seg-item" data-active={map === id} disabled={locked} onClick={() => setMap(id)}>
            {MAPS[id].label}
          </button>
        ))}
      </div>

      {mode === 'range' ? null : (
        <>
          <p className="label mt-4">Difficoltà</p>
          <div className="seg mt-2" role="radiogroup" aria-label="Difficoltà">
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={difficulty === id} className="seg-item" data-active={difficulty === id} disabled={locked} onClick={() => setDifficulty(id)}>
                {DIFFICULTIES[id].label}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="num mt-2 text-label text-fg-3">Paga: {Math.round(missionReward(mode, difficulty) * 100)}% di un collaudo ordinario</p>

      <p className="label mt-4">Carico di munizioni</p>
      <div className="seg mt-2" role="radiogroup" aria-label="Carico di munizioni">
        {LOADS.map((load) => (
          <button key={load} type="button" role="radio" aria-checked={ammoLoad === load} className="seg-item" data-active={ammoLoad === load} onClick={() => setAmmoLoad(load)}>
            {Math.round(load * 100)}%
          </button>
        ))}
      </div>
      <ul className="mt-2 space-y-1">
        {weapons.map((state) => (
          <li key={state.mount} className="flex items-baseline justify-between gap-2 text-label">
            <span className="truncate text-fg-2">{state.weapon.name}</span>
            <span className="num text-fg-3">{Number.isFinite(state.ammo) ? `${state.ammo} colpi · ${formatNumber(Math.round(state.ammo * roundMass(state.weapon)))} kg` : 'lama'}</span>
          </li>
        ))}
      </ul>

      <p className="label mt-4">Carburante</p>
      <div className="seg mt-2" role="radiogroup" aria-label="Carburante">
        {LOADS.map((load) => (
          <button key={load} type="button" role="radio" aria-checked={fuelLoad === load} className="seg-item" data-active={fuelLoad === load} onClick={() => setFuelLoad(load)}>
            {Math.round(load * 100)}%
          </button>
        ))}
      </div>
      <p className="num mt-1 text-label text-fg-3">
        {formatNumber(Math.round(fuelLoad * tank))} t · circa {Math.round((fuelLoad / 0.00155) / 60)} minuti di marcia
      </p>

      <p className="label mt-4">Ricambi per riparazioni in campo</p>
      <div className="seg mt-2" role="radiogroup" aria-label="Kit di ricambi">
        {KITS.map((kits) => (
          <button key={kits} type="button" role="radio" aria-checked={spareKits === kits} className="seg-item" data-active={spareKits === kits} onClick={() => setSpareKits(kits)}>
            {kits === 0 ? 'Nessuno' : `${kits} kit`}
          </button>
        ))}
      </div>
      <p className="num mt-1 text-label text-fg-3">
        {spareKits * SPARE_KIT.plates} lamiere, {spareKits * SPARE_KIT.bolts} bulloni · {formatNumber(spareKits * SPARE_KIT.mass)} t · R tenuto per riparare
      </p>

      <div className="mt-4 grid grid-cols-3 gap-4">
        <Stat label="Massa in missione" value={formatDecimal(total / 1000)} unit="t" />
        <Stat label="Carico" value={String(Math.round((total / Math.max(1, stats.maxLoad)) * 100))} unit="%" status={total > stats.maxLoad ? 'crit' : 'neutral'} />
        <Stat label="Stabilità" value={String(Math.round(stats.stability))} unit="%" status={stats.stability < 58 ? 'crit' : 'neutral'} />
      </div>

      {unstable || critical ? (
        <p className="mt-3 flex items-baseline gap-2 text-label text-fg-2">
          <span className="translate-y-[-1px]">
            <Dot status="crit" />
          </span>
          {critical ? 'La build ha avvisi critici: anche vincendo, il collaudo non sarà certificato.' : 'Build oltre i limiti di stabilità: in campo può cadere.'}
        </p>
      ) : null}

      {blocked ? (
        <div className="mt-4">
          <p className="flex items-baseline gap-2 text-label text-fg-2">
            <span className="translate-y-[-1px]">
              <Dot status="warn" />
            </span>
            {blocked}
          </p>
          <button type="button" onClick={() => setView('workshop')} className="btn mt-3 w-full">
            Apri l'officina
          </button>
        </div>
      ) : status !== 'off' ? null : (
        <button type="button" onClick={() => requestMission(bayId)} className="btn btn-primary btn-lg mt-4 w-full">
          Parti con l'elicottero
          <KeyHint>T</KeyHint>
        </button>
      )}
      <p className="mt-2 text-center text-label text-fg-3">WASD marcia · mouse mira · clic fuoco · 1–4 armi · F tutte · X sgancia · R ripara · V vista · T rientro</p>
    </Panel>
  )
}

const LOADS = [0.25, 0.5, 0.75, 1]
const KITS = [0, 1, 2, 4]
