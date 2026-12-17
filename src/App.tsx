import { useEffect, useRef, useState } from 'react'
import { HangarScene } from './components/3d/HangarScene'
import { BootScreen } from './components/ui/BootScreen'
import { BuildPanel } from './components/ui/BuildPanel'
import { HelpOverlay } from './components/ui/HelpOverlay'
import { InventoryPanel } from './components/ui/InventoryPanel'
import { LoadoutPanel } from './components/ui/LoadoutPanel'
import { LogPanel } from './components/ui/LogPanel'
import { CompanyPanel } from './components/ui/CompanyPanel'
import { ThumbnailStudio } from './components/thumbs/ThumbnailStudio'
import { EmptyBayCard } from './components/ui/EmptyBayCard'
import { FieldHud } from './components/ui/FieldHud'
import { MissionDebrief } from './components/ui/MissionDebrief'
import { MechDossier } from './components/ui/MechDossier'
import { ResourceBar, useCompanyClock } from './components/ui/ResourceBar'
import { OptionsPanel, useStartupBackup } from './components/ui/OptionsPanel'
import { PerfMeter } from './components/ui/PerfMeter'
import { TestPanel } from './components/ui/TestPanel'
import { Toast } from './components/ui/Toast'
import { TopBar } from './components/ui/TopBar'
import { Dot, KeyHint } from './components/ui/primitives'
import { getBayLayout, isBayId } from './data/bays'
import { useActiveBay, useHangarStore } from './store/useHangarStore'
import { useAudioStore } from './store/useAudioStore'
import { useCompanyStore } from './store/useCompanyStore'
import { nextQualityPreference, useQualityStore } from './store/useQualityStore'
import { useSettingsStore } from './store/useSettingsStore'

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
      // Un tasto tenuto premuto vale una volta: T farebbe partire e rientrare il mech a raffica, pagando ogni volta.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return

      const store = useHangarStore.getState()

      const options = useSettingsStore.getState()
      if (event.key === 'Escape') {
        if (options.open) options.setOpen(false)
        else if (store.helpOpen) store.toggleHelp()
        else if (store.dossierOpen) store.toggleDossier()
        else if (useCompanyStore.getState().debrief !== null) useCompanyStore.getState().closeDebrief()
        else if (useCompanyStore.getState().view) useCompanyStore.getState().setView(null)
        else if (store.toast) store.dismissToast()
        return
      }
      if (!store.booted) return
      if (event.code === 'KeyP') {
        options.setOpen(!options.open)
        return
      }
      // Con le opzioni aperte i tasti non devono agire sotto il pannello.
      if (options.open) return

      // In missione tastiera e mouse sono del pilota (FieldCamera): qui restano solo uscita, guida e qualità.
      if (store.bays[store.activeBay - 1]?.testMode && !['KeyT', 'KeyH', 'KeyQ'].includes(event.code)) return

      const digit = Number(event.key)
      if (isBayId(digit)) {
        // Dalla panoramica anche il numero della baia già selezionata la apre.
        if (store.activeBay !== digit || store.cameraMode !== 'bay') store.setActiveBay(digit)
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
          // Partenza e rientro passano dall'azienda: un mech in officina o rottamato non parte.
          useCompanyStore.getState().requestMission(store.activeBay)
          break
        case 'KeyD':
          store.toggleDossier()
          break
        case 'KeyA':
          useAudioStore.getState().toggle()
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
 * Dock di destra: tre schede (build, montaggio, collaudo) al posto di una
 * colonna da scorrere. Cambiare scheda non perde nulla: ogni pannello legge
 * lo store.
 */
type DockTab = 'build' | 'loadout' | 'test'

const DOCK_TABS: Array<{ id: DockTab; label: string }> = [
  { id: 'build', label: 'Build' },
  { id: 'loadout', label: 'Montaggio' },
  { id: 'test', label: 'Collaudo' }
]

function RightDock() {
  const [tab, setTab] = useState<DockTab>('build')
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)

  // Avviando il collaudo (anche da tastiera) si apre la scheda giusta.
  useEffect(() => {
    if (testMode) setTab('test')
  }, [testMode])

  return (
    <aside className="pointer-events-auto flex h-full min-h-0 w-[360px] shrink-0 flex-col gap-2">
      <div className="seg shrink-0" role="tablist" aria-label="Pannelli">
        {DOCK_TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            className="seg-item"
            data-active={tab === entry.id}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
            {entry.id === 'test' && testMode ? <Dot status="crit" /> : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'build' ? <BuildPanel /> : null}
        {tab === 'loadout' ? <LoadoutPanel /> : null}
        {tab === 'test' ? <TestPanel /> : null}
      </div>
    </aside>
  )
}

/** Striscia in basso, nello spazio libero fra le due colonne: baia, stato, fps. */
function ViewportHud() {
  const bay = useActiveBay()
  const layout = getBayLayout(bay.id)

  return (
    <div className="pointer-events-none absolute bottom-3 left-[344px] right-[384px] z-10 hidden justify-center md:flex">
      <div className="flex h-10 items-center gap-4 whitespace-nowrap rounded-control border border-line bg-surface-card pl-4 pr-2 text-label text-fg-2">
        <span>
          <span className="font-medium text-fg">{layout.name}</span>
          {bay.testMode ? ', in collaudo' : ', in montaggio'}
        </span>
        <span className="flex items-center gap-2 text-fg-3">
          <KeyHint>1–6</KeyHint>
          baia
        </span>
        <PerfMeter />
      </div>
    </div>
  )
}

/**
 * Dissolvenza dal nero al cambio di luogo, hangar o campo di prova: copre il
 * salto della camera e il primo fotogramma del nuovo ambiente.
 */
function PlaceFade({ testing }: { testing: boolean }) {
  const [cut, setCut] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setCut((value) => value + 1)
  }, [testing])
  if (cut === 0) return null
  return <div key={cut} className="place-fade pointer-events-none absolute inset-0 z-10 bg-black" aria-hidden />
}

export function App() {
  useKeyboardShortcuts()
  useCompanyClock()
  useStartupBackup()
  // In panoramica la fila dei mecha ha tutto lo schermo: i pannelli tornano scegliendo una baia.
  const overview = useHangarStore((state) => state.cameraMode !== 'bay')
  // Durante il collaudo l'arsenale è bloccato: si toglie di mezzo e lascia vedere la corsia.
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // Baia rottamata: niente arsenale né collaudo, solo la scelta fra ricostruire e comprare.
  const activeBay = useHangarStore((state) => state.activeBay)
  const empty = useCompanyStore((state) => state.wear[activeBay]?.status === 'empty')

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-page">
      <div className="absolute inset-0">
        <HangarScene />
      </div>
      <PlaceFade testing={testing} />

      <TopBar />
      <ResourceBar />
      <CompanyPanel />

      {testing ? <FieldHud /> : null}

      {!overview && empty && !testing ? <EmptyBayCard /> : null}

      {!overview && !testing && !empty && (
        <main className="pointer-events-none absolute inset-x-3 bottom-3 top-[112px] z-20 flex items-start justify-between gap-3">
          <aside className="pointer-events-auto flex h-full min-h-0 w-[320px] shrink-0 flex-col justify-end gap-3">
            {!testing && <InventoryPanel />}
            <LogPanel />
          </aside>

          <RightDock />
        </main>
      )}

      <MechDossier />
      {testing ? null : <ViewportHud />}
      <Toast />
      <MissionDebrief />
      <HelpOverlay />
      <OptionsPanel />
      <ThumbnailStudio />
      <BootScreen />
    </div>
  )
}
