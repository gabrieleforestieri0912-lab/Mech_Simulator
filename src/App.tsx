import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HangarScene } from './components/3d/HangarScene'
import { BenchScreen } from './components/ui/BenchScreen'
import { BootScreen } from './components/ui/BootScreen'
import { HangarHub } from './components/ui/HangarHub'
import { GraficaBanner } from './components/ui/GraficaBanner'
import { HelpOverlay } from './components/ui/HelpOverlay'
import { NomeHangar } from './components/ui/NomeHangar'
import { PrimoAvvio } from './components/ui/PrimoAvvio'
import { StationHint } from './components/ui/StationHint'
import { LicenzaScreen, useSchermataLicenza } from './components/ui/LicenzaScreen'
import { CompanyPanel } from './components/ui/CompanyPanel'
import { ConfirmDialog } from './components/ui/ConfirmDialog'
import { ThumbnailStudio } from './components/thumbs/ThumbnailStudio'
import { EmptyBayCard } from './components/ui/EmptyBayCard'
import { FieldHud } from './components/ui/FieldHud'
import { MissionDebrief } from './components/ui/MissionDebrief'
import { MechDossier } from './components/ui/MechDossier'
import { MechScreen } from './components/ui/MechScreen'
import { ResourceBar, useCompanyClock } from './components/ui/ResourceBar'
import { OptionsPanel, useStartupBackup } from './components/ui/OptionsPanel'
import { PauseMenu } from './components/ui/PauseMenu'
import { Toast } from './components/ui/Toast'
import { TopBar } from './components/ui/TopBar'
import { isBayId } from './data/bays'
import { field } from './field/fieldState'
import { canPause, inMission, openPause } from './field/pause'
import { useMateLink } from './net/mates'
import { useSquad } from './net/squad'
import { loading } from './store/useBootStore'
import { useHangarStore } from './store/useHangarStore'
import { useAudioStore } from './store/useAudioStore'
import { useBenchStore } from './store/useBenchStore'
import { useCompanyStore } from './store/useCompanyStore'
import { licenzaBloccata, useLicenzaStore } from './store/useLicenzaStore'
import { usePauseStore } from './store/usePauseStore'
import { nextQualityPreference, useQualityStore } from './store/useQualityStore'
import { useScreen, useSettingsStore } from './store/useSettingsStore'

/** Entro questo tempo dall'apertura della pausa un Esc è ancora quello che l'ha aperta, ms. */
const ESC_GRACE_MS = 250

/** Scorciatoie globali. Gli input testuali hanno sempre la precedenza. */
function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // F11 è un comando della finestra, non del simulatore: vale anche con la schermata della licenza,
      // in un campo di testo e in missione. Nel browser (senza app) non fa nulla e lascia fare al browser.
      // Il preventDefault evita che lo scatti anche la voce di menu del sistema: due volte sarebbe nessuna.
      if (event.code === 'F11') {
        if (window.aegis?.finestra) {
          event.preventDefault()
          if (!event.repeat) void window.aegis.finestra.schermoIntero()
        }
        return
      }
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
        const pause = usePauseStore.getState()
        if (options.open) options.setOpen(false)
        else if (store.helpOpen) store.toggleHelp()
        else if (pause.view) {
          // L'Esc che ha appena liberato il puntatore non richiude il menu che ha aperto.
          if (performance.now() - pause.openedAt < ESC_GRACE_MS) return
          if (pause.view === 'menu') pause.close()
          else pause.show('menu')
        } else if (inMission() && canPause()) {
          // Con lo zaino aperto Esc chiude quello.
          if (field.foot.bagOpen) field.foot.bagOpen = false
          else openPause()
        }
        else if (store.dossierOpen) store.toggleDossier()
        else if (useCompanyStore.getState().debrief !== null) useCompanyStore.getState().closeDebrief()
        else if (useCompanyStore.getState().view) useCompanyStore.getState().setView(null)
        else if (useBenchStore.getState().bayId) useBenchStore.getState().close()
        else if (store.toast) store.dismissToast()
        // Per ultimo: dalla vista della stazione Esc torna alla panoramica, come S, ma non dietro la schermata della licenza.
        else if (store.cameraMode === 'station' && store.booted && !licenzaBloccata()) store.setCameraMode('overview')
        return
      }
      if (!store.booted || loading()) return
      // Con la schermata della licenza sopra, i tasti non devono far partire il simulatore dietro.
      if (licenzaBloccata()) return
      if (event.code === 'KeyP') {
        options.setOpen(!options.open)
        return
      }
      // Con le opzioni aperte i tasti non devono agire sotto il pannello.
      if (options.open) return

      // In missione tastiera e mouse sono del pilota (FieldCamera): qui restano solo uscita, guida e qualità.
      if (store.bays[store.activeBay - 1]?.testMode && !['KeyT', 'KeyH', 'KeyQ'].includes(event.code)) return

      // Al banco i numeri scelgono l'attrezzo (BenchScreen) e gli altri tasti non portano altrove.
      if (useBenchStore.getState().bayId && !['KeyH', 'KeyA', 'KeyQ'].includes(event.code)) return

      const digit = Number(event.key)
      if (isBayId(digit)) {
        // Dalla panoramica anche il numero della baia già selezionata la apre.
        if (store.activeBay !== digit || store.cameraMode !== 'bay') store.setActiveBay(digit)
        event.preventDefault()
        return
      }

      switch (event.code) {
        case 'KeyO':
          // Dalla vista della stazione si torna alla panoramica; da lì in poi `O` alterna mech e hangar.
          store.setCameraMode(store.cameraMode === 'overview' ? 'bay' : 'overview')
          break
        case 'KeyS':
          store.setCameraMode(store.cameraMode === 'station' ? 'overview' : 'station')
          break
        case 'KeyH':
          store.toggleHelp()
          break
        case 'KeyT':
          // Sul campo un tasto solo non abbandona: si apre la conferma. A missione finita si rientra subito.
          if (inMission() && canPause()) openPause('abandon')
          // Partenza e rientro passano dall'azienda: un mech in officina o rottamato non parte.
          // Dalla schermata di un mech parte il suo collaudo, dall'hangar la battaglia: come i due pulsanti.
          else useCompanyStore.getState().requestMission(store.activeBay, false, store.cameraMode === 'bay')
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
 * Dissolvenza dal nero al cambio di luogo, hangar o campo di prova: copre il
 * salto della camera e il primo fotogramma del nuovo ambiente.
 */
function PlaceFade({ place }: { place: string }) {
  const [cut, setCut] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setCut((value) => value + 1)
  }, [place])
  if (cut === 0) return null
  return <div key={cut} className="place-fade pointer-events-none absolute inset-0 z-10 bg-black" aria-hidden />
}

