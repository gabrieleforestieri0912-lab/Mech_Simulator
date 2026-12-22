import * as THREE from 'three'
import { create } from 'zustand'
import { blastBus } from '@/lib/events'
import { inSquad, leading } from '@/net/role'
import { addFire, spawnDebris, spawnPuffs } from './effects'
import type { Footprint } from './fieldMap'
import { field, fieldLayout, pushMessage } from './fieldState'

/* ============================================================================
 * Distruzione della città
 * Ogni edificio e ogni oggetto solido della mappa ha dei punti struttura. I
 * colpi li consumano, le esplosioni anche nel raggio, il mech che ci cammina
 * contro li sfonda. Un palazzo perde i piani alti a pezzi (due cedimenti) e a
 * zero crolla: muri e solai cadono come pezzi rigidi e resta un cumulo di
 * monconi e macerie; il suo collider sparisce e ci si passa sopra. `FieldMap`
 * legge le richieste di animazione e muove i pezzi.
 * ========================================================================== */

export type ChangeKind = 'crumble' | 'collapse'

export interface StructureState {
  hp: number
  maxHp: number
  /** Cedimenti già avvenuti: 0, 1 o 2. */
  stage: number
  down: boolean
}

export interface StructureChange {
  index: number
  kind: ChangeKind
  /** Quota sopra la quale i vertici crollano, per un cedimento. */
  cut: number
  at: number
}

export const destruction = {
  structures: [] as StructureState[],
  /** Richieste per `FieldMap`: geometria da cambiare. Le consuma lei. */
  changes: [] as StructureChange[],
  /** Nuova missione: `FieldMap` rimette in piedi tutti i palazzi. */
  restore: false
}

/** Versione dei collider: cambia quando un edificio crolla e il suo collider va tolto. */
export const useDestruction = create<{ version: number; down: Set<number> }>(() => ({ version: 0, down: new Set() }))

/** Il danno dei colpi agli edifici, rispetto a quello sulle corazze dei mech. */
const STRUCTURE_FACTOR = 1
/** Punti struttura per metro cubo di palazzo: un palazzo medio regge una decina di colpi pesanti. */
const BUILDING_HP_PER_M3 = 2.2
const PROP_HP = 280

export function resetDestruction(): void {
  destruction.structures = fieldLayout().footprints.map((print) => {
    const maxHp = print.kind === 'building' ? print.w * print.d * print.h * BUILDING_HP_PER_M3 : PROP_HP
    return { hp: maxHp, maxHp, stage: 0, down: false }
  })
  destruction.changes = []
  destruction.restore = true
  useDestruction.setState({ version: useDestruction.getState().version + 1, down: new Set() })
}

const local = new THREE.Vector3()
const world = new THREE.Vector3()

/** Distanza in pianta dal punto (coordinate della mappa) al bordo dell'impronta; zero se ci sta dentro. */
function distanceTo(print: Footprint, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - print.x) - print.w / 2)
  const dz = Math.max(0, Math.abs(z - print.z) - print.d / 2)
  return Math.hypot(dx, dz)
}

/** Centro dell'impronta in coordinate del mondo, alla quota `y`. */
function centre(print: Footprint, y: number): THREE.Vector3 {
  return world.set(field.centre.x + print.x, y, field.centre.z + print.z)
}

/** Danno a una struttura; `point` è dove l'ha presa, in coordinate del mondo. */
export function damageStructure(index: number, damage: number, point?: THREE.Vector3, mine = true): void {
  // Gli edifici li danneggia chi conduce la battaglia, che vede volare i colpi di tutti.
  if (!leading()) return
  const state = destruction.structures[index]
  const print = fieldLayout().footprints[index]
  // Senza i suoi solidi (i container dei depositi) non si saprebbe cosa far crollare: resta in piedi.
  if (!state || !print || state.down || !print.parts) return
  state.hp -= damage * STRUCTURE_FACTOR
  if (point && damage > 60) spawnDebris(point, Math.min(6, 1 + Math.floor(damage / 120)), 5, 0.3, { up: 0.7, spread: 0.4, mix: print.kind === 'building' ? 'building' : 'metal' })
  settle(index, print, state, mine)
}

/** Edifici come li ha chi ospita: ciò che manca crolla adesso. */
export function matchStructures(fallen: number[], crumbled: Array<[index: number, stage: number]>): void {
  const match = (index: number, hp: number, done: (state: StructureState) => boolean) => {
    const state = destruction.structures[index]
    const print = fieldLayout().footprints[index]
    if (!state || !print?.parts || state.down || done(state)) return
    state.hp = hp * state.maxHp
    settle(index, print, state, false)
  }
  for (const index of fallen) match(index, 0, () => false)
  for (const [index, stage] of crumbled) match(index, stage === 1 ? 0.5 : 0.2, (state) => state.stage >= stage)
}

