import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { BAY_IDS, START_BAY, getBayLayout } from '@/data/bays'
import { DEFAULT_LOADOUTS, isStalledRevenant } from '@/data/defaultBays'
import { buyerOffers, offerPrice } from '@/data/mechCatalog'
import { findOffer, senzaProgettiPersi } from '@/data/progetti'
import { RETIRED_PARTS, getMountAvailability, getPart, installBan, normalizeLoadout } from '@/data/partsCatalog'
import {
  BLACKLIST_DAYS,
  DAY,
  HOUR,
  DEFAULT_PENALTY,
  LABOR_RATE,
  LENDERS,
  MARKET,
  SIM_MINUTES_PER_SECOND,
  START_CLEARANCE,
  START_CREDITS,
  START_MATERIALS,
  START_REPUTATION,
  TEST_FEE,
  clearanceFrom,
  earnsTitanLicense,
  missingForClearance,
  titanReason,
  type CertifiedBays,
  lotPrice,
  productionMinutes,
  requiredClearance,
  testReward
} from '@/lib/economy'
import { formatCredits } from '@/lib/format'
import { logMission, type MissionLog } from '@/lib/missionLog'
import { missionBus, useFieldStore, type MissionReport, isLoss } from '@/field/fieldState'
import { closesForAll } from '@/field/mission'
import { missionOf, missionReward } from '@/field/missions'
import { MATERIALS, MATERIAL_IDS, billOf, billValue, formatMaterial, laborHours, type Bill } from '@/lib/production'
import { isWorn, partAt, planRepair, scrapYield, wearFromReport, type WearKey } from '@/lib/repair'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { travel } from '@/lib/passage'
import { PAINT_SCHEMES } from '@/lib/palette'
import type { BayId, EquipSlot, Loadout, MountId, PaintScheme, Part } from '@/types/mecha'
import { MAX_PART_LEVEL, upgradeQuote } from '@/data/crew'
import { useCrewStore } from './useCrewStore'
import { firstFreeMount, hangarGiaSalvato, useHangarStore } from './useHangarStore'
import { licenzaBloccata } from './useLicenzaStore'
import { useRoomStore } from './useRoomStore'
import { depositoRaggruppato } from '@/lib/depositoRaggruppato'
import { memoriaProtetta, mettiDaParte } from '@/lib/guardiaSalvataggi'
import { CHIAVI, VERSIONI, campiBuoni, eNumero, migra, voci } from '@/lib/statoSalvato'

/* ============================================================================
 * Azienda: tempo simulato, cassa, materiali, magazzino dei moduli, lavori in
 * officina, prestiti e collaudi certificati. È il livello che decide se una
 * modifica al mecha si può fare; lo store dell'hangar resta quello che la
 * applica.
 * ========================================================================== */

/** Data simulata dell'apertura dell'officina: lunedì 7 aprile 2031, ore 7. */
export const SIM_EPOCH = new Date(2031, 3, 7, 7, 0).getTime()

export interface Job {
  id: number
  kind: 'production' | 'delivery' | 'recovery' | 'repair' | 'purchase' | 'paint' | 'upgrade'
  label: string
  start: number
  end: number
  partId?: string
  /** Dove montare il modulo appena pronto. */
  install?: { bayId: BayId; slot?: MountId }
  materials?: Partial<Bill>
  /** Baia del mech recuperato, in riparazione o in arrivo. */
  bayId?: BayId
  /** Mech comprato dal catalogo. */
  offerId?: string
  /** Livrea da stendere. */
  paint?: PaintScheme
}

/**
 * Un mech uscito malconcio da una missione. Il ciclo è: la squadra lo recupera,
 * l'officina lo esamina, poi lo ripara oppure lo rottama. Rottamato, la baia
 * resta vuota finché non lo si ricostruisce o non ne arriva uno dal catalogo.
 */
export interface BayWear {
  status: 'recovering' | 'assess' | 'repairing' | 'empty'
  /** Salute di ogni pezzo, da 0 a 1. */
  parts: Partial<Record<WearKey, number>>
  /** Il mech com'era: serve a ricostruirlo se è stato rottamato o venduto. */
  loadout: Loadout
  /** Baia ancora da riempire: qui un mech non c'è mai stato, quindi non c'è nulla da ricostruire. */
  never?: true
}

/** Com'è l'hangar il primo giorno: un solo mech, le altre baie vuote. */
export function startingWear(): Partial<Record<BayId, BayWear>> {
  return Object.fromEntries(BAY_IDS.filter((id) => id !== START_BAY).map((id) => [id, { status: 'empty', parts: {}, loadout: DEFAULT_LOADOUTS[id], never: true }]))
}

export interface Loan {
  id: number
  lenderId: string
  taken: number
  due: number
  /** Crediti da restituire alla scadenza. */
  amountDue: number
  status: 'open' | 'paid' | 'defaulted'
}

export interface TestRecord {
  id: number
  bayId: BayId
  callsign: string
  level: number
  time: number
  passed: boolean
  reason: string
}

export type CompanyView = 'market' | 'workshop' | 'catalog' | 'loans' | 'licenses' | 'missions' | 'pilots' | 'drones' | 'ship' | 'upgrades' | 'projects'

interface CompanyState {
  /** Pannello aziendale aperto, se c'è. Non viene salvato. */
  view: CompanyView | null
  /** Minuti simulati dall'apertura. */
  clock: number
  credits: number
  reputation: number
  clearance: number
  titanLicense: boolean
  /** Missioni superate in tutto, ognuna certificata una volta: il registro dei collaudi è corto, questo no. */
  certified: number
  /** Il miglior livello certificato in ogni baia: non si perde con il registro dei collaudi, che è corto. */
  certifiedBays: CertifiedBays
  materials: Bill
  /** Moduli pronti in magazzino, per id. */
  stock: Record<string, number>
  jobs: Job[]
  loans: Loan[]
  tests: TestRecord[]
  /** Storico delle missioni, dalla più recente. */
  missions: MissionLog[]
  /** Rapporto da mostrare al rientro. Non viene salvato. */
  debrief: number | null
  /** Mech danneggiati, in officina o rottamati, per baia. */
  wear: Partial<Record<BayId, BayWear>>
  /** Fino a quando un'azienda rifiuta prestiti, in minuti simulati. */
  blacklist: Record<string, number>
  nextId: number

