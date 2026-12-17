import { resolveLoadout } from '@/data/partsCatalog'
import type { Loadout, Part, PartTier } from '@/types/mecha'

/* ============================================================================
 * Produzione
 * Che cosa serve per costruire un modulo: materiali, ore di lavoro e fasi.
 * Le quantità derivano dalla massa, dalla categoria e dal tier del pezzo, con
 * proporzioni plausibili per una macchina d'acciaio con attuatori elettro-
 * idraulici: la struttura è quasi tutta acciaio, le leghe di titanio vanno
 * dove serve leggerezza, l'elettronica cresce con il tier.
 * ========================================================================== */

export type MaterialId = 'steel' | 'titanium' | 'electronics' | 'actuators' | 'cells'

export interface MaterialInfo {
  id: MaterialId
  name: string
  short: string
  unit: string
  /** Prezzo di mercato di un'unità, crediti. */
  price: number
  /** Come si conta: acciaio e titanio a peso, il resto a pezzi. */
  description: string
}

export const MATERIALS: Record<MaterialId, MaterialInfo> = {
  steel: { id: 'steel', name: 'Acciaio strutturale', short: 'Acciaio', unit: 't', price: 1800, description: 'Lamiere e profilati in acciaio ad alta resistenza, a tonnellate' },
  titanium: { id: 'titanium', name: 'Leghe di titanio', short: 'Titanio', unit: 't', price: 42, description: 'Forgiati e piastre in Ti-6Al-4V, a tonnellate' },
  electronics: { id: 'electronics', name: 'Elettronica', short: 'Elettronica', unit: 'moduli', price: 2600, description: 'Schede di controllo, sensori e cablaggi, a moduli' },
  actuators: { id: 'actuators', name: 'Attuatori', short: 'Attuatori', unit: 'pz', price: 5200, description: 'Servomotori e cilindri elettroidraulici, a pezzi' },
  cells: { id: 'cells', name: 'Celle energetiche', short: 'Celle', unit: 'pz', price: 3900, description: 'Accumulatori e celle di potenza, a pezzi' }
}

export const MATERIAL_IDS: MaterialId[] = ['steel', 'titanium', 'electronics', 'actuators', 'cells']

export type Bill = Record<MaterialId, number>

export function emptyBill(): Bill {
  return { steel: 0, titanium: 0, electronics: 0, actuators: 0, cells: 0 }
}

export function addBills(a: Bill, b: Bill): Bill {
  return {
    steel: a.steel + b.steel,
    titanium: a.titanium + b.titanium,
    electronics: a.electronics + b.electronics,
    actuators: a.actuators + b.actuators,
    cells: a.cells + b.cells
  }
}

const TIER_LEVEL: Record<PartTier, number> = { I: 1, II: 2, III: 3, IV: 4 }

export function tierLevel(tier: PartTier): number {
  return TIER_LEVEL[tier]
}

const round = (value: number, step = 1): number => Math.max(0, Math.round(value / step) * step)

/** Distinta materiali di un modulo. L'acciaio è in tonnellate, il titanio in chilogrammi. */
export function billOf(part: Part): Bill {
  const t = TIER_LEVEL[part.tier]
  const mass = part.weight
  const bill = emptyBill()
  switch (part.category) {
    case 'chassis':
      bill.steel = (mass * 0.72) / 1000
      bill.titanium = mass * 0.04 * t
      bill.electronics = 6 + 5 * t
      bill.actuators = 2
      break
    case 'legs': {
      const joints = part.legType === 'quad' ? 4 : part.legType === 'tracks' ? 2 : 2
      bill.steel = (mass * 0.6) / 1000
      bill.titanium = mass * 0.05 * t
      bill.electronics = 3 + 2 * t
      bill.actuators = part.legType === 'tracks' ? 6 : joints * 4
      break
    }
    case 'arms':
      bill.steel = (mass * 0.55) / 1000
      bill.titanium = mass * 0.05 * t
      bill.electronics = 2 + t
      bill.actuators = 8
      break
    case 'weapon':
      bill.steel = (mass * 0.6) / 1000
      bill.titanium = mass * 0.03 * t
      bill.electronics = part.weaponClass === 'energy' ? 6 + 3 * t : 2 + t
      bill.actuators = part.weaponClass === 'melee' ? 2 : 1
      bill.cells = part.weaponClass === 'energy' ? 2 + t : 0
      break
    case 'electronics':
      // Poco metallo, molta elettronica: schede, sensori, un chilometro di cavo ogni ~400 g di rame.
      bill.steel = (mass * 0.25) / 1000
      bill.titanium = mass * 0.04 * t
      bill.electronics = Math.round(10 + 9 * t + part.wiring * 2)
      bill.actuators = part.style === 'array' ? 2 : 1
      bill.cells = 1 + t
      break
    case 'reactor':
      bill.steel = (mass * 0.4) / 1000
      bill.titanium = mass * 0.08 * t
      bill.electronics = 8 + 4 * t
      bill.actuators = 1
      bill.cells = Math.max(2, Math.round(part.power * 1.5))
      break
  }
  return {
    steel: round(bill.steel, 0.1),
    titanium: round(bill.titanium, 10),
    electronics: round(bill.electronics),
    actuators: round(bill.actuators),
    cells: round(bill.cells)
  }
}

