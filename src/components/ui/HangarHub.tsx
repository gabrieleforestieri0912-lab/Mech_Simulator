import { useMemo } from 'react'
import { BAY_LAYOUTS, bayLabel } from '@/data/bays'
import { DRONES, SHIP_LEVELS, SHIP_NAME, getPilot, levelOf } from '@/data/crew'
import { useFieldStore } from '@/field/fieldState'
import { MAPS, missionOf } from '@/field/missions'
import { formatDecimal } from '@/lib/format'
import { WORLD_SCALE } from '@/lib/scale'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { SQUAD_HOLD, bayBlock, formatSimSpan, useCompanyStore, type CompanyView } from '@/store/useCompanyStore'
import { pilotOfBay, useCrewStore } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import type { BayState } from '@/types/mecha'
import { PerfMeter } from './PerfMeter'
import { KeyHint } from './primitives'

/* ============================================================================
 * Vista dell'hangar
 * I sei mech sono la scena; attorno sta tutto quello che si può fare senza
 * sceglierne uno: a sinistra l'officina e gli acquisti, a destra chi va in
 * missione e con che appoggi, in basso la fila dei mech e la partenza. Ogni
 * voce dice lo stato di quel reparto, non solo il suo nome.
 * ========================================================================== */

function Tile({ view, title, fact, alert = false }: { view: CompanyView; title: string; fact: string; alert?: boolean }) {
  const setView = useCompanyStore((state) => state.setView)
  return (
    <button type="button" className="hub-tile" data-alert={alert} onClick={() => setView(view)}>
      <span className="hub-tile-title">{title}</span>
      <span className="hub-tile-fact">{fact}</span>
    </button>
  )
}

function Plate({ bay }: { bay: BayState }) {
  const setActiveBay = useHangarStore((state) => state.setActiveBay)
  const active = useHangarStore((state) => state.activeBay === bay.id)
  const wear = useCompanyStore((state) => state.wear[bay.id])
  const jobs = useCompanyStore((state) => state.jobs)
  const clock = useCompanyStore((state) => state.clock)
  useCrewStore((state) => state.revision)
  const level = useMemo(() => computeBuildLevel(bay.loadout), [bay.loadout])
  const height = useMemo(() => computeBuildStats(bay.loadout).height * WORLD_SCALE, [bay.loadout])
  const pilot = getPilot(pilotOfBay(bay.id))
  const blocked = bayBlock(bay.id, wear, jobs, clock)
  const empty = wear?.status === 'empty'

  return (
    <button type="button" className="hub-plate" data-active={active} data-blocked={Boolean(blocked)} onClick={() => setActiveBay(bay.id)} title={`${bay.loadout.callsign}: ${blocked ?? 'apri la scheda'}`}>
      <span className="num hub-plate-bay">{bayLabel(bay.id)}</span>
      <span className="hub-plate-name">{empty ? 'Vuota' : bay.loadout.callsign}</span>
      <span className="hub-plate-line">{empty ? wear.never ? 'Compra o importa' : 'Ricostruisci o compra' : `Livello ${level}, ${formatDecimal(height)} m`}</span>
      <span className="hub-plate-line">{blocked ? (wear?.status === 'repairing' ? 'In riparazione' : wear?.status === 'recovering' ? 'In rientro' : wear?.status === 'assess' ? 'Da periziare' : empty ? '' : 'In verniciatura') : pilot ? `${pilot.callsign}` : ''}</span>
    </button>
  )
}