  setView: (view: CompanyView | null) => void
  closeDebrief: () => void
  /** Il tempo normale: `seconds` reali diventano minuti simulati, sempre alla stessa velocità. */
  tick: (seconds: number) => void
  /** Porta l'orologio avanti di `hours` ore simulate, eseguendo in ordine lavori e scadenze come il tempo normale. */
  advanceHours: (hours: number) => void
  /** Porta l'orologio al prossimo lavoro finito, consegna o scadenza (usato dalle prove e dal simulatore di carriera, non dall'interfaccia). */
  skipToNextEvent: () => void
  buyLot: (lotId: string) => void
  takeLoan: (lenderId: string) => void
  repayLoan: (loanId: number) => void
  requestInstall: (bayId: BayId, partId: string, slot?: MountId) => void
  /** Smonta un modulo, se il mech è in baia e nessuno ci sta lavorando. */
  requestUnequip: (bayId: BayId, slot: EquipSlot) => void
  requestRestore: (bayId: BayId, source: 'factory' | 'saved') => void
  /**
   * Avvia o termina una missione, se il mech della baia può partire. `squad`: a dare il via è la stanza dei
   * collaboratori (`net/squad.ts`). `practice`: il collaudo di quel mech, invece della battaglia scelta.
   */
  requestMission: (bayId: BayId, squad?: boolean, practice?: boolean) => void
  startRepair: (bayId: BayId) => void
  /** Un pezzo riparato di persona al banco: costa solo i materiali. Falso se non si può. */
  repairByHand: (bayId: BayId, key: WearKey) => boolean
  scrapMech: (bayId: BayId) => void
  rebuildMech: (bayId: BayId) => void
  /** Vende un mech intero a un'azienda: i crediti arrivano subito e la baia resta vuota. */
  sellMech: (bayId: BayId, company: string) => void
  orderMech: (offerId: string, bayId: BayId) => void
  /** Riverniciatura in officina: costa tempo e crediti, il mech resta fermo. */
  requestPaint: (bayId: BayId, paint: PaintScheme) => void
  /** Porta un modello di pezzo al livello successivo: crediti, materiali e ore d'officina. */
  requestUpgrade: (partId: string) => void
}

const notify = (level: 'info' | 'success' | 'warning' | 'critical', message: string) => useHangarStore.getState().notify(level, message)

export function formatSimDate(clock: number, withTime = true): string {
  const date = new Date(SIM_EPOCH + clock * 60_000)
  const day = date.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  if (!withTime) return day
  return `${day}, ${date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`
}

/** Durata simulata in parole: "3 h", "2 giorni e 4 h". */
export function formatSimSpan(minutes: number): string {
  const total = Math.max(0, Math.round(minutes / 60))
  const days = Math.floor(total / 24)
  const hours = total % 24
  if (days === 0) return `${Math.max(1, hours)} h`
  return hours === 0 ? `${days} ${days === 1 ? 'giorno' : 'giorni'}` : `${days} ${days === 1 ? 'giorno' : 'giorni'} e ${hours} h`
}

function partsOf(loadout: Loadout): string[] {
  return [loadout.chassisId, loadout.legsId, loadout.armsId, loadout.reactorId, loadout.electronicsId, ...Object.values(loadout.weapons)].filter((id): id is string => Boolean(id))
}

/** Pezzi che compaiono in `after` più volte che in `before`. */
function surplus(after: string[], before: string[]): string[] {
  const left = [...before]
  return after.filter((id) => {
    const index = left.indexOf(id)
    if (index === -1) return true
    left.splice(index, 1)
    return false
  })
}

function missingMaterials(have: Bill, need: Bill): string[] {
  return MATERIAL_IDS.filter((id) => have[id] + 1e-6 < need[id]).map((id) => `${MATERIALS[id].short} ${formatMaterial(id, need[id] - have[id])}`)
}

function addMaterials(base: Bill, lot: Partial<Bill>, sign = 1): Bill {
  const next = { ...base }
  for (const id of MATERIAL_IDS) next[id] = Math.max(0, next[id] + sign * (lot[id] ?? 0))
  return next
}

/** Se il modulo si può produrre; altrimenti dice solo i requisiti che mancano davvero. */
export function partCanBeProduced(
  part: Part,
  clearance: number,
  titanLicense: boolean,
  certified: number,
  certifiedBays: CertifiedBays,
  reputation: number
): { ok: boolean; reason?: string } {
  const need = requiredClearance(part)
  if (clearance < need) {
    const missing = missingForClearance(need, certifiedBays, certified)
    return { ok: false, reason: `Serve l'accesso di livello ${need}${missing.length > 0 ? `: ${missing.join('; ')}` : ''}` }
  }
  if (part.mechClass === 'titan' && !titanLicense) {
    return { ok: false, reason: titanReason(clearance, reputation, certified) }
  }
  return { ok: true }
}

/**
 * Verniciatura: sverniciatura, fondo e due mani, con la superficie del mech che
 * cresce con la massa. Le armi non si riverniciano: hanno la finitura di fabbrica.
 */
export function paintJob(loadout: Loadout): { hours: number; cost: number } {
  const tons = computeBuildStats(loadout).totalWeight / 1000
  const hours = Math.round(6 + tons * 1.1)
  return { hours, cost: Math.round(hours * LABOR_RATE + tons * 420) }
}

/** Ore della squadra di recupero dopo un'espulsione, e del rientro in elicottero altrimenti. */
const RECOVERY_HOURS = 8
const AIRLIFT_HOURS = 2

/** Entro quanto chi ospita deve ripetere il rientro, che chiude la missione a tutta la squadra. */
const LEAVE_CONFIRM_MS = 3000
let leaveAskedAt = -Infinity

/** Perché con una stanza aperta non si parte da soli. */
export const SQUAD_HOLD = 'In squadra si parte insieme: dichiarati pronto'
/** Avviso quando la partenza è rifiutata perché prova finita o licenza da rinnovare. */
export const LICENZA_RICHIESTA = 'Serve la licenza per partire: inseriscila nella schermata.'