/** Ore di lavoro di officina per costruire e montare un modulo. */
export function laborHours(part: Part): number {
  const t = TIER_LEVEL[part.tier]
  const perTon: Record<Part['category'], number> = { chassis: 14, legs: 18, arms: 16, weapon: 22, reactor: 30, electronics: 120 }
  return Math.round((part.weight / 1000) * perTon[part.category] * (0.7 + t * 0.25) + 8)
}

export function billValue(bill: Bill): number {
  return MATERIAL_IDS.reduce((sum, id) => sum + bill[id] * MATERIALS[id].price, 0)
}

export interface BuildStage {
  id: string
  title: string
  description: string
  hours: number
}

export interface BuildPlan {
  bill: Bill
  hours: number
  stages: BuildStage[]
  /** Moduli con la loro distinta, nell'ordine di montaggio. */
  parts: Array<{ part: Part; bill: Bill; hours: number }>
}

/**
 * Piano di costruzione completo di un mecha: distinta per modulo, totale, e
 * le fasi di officina nell'ordine in cui si fanno davvero.
 */
export function buildPlan(loadout: Loadout): BuildPlan {
  const resolved = resolveLoadout(loadout)
  const ordered: Part[] = [resolved.chassis, resolved.legs, resolved.reactor, resolved.electronics, resolved.arms, ...Object.values(resolved.weapons)].filter(
    (part): part is Part => Boolean(part)
  )
  const parts = ordered.map((part) => ({ part, bill: billOf(part), hours: laborHours(part) }))
  const bill = parts.reduce((sum, entry) => addBills(sum, entry.bill), emptyBill())
  const hoursOf = (category: Part['category']) => parts.filter((entry) => entry.part.category === category).reduce((sum, entry) => sum + entry.hours, 0)
  const electronics = bill.electronics

  const stages: BuildStage[] = [
    { id: 'frame', title: 'Carpenteria dello scafo', description: 'Taglio delle lamiere, saldatura della gabbia, trattamento termico delle giunzioni', hours: hoursOf('chassis') },
    { id: 'legs', title: 'Gambe e attuatori', description: 'Montaggio dei segmenti, cilindri idraulici, taratura delle sospensioni', hours: hoursOf('legs') },
    { id: 'reactor', title: 'Reattore', description: 'Installazione del nucleo, schermature, prova a vuoto della generazione', hours: hoursOf('reactor') },
    { id: 'arms', title: 'Braccia', description: 'Spalle, servocomandi di gomito e slitte porta-arma', hours: hoursOf('arms') },
    {
      id: 'wiring',
      title: 'Cablaggio ed elettronica',
      description: `Posa di ${resolved.electronics?.wiring ?? 0} km di cavi, ${electronics} moduli elettronici, allineamento di radar e telemetro, collaudo dei bus di controllo`,
      hours: hoursOf('electronics') + Math.round(electronics * 1.5 + 12)
    },
    { id: 'weapons', title: 'Armamento', description: 'Allineamento delle interfacce d\'attacco, montaggio e taratura delle armi', hours: hoursOf('weapon') },
    { id: 'acceptance', title: 'Collaudo di accettazione', description: 'Prove statiche in hangar e prove a fuoco al campo', hours: 16 }
  ].filter((stage) => stage.hours > 0)

  return { bill, hours: stages.reduce((sum, stage) => sum + stage.hours, 0), stages, parts }
}

export function formatMaterial(id: MaterialId, amount: number): string {
  // Le quantità sono quelle del modello, mille volte più piccole: acciaio in migliaia di tonnellate, titanio in tonnellate.
  if (id === 'steel') return `${Math.round(amount * 1000).toLocaleString('it-IT')} t`
  if (id === 'titanium') return `${Math.round(amount).toLocaleString('it-IT')} t`
  return `${Math.round(amount).toLocaleString('it-IT')} ${MATERIALS[id].unit}`
}
