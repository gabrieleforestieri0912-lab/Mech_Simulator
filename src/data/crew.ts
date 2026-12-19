import type { MissionReport } from '@/field/fieldState'
import { MATERIAL_IDS, billOf, laborHours, type Bill } from '@/lib/production'
import type { Part } from '@/types/mecha'
import { LEVEL_GAIN, MAX_PART_LEVEL, NO_PERKS, type PilotPerks } from './tuning'

/* ============================================================================
 * Equipaggio e appoggi
 * Chi pilota i mech e cosa li accompagna in missione: i piloti con i loro
 * livelli, i droni di scorta, la nave appoggio in quota, e quanto costa portare
 * un modello di pezzo al livello successivo. Solo dati e conti: lo stato sta
 * in `useCrewStore`.
 * ========================================================================== */

/* -------------------------------------------------------------------------- */
/* Piloti                                                                     */
/* -------------------------------------------------------------------------- */

export type Specialty = 'assalto' | 'difesa' | 'ricognizione' | 'tecnico'

export const SPECIALTIES: Record<Specialty, { name: string; gift: string }> = {
  assalto: { name: 'Assalto', gift: 'il doppio del bonus al danno' },
  difesa: { name: 'Difesa', gift: 'il doppio del bonus alla corazza' },
  ricognizione: { name: 'Ricognizione', gift: 'il doppio del bonus ai sensori' },
  tecnico: { name: 'Tecnico', gift: 'il doppio del bonus alla ricarica' }
}

export interface PilotProfile {
  id: string
  name: string
  callsign: string
  specialty: Specialty
  bio: string
  /** Ingaggio, crediti. Zero: è già della casa. */
  cost: number
  startLevel: number
  /** Indice della carnagione e colore del casco, per il ritratto. */
  skin: number
  helmet: string
  /** Cosa indossa: tuta di volo se manca, tuta corazzata da fanteria pesante, oppure è un androide. Conta a piedi. */
  kit?: PilotKit
  /** Colori di chi non veste la tuta della casa: tessuto o telaio, bande, visiera. */
  suit?: string
  band?: string
  visor?: string
}

export type PilotKit = 'tuta' | 'corazza' | 'androide'

export const KITS: Record<PilotKit, string> = {
  tuta: 'tuta di volo',
  corazza: 'corazza da fanteria pesante',
  androide: 'androide'
}

/** Il primo pilota della casa: siede su ogni mech a cui non ne è stato assegnato un altro. */
export const DEFAULT_PILOT_ID = 'maran'

export const PILOTS: PilotProfile[] = [
  { id: 'maran', name: 'Elio Maran', callsign: 'Brace', specialty: 'assalto', cost: 0, startLevel: 1, skin: 0, helmet: '#d8d6cf', bio: "Collaudatore della casa dal primo giorno. Ha portato fuori dall'hangar ogni mech che l'officina ha montato, e li ha riportati quasi tutti." },
  { id: 'serra', name: 'Giada Serra', callsign: 'Lince', specialty: 'ricognizione', cost: 180_000, startLevel: 2, skin: 2, helmet: '#c9772a', bio: 'Ex osservatrice di artiglieria. Vede un ostile prima del radar e non spreca mai un colpo per dirlo.' },
  { id: 'okoye', name: 'Tobia Okoye', callsign: 'Argine', specialty: 'difesa', cost: 240_000, startLevel: 3, skin: 1, helmet: '#2c62a8', bio: 'Viene dai mezzi da recupero: sa quanto regge una piastra e la mette sempre fra sé e il colpo.' },
  { id: 'vasile', name: 'Irina Vasile', callsign: 'Chiave', specialty: 'tecnico', cost: 260_000, startLevel: 3, skin: 2, helmet: '#e0b33a', bio: "Capotecnico passata in cabina. Cambia un caricatore mentre gli altri stanno ancora cercando la leva." },
  { id: 'conti', name: 'Marta Conti', callsign: 'Tuono', specialty: 'assalto', cost: 380_000, startLevel: 5, skin: 0, helmet: '#8c2a22', bio: 'Due campagne sui mech pesanti. Arriva addosso al bersaglio e non si ferma a contare i danni.' },
  { id: 'haddad', name: 'Samir Haddad', callsign: 'Bastione', specialty: 'difesa', cost: 420_000, startLevel: 5, skin: 3, helmet: '#3f5a3a', bio: 'Istruttore di sopravvivenza. I suoi mech tornano sempre, magari senza un braccio.' },
  {
    id: 'aas',
    name: 'Sunniva Aas',
    callsign: 'Brina',
    specialty: 'ricognizione',
    cost: 520_000,
    startLevel: 6,
    skin: 2,
    helmet: '#e4e6e2',
    kit: 'corazza',
    suit: '#cdd1cd',
    band: '#727b81',
    visor: '#3fb6d9',
    bio: "Esploratrice dei reparti artici, in corazza bianca da neve. Tre inverni di pattuglia sul ghiaccio le hanno insegnato a vedere per prima e a sparare una volta sola."
  },
  {
    id: 'brandt',
    name: 'Ivo Brandt',
    callsign: 'Incudine',
    specialty: 'assalto',
    cost: 640_000,
    startLevel: 7,
    skin: 0,
    helmet: '#34404a',
    kit: 'corazza',
    suit: '#1d2023',
    band: '#b5301f',
    visor: '#e8792a',
    bio: "Fante corazzato delle compagnie di sbarco: ventidue assalti, sempre dal primo mezzo. In cabina tiene addosso la corazza e dice che il mech è solo quella più grande."
  },
  {
    id: 'argo',
    name: 'Unità A-3',
    callsign: 'Argo',
    specialty: 'tecnico',
    cost: 560_000,
    startLevel: 6,
    skin: 0,
    helmet: '#d6d3c8',
    kit: 'androide',
    suit: '#868e95',
    band: '#e3a81c',
    visor: '#58e0c8',
    bio: "Androide da collaudo uscito dalla stessa officina dei mech. Non dorme, non salta un passo della procedura e conosce ogni bullone per numero di serie."
  }
]

