import type { FieldLayout } from './fieldMap'

/* ============================================================================
 * Missioni, mappe e difficoltà: le scelte che si fanno prima di partire
 * Solo dati e regole pure; la conduzione sta in `FieldDirector`.
 * ========================================================================== */

export type FieldMode = 'range' | 'skirmish' | 'waves' | 'raid'
export type Difficulty = 'easy' | 'normal' | 'hard'
export type MapId = 'district' | 'industrial'

export interface Mission {
  id: FieldMode
  label: string
  description: string
  /** Motivo scritto nel registro dei collaudi quando riesce. */
  success: string
  /** Paga rispetto a un collaudo ordinario. */
  reward: number
}

/** `range` è il collaudo, che parte dalla schermata di ogni mech; le altre sono le battaglie di «Al combattimento». */
export const MISSIONS: Mission[] = [
  { id: 'range', label: 'Collaudo', description: 'Pratica con questo mech: bersagli fissi e su rotaia, e due mech da addestramento portati in elicottero, che sparano a potenza ridotta. Si chiude con tutti i bersagli abbattuti.', success: 'bersagli del collaudo abbattuti senza espulsione', reward: 1 },
  { id: 'skirmish', label: 'Scontro', description: 'I mech ostili guidati dal computer ti cercano. Mettili tutti fuori combattimento.', success: 'ostili fuori combattimento senza espulsione', reward: 1 },
  { id: 'waves', label: 'Resistenza', description: 'Tre ondate di ostili, ognuna più numerosa. Fra una e la successiva hai pochi secondi per ripararti.', success: 'tre ondate respinte senza espulsione', reward: 1.5 },
  { id: 'raid', label: 'Incursione', description: 'Demolisci i tre edifici con la bandiera arancio, segnati su bussola e mappa. Gli ostili li difendono: eliminarli non serve.', success: 'obiettivi demoliti senza espulsione', reward: 1.25 }
]

export const BATTLES = MISSIONS.filter((entry) => entry.id !== 'range')

export function missionOf(mode: FieldMode): Mission {
  return MISSIONS.find((entry) => entry.id === mode) ?? MISSIONS[0]
}

export interface DifficultySpec {
  label: string
  /** Ostili in più o in meno per gruppo. */
  extra: number
  /** Quota del danno di catalogo delle loro armi: combattono in tanti contro uno. */
  damage: number
  /** Moltiplicatore dell'errore di mira. */
  aim: number
  /** Quota della corazza di catalogo. */
  armor: number
  reward: number
}

export const DIFFICULTIES: Record<Difficulty, DifficultySpec> = {
  easy: { label: 'Facile', extra: -1, damage: 0.2, aim: 1.4, armor: 0.7, reward: 0.7 },
  normal: { label: 'Normale', extra: 0, damage: 0.3, aim: 1, armor: 0.85, reward: 1 },
  hard: { label: 'Difficile', extra: 1, damage: 0.42, aim: 0.75, armor: 1, reward: 1.4 }
}

/** I mech da addestramento del collaudo: mirano peggio e il colpo a segno si sente appena, a qualunque difficoltà scelta. */
const PRACTICE: DifficultySpec = { ...DIFFICULTIES.easy, damage: 0.08, aim: 1.8 }

/** Quanto combattono gli ostili in questa missione. */
export function foeSpec(mode: FieldMode, difficulty: Difficulty): DifficultySpec {
  return mode === 'range' ? PRACTICE : DIFFICULTIES[difficulty]
}

export const MAPS: Record<MapId, { label: string; place: string }> = {
  district: { label: 'Quartiere', place: 'quartiere est' },
  industrial: { label: 'Zona industriale', place: 'zona industriale' }
}

/** Ostili di ogni ondata a difficoltà normale. */
export const WAVES = [1, 2, 3]
/** Secondi di tregua fra un'ondata e la successiva. */
export const WAVE_BREAK = 8

/** Mech ostili in campo insieme, al massimo: oltre, i fotogrammi non reggono. */
export const MAX_ENEMIES = 6

/** Quanti ostili schierare in quell'ondata, uno in più per ogni pilota oltre al primo; in collaudo due mech da addestramento. */
export function enemyCount(mode: FieldMode, difficulty: Difficulty, wave: number, pilots = 1): number {
  if (mode === 'range') return 2
  const base = mode === 'waves' ? WAVES[wave] : mode === 'raid' ? 2 : 3
  return Math.min(MAX_ENEMIES, Math.max(1, base + DIFFICULTIES[difficulty].extra) + pilots - 1)
}

/** Paga della missione rispetto a un collaudo ordinario. In collaudo la difficoltà non cambia nulla. */
export function missionReward(mode: FieldMode, difficulty: Difficulty): number {
  return missionOf(mode).reward * (mode === 'range' ? 1 : DIFFICULTIES[difficulty].reward)
}

const RAID_OBJECTIVES = 3

/**
 * Edifici da demolire nell'incursione: di taglia media, lontani dalla piazzola e
 * fra loro. Restituisce gli indici nelle impronte della mappa.
 */
export function pickObjectives({ footprints }: FieldLayout, random: () => number = Math.random): number[] {
  const candidates = footprints
    .map((print, index) => ({ print, index, volume: print.w * print.d * print.h, distance: Math.hypot(print.x, print.z), order: random() }))
    .filter(({ print, volume, distance }) => print.kind === 'building' && distance > 60 && distance < 180 && volume > 450 && volume < 2000)
    .sort((a, b) => a.order - b.order)
  const chosen: typeof candidates = []
  for (const entry of candidates) {
    if (chosen.length === RAID_OBJECTIVES) break
    if (chosen.every(({ print }) => Math.hypot(print.x - entry.print.x, print.z - entry.print.z) > 70)) chosen.push(entry)
  }
  return chosen.map(({ index }) => index)
}