/** Perché il mech della baia non può partire in missione o cambiare pezzi, se non può. */
export function bayBlock(bayId: BayId, wear: BayWear | undefined, jobs: Job[], clock: number): string | null {
  const painting = jobs.find((entry) => entry.kind === 'paint' && entry.bayId === bayId)
  if (painting) return `Il mech è in verniciatura (fra ${formatSimSpan(painting.end - clock)})`
  if (!wear) return null
  const job = jobs.find((entry) => entry.bayId === bayId && (entry.kind === 'recovery' || entry.kind === 'repair'))
  const until = job ? ` (fra ${formatSimSpan(job.end - clock)})` : ''
  if (wear.status === 'recovering') return `La squadra di recupero sta riportando il mech in officina${until}`
  if (wear.status === 'assess') return "Il mech è danneggiato: in officina decidi se ripararlo o rottamarlo"
  if (wear.status === 'repairing') return `Il mech è in riparazione${until}`
  return 'Baia vuota: scegli un mech dal catalogo'
}

/** Perché il mech della baia non si può vendere, se non si può. */
export function saleBlock(bayId: BayId, testing: boolean, { wear, jobs, clock }: Pick<CompanyState, 'wear' | 'jobs' | 'clock'>): string | null {
  if (testing) return 'Il mech è in missione'
  const blocked = bayBlock(bayId, wear[bayId], jobs, clock)
  if (blocked) return blocked
  return BAY_IDS.some((id) => id !== bayId && wear[id]?.status !== 'empty') ? null : "È l'unico mech dell'hangar: prima prendine un altro"
}

/** Un numero finito e non negativo, o 0. */
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0)

/**
 * Missioni superate di un salvataggio: il contatore, se c'è; altrimenti (o se è più basso) i collaudi
 * passati e le missioni vinte ancora nei registri, che sono corti ma non sbagliano.
 */
export function certifiedFrom(saved: Partial<Pick<CompanyState, 'certified' | 'tests' | 'missions'>>): number {
  const passed = (saved.tests ?? []).filter((test) => test.passed).length
  const won = (saved.missions ?? []).filter((log) => log.result === 'won').length
  return Math.max(count(saved.certified), passed, won)
}

/** Il miglior livello certificato per baia: il record salvato, più il massimo dei collaudi passati nel registro. */
export function certifiedBaysFrom(saved: Partial<Pick<CompanyState, 'certifiedBays' | 'tests'>>): CertifiedBays {
  const bays: CertifiedBays = {}
  for (const [id, level] of Object.entries(saved.certifiedBays ?? {})) if (count(level) > 0) bays[Number(id)] = count(level)
  for (const test of saved.tests ?? []) if (test.passed && count(test.level) > 0) bays[test.bayId] = Math.max(bays[test.bayId] ?? 0, count(test.level))
  return bays
}

/** L'orologio scrive al massimo ogni cinque secondi; il resto subito. */
export const scritturaAzienda = depositoRaggruppato<Omit<CompanyState, 'view' | 'debrief'>>({ deposito: () => memoriaProtetta })

// Chiusura, ricarica o finestra nascosta: ciò che aspetta va in memoria prima.
if (typeof window !== 'undefined') {
  for (const evento of ['pagehide', 'beforeunload', 'visibilitychange']) window.addEventListener?.(evento, scritturaAzienda.scrivi)
}

