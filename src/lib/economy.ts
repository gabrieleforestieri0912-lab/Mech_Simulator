import type { Part } from '@/types/mecha'
import { MATERIALS, tierLevel, type Bill, type MaterialId } from './production'

/* ============================================================================
 * Economia della Fonderia
 * Regole e listini, senza stato: quanto corre il tempo, quanto costa un'ora
 * d'officina, cosa vende il mercato e in quanto consegna, chi presta materiali
 * e a che condizioni, cosa paga un collaudo superato e cosa sblocca.
 * ========================================================================== */

/** Minuti simulati per secondo reale a velocità normale: un giorno ogni due minuti. */
export const SIM_MINUTES_PER_SECOND = 12
/** Ore simulate che porta il pulsante «Avanti»: l'unico modo di far correre il tempo più in fretta. */
export const ADVANCE_HOURS = 12

export const MINUTE = 1
export const HOUR = 60
export const DAY = 24 * HOUR

/** Tariffa oraria dell'officina, crediti. */
export const LABOR_RATE = 85
/** Tecnici che lavorano in parallelo su un modulo, su due turni da otto ore. */
export const CREW = 8
export const SHIFT_HOURS_PER_DAY = 16

export const START_CREDITS = 2_400_000
export const START_REPUTATION = 20
/** Si parte con l'accesso ai moduli di tier I e II. */
export const START_CLEARANCE = 2
export const START_MATERIALS: Bill = { steel: 36, titanium: 2400, electronics: 90, actuators: 36, cells: 24 }

/** Durata simulata della produzione di un modulo: le ore di lavoro divise sulla squadra, a turni. */
export function productionMinutes(hours: number): number {
  const workDays = hours / CREW / SHIFT_HOURS_PER_DAY
  return Math.max(2 * HOUR, Math.round(workDays * DAY))
}

/* -------------------------------------------------------------------------- */
/* Accesso ai moduli                                                          */
/* -------------------------------------------------------------------------- */

/** Livello d'accesso necessario per produrre un modulo. I Titan chiedono anche la licenza. */
export function requiredClearance(part: Part): number {
  if (part.mechClass === 'titan') return 4
  const tier = tierLevel(part.tier)
  return tier <= 2 ? 2 : tier
}

export const TITAN_LICENSE_REPUTATION = 60

/**
 * Missioni superate (collaudi certificati, ognuna una volta) che servono, in più dei
 * collaudi per baia, per ogni passo della carriera. Tarate con `tools/economia/carriera.mjs`
 * su una missione da circa 4 minuti: 30 missioni sono circa due ore di uso per l'accesso
 * di livello 3, 180 circa dodici per la licenza Titan (`tests/economia.test.ts`). Il passo è
 * quello: le missioni più brevi, come il Poligono, accorciano il percorso, e non c'è un tetto
 * di durata che lo impedisca.
 */
export const MISSIONI_LIVELLO_3 = 30
export const MISSIONI_LIVELLO_4 = 90
export const MISSIONI_TITAN = 180
/** Ore di uso per arrivare al livello 3 e alla licenza Titan: gli obiettivi della curva. */
export const OBIETTIVO_ORE_LIVELLO_3 = 2
export const OBIETTIVO_ORE_TITAN = 12

/** Missioni superate richieste da ogni livello d'accesso oltre il secondo. */
export const CLEARANCE_MISSIONS: Record<number, number> = {
  3: MISSIONI_LIVELLO_3,
  4: MISSIONI_LIVELLO_4
}

/**
 * Collaudi certificati necessari per ogni livello d'accesso: quante baie
 * diverse devono aver certificato un mecha di almeno quel livello. Un solo
 * mecha forte non basta: serve una linea di macchine collaudate.
 */
export const CLEARANCE_REQUIREMENTS: Record<number, { bays: number; level: number }> = {
  3: { bays: 2, level: 2 },
  4: { bays: 3, level: 3 }
}

/** Il miglior livello certificato in ogni baia: resta anche quando il registro dei collaudi, corto, lo dimentica. */
export type CertifiedBays = Record<number, number>

/** Baie che hanno certificato un mecha di almeno quel livello. */
export function baysAtLevel(bays: CertifiedBays, level: number): number {
  return Object.values(bays).filter((best) => best >= level).length
}

/**
 * Livello d'accesso raggiunto. `bays` è il record persistente del miglior livello certificato per baia;
 * `certified` il numero di missioni superate in tutto. Il livello già ottenuto non si perde mai.
 */
export function clearanceFrom(bays: CertifiedBays, current: number, certified: number): number {
  let clearance = current
  for (const target of [3, 4]) {
    const need = CLEARANCE_REQUIREMENTS[target]
    if (baysAtLevel(bays, need.level) >= need.bays && certified >= CLEARANCE_MISSIONS[target]) clearance = Math.max(clearance, target)
  }
  return clearance
}

/** La licenza Titan arriva appena ci sono tutti i requisiti, da qualunque parte arrivi la reputazione. */
export function earnsTitanLicense(clearance: number, reputation: number, certified: number): boolean {
  return clearance >= 4 && reputation >= TITAN_LICENSE_REPUTATION && certified >= MISSIONI_TITAN
}

