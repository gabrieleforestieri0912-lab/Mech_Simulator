import { create } from 'zustand'
import { sound } from '@/audio/engine'
import { getBayLayout } from '@/data/bays'
import { applyTool, createBoard, powerOn, type BenchEffect, type BenchResult, type BenchTool, type Board } from '@/lib/bench'
import { INTACT, SCRAP_LIMIT, partAt, wearKeys, type WearKey } from '@/lib/repair'
import type { BayId, Vec3 } from '@/types/mecha'
import { useCompanyStore } from './useCompanyStore'
import { useHangarStore } from './useHangarStore'

/* ============================================================================
 * Banco di riparazione aperto
 * Quale mech, quale modulo, quale attrezzo in mano e com'è messa la scheda.
 * Su un mech in perizia il lavoro finito ripara davvero il pezzo; su uno
 * intero è pratica e non cambia nulla.
 * ========================================================================== */

/** Danno finto delle esercitazioni. */
const PRACTICE_DAMAGE: [number, number] = [0.3, 0.8]
/** Quota da cui suonano gli attrezzi. */
const SOUND_HEIGHT = 3

interface BenchState {
  bayId: BayId | null
  key: WearKey | null
  practice: boolean
  board: Board | null
  tool: BenchTool
  text: string
  ok: boolean
  /** Ultimo gesto riuscito o corto: la scena ci fa sopra il movimento dell'attrezzo e le scintille. */
  act: { n: number; effect: BenchEffect; at?: string } | null
  open: (bayId: BayId, key?: WearKey) => void
  choose: (key: WearKey) => void
  setTool: (tool: BenchTool) => void
  use: (id: string) => void
  power: () => void
  close: () => void
}

const wearOf = (bayId: BayId) => useCompanyStore.getState().wear[bayId]

/** Perché quel mech non può stare al banco, o null. */
export function benchBlock(status: string | undefined): string | null {
  if (status === undefined || status === 'assess') return null
  return status === 'repairing' ? 'Il mech è già in mano all’officina' : 'Il mech non è in hangar'
}

function play(effect: BenchEffect, bay: BayId): void {
  const [x, , z] = getBayLayout(bay).position
  const at: Vec3 = [x, SOUND_HEIGHT, z]
  if (effect === 'unscrew') sound.work('ratchet', at, 0.7)
  else if (effect === 'solder') sound.work('weld', at, 0.6)
  else if (effect === 'short') sound.zap(at)
  else if (effect === 'power') sound.equip(at)
  else sound.uiClick(effect === 'measure' ? 'click' : effect === 'pull' ? 'open' : 'close')
}

export const useBenchStore = create<BenchState>()((set, get) => {
  /** Mette in scena il risultato di un gesto. */
  const settle = (bayId: BayId, result: BenchResult): void => {
    set((state) => ({
      board: result.board,
      text: result.text,
      ok: result.ok,
      act: result.effect ? { n: (state.act?.n ?? 0) + 1, effect: result.effect, at: result.at } : state.act
    }))
    if (result.effect) play(result.effect, bayId)
  }

  return {
    bayId: null,
    key: null,
    practice: true,
    board: null,
    tool: 'driver',
    text: '',
    ok: true,
    act: null,

    open: (bayId, key) => {
      const wear = wearOf(bayId)
      if (benchBlock(wear?.status)) return
      useCompanyStore.getState().setView(null)
      const hangar = useHangarStore.getState()
      if (hangar.activeBay !== bayId || hangar.cameraMode !== 'bay') hangar.setActiveBay(bayId)
      const loadout = wear?.loadout ?? hangar.bays[bayId - 1].loadout
      const keys = wearKeys(loadout).filter((entry) => partAt(loadout, entry))
      const first = keys.find((entry) => benchable(wear?.parts[entry] ?? 1))
      set({ bayId })
      get().choose(key ?? first ?? 'electronics')
    },

    choose: (key) => {
      const { bayId } = get()
      if (!bayId) return
      const health = wearOf(bayId)?.parts[key] ?? 1
      const practice = !benchable(health)
      const [low, high] = PRACTICE_DAMAGE
      set({
        key,
        practice,
        board: createBoard(practice ? low + Math.random() * (high - low) : 1 - health),
        tool: 'driver',
        ok: true,
        act: null,
        text: practice ? 'Esercitazione: togli le quattro viti col cacciavite' : 'Togli le quattro viti col cacciavite'
      })
    },

    setTool: (tool) => {
      if (tool !== get().tool) sound.uiClick()
      set({ tool })
    },

    use: (id) => {
      const { bayId, board, tool } = get()
      if (bayId && board) settle(bayId, applyTool(board, id, tool))
    },

    power: () => {
      const { bayId, key, board, practice } = get()
      if (!bayId || !key || !board) return
      const result = powerOn(board)
      // Il pezzo si ripara solo se in magazzino ci sono i materiali: se mancano la scheda resta spenta, pronta.
      if (result.ok && !practice && !useCompanyStore.getState().repairByHand(bayId, key)) {
        set({ ok: false, text: 'La scheda è a posto, ma mancano i materiali per rimontare il modulo' })
        return
      }
      settle(bayId, result)
    },

    close: () => set({ bayId: null, key: null, board: null, act: null })
  }
})

/** Un pezzo che si può sistemare a mano: usurato, ma non da buttare. */
export function benchable(health: number): boolean {
  return health < INTACT && health > SCRAP_LIMIT
}

// Cambiando mech, tornando in hangar o partendo per una missione il banco si chiude da solo.
useHangarStore.subscribe((state) => {
  const { bayId, close } = useBenchStore.getState()
  if (bayId && (state.activeBay !== bayId || state.cameraMode !== 'bay' || state.bays[bayId - 1].testMode)) close()
})