export const useCompanyStore = create<CompanyState>()(
  persist(
    (set, get) => {
      /** Porta l'orologio a `target`, eseguendo in ordine gli eventi che cadono prima. */
      const advanceTo = (target: number) => {
        for (;;) {
          const state = get()
          const nextJob = [...state.jobs].sort((a, b) => a.end - b.end)[0]
          const nextLoan = state.loans.filter((loan) => loan.status === 'open').sort((a, b) => a.due - b.due)[0]
          const jobAt = nextJob && nextJob.end <= target ? nextJob.end : Infinity
          const loanAt = nextLoan && nextLoan.due <= target ? nextLoan.due : Infinity
          if (jobAt === Infinity && loanAt === Infinity) break
          if (jobAt <= loanAt) completeJob(nextJob)
          else settleLoan(nextLoan)
        }
        set({ clock: Math.max(get().clock, target) })
      }

      const completeJob = (job: Job) => {
        // Un mech non si consegna né si riconsegna in una baia che è in missione: aspetta un'ora.
        if ((job.kind === 'purchase' || job.kind === 'repair') && job.bayId && useHangarStore.getState().bays[job.bayId - 1]?.testMode) {
          set((state) => ({ clock: Math.max(state.clock, job.end), jobs: state.jobs.map((entry) => (entry.id === job.id ? { ...entry, end: entry.end + HOUR } : entry)) }))
          return
        }
        // Un mech nuovo aspetta che l'officina finisca con quello che occupa la baia.
        if (job.kind === 'purchase') {
          const busy = get().jobs.filter((entry) => entry.bayId === job.bayId && ['recovery', 'repair', 'paint'].includes(entry.kind))
          if (busy.length > 0) {
            const end = Math.max(...busy.map((entry) => entry.end)) + 1
            set((state) => ({ clock: Math.max(state.clock, job.end), jobs: state.jobs.map((entry) => (entry.id === job.id ? { ...entry, end } : entry)) }))
            return
          }
        }
        set((state) => ({ clock: Math.max(state.clock, job.end), jobs: state.jobs.filter((entry) => entry.id !== job.id) }))
        if (job.kind === 'recovery' && job.bayId) {
          const bayId = job.bayId
          set((state) => {
            const wear = state.wear[bayId]
            return wear ? { wear: { ...state.wear, [bayId]: { ...wear, status: 'assess' } } } : {}
          })
          notify('info', `${job.label}: il mech è in officina e aspetta la perizia`)
          return
        }
        if (job.kind === 'repair' && job.bayId) {
          const bayId = job.bayId
          set((state) => {
            const wear = { ...state.wear }
            delete wear[bayId]
            return { wear }
          })
          notify('success', `${job.label}: il mech è di nuovo operativo in ${getBayLayout(bayId).name}`)
          return
        }
        if (job.kind === 'upgrade' && job.partId) {
          useCrewStore.getState().raisePart(job.partId)
          notify('success', `${job.label}: fatto, vale per ogni esemplare montato o in magazzino`)
          return
        }
        if (job.kind === 'paint' && job.bayId && job.paint) {
          useHangarStore.getState().setPaint(job.bayId, job.paint)
          notify('success', `${job.label}: verniciatura finita`)
          return
        }
        if (job.kind === 'purchase' && job.bayId) {
          const offer = findOffer(job.offerId)
          if (!offer) return
          const bayId = job.bayId
          const hangar = useHangarStore.getState()
          const before = hangar.bays[bayId - 1]
          const worn = get().wear[bayId]
          // Il mech di prima, se c'era ed era intero, torna smontato in magazzino; danneggiato, si rottama.
          // Quello nuovo arriva già montato.
          quietStock = true
          hangar.installLoadout(bayId, { ...offer.loadout, weapons: { ...offer.loadout.weapons } })
          quietStock = false
          set((state) => {
            const stock = { ...state.stock }
            if (before && !worn) for (const id of partsOf(before.loadout)) stock[id] = (stock[id] ?? 0) + 1
            const wear = { ...state.wear }
            delete wear[bayId]
            const scrap = worn?.status === 'assess' ? scrapYield(worn.loadout, worn.parts) : {}
            return { stock, wear, materials: addMaterials(state.materials, scrap) }
          })
          notify('success', `Consegnato il ${offer.model} di ${offer.maker} in ${getBayLayout(bayId).name}`)
          return
        }
        if (job.kind === 'delivery' && job.materials) {
          set((state) => ({ materials: addMaterials(state.materials, job.materials ?? {}) }))
          notify('success', `Consegnato: ${job.label}`)
          return
        }
        if (job.kind === 'production' && job.partId) {
          set((state) => ({ stock: { ...state.stock, [job.partId as string]: (state.stock[job.partId as string] ?? 0) + 1 } }))
          const part = getPart(job.partId)
          const target = job.install
          const bay = target ? useHangarStore.getState().bays[target.bayId - 1] : undefined
          const state = get()
          if (target && bay && !bay.testMode && !bayBlock(target.bayId, state.wear[target.bayId], state.jobs, state.clock)) {
            useHangarStore.getState().equipPart(target.bayId, job.partId, target.slot)
          }
          // Nel frattempo l'attacco può essere stato occupato o smontato: allora il modulo resta in magazzino.
          if (target && bay && useHangarStore.getState().bays[target.bayId - 1].loadout !== bay.loadout) {
            notify('success', `${part?.name ?? 'Modulo'} pronto e montato in ${getBayLayout(target.bayId).name}`)
          } else {
            notify('success', `${part?.name ?? 'Modulo'} pronto in magazzino`)
          }
        }
      }

      const settleLoan = (loan: Loan) => {
        const lender = LENDERS.find((entry) => entry.id === loan.lenderId)
        const state = get()
        set({ clock: Math.max(state.clock, loan.due) })
        if (state.credits >= loan.amountDue) {
          set((current) => ({
            credits: current.credits - loan.amountDue,
            loans: current.loans.map((entry) => (entry.id === loan.id ? { ...entry, status: 'paid' } : entry))
          }))
          notify('info', `Prestito ${lender?.name ?? ''} rimborsato alla scadenza: ${formatCredits(loan.amountDue)}`)
        } else {
          set((current) => ({
            reputation: Math.max(0, current.reputation - DEFAULT_PENALTY),
            loans: current.loans.map((entry) => (entry.id === loan.id ? { ...entry, status: 'defaulted' } : entry)),
            blacklist: { ...current.blacklist, [loan.lenderId]: loan.due + BLACKLIST_DAYS * DAY }
          }))
          notify('critical', `Prestito ${lender?.name ?? ''} insoluto: reputazione −${DEFAULT_PENALTY}, niente prestiti per ${BLACKLIST_DAYS} giorni`)
        }
      }

      /** Apre in officina un lavoro di riparazione o ricostruzione, se materiali e crediti bastano. */
      const beginWorkshopJob = (bayId: BayId, plan: ReturnType<typeof planRepair>, verb: string) => {
        const state = get()
        const wear = state.wear[bayId]
        if (!wear) return
        // I rottami riciclati entrano subito: contano per i materiali del lavoro stesso.
        const available = addMaterials(state.materials, plan.recycled)
        const missing = missingMaterials(available, plan.materials)
        if (missing.length > 0) {
          notify('warning', `${verb} di ${wear.loadout.callsign}: mancano ${missing.join(', ')}. Ordinali al mercato o chiedi un prestito`)
          return
        }
        const labor = plan.hours * LABOR_RATE
        if (state.credits < labor) {
          notify('warning', `Fondi insufficienti per la manodopera: servono ${formatCredits(labor)}`)
          return
        }
        const stock = { ...state.stock }
        for (const line of plan.lines) if (line.fromStock) stock[line.partId] = Math.max(0, (stock[line.partId] ?? 0) - 1)
        const end = state.clock + productionMinutes(Math.max(1, plan.hours))
        set({
          credits: state.credits - labor,
          materials: addMaterials(available, plan.materials, -1),
          stock,
          nextId: state.nextId + 1,
          wear: { ...state.wear, [bayId]: { ...wear, status: 'repairing' } },
          jobs: [...state.jobs, { id: state.nextId, kind: 'repair', label: `${verb} di ${wear.loadout.callsign}`, start: state.clock, end, bayId }]
        })
        notify('info', `${verb} di ${wear.loadout.callsign}: ${plan.hours} ore di lavoro, pronto il ${formatSimDate(end)}`)
      }

      return {
        view: null,
        clock: 0,
        credits: START_CREDITS,
        reputation: START_REPUTATION,
        clearance: START_CLEARANCE,
        titanLicense: false,
        certified: 0,
        certifiedBays: {},
        materials: { ...START_MATERIALS },
        stock: {},
        jobs: [],
        loans: [],
        tests: [],
        missions: [],
        debrief: null,
        wear: hangarGiaSalvato ? {} : startingWear(),
        blacklist: {},
        nextId: 1,

        setView: (view) => set({ view }),
        closeDebrief: () => set({ debrief: null }),

        tick: (seconds) => {
          advanceTo(get().clock + seconds * SIM_MINUTES_PER_SECOND)
        },

        advanceHours: (hours) => {
          if (!(hours > 0)) return
          advanceTo(get().clock + hours * HOUR)
        },

        skipToNextEvent: () => {
          const state = get()
          const times = [...state.jobs.map((job) => job.end), ...state.loans.filter((loan) => loan.status === 'open').map((loan) => loan.due)]
          if (times.length === 0) {
            notify('info', 'Nessun lavoro in corso né scadenze in arrivo')
            return
          }
          advanceTo(Math.min(...times))
        },

        buyLot: (lotId) => {
          const lot = MARKET.find((entry) => entry.id === lotId)
          if (!lot) return
          const price = lotPrice(lot)
          const state = get()
          if (state.credits < price) {
            notify('warning', `Fondi insufficienti: servono ${formatCredits(price)}`)
            return
          }
          const label = `${MATERIALS[lot.material].short} ${formatMaterial(lot.material, lot.amount)} da ${lot.supplier}`
          set({
            credits: state.credits - price,
            nextId: state.nextId + 1,
            jobs: [
              ...state.jobs,
              { id: state.nextId, kind: 'delivery', label, start: state.clock, end: state.clock + lot.leadDays * DAY, materials: { [lot.material]: lot.amount } }
            ]
          })
          notify('info', `Ordinato: ${label}, consegna ${formatSimDate(state.clock + lot.leadDays * DAY, false)}`)
        },

        takeLoan: (lenderId) => {
          const lender = LENDERS.find((entry) => entry.id === lenderId)
          if (!lender) return
          const state = get()
          if (state.reputation < lender.minReputation) {
            notify('warning', `${lender.name} presta solo con reputazione ${lender.minReputation} o più`)
            return
          }
          if ((state.blacklist[lenderId] ?? 0) > state.clock) {
            notify('warning', `${lender.name} non concede prestiti fino al ${formatSimDate(state.blacklist[lenderId], false)}`)
            return
          }
          if (state.loans.some((loan) => loan.lenderId === lenderId && loan.status === 'open')) {
            notify('warning', `C'è già un prestito aperto con ${lender.name}`)
            return
          }
          const lot: Bill = addMaterials({ steel: 0, titanium: 0, electronics: 0, actuators: 0, cells: 0 }, lender.lot)
          const amountDue = Math.round(billValue(lot) * (1 + lender.interest))
          const due = state.clock + lender.termDays * DAY
          set({
            materials: addMaterials(state.materials, lender.lot),
            nextId: state.nextId + 1,
            loans: [...state.loans, { id: state.nextId, lenderId, taken: state.clock, due, amountDue, status: 'open' }]
          })
          notify('info', `Prestito di ${lender.name}: materiali in officina, da restituire ${formatCredits(amountDue)} entro il ${formatSimDate(due, false)}`)
        },

        repayLoan: (loanId) => {
          const state = get()
          const loan = state.loans.find((entry) => entry.id === loanId && entry.status === 'open')
          if (!loan) return
          if (state.credits < loan.amountDue) {
            notify('warning', `Fondi insufficienti per rimborsare: servono ${formatCredits(loan.amountDue)}`)
            return
          }
          const reputation = Math.min(100, state.reputation + 2)
          const licensed = !state.titanLicense && earnsTitanLicense(state.clearance, reputation, state.certified)
          set({
            credits: state.credits - loan.amountDue,
            reputation,
            titanLicense: state.titanLicense || licensed,
            loans: state.loans.map((entry) => (entry.id === loanId ? { ...entry, status: 'paid' } : entry))
          })
          notify('success', `Prestito rimborsato in anticipo: reputazione +2.${licensed ? ' Licenza Titan ottenuta.' : ''}`)
        },

        requestInstall: (bayId, partId, slot) => {
          const part = getPart(partId)
          const hangar = useHangarStore.getState()
          const bay = hangar.bays[bayId - 1]
          if (!part || !bay) return
          if (bay.testMode) {
            notify('warning', 'Termina il collaudo per modificare il mech')
            return
          }
          const blocked = bayBlock(bayId, get().wear[bayId], get().jobs, get().clock)
          if (blocked) {
            notify('warning', blocked)
            return
          }
          if ((part.mechClass ?? 'standard') !== getBayLayout(bayId).mechClass) {
            hangar.equipPart(bayId, partId, slot)
            return
          }
          const place = part.category === 'weapon' ? slot : part.category
          if (place && partAt(bay.loadout, place) === partId) {
            notify('info', `${part.name} è già montato lì`)
            return
          }
          // Prima di pagare produzione e manodopera: una coppia che non sta in piedi non si monta.
          const ban = installBan(bay.loadout, part)
          if (ban) {
            notify('warning', ban)
            return
          }
          // Senza un attacco dove metterla non si paga un'arma: lo store dell'hangar dice perché.
          if (part.category === 'weapon' && !(slot ? getMountAvailability(bay.loadout)[slot] : firstFreeMount(bay.loadout))) {
            hangar.equipPart(bayId, partId, slot)
            return
          }
          const state = get()
          if ((state.stock[partId] ?? 0) > 0) {
            hangar.equipPart(bayId, partId, slot)
            return
          }
          if (state.jobs.some((job) => job.kind === 'production' && job.partId === partId && job.install?.bayId === bayId && job.install.slot === slot)) {
            notify('info', `${part.name} è già in produzione per questa baia`)
            return
          }
          const access = partCanBeProduced(part, state.clearance, state.titanLicense, state.certified, state.certifiedBays, state.reputation)
          if (!access.ok) {
            notify('warning', `${part.name}: ${access.reason}`)
            return
          }
          const bill = billOf(part)
          const missing = missingMaterials(state.materials, bill)
          if (missing.length > 0) {
            notify('warning', `Per produrre ${part.name} mancano ${missing.join(', ')}. Ordinali al mercato o chiedi un prestito`)
            return
          }
          const hours = laborHours(part)
          const labor = hours * LABOR_RATE
          if (state.credits < labor) {
            notify('warning', `Fondi insufficienti per la manodopera: servono ${formatCredits(labor)}`)
            return
          }
          const end = state.clock + productionMinutes(hours)
          set({
            credits: state.credits - labor,
            materials: addMaterials(state.materials, bill, -1),
            nextId: state.nextId + 1,
            jobs: [...state.jobs, { id: state.nextId, kind: 'production', label: part.name, start: state.clock, end, partId, install: { bayId, slot } }]
          })
          notify('info', `${part.name} in produzione: ${hours} ore di lavoro, pronto il ${formatSimDate(end)}`)
        },

        requestUnequip: (bayId, slot) => {
          const blocked = bayBlock(bayId, get().wear[bayId], get().jobs, get().clock)
          if (blocked) notify('warning', blocked)
          else useHangarStore.getState().unequipPart(bayId, slot)
        },

        requestRestore: (bayId, source) => {
          const hangar = useHangarStore.getState()
          const bay = hangar.bays[bayId - 1]
          if (!bay) return
          const blocked = bay.testMode ? 'Termina la missione per cambiare la build' : bayBlock(bayId, get().wear[bayId], get().jobs, get().clock)
          if (blocked) {
            notify('warning', blocked)
            return
          }
          let target: Loadout | null = source === 'factory' ? DEFAULT_LOADOUTS[bayId] : null
          if (source === 'saved') {
            try {
              const raw = window.localStorage.getItem('aegis.mechbay.builds.v1')
              const stored = raw ? (JSON.parse(raw) as Record<string, { loadout: Loadout }>) : {}
              const saved = stored[String(bayId)]?.loadout
              target = saved ? normalizeLoadout({ ...saved, weapons: { ...saved.weapons } }) : null
            } catch {
              target = null
            }
          }
          if (!target) {
            if (source === 'saved') hangar.loadBuild(bayId)
            return
          }
          // Servono in magazzino i pezzi che la build ha e il mecha di oggi no.
          const needed = surplus(partsOf(target), partsOf(bay.loadout))
          const stock = { ...get().stock }
          const missing: string[] = []
          for (const id of needed) {
            if ((stock[id] ?? 0) > 0) stock[id] -= 1
            else missing.push(getPart(id)?.name ?? id)
          }
          if (missing.length > 0) {
            notify('warning', `Mancano in magazzino: ${missing.join(', ')}. Producili dall'arsenale prima di ripristinare`)
            return
          }
          if (source === 'factory') hangar.resetBay(bayId)
          else hangar.loadBuild(bayId)
        },

        requestMission: (bayId, squad = false, practice = false) => {
          const hangar = useHangarStore.getState()
          const bay = hangar.bays[bayId - 1]
          if (!bay) return
          if (!bay.testMode) {
            // A prova finita o licenza da rinnovare non si parte: vale anche per le partenze in squadra e dai pulsanti.
            if (licenzaBloccata()) {
              notify('warning', LICENZA_RICHIESTA)
              return
            }
            if (!squad && useRoomStore.getState().status !== 'off') {
              notify('warning', SQUAD_HOLD)
              return
            }
            const state = get()
            const blocked = bayBlock(bayId, state.wear[bayId], state.jobs, state.clock)
            if (blocked) {
              notify('warning', blocked)
              return
            }
            // Un pannello rimasto aperto coprirebbe la missione.
            set({ view: null })
            if (!squad) useFieldStore.setState(({ war }) => ({ mode: practice ? 'range' : war }))
          } else if (closesForAll() && Date.now() - leaveAskedAt > LEAVE_CONFIRM_MS) {
            leaveAskedAt = Date.now()
            notify('warning', 'Se rientri la missione finisce per tutti: premi ancora T')
            return
          }
          travel(bayId)
        },

        startRepair: (bayId) => {
          const state = get()
          const wear = state.wear[bayId]
          if (!wear || wear.status !== 'assess') return
          const plan = planRepair(wear.loadout, wear.parts, state.stock)
          beginWorkshopJob(bayId, plan, 'Riparazione')
        },

        repairByHand: (bayId, key) => {
          const state = get()
          const wear = state.wear[bayId]
          if (!wear || wear.status !== 'assess') return false
          const [line] = planRepair(wear.loadout, { [key]: wear.parts[key] }, {}).lines
          if (!line || line.action !== 'repair') return false
          const missing = missingMaterials(state.materials, line.materials)
          if (missing.length > 0) {
            notify('warning', `${line.name}: mancano ${missing.join(', ')}. Ordinali al mercato`)
            return false
          }
          const parts = { ...wear.parts, [key]: 1 }
          const next = { ...state.wear }
          if (isWorn(parts)) next[bayId] = { ...wear, parts }
          else delete next[bayId]
          set({ materials: addMaterials(state.materials, line.materials, -1), wear: next })
          notify('success', next[bayId] ? `${line.name} riparato a mano, senza manodopera` : `${wear.loadout.callsign} è di nuovo operativo in ${getBayLayout(bayId).name}`)
          return true
        },

        rebuildMech: (bayId) => {
          const state = get()
          const wear = state.wear[bayId]
          if (!wear || wear.status !== 'empty' || wear.never) return
          const plan = planRepair(wear.loadout, {}, state.stock, true)
          beginWorkshopJob(bayId, plan, 'Ricostruzione')
        },

        scrapMech: (bayId) => {
          const state = get()
          const wear = state.wear[bayId]
          if (!wear || wear.status !== 'assess') return
          const yieldBill = scrapYield(wear.loadout, wear.parts)
          set({ materials: addMaterials(state.materials, yieldBill), wear: { ...state.wear, [bayId]: { ...wear, status: 'empty' } } })
          const recovered = MATERIAL_IDS.filter((id) => yieldBill[id] > 0.01).map((id) => `${MATERIALS[id].short} ${formatMaterial(id, yieldBill[id])}`)
          notify('info', `${wear.loadout.callsign} rottamato e riciclato: ${recovered.join(', ')}. ${getBayLayout(bayId).name} è vuota`)
        },

        sellMech: (bayId, buyer) => {
          const state = get()
          const bay = useHangarStore.getState().bays[bayId - 1]
          const blocked = bay && saleBlock(bayId, bay.testMode, state)
          if (!bay || blocked) {
            if (blocked) notify('warning', blocked)
            return
          }
          const offer = buyerOffers(bay.loadout, state.reputation).find((entry) => entry.company === buyer)
          if (!offer) return
          set({
            credits: state.credits + offer.price,
            wear: { ...state.wear, [bayId]: { status: 'empty', parts: {}, loadout: { ...bay.loadout, weapons: { ...bay.loadout.weapons } } } }
          })
          notify('success', `${bay.loadout.callsign} venduto a ${offer.company} per ${formatCredits(offer.price)}. ${getBayLayout(bayId).name} è vuota`)
        },

        requestPaint: (bayId, paint) => {
          const hangar = useHangarStore.getState()
          const bay = hangar.bays[bayId - 1]
          if (!bay || bay.loadout.paint === paint) return
          const state = get()
          const blocked = bay.testMode ? 'Termina la missione per verniciare il mech' : bayBlock(bayId, state.wear[bayId], state.jobs, state.clock)
          if (blocked) {
            notify('warning', blocked)
            return
          }
          const { hours, cost } = paintJob(bay.loadout)
          if (state.credits < cost) {
            notify('warning', `Fondi insufficienti per la verniciatura: servono ${formatCredits(cost)}`)
            return
          }
          const end = state.clock + productionMinutes(hours)
          const name = PAINT_SCHEMES[paint]?.name ?? paint
          set({
            credits: state.credits - cost,
            nextId: state.nextId + 1,
            jobs: [...state.jobs, { id: state.nextId, kind: 'paint', label: `${bay.loadout.callsign} in ${name.toLowerCase()}`, start: state.clock, end, bayId, paint }]
          })
          notify('info', `Verniciatura di ${bay.loadout.callsign} in ${name.toLowerCase()}: ${hours} ore, pronta il ${formatSimDate(end)}`)
        },

        requestUpgrade: (partId) => {
          const part = getPart(partId)
          if (!part) return
          const state = get()
          const level = useCrewStore.getState().partLevels[partId] ?? 1
          if (level >= MAX_PART_LEVEL) return
          if (state.jobs.some((job) => job.kind === 'upgrade' && job.partId === partId)) {
            notify('info', `${part.name} è già sul banco per il livello ${level + 1}`)
            return
          }
          const quote = upgradeQuote(part, level)
          const missing = missingMaterials(state.materials, quote.materials)
          if (state.credits < quote.credits || missing.length > 0) {
            const lacks = [state.credits < quote.credits ? formatCredits(quote.credits - state.credits) : '', ...missing].filter(Boolean)
            notify('warning', `Per portare ${part.name} al livello ${level + 1} mancano: ${lacks.join(', ')}`)
            return
          }
          const end = state.clock + productionMinutes(quote.hours)
          set({
            credits: state.credits - quote.credits,
            materials: addMaterials(state.materials, quote.materials, -1),
            nextId: state.nextId + 1,
            jobs: [...state.jobs, { id: state.nextId, kind: 'upgrade', label: `${part.name} al livello ${level + 1}`, start: state.clock, end, partId }]
          })
          notify('info', `${part.name} al livello ${level + 1}: ${quote.hours} ore d'officina, pronto il ${formatSimDate(end)}`)
        },

        orderMech: (offerId, bayId) => {
          const offer = findOffer(offerId)
          if (!offer) return
          const state = get()
          const layout = getBayLayout(bayId)
          if (offer.mechClass !== layout.mechClass) {
            notify('warning', offer.mechClass === 'titan' ? 'Un Titan entra solo nella baia Titan' : 'La baia Titan accoglie solo mech di classe Titan')
            return
          }
          if (offer.mechClass === 'titan' && !state.titanLicense) {
            notify('warning', `${offer.maker} vende Titan solo a chi ha la licenza Titan`)
            return
          }
          if (state.jobs.some((job) => job.kind === 'purchase' && job.bayId === bayId)) {
            notify('warning', `C'è già un mech in arrivo per ${layout.name}`)
            return
          }
          const price = offerPrice(offer)
          if (state.credits < price) {
            notify('warning', `Fondi insufficienti: servono ${formatCredits(price)}`)
            return
          }
          const end = state.clock + offer.leadDays * DAY
          set({
            credits: state.credits - price,
            nextId: state.nextId + 1,
            jobs: [...state.jobs, { id: state.nextId, kind: 'purchase', label: `${offer.model} di ${offer.maker}`, start: state.clock, end, bayId, offerId }]
          })
          notify('info', `Ordinato il ${offer.model}: consegna in ${layout.name} il ${formatSimDate(end, false)}`)
        }
      }
    },
    {
      name: CHIAVI.company,
      storage: scritturaAzienda,
      version: VERSIONI.company,
      migrate: migra<CompanyState>,
      // Se l'unione inciampa in qualcosa che il controllo all'avvio non vede, la chiave va da parte lo stesso.
      onRehydrateStorage: () => (_stato, errore) => {
        if (errore) mettiDaParte(CHIAVI.company)
      },
      // Salvataggi di versioni precedenti: i pezzi ritirati diventano quelli che li sostituiscono.
      merge: (persisted, current) => {
        // Primo avvio: niente da unire, resta la partenza con un solo mech.
        if (persisted === undefined) return current
        // Un salvataggio di prima porta ancora la velocità del tempo (pausa, ×10): non esiste più, il tempo corre alla velocità normale.
        const { speed: _speed, ...saved } = campiBuoni('company', persisted) as Partial<CompanyState> & { speed?: unknown }
        const stock: Record<string, number> = {}
        for (const [id, count] of Object.entries(voci(saved.stock, eNumero))) {
          const next = RETIRED_PARTS[id] ?? id
          stock[next] = (stock[next] ?? 0) + count
        }
        const wear: CompanyState['wear'] = {}
        for (const [id, entry] of Object.entries(saved.wear ?? {})) {
          if (entry) wear[Number(id) as BayId] = { ...entry, loadout: senzaProgettiPersi(normalizeLoadout(entry.loadout), DEFAULT_LOADOUTS[Number(id) as BayId]) }
        }
        const jobs = (saved.jobs ?? []).map((job) => (job.partId && RETIRED_PARTS[job.partId] ? { ...job, partId: RETIRED_PARTS[job.partId] } : job))
        // Un salvataggio di prima non contava le missioni superate né il livello per baia: si ricostruiscono dai registri.
        // Un materiale che il salvataggio non conosce (o storto) parte dalla dotazione iniziale: mai NaN.
        const materials = { ...current.materials, ...voci(saved.materials, eNumero) }
        const blacklist = voci(saved.blacklist, eNumero)
        return { ...current, ...saved, materials, blacklist, stock, wear, jobs, certified: certifiedFrom(saved), certifiedBays: certifiedBaysFrom(saved) }
      },
      partialize: (state) => {
        const { view: _view, debrief: _debrief, ...rest } = state
        return rest
      }
    }
  )
)