/** Le conseguenze dei punti struttura rimasti: cedimenti e crollo. */
function settle(index: number, print: Footprint, state: StructureState, mine: boolean): void {
  if (print.kind !== 'building') {
    if (state.hp <= 0) {
      state.down = true
      destruction.changes.push({ index, kind: 'collapse', cut: 0, at: field.time })
      const at = centre(print, 0.8)
      spawnDebris(at, 10, 5, 0.5, { up: 0.8, spread: 1.2, mix: 'metal' })
      spawnPuffs('dust', at, 3, { radius: 1.5, size: 2.5 })
      blastBus.emit({ position: at.toArray() as [number, number, number], power: 0.5, rubble: true, sound: 'crush' })
      removeCollider(index)
    }
    return
  }

  // Due cedimenti prima del crollo: i piani alti vengono giù a pezzi.
  const fraction = state.hp / state.maxHp
  const wanted = fraction < 0.33 ? 2 : fraction < 0.66 ? 1 : 0
  if (wanted > state.stage && state.hp > 0) {
    state.stage = wanted
    const cut = print.h * (wanted === 1 ? 0.72 : 0.45)
    destruction.changes.push({ index, kind: 'crumble', cut, at: field.time })
    const top = centre(print, cut + 1)
    spawnDebris(top, 34, 4, 0.4, { up: 0.3, spread: Math.min(print.w, print.d) * 0.6, mix: 'building' })
    spawnPuffs('dust', top, 5, { radius: Math.min(print.w, print.d) * 0.4, size: 4, rise: 0.4, life: 8, alpha: 0.3 })
    blastBus.emit({ position: top.toArray() as [number, number, number], power: 0.6, rubble: true, sound: 'collapse' })
  }
  if (state.hp <= 0) collapse(index, print, mine)
}

function collapse(index: number, print: Footprint, mine: boolean): void {
  const state = destruction.structures[index]
  state.down = true
  // In squadra il conto è di tutti: chi ha dato il colpo di grazia lo sa solo chi conduce la battaglia.
  if (mine || inSquad()) field.stats.buildings += 1
  destruction.changes.push({ index, kind: 'collapse', cut: 0, at: field.time })
  const size = Math.min(1.5, (print.w * print.d * print.h) / 2000)
  const base = centre(print, 2).clone()
  // Il palazzo viene giù in due o tre secondi: polvere che si allarga a terra, macerie che rotolano fuori.
  spawnPuffs('dust', base, Math.round(10 + size * 8), { radius: Math.max(print.w, print.d) * 0.6, size: 5, rise: 0.7, life: 10, alpha: 0.32 })
  // Le macerie restano a terra a lungo: è ciò che resta del palazzo.
  spawnDebris(base, Math.round(70 + size * 70), 5, 0.7, { up: 0.5, spread: Math.max(print.w, print.d) * 0.7, life: 150, mix: 'building' })
  if (Math.random() < 0.6) addFire(centre(print, 0.6).clone(), 40, 1.2)
  blastBus.emit({ position: base.toArray() as [number, number, number], power: 0.8 + size * 0.5, rubble: true, sound: 'collapse' })
  removeCollider(index)
  if (field.player.position.distanceTo(base) < 140) pushMessage('Un palazzo è crollato')
}

function removeCollider(index: number): void {
  const current = useDestruction.getState()
  const down = new Set(current.down)
  down.add(index)
  useDestruction.setState({ version: current.version + 1, down })
}

/** Colpo o esplosione in `point` (mondo): danno pieno all'edificio colpito, decrescente nel raggio. `mine`: conta nel rapporto. */
export function damageAt(point: THREE.Vector3, damage: number, radius = 0, mine = true, hostile = false): void {
  const x = point.x - field.centre.x
  const z = point.z - field.centre.z
  const prints = fieldLayout().footprints
  const reach = Math.max(0.6, radius)
  for (let index = 0; index < prints.length; index += 1) {
    const print = prints[index]
    if (Math.abs(x - print.x) > print.w / 2 + reach + 1 || Math.abs(z - print.z) > print.d / 2 + reach + 1) continue
    if (point.y > print.h + reach) continue
    const distance = distanceTo(print, x, z)
    if (distance > reach) continue
    // Nell'incursione i colpi vaganti degli ostili non fanno il lavoro del pilota sui suoi obiettivi.
    if (hostile && field.objectives.includes(index)) continue
    const falloff = radius > 0 ? 1 - (distance / reach) * 0.7 : 1
    damageStructure(index, damage * falloff, local.copy(point), mine)
  }
}

/** Il danno di un colpo al mondo: quello dei compagni e degli alleati non conta nel rapporto. */
export function damageFromShot(shot: { owner?: 'player' | 'enemy'; ally?: boolean; remote?: boolean; damage: number; blast?: number }, point: THREE.Vector3): void {
  damageAt(point, shot.damage, shot.blast ?? 0, !shot.remote && !shot.ally, shot.owner === 'enemy')
}

/**
 * Il mech che cammina contro un edificio lo sfonda: danno proporzionale a
 * massa e velocità. Restituisce l'indice di ciò che ha urtato, o -1.
 */
export function crushAt(position: THREE.Vector3, radius: number, tons: number, speed: number, delta: number): number {
  const x = position.x - field.centre.x
  const z = position.z - field.centre.z
  const prints = fieldLayout().footprints
  for (let index = 0; index < prints.length; index += 1) {
    const state = destruction.structures[index]
    if (!state || state.down) continue
    const print = prints[index]
    if (distanceTo(print, x, z) > radius) continue
    damageStructure(index, tons * Math.max(0.6, speed) * 45 * delta)
    return index
  }
  return -1
}
