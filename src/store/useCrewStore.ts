import { formatCredits } from '@/lib/format'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import {
  DEFAULT_PILOT_ID,
  DRONES,
  MAX_PART_LEVEL,
  MAX_PILOT_LEVEL,
  NO_PERKS,
  PILOTS,
  SHIP_LEVELS,
  SIMULATOR,
  getPilot,
  levelOf,
  missionXp,
  pilotPerks,
  xpForLevel,
  type DroneKind
} from '@/data/crew'
import { setTuning } from '@/data/tuning'
import { missionBus } from '@/field/fieldState'
import type { BayId } from '@/types/mecha'
import { memoriaProtetta, mettiDaParte } from '@/lib/guardiaSalvataggi'
import { VERSIONI, campiBuoni, eNumero, eOggetto, eTesto, migra, voci } from '@/lib/statoSalvato'
import { useCompanyStore } from './useCompanyStore'
import { useHangarStore } from './useHangarStore'

/* ============================================================================
 * Equipaggio: piloti ingaggiati e a chi sono assegnati, livelli dei modelli di
 * pezzo, droni comprati e montati, livello della nave appoggio. La cassa resta
 * quella dell'azienda; i lavori d'officina dei potenziamenti pure.
 * ========================================================================== */

export const CREW_KEY = 'aegis.mechbay.crew.v1'

interface CrewState {
  /** Esperienza dei piloti della casa, per id. Chi non c'è non è stato ingaggiato. */
  pilots: Record<string, { xp: number }>
  /** Pilota per baia; assente = il primo pilota. */
  assignments: Partial<Record<BayId, string>>
  /** Livello dei modelli di pezzo; assente = 1. */
  partLevels: Record<string, number>
  droneStock: Record<DroneKind, number>
  bayDrones: Partial<Record<BayId, DroneKind>>
  shipLevel: number
  /** Sale a ogni cambio che tocca le prestazioni dei mech. */
  revision: number

  hirePilot: (pilotId: string) => void
  assignPilot: (bayId: BayId, pilotId: string) => void
  trainPilot: (pilotId: string) => void
  /** Chiamato dall'officina a lavoro finito. */
  raisePart: (partId: string) => void
  buyDrone: (kind: DroneKind) => void
  setBayDrone: (bayId: BayId, kind: DroneKind | null) => void
  upgradeShip: () => void
}

const notify = (level: 'info' | 'success' | 'warning' | 'critical', message: string) => useHangarStore.getState().notify(level, message)
const credits = () => useCompanyStore.getState().credits
const pay = (amount: number) => useCompanyStore.setState((state) => ({ credits: state.credits - amount }))