/* -------------------------------------------------------------------------- */
/* Magazzino e collaudi: ascoltano lo store dell'hangar                       */
/* -------------------------------------------------------------------------- */

interface TestSession {
  bayId: BayId
  settled: boolean
  critical: boolean
  level: number
}

let session: TestSession | null = null
/** Vero mentre un mech arriva o se ne va tutto intero: i suoi pezzi non passano dal magazzino. */
let quietStock = false

useHangarStore.subscribe((state, previous) => {
  if (!useHangarStore.persist.hasHydrated()) return
  const company = useCompanyStore.getState()
  state.bays.forEach((bay, index) => {
    const before = previous.bays[index]
    if (!before) return

    // Ogni pezzo tolto da un mecha torna in magazzino, ogni pezzo montato ne esce.
    if (bay.loadout !== before.loadout && !quietStock) {
      const after = partsOf(bay.loadout)
      const prior = partsOf(before.loadout)
      const removed = surplus(prior, after)
      const added = surplus(after, prior)
      if (removed.length > 0 || added.length > 0) {
        const stock = { ...useCompanyStore.getState().stock }
        for (const id of removed) stock[id] = (stock[id] ?? 0) + 1
        for (const id of added) stock[id] = Math.max(0, (stock[id] ?? 0) - 1)
        useCompanyStore.setState({ stock })
      }
    }

    // Missione avviata: si paga il campo e si apre una sessione.
    if (bay.testMode && !before.testMode) {
      const stats = computeBuildStats(bay.loadout)
      session = {
        bayId: bay.id,
        settled: false,
        critical: stats.warnings.some((warning) => warning.severity === 'critical'),
        level: computeBuildLevel(bay.loadout)
      }
      useCompanyStore.setState({ credits: company.credits - TEST_FEE })
    }
  })
})

