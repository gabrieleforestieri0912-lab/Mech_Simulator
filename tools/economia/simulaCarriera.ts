/* ============================================================================
 * Carriera simulata con le regole vere (store dell'azienda e dell'hangar).
 *
 * Un utente ipotetico fa una missione dopo l'altra: sceglie ogni volta il
 * mech di livello più alto che può certificare e, se per il livello d'accesso
 * successivo manca un mech adatto, compra dal catalogo il più economico che
 * serve e aspetta la consegna con «Avanti». Non compra altro.
 *
 * Misurati dalle regole vere: missioni, giorni simulati, crediti, reputazione.
 * Assunti dichiarati (non misurabili dal codice): la durata di una missione e
 * il tempo in hangar tra una e l'altra; vedi `DURATA_ASSUNTA`.
 * ========================================================================== */

import type { BayId } from '@/types/mecha'

export type Traguardo = 'livello2' | 'livello3' | 'livello4' | 'titan'

export interface Tappa {
  traguardo: Traguardo
  missioni: number
  /** Giorni simulati dall'apertura dell'officina (con «Avanti» compreso). */
  giorni: number
  /** Minuti reali d'uso, secondo la durata assunta per ogni missione. */
  minuti: number
  crediti: number
  reputazione: number
}

export interface EsitoCarriera {
  tappe: Tappa[]
  /** Acquisti fatti dall'utente, nell'ordine. */
  acquisti: string[]
  /** Missioni fatte per baia, con l'esito di certificazione. */
  missioni: Array<{ baia: number; callsign: string; livello: number; certificata: boolean; modalita: string; difficolta: string }>
}

export interface OpzioniCarriera {
  modalita?: 'range' | 'skirmish' | 'waves' | 'raid'
  difficolta?: 'easy' | 'normal' | 'hard'
  /** Minuti reali per missione, compresa la sosta in hangar. Se manca vale `DURATA_ASSUNTA[modalita]`. */
  minutiPerMissione?: number
  /** Tetto di sicurezza alle missioni simulate. */
  maxMissioni?: number
}

/**
 * Minuti reali di una missione, dal lancio al ritorno in hangar. Dal codice si leggono
 * solo le parti fisse: calata dei cavi (`DROP_SECONDS` = 9 s) e rapporto (`DEBRIEF_SECONDS` = 5 s),
 * più 8 s di tregua tra le ondate. Il combattimento e la sosta in hangar sono un'assunzione
 * (nessuna misura di sessioni vere esiste nel repository): 2,5 minuti di scontro, 1 minuto in hangar.
 * Le soglie di `src/lib/economy.ts` sono tarate su 4 minuti a missione: le missioni più brevi
 * (il Poligono) accorciano il percorso, e non c'è un tetto di durata che lo impedisca.
 */
export const DURATA_ASSUNTA: Record<'range' | 'skirmish' | 'waves' | 'raid', number> = {
  range: 3.5,
  skirmish: 4,
  waves: 5.5,
  raid: 5
}

/** Installa la memoria finta del browser, se manca: gli store la leggono al caricamento. */
function memoriaFinta(): void {
  if ((globalThis as { localStorage?: unknown }).localStorage) return
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key)
  }
  Object.assign(globalThis, { localStorage, window: { localStorage }, document: { pointerLockElement: null } })
}