export function App() {
  useKeyboardShortcuts()
  useCompanyClock()
  useStartupBackup()
  useScreen()
  // Lo stato della licenza si legge una volta, all'avvio.
  useEffect(() => void useLicenzaStore.getState().carica(), [])
  useSquad()
  useMateLink()
  // In panoramica la fila dei mecha ha tutto lo schermo: i pannelli tornano scegliendo una baia.
  const overview = useHangarStore((state) => state.cameraMode !== 'bay')
  // Vista dell'intera stazione: i pannelli dell'hangar lasciano il posto alla scena.
  const station = useHangarStore((state) => state.cameraMode === 'station')
  // Durante il collaudo l'arsenale è bloccato: si toglie di mezzo e lascia vedere la corsia.
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // Baia rottamata: niente arsenale né collaudo, solo la scelta fra ricostruire e comprare.
  const activeBay = useHangarStore((state) => state.activeBay)
  const empty = useCompanyStore((state) => state.wear[activeBay]?.status === 'empty')
  const bench = useBenchStore((state) => state.bayId !== null)
  // Con la schermata della licenza sopra, tutto il resto è fuori portata: tastiera (Tab), puntatore e lettori di schermo.
  // React 18 non ha la proprietà `inert`: l'attributo si imposta a mano, nello stesso passaggio in cui la schermata compare.
  const schermataLicenza = useSchermataLicenza()
  const contenuto = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const elemento = contenuto.current
    if (!elemento) return
    if (schermataLicenza) elemento.setAttribute('inert', '')
    else elemento.removeAttribute('inert')
  }, [schermataLicenza])

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-page">
      <div ref={contenuto} className="absolute inset-0" data-contenuto>
        <div className="absolute inset-0">
          <HangarScene />
        </div>
        <PlaceFade place={testing ? 'campo' : station ? 'stazione' : overview ? 'hangar' : bench ? 'banco' : 'mech'} />

        <TopBar />
        <ResourceBar />
        <CompanyPanel />

        {testing ? <FieldHud /> : null}

        {!overview && empty && !testing ? <EmptyBayCard /> : null}

        {overview && !station && !testing ? <HangarHub /> : null}
        {station && !testing ? <StationHint /> : null}
        {!overview && !testing && !empty ? bench ? <BenchScreen /> : <MechScreen /> : null}

        <MechDossier />
        <MissionDebrief />
        <PrimoAvvio />
        <NomeHangar />
        <PauseMenu />
        <HelpOverlay />
        <OptionsPanel />
        <ConfirmDialog />
        <ThumbnailStudio />
        <BootScreen />
      </div>
      {/* Fuori dal contenuto inerte: l'avviso «serve la licenza» si legge, e si annuncia, anche con la schermata sopra. */}
      <Toast />
      <GraficaBanner />
      <LicenzaScreen />
    </div>
  )
}