/* -------------------------------------------------------------------------- */
/* Fine missione: certificazione, recupero e usura                            */
/* -------------------------------------------------------------------------- */

function record(bayId: BayId, callsign: string, level: number, passed: boolean, reason: string): TestRecord {
  const current = useCompanyStore.getState()
  return { id: current.nextId, bayId, callsign, level, time: current.clock, passed, reason }
}

/** Registra il collaudo e, se è riuscito, paga. Restituisce quanto ha reso. */
function certify(report: MissionReport, active: TestSession, callsign: string): { credits: number; reputation: number } {
  const bayId = report.bayId as BayId
  const current = useCompanyStore.getState()
  const verdict =
    report.result === 'won'
      ? active.critical
        ? { passed: false, reason: 'missione compiuta, ma la build ha avvisi critici' }
        : { passed: true, reason: missionOf(report.mode).success }
      : { passed: false, reason: report.result === 'fallen' ? 'pilota caduto' : report.result === 'withdrawn' ? 'ritirata' : 'pilota espulso' }
  const entry = record(bayId, callsign, active.level, verdict.passed, verdict.reason)
  if (!verdict.passed) {
    useCompanyStore.setState({ tests: [entry, ...current.tests].slice(0, 40), nextId: current.nextId + 1 })
    notify('warning', `Collaudo non certificato: ${verdict.reason}`)
    return { credits: 0, reputation: 0 }
  }
  const titan = getBayLayout(bayId).mechClass === 'titan'
  const reward = testReward(active.level, titan, missionReward(report.mode, report.difficulty))
  const certified = current.certified + 1
  const certifiedBays = { ...current.certifiedBays, [bayId]: Math.max(current.certifiedBays[bayId] ?? 0, active.level) }
  const clearance = clearanceFrom(certifiedBays, current.clearance, certified)
  const reputation = Math.min(100, current.reputation + reward.reputation)
  const titanLicense = current.titanLicense || earnsTitanLicense(clearance, reputation, certified)
  useCompanyStore.setState({
    tests: [entry, ...current.tests].slice(0, 40),
    nextId: current.nextId + 1,
    credits: current.credits + reward.credits,
    materials: addMaterials(current.materials, reward.materials),
    reputation,
    clearance,
    titanLicense,
    certified,
    certifiedBays
  })
  const unlocked = clearance > current.clearance ? ` Accesso salito al livello ${clearance}.` : ''
  const license = titanLicense && !current.titanLicense ? ' Licenza Titan ottenuta.' : ''
  notify('success', `Collaudo certificato: +${formatCredits(reward.credits)}, reputazione +${reward.reputation}.${unlocked}${license}`)
  return { credits: reward.credits, reputation: reward.reputation }
}