export function getPilot(id: string | undefined): PilotProfile | undefined {
  return PILOTS.find((pilot) => pilot.id === id)
}

export const MAX_PILOT_LEVEL = 10

/** Esperienza totale che serve per essere di quel livello. */
export function xpForLevel(level: number): number {
  return Math.round(160 * Math.max(0, level - 1) ** 1.6)
}

export function levelOf(xp: number): number {
  let level = 1
  while (level < MAX_PILOT_LEVEL && xp >= xpForLevel(level + 1)) level += 1
  return level
}

/** Esperienza di una missione: poca a chi rientra subito, tanta a chi vince e abbatte. */
export function missionXp(report: MissionReport): number {
  if (report.duration <= 0) return 0
  if (report.result === 'aborted') return 15
  const fought = report.kills * 40 + report.targetsDown * 8 + Math.min(80, report.stats.damageDealt / 300)
  return Math.round((report.result === 'won' ? 110 : 35) + fought)
}

/** Simulatore: un turno costa e rende sempre lo stesso; oltre un certo livello serve il campo. */
export const SIMULATOR = { cost: 45_000, xp: 140, maxLevel: 6 }

const perksCache = new Map<string, PilotPerks>()

/** Cosa porta in cabina un pilota di quella specialità e di quel livello. */
export function pilotPerks(specialty: Specialty, level: number): PilotPerks {
  const key = `${specialty}${level}`
  const ready = perksCache.get(key)
  if (ready) return ready
  // Un punto e mezzo per livello su ogni voce, il doppio su quella della specialità; l'asso ne aggiunge un quarto.
  const base = 0.015 * level * (level >= MAX_PILOT_LEVEL ? 1.25 : 1)
  const gain = (own: Specialty, factor = 1) => base * factor * (specialty === own ? 2 : 1)
  const perks: PilotPerks = {
    key,
    damage: 1 + gain('assalto'),
    armor: 1 + gain('difesa'),
    sensors: 1 + gain('ricognizione', 1.4),
    reload: Math.max(0.6, 1 - gain('tecnico')),
    shield: level >= 3 ? 1.12 : 1,
    reactor: level >= 5 ? 1.06 : 1,
    magazine: level >= 7 ? 1.15 : 1
  }
  perksCache.set(key, perks)
  return perks
}

export interface SkillLine {
  label: string
  value: string
  /** Livello a cui si sblocca; le voci di base ci sono dal primo. */
  from: number
  unlocked: boolean
}

const percent = (factor: number) => `${factor >= 1 ? '+' : '−'}${Math.abs(Math.round((factor - 1) * 1000) / 10).toLocaleString('it-IT')}%`

/** Le abilità di un pilota in chiaro, comprese quelle che deve ancora guadagnarsi. */
export function pilotSkills(specialty: Specialty, level: number): SkillLine[] {
  const perks = pilotPerks(specialty, level)
  const later = pilotPerks(specialty, MAX_PILOT_LEVEL)
  return [
    { label: 'Danno delle armi', value: percent(perks.damage), from: 1, unlocked: true },
    { label: 'Corazza', value: percent(perks.armor), from: 1, unlocked: true },
    { label: 'Portata dei sensori', value: percent(perks.sensors), from: 1, unlocked: true },
    { label: 'Tempo di ricarica', value: percent(perks.reload), from: 1, unlocked: true },
    { label: 'Scudi', value: percent(later.shield), from: 3, unlocked: level >= 3 },
    { label: 'Potenza del reattore', value: percent(later.reactor), from: 5, unlocked: level >= 5 },
    { label: 'Colpi per caricatore', value: percent(later.magazine), from: 7, unlocked: level >= 7 },
    { label: 'Asso: un quarto in più su danno, corazza, sensori e ricarica', value: '', from: MAX_PILOT_LEVEL, unlocked: level >= MAX_PILOT_LEVEL }
  ]
}