export async function simulaCarriera(opzioni: OpzioniCarriera = {}): Promise<EsitoCarriera> {
  memoriaFinta()
  const modalita = opzioni.modalita ?? 'skirmish'
  const difficolta = opzioni.difficolta ?? 'normal'
  const minutiPerMissione = opzioni.minutiPerMissione ?? DURATA_ASSUNTA[modalita]
  const maxMissioni = opzioni.maxMissioni ?? 400

  const { useHangarStore: hangar } = await import('@/store/useHangarStore')
  const { useCompanyStore: company } = await import('@/store/useCompanyStore')
  const { useLicenzaStore: licenza } = await import('@/store/useLicenzaStore')
  const { missionBus } = await import('@/field/fieldState')
  const { computeBuildLevel, computeBuildStats } = await import('@/lib/stats')
  const { MECH_CATALOG, offerPrice } = await import('@/data/mechCatalog')
  const { CLEARANCE_REQUIREMENTS, START_CLEARANCE, DAY } = await import('@/lib/economy')
  const { bayBlock } = await import('@/store/useCompanyStore')
  const { getBayLayout } = await import('@/data/bays')

  company.setState(company.getInitialState(), true)
  hangar.setState(hangar.getInitialState(), true)
  licenza.setState({ stato: null })

  const bay = (id: BayId) => hangar.getState().bays[id - 1]
  const esito: EsitoCarriera = { tappe: [], acquisti: [], missioni: [] }
  let missioni = 0
  const registra = (traguardo: Traguardo) => {
    const stato = company.getState()
    esito.tappe.push({ traguardo, missioni, giorni: stato.clock / DAY, minuti: missioni * minutiPerMissione, crediti: stato.credits, reputazione: stato.reputation })
  }
  // Il livello 2 c'è dall'apertura: il traguardo vale zero missioni.
  if (START_CLEARANCE >= 2) registra('livello2')

  const critico = (id: BayId) => computeBuildStats(bay(id).loadout).warnings.some((warning) => warning.severity === 'critical')
  const livello = (id: BayId) => computeBuildLevel(bay(id).loadout)
  const libera = (id: BayId) => {
    const stato = company.getState()
    if (bay(id).testMode || bayBlock(id, stato.wear[id], stato.jobs, stato.clock)) return false
    return !stato.jobs.some((job) => job.kind === 'purchase' && job.bayId === id)
  }
  const vuota = (id: BayId) => company.getState().wear[id]?.status === 'empty'
  const ids = hangar.getState().bays.map((entry) => entry.id as BayId)

  /** Una missione vera nella baia: parte con `requestMission`, il tempo corre e si chiude con il rapporto. */
  const missione = (id: BayId) => {
    const callsign = bay(id).loadout.callsign
    const lvl = livello(id)
    const critica = critico(id)
    company.getState().requestMission(id)
    if (!bay(id).testMode) throw new Error(`la missione in baia ${id} non è partita`)
    company.getState().tick(minutiPerMissione * 60)
    missionBus.emit({
      bayId: id,
      result: 'won',
      mode: modalita,
      map: 'district',
      difficulty: difficolta,
      zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 },
      integrity: 1,
      weaponHealth: {},
      kills: 3,
      targetsDown: 0,
      duration: minutiPerMissione * 60,
      stats: { shots: 100, hits: 60, damageDealt: 1000, damageTaken: 0, distance: 500, topSpeed: 5, buildings: 0, repairs: 0, smoke: 0 }
    })
    hangar.getState().toggleTestMode(id)
    missioni += 1
    esito.missioni.push({ baia: id, callsign, livello: lvl, certificata: !critica, modalita, difficolta })
  }

  const prima = { l3: false, l4: false, titan: false }
  const controlla = () => {
    const stato = company.getState()
    if (!prima.l3 && stato.clearance >= 3) (prima.l3 = true), registra('livello3')
    if (!prima.l4 && stato.clearance >= 4) (prima.l4 = true), registra('livello4')
    if (!prima.titan && stato.titanLicense) (prima.titan = true), registra('titan')
  }

  while (!company.getState().titanLicense && missioni < maxMissioni) {
    const stato = company.getState()
    // Prossimo livello d'accesso da raggiungere, e quali baie lo hanno già soddisfatto.
    const bersaglio = stato.clearance < 4 ? stato.clearance + 1 : 0
    const regola = bersaglio ? CLEARANCE_REQUIREMENTS[bersaglio] : null
    const usate = new Set(Object.entries(stato.certifiedBays).filter(([, migliore]) => regola && migliore >= regola.level).map(([baia]) => Number(baia)))
    const valide = ids.filter((id) => libera(id) && !critico(id))
    const rende = (id: BayId) => livello(id) * (getBayLayout(id).mechClass === 'titan' ? 1.5 : 1)

    // Le baie non bastano ancora per il livello cercato: una baia senza certificato, col mech più forte.
    if (regola && usate.size < regola.bays) {
      const utili = valide.filter((id) => !usate.has(id) && livello(id) >= regola.level).sort((a, b) => livello(b) - livello(a) || b - a)
      if (utili.length > 0) {
        missione(utili[0])
        controlla()
        continue
      }
      // Nessun mech adatto: si compra il più economico che serve, in una baia standard senza certificato.
      if (!stato.jobs.some((job) => job.kind === 'purchase')) {
        const offerte = MECH_CATALOG.filter((offerta) => offerta.mechClass === 'standard' && computeBuildLevel(offerta.loadout) >= regola.level && !computeBuildStats(offerta.loadout).warnings.some((warning) => warning.severity === 'critical'))
          .sort((a, b) => offerPrice(a) - offerPrice(b))
        const baie = ids.filter((id) => getBayLayout(id).mechClass === 'standard' && !usate.has(id) && (vuota(id) || libera(id))).sort((a, b) => Number(vuota(b)) - Number(vuota(a)) || livello(a) - livello(b))
        const offerta = offerte[0]
        const baia = baie[0]
        if (!offerta || baia === undefined || stato.credits < offerPrice(offerta)) throw new Error('la carriera si blocca: niente da comprare o crediti insufficienti')
        company.getState().orderMech(offerta.id, baia)
        esito.acquisti.push(`${offerta.model} in baia ${baia} a ${offerPrice(offerta).toLocaleString('it-IT')} cr (giorno ${(stato.clock / DAY).toFixed(2)})`)
      }
      // In attesa della consegna si preme «Avanti»: il tempo salta, i minuti d'uso no.
      company.getState().skipToNextEvent()
      controlla()
      continue
    }

    // Le baie bastano: restano le missioni superate richieste, e si fanno col mech che rende di più.
    const scelta = valide.sort((a, b) => rende(b) - rende(a))[0]
    if (scelta === undefined) throw new Error('la carriera si blocca: nessuna baia può partire')
    missione(scelta)
    controlla()
  }
  controlla()
  return esito
}