missionBus.on((report) => {
  const bayId = report.bayId as BayId
  const bay = useHangarStore.getState().bays[bayId - 1]
  if (!bay) return
  // Una missione interrotta dal pilota non certifica né boccia: conta solo l'usura.
  let earned = { credits: 0, reputation: 0 }
  if (session && session.bayId === bayId && !session.settled && report.result !== 'aborted') {
    session.settled = true
    earned = certify(report, session, bay.loadout.callsign)
  }
  session = null
  // Chi rientra mentre è ancora appeso all'elicottero non ha fatto nessuna missione.
  if (report.duration > 0) {
    const { missions, nextId, clock } = useCompanyStore.getState()
    useCompanyStore.setState({ missions: logMission(missions, report, { id: nextId, callsign: bay.loadout.callsign, time: clock, ...earned }), nextId: nextId + 1, debrief: nextId })
  }

  const parts = wearFromReport(report, bay.loadout)
  // Pilota espulso, caduto o ritirato: parte la squadra di recupero.
  const ejected = isLoss(report.result)
  if (!ejected && !isWorn(parts)) return
  const current = useCompanyStore.getState()
  const hours = ejected ? RECOVERY_HOURS : AIRLIFT_HOURS
  const end = current.clock + hours * HOUR
  useCompanyStore.setState({
    wear: { ...current.wear, [bayId]: { status: 'recovering', parts, loadout: { ...bay.loadout, weapons: { ...bay.loadout.weapons } } } },
    nextId: current.nextId + 1,
    jobs: [
      ...current.jobs,
      { id: current.nextId, kind: 'recovery', label: ejected ? `Recupero di ${bay.loadout.callsign}` : `Rientro di ${bay.loadout.callsign}`, start: current.clock, end, bayId }
    ]
  })
  notify(
    ejected ? 'warning' : 'info',
    ejected
      ? `Squadra di recupero partita per ${bay.loadout.callsign}: i pezzi salvabili arrivano in officina il ${formatSimDate(end)}`
      : `${bay.loadout.callsign} rientra in elicottero con dei danni: in officina il ${formatSimDate(end)}`
  )
})

// Salvataggi con il vecchio REVENANT: si aggiorna, e i pezzi tolti finiscono in magazzino
// dall'iscrizione qui sopra, come in ogni altro smontaggio.
const revenant = useHangarStore.getState().bays[4]
if (revenant && isStalledRevenant(revenant.loadout) && !bayBlock(5, useCompanyStore.getState().wear[5], useCompanyStore.getState().jobs, 0)) {
  const { callsign, paint } = revenant.loadout
  useHangarStore.getState().installLoadout(5, { ...DEFAULT_LOADOUTS[5], callsign, paint })
}