export { NO_PERKS }

/* -------------------------------------------------------------------------- */
/* Livelli dei pezzi                                                          */
/* -------------------------------------------------------------------------- */

export interface UpgradeQuote {
  credits: number
  materials: Bill
  hours: number
}

/** Cosa chiede l'officina per portare un modello dal livello `level` al successivo. */
export function upgradeQuote(part: Part, level: number): UpgradeQuote {
  const bill = billOf(part)
  const materials = { ...bill }
  // Quantità intere: ciò che arrotonda a zero non si ordina, e non compare nel preventivo.
  for (const id of MATERIAL_IDS) materials[id] = Math.round(bill[id] * 0.12 * level)
  return { credits: Math.round((part.cost * 0.18 * level) / 500) * 500, materials, hours: Math.round(laborHours(part) * 0.3 * level) + 6 }
}

/** Cosa rende un livello, in parole, per quel tipo di pezzo. */
export function upgradeGain(part: Part): string {
  const pct = (value: number) => `+${Math.round(value * 100)}%`
  switch (part.category) {
    case 'weapon':
      return part.shield ? `${pct(LEVEL_GAIN.shield)} scudo per livello` : `${pct(LEVEL_GAIN.damage)} danno per livello`
    case 'legs':
      return `${pct(LEVEL_GAIN.armor)} corazza e ${pct(LEVEL_GAIN.load)} carico per livello`
    case 'reactor':
      return `${pct(LEVEL_GAIN.power)} potenza per livello`
    case 'electronics':
      return `${pct(LEVEL_GAIN.sensors)} portata dei sensori per livello`
    default:
      return `${pct(LEVEL_GAIN.armor)} corazza per livello`
  }
}

export { MAX_PART_LEVEL }

/* -------------------------------------------------------------------------- */
/* Droni                                                                      */
/* -------------------------------------------------------------------------- */

export type DroneKind = 'repair' | 'gun' | 'shield'

export interface DroneModel {
  id: DroneKind
  name: string
  role: string
  description: string
  cost: number
  color: string
}

export const DRONES: Record<DroneKind, DroneModel> = {
  repair: { id: 'repair', name: 'Picchio', role: 'Riparazione', cost: 210_000, color: '#e0b33a', description: 'Salda le piastre mentre il mech cammina: se nessuno ti colpisce da qualche secondo, la struttura torna su piano piano.' },
  gun: { id: 'gun', name: 'Vespa', role: 'Armato', cost: 260_000, color: '#d9641e', description: "Spara da solo sull'ostile che hai agganciato o appena colpito, finché resta a tiro." },
  shield: { id: 'shield', name: 'Scudiero', role: 'Scudi', cost: 240_000, color: '#3fa7d6', description: 'Ricarica gli scudi montati sul mech quando il fuoco si ferma. Senza uno scudo a bordo non serve.' }
}

export const DRONE_KINDS: DroneKind[] = ['repair', 'gun', 'shield']

/** Numeri di missione dei droni. Le distanze sono in unità di scena. */
export const DRONE_RULES = {
  /** Quota della struttura al secondo, e secondi di calma che servono prima. */
  repair: { perSecond: 0.006, calm: 5, ceiling: 0.85 },
  gun: { damage: 16, every: 0.45, reach: 110 },
  shield: { perSecond: 0.03, calm: 4 }
}

/* -------------------------------------------------------------------------- */
/* Nave appoggio                                                              */
/* -------------------------------------------------------------------------- */

export interface ShipLevel {
  /** Granate per salva e danno di ognuna. */
  shells: number
  damage: number
  /** Danno da infliggere per caricare una salva. */
  charge: number
  /** Costo per arrivare a questo livello. */
  cost: number
}

export const SHIP_NAME = 'Meridiana'

export const SHIP_LEVELS: ShipLevel[] = [
  { shells: 3, damage: 420, charge: 2600, cost: 0 },
  { shells: 4, damage: 480, charge: 2400, cost: 450_000 },
  { shells: 5, damage: 540, charge: 2200, cost: 800_000 },
  { shells: 6, damage: 620, charge: 2000, cost: 1_400_000 }
]

/** Secondi fra la richiesta e l'arrivo della prima granata, e raggio dell'esplosione in unità. */
export const SHIP_STRIKE = { delay: 3, spacing: 0.45, radius: 6, scatter: 4 }
