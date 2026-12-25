import { useEffect } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { DEFAULT_VIDEO_AUDIO, clampFov, clampSettings, clampVolume, type GroupVolumes, type SoundGroup } from '@/lib/impostazioni'
import { memoriaProtetta } from '@/lib/guardiaSalvataggi'
import { CHIAVI, VERSIONI, eNumero, eTesto, migra, voci } from '@/lib/statoSalvato'

export { clampSettings } from '@/lib/impostazioni'

/* ============================================================================
 * Opzioni del pilota: sensibilità, limite di fps, campo visivo, ombre, asse verticale,
 * volumi dei tre gruppi di suoni e tasti di missione. Non fanno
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

/** Tasti con un altro compito in missione: rientro, guida, qualità, opzioni, zaino, riquadro dei tasti, armi, frecce. */
export function isReserved(code: string): boolean {
  return ['KeyT', 'KeyH', 'KeyQ', 'KeyP', 'KeyI', 'KeyK', 'Tab'].includes(code) || /^(Digit|Arrow|F\d|Meta|Control|Alt)/.test(code)
}

const KEY_NAME: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Spazio', ShiftLeft: 'Maiusc sx', ShiftRight: 'Maiusc dx', Enter: 'Invio' }

export function keyName(code: string): string {
  return KEY_NAME[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')
}

/** Limite di fps: `auto` segue lo schermo, `none` va più in fretta che può. */
export type FpsLimit = 'auto' | 'none' | number
export const FPS_CHOICES: FpsLimit[] = ['auto', 30, 60, 90, 120, 144, 165, 240, 'none']

/** Lo schermo su cui sta la finestra, e se l'app è partita senza aspettarlo. */
export interface Screen {
  hz: number
  unlocked: boolean
}

/** Il limite da far rispettare al ciclo di disegno: `Infinity` quando ci pensa già lo schermo. */
export function frameCap(limit: FpsLimit, { hz, unlocked }: Screen): number {
  if (limit === 'none') return Infinity
  if (limit === 'auto') return unlocked ? hz : Infinity
  return unlocked || limit < hz * 0.98 ? limit : Infinity
}

/** Gli fps a cui punta la risoluzione adattiva: oltre lo schermo non vale la pena di sgranare. */
export function targetFps(limit: FpsLimit, { hz }: Screen): number {
  return typeof limit === 'number' ? Math.min(limit, hz) : hz
}

/** Quanto può essere lungo il nome dell'hangar: deve stare in alto e sull'insegna. */
export const HANGAR_NAME_LIMIT = 20

interface SettingsStore {
  open: boolean
  /** Moltiplicatore della sensibilità di mouse e levetta, 0,25-3. */
  sensitivity: number
  fpsLimit: FpsLimit
  screen: Screen
  /** Nome mostrato ai collaboratori; vuoto finché non lo si sceglie. */
  pilotName: string
  /** Nome dell'hangar: `null` finché non lo si è chiesto, vuoto se si è scelto di non darne. */
  hangarName: string | null
  bindings: Record<PilotAction, string>
  /** Campo visivo verticale della camera di bordo, in gradi (60-110). */
  fov: number
  /** Contatore dei fotogrammi al secondo accanto alla qualità grafica. */
  showFps: boolean
  /** Ombre proiettate: spente alleggeriscono la scheda video. */
  shadows: boolean
  /** Asse verticale invertito per mouse e levetta destra. */
  invertY: boolean
  /** Volume di effetti, ambiente e allarmi, 0-1 ciascuno; il volume generale li moltiplica tutti. */
  volumes: GroupVolumes
  setOpen: (open: boolean) => void
  setSensitivity: (sensitivity: number) => void
  setPilotName: (pilotName: string) => void
  setHangarName: (hangarName: string) => void
  setFpsLimit: (fpsLimit: FpsLimit) => void
  setFov: (fov: number) => void
  setShowFps: (showFps: boolean) => void
  setShadows: (shadows: boolean) => void
  setInvertY: (invertY: boolean) => void
  setGroupVolume: (group: SoundGroup, volume: number) => void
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
      hangarName: null,
      showFps: false,
      fpsLimit: 'auto',
      screen: { hz: 60, unlocked: false },
      bindings: DEFAULT_BINDINGS,
      ...DEFAULT_VIDEO_AUDIO,
      setOpen: (open) => {
        // Il pannello si usa col puntatore: in missione va liberato.
        if (open && document.pointerLockElement) document.exitPointerLock()
        set({ open })
      },
      setSensitivity: (sensitivity) => set({ sensitivity }),
      setPilotName: (pilotName) => set({ pilotName }),
      setHangarName: (hangarName) => set({ hangarName: hangarName.trim().slice(0, HANGAR_NAME_LIMIT) }),
      setFpsLimit: (fpsLimit) => {
        set({ fpsLimit })
        // Solo all'avvio l'app può smettere di aspettare lo schermo: la scelta si lascia scritta per la prossima volta.
        void window.aegis?.display.unlock(fpsLimit === 'none')
      },
      setFov: (fov) => set({ fov: clampFov(fov) }),
      setShadows: (shadows) => set({ shadows }),
      setShowFps: (showFps) => set({ showFps }),
      setInvertY: (invertY) => set({ invertY }),
      setGroupVolume: (group, volume) => set({ volumes: { ...get().volumes, [group]: clampVolume(volume) } }),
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
      name: CHIAVI.settings,
      storage: createJSONStorage(() => memoriaProtetta),
      version: VERSIONI.settings,
      migrate: migra<SettingsStore>,
      partialize: ({ sensitivity, pilotName, hangarName, fpsLimit, bindings, fov, shadows, invertY, volumes, showFps }) => ({ sensitivity, pilotName, hangarName, fpsLimit, bindings, fov, shadows, invertY, volumes, showFps }),
      merge: (saved, current) => {
        const stored = (saved ?? {}) as Partial<SettingsStore>
        const bindings = voci(stored.bindings, eTesto) as Partial<Record<PilotAction, string>>
        // Opzioni salvate prima del movimento laterale: A e D viravano, ora spostano di lato.
        if (!bindings.strafeLeft && !bindings.strafeRight) {
          if (bindings.left === DEFAULT_BINDINGS.strafeLeft) delete bindings.left
          if (bindings.right === DEFAULT_BINDINGS.strafeRight) delete bindings.right
        }
        // Campi nuovi mancanti nel file vecchio: valori di partenza; numeri fuori scala: il limite più vicino.
        return { ...current, ...clampSettings(stored), sensitivity: eNumero(stored.sensitivity) ? stored.sensitivity : 1, showFps: stored.showFps === true, pilotName: eTesto(stored.pilotName) ? stored.pilotName : '', hangarName: eTesto(stored.hangarName) ? stored.hangarName.slice(0, HANGAR_NAME_LIMIT) : null, fpsLimit: FPS_CHOICES.includes(stored.fpsLimit ?? 'auto') ? (stored.fpsLimit ?? 'auto') : 'auto', bindings: { ...DEFAULT_BINDINGS, ...bindings } }
      }
    }
  )
)