export function HangarHub() {
  const bays = useHangarStore((state) => state.bays)
  const activeBay = useHangarStore((state) => state.activeBay)
  const jobs = useCompanyStore((state) => state.jobs)
  const clock = useCompanyStore((state) => state.clock)
  const wear = useCompanyStore((state) => state.wear)
  const missions = useCompanyStore((state) => state.missions)
  const stock = useCompanyStore((state) => state.stock)
  const requestMission = useCompanyStore((state) => state.requestMission)
  const pilots = useCrewStore((state) => state.pilots)
  const bayDrones = useCrewStore((state) => state.bayDrones)
  const droneStock = useCrewStore((state) => state.droneStock)
  const shipLevel = useCrewStore((state) => state.shipLevel)
  const mode = useFieldStore((state) => state.war)
  const map = useFieldStore((state) => state.map)

  const work = jobs.filter((job) => job.kind !== 'delivery' && job.kind !== 'upgrade')
  const next = [...work].sort((a, b) => a.end - b.end)[0]
  const toAssess = Object.values(wear).filter((entry) => entry?.status === 'assess').length
  const upgrades = jobs.filter((job) => job.kind === 'upgrade')
  const deliveries = jobs.filter((job) => job.kind === 'delivery').length
  const stocked = Object.values(stock).reduce((sum, count) => sum + count, 0)
  const hired = Object.keys(pilots)
  const best = Math.max(...hired.map((id) => levelOf(pilots[id].xp)))
  const mounted = Object.values(bayDrones).filter(Boolean)
  const free = droneStock.repair + droneStock.gun + droneStock.shield
  const won = missions.filter((mission) => mission.result === 'won').length
  const bay = bays[activeBay - 1]
  const squad = useRoomStore((state) => state.status !== 'off')
  const blocked = bayBlock(activeBay, wear[activeBay], jobs, clock) ?? (squad ? SQUAD_HOLD : null)

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 top-[112px] z-20">
      <nav className="hub-rail left-0" aria-label="Officina e acquisti">
        <Tile
          view="workshop"
          title="Officina"
          alert={toAssess > 0}
          fact={toAssess > 0 ? `${toAssess} ${toAssess === 1 ? 'mech aspetta' : 'mech aspettano'} la perizia` : next ? `${work.length} ${work.length === 1 ? 'lavoro' : 'lavori'}, il primo fra ${formatSimSpan(next.end - clock)}` : `Ferma, ${stocked} ${stocked === 1 ? 'modulo' : 'moduli'} in magazzino`}
        />
        <Tile view="upgrades" title="Potenziamenti" fact={upgrades.length > 0 ? `${upgrades.length} sul banco, fra ${formatSimSpan(Math.min(...upgrades.map((job) => job.end)) - clock)}` : 'Pezzi fino al livello 6'} />
        <Tile view="market" title="Mercato" fact={deliveries > 0 ? `${deliveries} ${deliveries === 1 ? 'consegna' : 'consegne'} in viaggio` : 'Acciaio, titanio, elettronica'} />
        <Tile view="catalog" title="Catalogo mech" fact="Compra mech finiti, vendi i tuoi" />
        <Tile view="projects" title="Progetti 3D" fact="Importa armi e mech della tua azienda" />
      </nav>

      <nav className="hub-rail right-0" aria-label="Equipaggio e appoggi">
        <Tile view="pilots" title="Piloti" fact={`${hired.length} della casa, il migliore al livello ${best}`} />
        <Tile view="drones" title="Droni" fact={mounted.length > 0 ? `${mounted.length} montati: ${[...new Set(mounted)].map((kind) => DRONES[kind].name).join(', ')}` : free > 0 ? `${free} da montare su un mech` : 'Nessuno: riparazione, armato, scudi'} />
        <Tile view="ship" title="Nave appoggio" fact={`${SHIP_NAME}, livello ${shipLevel}: ${SHIP_LEVELS[shipLevel - 1].shells} granate per salva`} />
        <Tile view="missions" title="Missioni" fact={missions.length > 0 ? `${missions.length} concluse, ${won} riuscite` : 'Nessuna ancora: parti da qui sotto'} />
      </nav>

      <div className="hub-bottom">
        <div className="hub-row hub-tools pointer-events-auto">
          <PerfMeter />
        </div>
        <div className="hub-row hub-plates pointer-events-auto" data-guida="baie">
          {BAY_LAYOUTS.map(({ id }) => (bays[id - 1] ? <Plate key={id} bay={bays[id - 1]} /> : null))}
        </div>
        <div className="relative flex shrink-0">
          {blocked ? <p className="fight-reason">{blocked}</p> : null}
          <button type="button" className="fight pointer-events-auto" data-guida="partenza" disabled={Boolean(blocked)} onClick={() => requestMission(activeBay)}>
          <span className="fight-title">Al combattimento</span>
          <span className="fight-sub">
            {bay?.loadout.callsign}: {missionOf(mode).label.toLowerCase()}, {MAPS[map].place}
          </span>
          <KeyHint>T</KeyHint>
          </button>
        </div>
      </div>
    </div>
  )
}