/** I requisiti del livello d'accesso che mancano davvero, in italiano; vuoto se non ne manca nessuno. */
export function missingForClearance(target: number, bays: CertifiedBays, certified: number): string[] {
  const rule = CLEARANCE_REQUIREMENTS[target]
  const missions = CLEARANCE_MISSIONS[target]
  if (!rule || missions === undefined) return []
  const missing: string[] = []
  const have = baysAtLevel(bays, rule.level)
  if (have < rule.bays) missing.push(`certifica in collaudo ${rule.bays} mecha di livello ${rule.level} o più, in baie diverse (finora ${have})`)
  if (certified < missions) missing.push(`servono ${missions} missioni superate (finora ${certified})`)
  return missing
}

/** I requisiti della licenza Titan che mancano davvero, in italiano; vuoto se ci sono tutti. */
export function missingForTitan(clearance: number, reputation: number, certified: number): string[] {
  const missing: string[] = []
  if (clearance < 4) missing.push('accesso di livello 4')
  if (reputation < TITAN_LICENSE_REPUTATION) missing.push(`reputazione ${TITAN_LICENSE_REPUTATION} (finora ${reputation})`)
  if (certified < MISSIONI_TITAN) missing.push(`${MISSIONI_TITAN} missioni superate (finora ${certified})`)
  return missing
}

/** Perché la licenza Titan non c'è ancora, con solo ciò che manca. */
export function titanReason(clearance: number, reputation: number, certified: number): string {
  const missing = missingForTitan(clearance, reputation, certified)
  return `Serve la licenza Titan${missing.length > 0 ? `: ${missing.join(', ')}` : ''}`
}

export const CLEARANCE_NAMES: Record<number, string> = {
  2: 'Livello 2 · moduli di serie',
  3: 'Livello 3 · moduli avanzati',
  4: 'Livello 4 · moduli d\'assedio'
}

/* -------------------------------------------------------------------------- */
/* Mercato                                                                    */
/* -------------------------------------------------------------------------- */

export interface MarketLot {
  id: string
  material: MaterialId
  amount: number
  /** Giorni simulati dalla firma dell'ordine alla consegna in officina. */
  leadDays: number
  supplier: string
}

export const MARKET: MarketLot[] = [
  { id: 'steel-10', material: 'steel', amount: 10, leadDays: 2, supplier: 'Acciaierie del Nord' },
  { id: 'steel-40', material: 'steel', amount: 40, leadDays: 5, supplier: 'Acciaierie del Nord' },
  { id: 'titanium-1000', material: 'titanium', amount: 1000, leadDays: 4, supplier: 'Forge Meridiane' },
  { id: 'electronics-20', material: 'electronics', amount: 20, leadDays: 3, supplier: 'Kestrel Systems' },
  { id: 'actuators-10', material: 'actuators', amount: 10, leadDays: 4, supplier: 'Aegis Dynamics' },
  { id: 'cells-10', material: 'cells', amount: 10, leadDays: 6, supplier: 'Orbital Foundries' }
]

export function lotPrice(lot: MarketLot): number {
  return Math.round(lot.amount * MATERIALS[lot.material].price)
}

/* -------------------------------------------------------------------------- */
/* Prestiti                                                                   */
/* -------------------------------------------------------------------------- */

export interface Lender {
  id: string
  name: string
  /** Cosa presta: un lotto fisso di materiali. */
  lot: Partial<Bill>
  /** Sovrapprezzo sul valore di mercato, da restituire in crediti. */
  interest: number
  termDays: number
  /** Reputazione minima per ottenere il prestito. */
  minReputation: number
  terms: string
}

export const LENDERS: Lender[] = [
  {
    id: 'orbital',
    name: 'Orbital Foundries',
    lot: { steel: 30, titanium: 2000 },
    interest: 0.09,
    termDays: 14,
    minReputation: 10,
    terms: 'Materiale strutturale per due scafi medi, da rimborsare in due settimane'
  },
  {
    id: 'kestrel',
    name: 'Kestrel Systems',
    lot: { electronics: 40, cells: 16 },
    interest: 0.12,
    termDays: 10,
    minReputation: 25,
    terms: 'Elettronica di bordo e celle, rimborso in dieci giorni'
  },
  {
    id: 'aegis',
    name: 'Aegis Dynamics',
    lot: { actuators: 24, electronics: 16, titanium: 1200 },
    interest: 0.15,
    termDays: 7,
    minReputation: 40,
    terms: 'Attuatori e leghe per gambe e braccia, rimborso in una settimana'
  }
]

/** Reputazione persa per un prestito non rimborsato alla scadenza. */
export const DEFAULT_PENALTY = 20
/** Giorni in cui un'azienda non presta più dopo un insoluto. */
export const BLACKLIST_DAYS = 30

/* -------------------------------------------------------------------------- */
/* Collaudi                                                                   */
/* -------------------------------------------------------------------------- */

/** Affitto del campo di prova, munizioni e squadra di sicurezza, per ogni collaudo avviato. */
export const TEST_FEE = 12_000

export interface TestReward {
  credits: number
  materials: Partial<Bill>
  reputation: number
}

/** Quanto paga l'esercito per un collaudo superato da un mecha di un certo livello; `factor` dalla missione e dalla difficoltà. */
export function testReward(level: number, titan: boolean, factor = 1): TestReward {
  const k = (titan ? 2.5 : 1) * factor
  return {
    credits: Math.round(55_000 * level * k),
    materials: { steel: 2 * level * k, electronics: Math.round(4 * level * k) },
    reputation: Math.round(5 * level * (titan ? 1.5 : 1) * factor)
  }
}
