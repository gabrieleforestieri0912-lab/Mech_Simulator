import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { BAY_IDS, bayLabel, getBayLayout } from '@/data/bays'
import { DEFAULT_PILOT_ID, DRONES, PILOTS, SPECIALTIES, getPilot, levelOf, pilotSkills } from '@/data/crew'
import { useFieldStore } from '@/field/fieldState'
import { MAPS } from '@/field/missions'
import { sustainedDps } from '@/lib/combat'
import { onTablistKey } from '@/lib/focus'
import { formatDecimal, formatNumber, formatPower, formatTons } from '@/lib/format'
import { WORLD_SCALE } from '@/lib/scale'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { SQUAD_HOLD, bayBlock, useCompanyStore } from '@/store/useCompanyStore'
import { benchBlock, useBenchStore } from '@/store/useBenchStore'
import { useCrewStore } from '@/store/useCrewStore'
import { useGuidaStore } from '@/store/useGuidaStore'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import type { BayId } from '@/types/mecha'
import { BuildPanel } from './BuildPanel'
import { BayUpgrades, DroneSelect, PilotBadge } from './CrewPanels'
import { InventoryPanel } from './InventoryPanel'
import { LoadoutPanel } from './LoadoutPanel'
import { PerfMeter } from './PerfMeter'
import { Dot, KeyHint, Panel, Stat } from './primitives'
import { TestPanel } from './TestPanel'

/* ============================================================================
 * Schermata del mech
 * Scelto un mech, l'hangar sparisce: resta lui, da solo sulla sua piattaforma.
 * A sinistra chi è e chi lo pilota, a destra armi, build, potenziamenti e
 * preparazione della missione, in basso i comandi per muoversi e partire.
 * ========================================================================== */

type Tab = 'loadout' | 'build' | 'upgrade' | 'mission'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'loadout', label: 'Armi' },
  { id: 'build', label: 'Build' },
  { id: 'upgrade', label: 'Potenzia' },
  { id: 'mission', label: 'Missione' }
]

/** L'arsenale sta nello store perché lo apre anche l'officina (magazzino vuoto). */
const useArsenal = create<{ open: boolean }>()(() => ({ open: false }))
export const openArsenal = () => useArsenal.setState({ open: true })

/** Le schede che il percorso guidato può evidenziare. */
const SCHEDA_GUIDA: Partial<Record<Tab, string>> = { build: 'scheda-build', mission: 'scheda-missione' }

function MechCard() {
  const bay = useActiveBay()
  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const level = useMemo(() => computeBuildLevel(bay.loadout), [bay.loadout])
  const dps = useMemo(() => sustainedDps(bay.loadout), [bay.loadout])
  const pilots = useCrewStore((state) => state.pilots)
  const assignments = useCrewStore((state) => state.assignments)
  const assignPilot = useCrewStore((state) => state.assignPilot)
  const drone = useCrewStore((state) => state.bayDrones[bay.id] ?? null)
  const setBayDrone = useCrewStore((state) => state.setBayDrone)
  const setView = useCompanyStore((state) => state.setView)
  const assigned = assignments[bay.id]
  const pilotId = assigned && pilots[assigned] ? assigned : DEFAULT_PILOT_ID
  const pilot = getPilot(pilotId)
  const pilotLevel = levelOf(pilots[pilotId]?.xp ?? 0)
  const layout = getBayLayout(bay.id)
  const critical = stats.warnings.filter((warning) => warning.severity === 'critical')

  return (
    <section className="panel panel-enter pointer-events-auto shrink-0">
      <header className="px-4 pb-3 pt-4">
        <p className="text-label text-fg-3">
          {layout.name}, {bay.loadout.role}
        </p>
        <h2 className="mech-name mt-1">{bay.loadout.callsign}</h2>
        <p className="mt-1 text-label text-fg-2">
          {layout.mechClass === 'titan' ? 'Titan' : 'Classe standard'}, livello {level}, alto {formatDecimal(stats.height * WORLD_SCALE)} m
        </p>
      </header>
      <div className="grid grid-cols-3 gap-x-3 gap-y-4 border-t border-line px-4 py-4">
        <Stat label="Corazza" value={formatNumber(stats.totalArmor)} />
        <Stat label="Danno" value={formatNumber(dps)} unit="/s" />
        <Stat label="Massa" value={formatTons(stats.totalWeight)} status={stats.isOverweight ? 'crit' : 'neutral'} />
        <Stat label="Riserva" value={formatPower(stats.powerBalance)} status={stats.powerDeficit ? 'crit' : 'neutral'} />
        <Stat label="Stabilità" value={String(Math.round(stats.stability))} unit="%" status={stats.stability < 58 ? 'crit' : stats.stability < 75 ? 'warn' : 'neutral'} />
        <Stat label="Armi" value={String(stats.weaponCount)} />
      </div>
      {critical.length > 0 ? (
        <p className="flex items-start gap-2 border-t border-line px-4 py-3 text-label text-crit">
          <span className="mt-[5px]">
            <Dot status="crit" />
          </span>
          {critical[0].message}
        </p>
      ) : null}

      {pilot ? (
        <div className="border-t border-line px-4 py-4">
          <div className="flex items-center gap-3">
            <PilotBadge pilot={pilot} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-ui font-medium text-fg">
                {pilot.name} <span className="font-normal text-fg-2">«{pilot.callsign}»</span>
              </p>
              <p className="text-label text-fg-3">
                {SPECIALTIES[pilot.specialty].name}, livello {pilotLevel}
              </p>
            </div>
          </div>
          <p className="num mt-3 text-label text-fg-2">
            {pilotSkills(pilot.specialty, pilotLevel)
              .filter((skill) => skill.unlocked && skill.value)
              .map((skill) => `${skill.label.toLowerCase()} ${skill.value}`)
              .join(', ')}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <select className="field h-8 min-w-0 flex-1 py-0 text-label" aria-label="Pilota di questo mech" value={pilotId} onChange={(event) => assignPilot(bay.id, event.target.value)}>
              {PILOTS.filter((entry) => pilots[entry.id]).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}, livello {levelOf(pilots[entry.id].xp)}
                </option>
              ))}
            </select>
            <button type="button" className="btn shrink-0" onClick={() => setView('pilots')}>
              Piloti
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
        <span className="min-w-0">
          <span className="block text-label text-fg">Drone di scorta</span>
          <span className="block truncate text-label text-fg-3">{drone ? DRONES[drone].role : 'Nessuno'}</span>
        </span>
        <DroneSelect bayId={bay.id} value={drone} onChange={(kind) => setBayDrone(bay.id, kind)} />
      </div>
    </section>
  )
}

