import { useEffect, useState } from 'react'
import { HangarScene } from './components/3d/HangarScene'
import { BootScreen } from './components/ui/BootScreen'
import { BuildPanel } from './components/ui/BuildPanel'
import { HelpOverlay } from './components/ui/HelpOverlay'
import { InventoryPanel } from './components/ui/InventoryPanel'
import { LoadoutPanel } from './components/ui/LoadoutPanel'
import { LogPanel } from './components/ui/LogPanel'
import { PerfMeter } from './components/ui/PerfMeter'
import { TestPanel } from './components/ui/TestPanel'
import { Toast } from './components/ui/Toast'
import { TopBar } from './components/ui/TopBar'
import { KeyHint } from './components/ui/primitives'
import { getBayLayout } from './data/bays'
import { useActiveBay, useHangarStore } from './store/useHangarStore'
import { nextQualityPreference, useQualityStore } from './store/useQualityStore'
import type { BayId } from './types/mecha'

/** Scorciatoie globali. Gli input testuali hanno sempre la precedenza. */
function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const store = useHangarStore.getState()

      if (event.key === 'Escape') {
        if (store.helpOpen) store.toggleHelp()
        else if (store.toast) store.dismissToast()
        return
      }
      if (!store.booted) return

      if (event.key >= '1' && event.key <= '5') {
        const id = Number(event.key) as BayId
        if (store.activeBay !== id) store.setActiveBay(id)
        event.preventDefault()
        return
      }

      switch (event.code) {
        case 'KeyO':
          store.setCameraMode(store.cameraMode === 'bay' ? 'overview' : 'bay')
          break
        case 'KeyH':
          store.toggleHelp()
          break
        case 'KeyT':
          store.toggleTestMode()
          break
        case 'KeyF':
          store.triggerFire()
          break
        case 'KeyS':
          store.triggerStress()
          break
        case 'KeyM':
          store.toggleEngine()
          break
        case 'KeyR':
          store.resetTarget()
          break
        case 'KeyQ': {
          const quality = useQualityStore.getState()
          quality.setPreference(nextQualityPreference(quality.preference))
          break
        }
        default:
          return
      }
      event.preventDefault()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/**
 * Dock laterale destro: le tre schede (build, hardpoint, collaudo) evitano di
 * dover scorrere per raggiungere i comandi di test. Cambiare scheda non perde
 * nessuno stato: ogni pannello resta agganciato allo store.
 */
type DockTab = 'build' | 'loadout' | 'test'

const DOCK_TABS: Array<{ id: DockTab; label: string }> = [
  { id: 'build', label: 'Build' },
  { id: 'loadout', label: 'Hardpoint' },
  { id: 'test', label: 'Collaudo' }
]

function RightDock() {
  const [tab, setTab] = useState<DockTab>('build')
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)

  // Avviando il collaudo (anche da tastiera) la scheda corretta viene aperta.
  useEffect(() => {
    if (testMode) setTab('test')
  }, [testMode])

  return (
    <aside className="pointer-events-auto flex h-full w-[372px] min-h-0 shrink-0 flex-col gap-2">
      <div className="panel shrink-0">
        <div className="flex items-stretch gap-1 p-1.5" role="tablist" aria-label="Pannelli di controllo">
          {DOCK_TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className="tab"
              data-active={tab === entry.id}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
              {entry.id === 'test' && testMode ? <span className="live-dot ml-1.5" /> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === 'build' ? <BuildPanel /> : null}
        {tab === 'loadout' ? <LoadoutPanel /> : null}
        {tab === 'test' ? <TestPanel /> : null}
      </div>
    </aside>
  )
}

/** Baia attiva e scorciatoie sempre visibili in basso al centro. */
function ViewportHud() {
  const bay = useActiveBay()
  const layout = getBayLayout(bay.id)

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 hidden justify-center px-4 md:flex">
      <div className="flex items-center gap-3 border border-holo/15 bg-black/55 px-4 py-1.5 backdrop-blur-sm">
        <span className="font-tech text-[8px] uppercase tracking-[0.16em] text-slate-400/70">
          {layout.name} // SECTOR {layout.sector}
        </span>
        <span className="h-3 w-px bg-holo/20" />
        <span className="font-tech text-[8px] uppercase tracking-[0.16em] text-slate-400/70">
          {bay.testMode ? 'COLLAUDO ATTIVO' : 'MODALITÀ COSTRUZIONE'}
        </span>
        <span className="h-3 w-px bg-holo/20" />
        <span className="flex items-center gap-1.5 font-tech text-[8px] uppercase tracking-[0.1em] text-slate-500/65">
          <KeyHint>1-5</KeyHint> baia
          <KeyHint>T</KeyHint> test
          <KeyHint>H</KeyHint> guida
        </span>
        <span className="h-3 w-px bg-holo/20" />
        <PerfMeter />
      </div>
    </div>
  )
}

export function App() {
  useKeyboardShortcuts()

  return (
    <div className="relative h-full w-full overflow-hidden bg-void">
      <div className="absolute inset-0">
        <HangarScene />
      </div>

      <div className="scanlines pointer-events-none absolute inset-0 z-[5]" />
      <div className="vignette pointer-events-none absolute inset-0 z-[6]" />

      <TopBar />

      <main className="pointer-events-none absolute inset-x-3 bottom-3 top-[82px] z-20 flex items-start justify-between gap-3">
        <aside className="pointer-events-auto flex h-full w-[336px] min-h-0 flex-col gap-3">
          <InventoryPanel />
          <LogPanel />
        </aside>

        <div className="hidden min-w-0 flex-1 xl:block" aria-hidden />

        <RightDock />
      </main>

      <ViewportHud />
      <Toast />
      <HelpOverlay />
      <BootScreen />
    </div>
  )
}
