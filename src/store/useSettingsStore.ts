import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/* ============================================================================
 * Opzioni del pilota: sensibilità dello sguardo e tasti di missione. Non fanno
 * parte della partita: restano le stesse cambiando salvataggio.
 * ========================================================================== */

export type PilotAction = 'forward' | 'back' | 'strafeLeft' | 'strafeRight' | 'left' | 'right' | 'jump' | 'lock' | 'fireAll' | 'repair' | 'view' | 'eject' | 'smoke' | 'strike' | 'autopilot' | 'bailout'

export const ACTION_LABEL: Record<PilotAction, string> = {
  forward: 'Avanti',
  back: 'Indietro',
  strafeLeft: 'Di lato a sinistra',
  strafeRight: 'Di lato a destra',
  left: 'Vira a sinistra',
  right: 'Vira a destra',
  jump: 'Salta',
  lock: "Aggancia l'ostile nel mirino",
  fireAll: 'Fuoco con tutte le armi',
  repair: 'Riparazione in campo',
  view: 'Prima o terza persona',
  eject: "Sgancia l'arma selezionata",
  smoke: 'Lancia i fumogeni',
  strike: "Salva della nave appoggio sull'ostile agganciato",
  autopilot: 'Pilota automatico',
  bailout: 'Lanciati col paracadute, o risali sul mech'
}

export const DEFAULT_BINDINGS: Record<PilotAction, string> = {
  forward: 'KeyW',
  back: 'KeyS',
  strafeLeft: 'KeyA',
  strafeRight: 'KeyD',
  // Lo scafo segue già lo sguardo: la virata a mano sta sulle frecce.
  left: 'ArrowLeft',
  right: 'ArrowRight',
  jump: 'Space',
  lock: 'KeyE',
  fireAll: 'KeyF',
  repair: 'KeyR',
  view: 'KeyV',
  eject: 'KeyX',
  smoke: 'KeyC',
  strike: 'KeyB',
  autopilot: 'KeyG',
  bailout: 'KeyZ'
}

/** Tasti con un altro compito in missione: rientro, guida, qualità, opzioni, armi, frecce. */
export function isReserved(code: string): boolean {
  return ['KeyT', 'KeyH', 'KeyQ', 'KeyP', 'Tab'].includes(code) || /^(Digit|Arrow|F\d|Meta|Control|Alt)/.test(code)
}

const KEY_NAME: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Spazio', ShiftLeft: 'Maiusc sx', ShiftRight: 'Maiusc dx', Enter: 'Invio' }

export function keyName(code: string): string {
  return KEY_NAME[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')
}

interface SettingsStore {
  open: boolean
  /** Moltiplicatore della sensibilità di mouse e levetta, 0,25-3. */
  sensitivity: number
  /** Nome mostrato ai collaboratori; vuoto finché non lo si sceglie. */
  pilotName: string
  bindings: Record<PilotAction, string>
  setOpen: (open: boolean) => void
  setSensitivity: (sensitivity: number) => void
  setPilotName: (pilotName: string) => void
  /** Assegna il tasto; se lo usa già un'altra azione le due si scambiano. */
  bind: (action: PilotAction, code: string) => void
  resetBindings: () => void
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set, get) => ({
      open: false,
      sensitivity: 1,
      pilotName: '',
      bindings: DEFAULT_BINDINGS,
      setOpen: (open) => {
        // Il pannello si usa col puntatore: in missione va liberato.
        if (open && document.pointerLockElement) document.exitPointerLock()
        set({ open })
      },
      setSensitivity: (sensitivity) => set({ sensitivity }),
      setPilotName: (pilotName) => set({ pilotName }),
      bind: (action, code) => {
        const { bindings } = get()
        const next = { ...bindings, [action]: code }
        for (const other of Object.keys(bindings) as PilotAction[]) {
          if (other !== action && bindings[other] === code) next[other] = bindings[action]
        }
        set({ bindings: next })
      },
      resetBindings: () => set({ bindings: DEFAULT_BINDINGS })
    }),
    {
      name: 'mechsim.settings.v1',
      partialize: ({ sensitivity, pilotName, bindings }) => ({ sensitivity, pilotName, bindings }),
      merge: (saved, current) => {
        const stored = (saved ?? {}) as Partial<SettingsStore>
        const bindings = { ...stored.bindings } as Partial<Record<PilotAction, string>>
        // Opzioni salvate prima del movimento laterale: A e D viravano, ora spostano di lato.
        if (!bindings.strafeLeft && !bindings.strafeRight) {
          if (bindings.left === DEFAULT_BINDINGS.strafeLeft) delete bindings.left
          if (bindings.right === DEFAULT_BINDINGS.strafeRight) delete bindings.right
        }
        return { ...current, sensitivity: stored.sensitivity ?? 1, pilotName: stored.pilotName ?? '', bindings: { ...DEFAULT_BINDINGS, ...bindings } }
      }
    }
  )
)