export function MechScreen() {
  const [tab, setTab] = useState<Tab>('loadout')
  const arsenal = useArsenal((state) => state.open)
  const bay = useActiveBay()
  const setActiveBay = useHangarStore((state) => state.setActiveBay)
  const setCameraMode = useHangarStore((state) => state.setCameraMode)
  const toggleDossier = useHangarStore((state) => state.toggleDossier)
  const requestMission = useCompanyStore((state) => state.requestMission)
  const wear = useCompanyStore((state) => state.wear)
  const jobs = useCompanyStore((state) => state.jobs)
  const clock = useCompanyStore((state) => state.clock)
  const map = useFieldStore((state) => state.map)
  const squad = useRoomStore((state) => state.status !== 'off')
  const blocked = bayBlock(bay.id, wear[bay.id], jobs, clock) ?? (squad ? SQUAD_HOLD : null)
  const benchHold = benchBlock(wear[bay.id]?.status)
  // Il percorso guidato guarda quale scheda è aperta.
  useEffect(() => {
    useGuidaStore.getState().setScheda(tab)
    return () => useGuidaStore.getState().setScheda(null)
  }, [tab])
  const step = (by: number) => setActiveBay(BAY_IDS[(BAY_IDS.indexOf(bay.id) + by + BAY_IDS.length) % BAY_IDS.length] as BayId)

  // Le frecce passano al mech accanto, come sfogliare.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.code === 'ArrowLeft') step(-1)
      if (event.code === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main className="pointer-events-none absolute inset-x-3 bottom-3 top-[112px] z-20 flex flex-col gap-3">
      <div className="flex min-h-0 flex-1 items-start justify-between gap-3">
        <aside className="flex h-full min-h-0 w-[340px] shrink-0 flex-col gap-3">
          {arsenal ? (
            <div className="pointer-events-auto flex min-h-0 flex-1 flex-col">
              <InventoryPanel />
            </div>
          ) : (
            <div className="min-h-0 overflow-y-auto">
              <MechCard />
            </div>
          )}
        </aside>

        <aside className="pointer-events-auto flex h-full min-h-0 w-[360px] shrink-0 flex-col gap-2">
          <div className="seg shrink-0" role="tablist" aria-label="Schede del mech" onKeyDown={onTablistKey}>
            {TABS.map((entry) => (
              <button key={entry.id} type="button" role="tab" aria-selected={tab === entry.id} tabIndex={tab === entry.id ? 0 : -1} className="seg-item" data-active={tab === entry.id} data-guida={SCHEDA_GUIDA[entry.id]} onClick={() => setTab(entry.id)}>
                {entry.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'loadout' ? <LoadoutPanel /> : null}
            {tab === 'build' ? <BuildPanel /> : null}
            {tab === 'upgrade' ? (
              <Panel title="Potenzia i pezzi" subtitle="Il livello vale per ogni esemplare del modello" className="shrink-0">
                <BayUpgrades bayId={bay.id} />
              </Panel>
            ) : null}
            {tab === 'mission' ? <TestPanel /> : null}
          </div>
        </aside>
      </div>

      <div className="mech-bar pointer-events-auto">
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-lg" onClick={() => setCameraMode('overview')}>
            Hangar
            <KeyHint>O</KeyHint>
          </button>
          <button type="button" className="btn btn-lg btn-icon" onClick={() => step(-1)} aria-label="Mech precedente" title="Mech precedente">
            ‹
          </button>
          <span className="num w-[26px] text-center text-label text-fg-2">{bayLabel(bay.id)}</span>
          <button type="button" className="btn btn-lg btn-icon" onClick={() => step(1)} aria-label="Mech successivo" title="Mech successivo">
            ›
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-lg" aria-pressed={arsenal} data-active={arsenal} onClick={() => useArsenal.setState({ open: !arsenal })}>
            {arsenal ? 'Chiudi l’arsenale' : 'Arsenale'}
          </button>
          <button type="button" className="btn btn-lg" disabled={benchHold !== null} title={benchHold ?? 'Apri una centralina e aggiusta i circuiti a mano'} onClick={() => useBenchStore.getState().open(bay.id)}>
            Banco
          </button>
          <button type="button" className="btn btn-lg" onClick={toggleDossier}>
            Scheda tecnica
            <KeyHint>D</KeyHint>
          </button>
          <PerfMeter />
        </div>
        <div className="relative flex">
          {blocked ? <p className="fight-reason">{blocked}</p> : null}
          <button type="button" className="fight fight-inline" data-guida="partenza" disabled={Boolean(blocked)} onClick={() => requestMission(bay.id, false, true)}>
          <span className="fight-title">Collaudo</span>
          <span className="fight-sub">
            Pratica con {bay.loadout.callsign}, {MAPS[map].place}
          </span>
          <KeyHint>T</KeyHint>
          </button>
        </div>
      </div>
    </main>
  )
}