/** Legge la frequenza dello schermo, all'avvio e quando la finestra può essere passata su un altro. */
export function useScreen(): void {
  useEffect(() => {
    const read = async (): Promise<void> => {
      const screen = (await window.aegis?.display.get()) ?? { hz: await measureHz(), unlocked: false }
      const { hz, unlocked } = useSettingsStore.getState().screen
      if (screen.hz !== hz || screen.unlocked !== unlocked) useSettingsStore.setState({ screen })
    }
    void read()
    window.addEventListener('focus', read)
    window.addEventListener('resize', read)
    return () => {
      window.removeEventListener('focus', read)
      window.removeEventListener('resize', read)
    }
  }, [])
}

/** Nel browser la frequenza non si può chiedere: la dà la pausa mediana fra i fotogrammi, arrotondata a quelle che esistono. */
async function measureHz(): Promise<number> {
  const gaps: number[] = []
  let last = await new Promise<number>(requestAnimationFrame)
  while (gaps.length < 30) {
    const now = await new Promise<number>(requestAnimationFrame)
    gaps.push(now - last)
    last = now
  }
  const hz = 1000 / gaps.sort((a, b) => a - b)[10]
  return [60, 75, 90, 120, 144, 165, 180, 240].reduce((best, value) => (Math.abs(value - hz) < Math.abs(best - hz) ? value : best))
}