export const useCrewStore = create<CrewState>()(
  persist(
    (set, get) => ({
      pilots: { [DEFAULT_PILOT_ID]: { xp: 0 } },
      assignments: {},
      partLevels: {},
      droneStock: { repair: 0, gun: 0, shield: 0 },
      bayDrones: {},
      shipLevel: 1,
      revision: 0,

      hirePilot: (pilotId) => {
        const pilot = getPilot(pilotId)
        if (!pilot || get().pilots[pilotId]) return
        if (credits() < pilot.cost) {
          notify('warning', `Fondi insufficienti per ingaggiare ${pilot.name}: servono ${formatCredits(pilot.cost)}`)
          return
        }
        pay(pilot.cost)
        set((state) => ({ pilots: { ...state.pilots, [pilotId]: { xp: xpForLevel(pilot.startLevel) } } }))
        notify('success', `${pilot.name} «${pilot.callsign}» è della casa: scegli il suo mech qui sotto o dalla schermata del mech`)
      },

      assignPilot: (bayId, pilotId) => {
        const state = get()
        const pilot = getPilot(pilotId)
        if (!pilot || !state.pilots[pilotId]) return
        if (useHangarStore.getState().bays[bayId - 1]?.testMode) {
          notify('warning', 'Il pilota non si cambia a missione in corso')
          return
        }
        const assignments = { ...state.assignments }
        // Solo il primo pilota prova tutti i mech: gli altri ne seguono uno.
        if (pilotId !== DEFAULT_PILOT_ID) for (const id of Object.keys(assignments)) if (assignments[Number(id) as BayId] === pilotId) delete assignments[Number(id) as BayId]
        if (pilotId === DEFAULT_PILOT_ID) delete assignments[bayId]
        else assignments[bayId] = pilotId
        set({ assignments, revision: state.revision + 1 })
      },

      trainPilot: (pilotId) => {
        const state = get()
        const pilot = getPilot(pilotId)
        const record = state.pilots[pilotId]
        if (!pilot || !record) return
        if (levelOf(record.xp) >= SIMULATOR.maxLevel) {
          notify('info', `${pilot.callsign} ha finito quello che il simulatore può insegnare: oltre il livello ${SIMULATOR.maxLevel} si cresce in missione`)
          return
        }
        if (credits() < SIMULATOR.cost) {
          notify('warning', `Fondi insufficienti per il simulatore: servono ${formatCredits(SIMULATOR.cost)}`)
          return
        }
        pay(SIMULATOR.cost)
        award(pilotId, SIMULATOR.xp, 'al simulatore')
      },

      raisePart: (partId) =>
        set((state) => ({ partLevels: { ...state.partLevels, [partId]: Math.min(MAX_PART_LEVEL, (state.partLevels[partId] ?? 1) + 1) }, revision: state.revision + 1 })),

      buyDrone: (kind) => {
        const drone = DRONES[kind]
        if (credits() < drone.cost) {
          notify('warning', `Fondi insufficienti per il drone ${drone.name}: servono ${formatCredits(drone.cost)}`)
          return
        }
        pay(drone.cost)
        set((state) => ({ droneStock: { ...state.droneStock, [kind]: state.droneStock[kind] + 1 } }))
        notify('success', `Drone ${drone.name} consegnato: montalo su un mech dalla sua scheda`)
      },

      setBayDrone: (bayId, kind) => {
        const state = get()
        if (useHangarStore.getState().bays[bayId - 1]?.testMode) {
          notify('warning', 'Il drone non si cambia a missione in corso')
          return
        }
        const current = state.bayDrones[bayId] ?? null
        if (current === kind) return
        const stock = { ...state.droneStock }
        if (kind && stock[kind] < 1) {
          notify('warning', `Nessun drone ${DRONES[kind].name} libero: comprane uno o smontalo da un altro mech`)
          return
        }
        if (current) stock[current] += 1
        if (kind) stock[kind] -= 1
        const bayDrones = { ...state.bayDrones }
        if (kind) bayDrones[bayId] = kind
        else delete bayDrones[bayId]
        set({ droneStock: stock, bayDrones })
      },

      upgradeShip: () => {
        const { shipLevel } = get()
        const next = SHIP_LEVELS[shipLevel]
        if (!next) return
        if (credits() < next.cost) {
          notify('warning', `Fondi insufficienti per la nave appoggio: servono ${formatCredits(next.cost)}`)
          return
        }
        pay(next.cost)
        set({ shipLevel: shipLevel + 1 })
        notify('success', `Nave appoggio al livello ${shipLevel + 1}: ${next.shells} granate per salva`)
      }
    }),
    {
      name: CREW_KEY,
      storage: createJSONStorage(() => memoriaProtetta),
      version: VERSIONI.crew,
      migrate: migra<CrewState>,
      onRehydrateStorage: () => (_stato, errore) => {
        if (errore) mettiDaParte(CREW_KEY)
      },
      partialize: ({ pilots, assignments, partLevels, droneStock, bayDrones, shipLevel }) => ({ pilots, assignments, partLevels, droneStock, bayDrones, shipLevel }),
      merge: (persisted, current) => {
        const saved = campiBuoni('crew', persisted) as Partial<CrewState>
        const pilota = (voce: unknown): voce is { xp: number } => eOggetto(voce) && eNumero(voce.xp)
        const drone = (voce: unknown): voce is DroneKind => eTesto(voce) && voce in DRONES
        return {
          ...current,
          ...saved,
          pilots: { [DEFAULT_PILOT_ID]: { xp: 0 }, ...voci(saved.pilots, pilota) },
          assignments: voci(saved.assignments, eTesto),
          partLevels: voci(saved.partLevels, eNumero),
          bayDrones: voci(saved.bayDrones, drone),
          droneStock: { repair: 0, gun: 0, shield: 0, ...voci(saved.droneStock, eNumero) },
          shipLevel: Math.min(SHIP_LEVELS.length, Math.max(1, saved.shipLevel ?? 1))
        }
      }
    }
  )
)

/** Chi pilota il mech di quella baia. */
export function pilotOfBay(bayId: BayId): string {
  const { assignments, pilots } = useCrewStore.getState()
  const assigned = assignments[bayId]
  return assigned && pilots[assigned] ? assigned : DEFAULT_PILOT_ID
}

export function pilotLevel(pilotId: string): number {
  return levelOf(useCrewStore.getState().pilots[pilotId]?.xp ?? 0)
}

function award(pilotId: string, xp: number, where: string): void {
  const pilot = getPilot(pilotId)
  const state = useCrewStore.getState()
  const record = state.pilots[pilotId]
  if (!pilot || !record || xp <= 0) return
  const before = levelOf(record.xp)
  const total = Math.min(xpForLevel(MAX_PILOT_LEVEL), record.xp + xp)
  const after = levelOf(total)
  useCrewStore.setState({ pilots: { ...state.pilots, [pilotId]: { xp: total } }, revision: state.revision + (after > before ? 1 : 0) })
  if (after > before) notify('success', `${pilot.name} «${pilot.callsign}» sale al livello ${after} ${where}`)
}

// I pezzi dei mech della casa passano da qui: livello del modello e pilota in cabina.
setTuning({
  level: (partId) => useCrewStore.getState().partLevels[partId] ?? 1,
  perks: (pilotId) => {
    const pilot = getPilot(pilotId)
    return pilot ? pilotPerks(pilot.specialty, pilotLevel(pilot.id)) : NO_PERKS
  }
})

/**
 * Ogni mech porta scritto chi lo pilota e a che revisione dell'equipaggio è stato
 * calcolato: così schede e modelli si rifanno da soli quando cambia qualcosa. Un mech
 * in missione si lascia stare: si riallinea al rientro.
 */
function alignBays(): void {
  const { revision } = useCrewStore.getState()
  const hangar = useHangarStore.getState()
  let changed = false
  const bays = hangar.bays.map((bay) => {
    const pilotId = pilotOfBay(bay.id)
    if (bay.testMode || (bay.loadout.pilotId === pilotId && bay.loadout.tune === revision)) return bay
    changed = true
    return { ...bay, loadout: { ...bay.loadout, pilotId, tune: revision } }
  })
  if (changed) useHangarStore.setState({ bays })
}

alignBays()
useHangarStore.subscribe(alignBays)
useCrewStore.subscribe(alignBays)

// Al rientro il pilota che era in cabina prende l'esperienza della missione.
missionBus.on((report) => award(pilotOfBay(report.bayId as BayId), missionXp(report), 'in missione'))

export { PILOTS }
