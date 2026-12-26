import { useCallback, useEffect, useRef, useState } from 'react'
import { onTablistKey, useModalFocus } from '@/lib/focus'
import type { StatoLicenza } from '@/lib/licenza'
import { partiteRotte } from '@/lib/guardiaSalvataggi'
import { avvisoRipristino, backup, exportSave, listSaves, loadSave, newGame, parseSave, restoreIfMissing, saveLive, segnalaErroreSalvataggio, writeSave, type SaveEntry } from '@/lib/saves'
import { useAudioStore } from '@/store/useAudioStore'
import { useGuidaStore } from '@/store/useGuidaStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'
import { useRoomStore } from '@/store/useRoomStore'
import { FOV_MAX, FOV_MIN, SOUND_GROUPS, type SoundGroup } from '@/lib/impostazioni'
import { ACTION_LABEL, FPS_CHOICES, HANGAR_NAME_LIMIT, isReserved, keyName, useSettingsStore, type FpsLimit, type PilotAction } from '@/store/useSettingsStore'
import { CloseIcon } from './icons'
import { ChiaveForm } from './LicenzaScreen'
import { RichiestaForm } from './RichiestaForm'
import { KeyHint, SectionLabel } from './primitives'

const TABS = [
  { id: 'saves' as const, label: 'Partite' },
  { id: 'controls' as const, label: 'Video, audio e comandi' }
]

/** Opzioni: partite salvate, video, audio e comandi. In missione mette in pausa, tranne che in squadra. */
export function OptionsPanel() {
  const open = useSettingsStore((state) => state.open)
  const setOpen = useSettingsStore((state) => state.setOpen)
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const squad = useRoomStore((state) => state.room !== null)
  const [tab, setTab] = useState<'saves' | 'controls'>('saves')
  const root = useRef<HTMLDivElement>(null)
  useModalFocus(root, open)
  if (!open) return null
  // Cambiare partita a missione in corso lascerebbe il mech sul campo: lì restano solo i comandi.
  const shown = testing ? 'controls' : tab

  return (
    <div ref={root} className="absolute inset-0 z-[70] flex items-center justify-center bg-black/60 p-6" onClick={() => setOpen(false)} role="presentation">
      <section className="panel rise-in max-h-full w-[min(680px,100%)]" onClick={(event) => event.stopPropagation()} aria-modal="true" role="dialog" aria-label="Opzioni">
        <header className="panel-head">
          <h2 className="panel-title">{!testing ? 'Opzioni' : squad ? 'Opzioni, la missione continua' : 'Opzioni, missione in pausa'}</h2>
          <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)} aria-label="Chiudi le opzioni">
            <CloseIcon />
            <KeyHint>Esc</KeyHint>
          </button>
        </header>
        <div className="panel-body flex-1 overflow-y-auto">
          {testing ? null : (
            <div className="seg mb-4" role="tablist" aria-label="Opzioni" onKeyDown={onTablistKey}>
              {TABS.map(({ id, label }) => (
                <button key={id} type="button" role="tab" className="seg-item" tabIndex={shown === id ? 0 : -1} aria-selected={shown === id} data-active={shown === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {shown === 'saves' ? <Saves /> : <Controls />}
          {shown === 'saves' && window.aegis ? <Licenza /> : null}
          {testing ? null : <PercorsoGuidato />}
        </div>
      </section>
    </div>
  )
}

/** Riga per rivedere il percorso del primo avvio: lo riporta al primo passo e chiude le opzioni perché si veda. */
function PercorsoGuidato() {
  const riavvia = useGuidaStore((state) => state.riavvia)
  const setOpen = useSettingsStore((state) => state.setOpen)
  return (
    <section className="mt-4 space-y-3" aria-label="Percorso guidato">
      <div className="divider" />
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-body text-fg">Percorso guidato</span>
          <span className="block text-label text-fg-3">I sei passi del primo avvio, dalla scelta di una baia al rientro dal poligono.</span>
        </span>
        <button
          type="button"
          className="btn shrink-0"
          onClick={() => {
            riavvia()
            setOpen(false)
          }}
        >
          Rivedi dall'inizio
        </button>
      </div>
    </section>
  )
}

const dateOf = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Il nome dell'hangar. Si applica con «Rinomina», non a ogni lettera: ogni nome è una scritta da dipingere. */
function HangarName() {
  const hangarName = useSettingsStore((state) => state.hangarName)
  const setHangarName = useSettingsStore((state) => state.setHangarName)
  const [name, setName] = useState(hangarName ?? '')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setHangarName(name)
      }}
    >
      <SectionLabel>Nome dell'hangar</SectionLabel>
      <div className="mt-2 flex gap-2">
        <input className="field flex-1" value={name} maxLength={HANGAR_NAME_LIMIT} placeholder="Senza nome" aria-label="Nome dell'hangar" onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="btn" disabled={name.trim() === (hangarName ?? '')}>
          Rinomina
        </button>
      </div>
    </form>
  )
}

function Saves() {
  const [saves, setSaves] = useState<SaveEntry[]>([])
  const [name, setName] = useState('')
  /** Azione che cancella qualcosa, in attesa del secondo clic. */
  const [asking, setAsking] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const notify = useHangarStore((state) => state.notify)
  const onDisk = Boolean(window.aegis)

  const refresh = useCallback(() => void listSaves().then(setSaves), [])
  useEffect(refresh, [refresh])

  const run = async (action: () => Promise<void> | void, done: string) => {
    setAsking(null)
    try {
      await action()
      notify('success', done)
    } catch (error) {
      notify('critical', error instanceof Error ? error.message : 'Operazione non riuscita')
    }
    refresh()
  }
  const confirmed = (key: string, action: () => Promise<void> | void, done: string) => () => (asking === key ? void run(action, done) : setAsking(key))

  const title = name.trim() || 'Partita'
  return (
    <div className="space-y-4">
      <HangarName />
      <div className="divider" />
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void run(() => writeSave(title), `Partita salvata: ${title}`)
          setName('')
        }}
      >
        <input className="field flex-1" value={name} maxLength={40} placeholder="Nome della partita" aria-label="Nome della partita" onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={!onDisk}>
          Salva
        </button>
      </form>
      {onDisk ? null : <p className="text-label text-fg-3">Le partite su disco funzionano solo nell'app, non nell'anteprima del browser. Qui puoi esportare e importare.</p>}
      {onDisk && saves.length === 0 ? <p className="text-label text-fg-3">Nessuna partita salvata. Quella in corso si conserva comunque da sola; qui ne tieni altre copie.</p> : null}

      <ul className="divide-y divide-line">
        {saves.map(({ id, file, auto }) => (
          <li key={id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-body text-fg">{file.name}</span>
              <span className="num block text-meta text-fg-3">{dateOf(file.savedAt)}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <button type="button" className="btn h-8" onClick={confirmed(`load:${id}`, () => loadSave(file), `Partita caricata: ${file.name}`)}>
                {asking === `load:${id}` ? 'Sostituire quella in corso?' : 'Carica'}
              </button>
              {auto ? null : (
                <button type="button" className="btn btn-quiet h-8" onClick={confirmed(`write:${id}`, () => writeSave(file.name, id), `Partita aggiornata: ${file.name}`)}>
                  {asking === `write:${id}` ? 'Conferma' : 'Sovrascrivi'}
                </button>
              )}
              <button type="button" className="btn btn-quiet h-8" onClick={confirmed(`delete:${id}`, () => window.aegis?.saves.remove(id), `Partita eliminata: ${file.name}`)}>
                {asking === `delete:${id}` ? 'Conferma' : 'Elimina'}
              </button>
            </span>
          </li>
        ))}
      </ul>

      <div className="divider" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => void run(() => exportSave(title), 'Esportazione avviata')}>
          Esporta in un file
        </button>
        <button type="button" className="btn" onClick={() => picker.current?.click()}>
          Importa da un file
        </button>
        <button type="button" className="btn btn-quiet" onClick={confirmed('new', newGame, 'Nuova partita iniziata')}>
          {asking === 'new' ? 'Ricominciare da zero?' : 'Nuova partita'}
        </button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="File della partita da importare"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void run(async () => loadSave(parseSave(await file.text())), 'Partita importata')
          }}
        />
      </div>
      <p className="text-label text-fg-3">A ogni avvio, e prima di caricare, importare o ricominciare, l'app tiene da sola una copia della partita in corso. Restano le ultime cinque.</p>
    </div>
  )
}

function descrivi(stato: StatoLicenza | null, caricata: boolean, disponibile: boolean): string {
  if (!disponibile) return 'Stato non disponibile'
  if (stato === null) return caricata ? 'Stato non disponibile' : 'Controllo in corso'
  switch (stato.tipo) {
    case 'prova':
      return `Prova: ${stato.giorniRimasti === 1 ? '1 giorno rimasto' : `${stato.giorniRimasti} giorni rimasti`}`
    case 'attiva':
      return 'Licenza attiva'
    case 'scaduta':
      return 'Prova finita'
    case 'da-verificare':
      return 'Licenza da verificare'
    case 'revocata':
      return 'Licenza revocata'
  }
}

/** Stato della licenza e campo per inserire una chiave in qualunque momento; solo nell'app, dove la licenza esiste. */
function Licenza() {
  const stato = useLicenzaStore((state) => state.stato)
  const caricata = useLicenzaStore((state) => state.caricata)
  // Un'app senza il messaggio della licenza (processo principale più vecchio della finestra) non risponderà mai.
  const disponibile = window.aegis?.licenza !== undefined
  return (
    <section className="mt-4 space-y-3" aria-label="Licenza">
      <div className="divider" />
      <SectionLabel right={descrivi(stato, caricata, disponibile)}>Licenza</SectionLabel>
      <ChiaveForm />
      {stato?.tipo === 'attiva' ? null : (
        <details>
          <summary className="cursor-pointer text-body text-fg-2">Richiedi una licenza</summary>
          <div className="mt-3">
            <RichiestaForm />
          </div>
        </details>
      )}
    </section>
  )
}

function Controls() {
  const { volume, setVolume, enabled, toggle } = useAudioStore()
  const { sensitivity, setSensitivity, bindings, bind, resetBindings, fov, setFov, shadows, setShadows, invertY, setInvertY, volumes, setGroupVolume } = useSettingsStore()
  const [listening, setListening] = useState<PilotAction | null>(null)
  const [refused, setRefused] = useState<string | null>(null)

  // In cattura, prima di ogni altra scorciatoia: il tasto scelto non deve anche fare qualcosa.
  useEffect(() => {
    if (!listening) return
    const capture = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.code === 'Escape') setListening(null)
      else if (isReserved(event.code)) setRefused(`${keyName(event.code)} ha già un altro compito in missione`)
      else {
        bind(listening, event.code)
        setRefused(null)
        setListening(null)
      }
    }
    window.addEventListener('keydown', capture, true)
    return () => window.removeEventListener('keydown', capture, true)
  }, [listening, bind])

  return (
    <div className="space-y-4">
      <SectionLabel>Video</SectionLabel>
      <FullScreen />
      <FrameRate />
      <ShowFps />
      <Slider label="Campo visivo" value={fov} min={FOV_MIN} max={FOV_MAX} step={1} display={`${Math.round(fov)}°`} onChange={setFov} />
      <Toggle label="Ombre" note="Spente, la scena costa meno alla scheda video." value={shadows} onChange={setShadows} />

      <div className="divider" />
      <SectionLabel>Audio</SectionLabel>
      <Slider label="Volume" value={volume} min={0} max={1} display={enabled ? `${Math.round(volume * 100)}%` : 'Spento'} onChange={setVolume} />
      {SOUND_GROUPS.map((group) => (
        <Slider key={group} label={`Volume: ${GROUP_LABEL[group]}`} value={volumes[group]} min={0} max={1} display={`${Math.round(volumes[group] * 100)}%`} onChange={(value) => setGroupVolume(group, value)} />
      ))}
      <button type="button" className="btn" onClick={toggle}>
        {enabled ? "Spegni l'audio" : "Accendi l'audio"}
      </button>

      <div className="divider" />
      <SectionLabel>Comandi</SectionLabel>
      <Slider label="Sensibilità di mouse e levetta" value={sensitivity} min={0.25} max={3} display={`${sensitivity.toLocaleString('it-IT')}×`} onChange={setSensitivity} />
      <Toggle label="Asse verticale invertito" note="Per mouse e levetta destra: su il mouse, giù lo sguardo." value={invertY} onChange={setInvertY} />

      <div className="divider" />
      <SectionLabel>Tasti in missione</SectionLabel>
      <dl className="grid gap-x-8 sm:grid-cols-2">
        {(Object.keys(ACTION_LABEL) as PilotAction[]).map((action) => (
          <div key={action} className="flex min-h-10 items-center justify-between gap-3 py-1">
            <dt className="min-w-0 text-body text-fg-2">{ACTION_LABEL[action]}</dt>
            <dd>
              <button type="button" className="btn h-8 min-w-[88px]" aria-label={`Cambia il tasto: ${ACTION_LABEL[action]}`} onClick={() => setListening(action)}>
                {listening === action ? 'Premi…' : keyName(bindings[action])}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      {refused ? (
        <p className="text-label text-warn" role="status">
          {refused}
        </p>
      ) : null}
      <button type="button" className="btn btn-quiet" onClick={resetBindings}>
        Ripristina i tasti
      </button>

      <div className="divider" />
      <SectionLabel>Gamepad</SectionLabel>
      <p className="text-label text-fg-2">
        Collegalo e premi un tasto. Levetta sinistra marcia e spostamento di lato (premuta: salto), destra sguardo (premuta: aggancio), grilletto destro fuoco, sinistro tutte le armi, dorsali cambio arma, A ripara, B sgancia, X fumogeni, Y prima o terza persona, Start opzioni. L'hangar si usa con mouse e tastiera.
      </p>
    </div>
  )
}

const GROUP_LABEL: Record<SoundGroup, string> = { effects: 'effetti', ambient: 'ambiente', alarms: 'allarmi' }

/** Interruttore con il nome a sinistra e lo stato a destra, come gli altri controlli delle opzioni. */
function Toggle({ label, note, value, disabled = false, onChange }: { label: string; note?: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return (
    <div>
      <div className="flex h-10 items-center justify-between gap-3">
        <span className="text-body text-fg-2">{label}</span>
        <button type="button" role="switch" aria-checked={value} aria-label={label} className="btn h-8 min-w-[88px]" data-active={value} disabled={disabled} onClick={() => onChange(!value)}>
          {value ? 'Acceso' : 'Spento'}
        </button>
      </div>
      {note ? <p className="text-label text-fg-3">{note}</p> : null}
    </div>
  )
}

/** Schermo intero della finestra: solo nell'app. `F11` fa lo stesso da qualunque schermata. */
function FullScreen() {
  const host = window.aegis?.finestra
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!host) return
    let current = true
    void host.statoSchermoIntero().then((state) => current && setOn(state))
    const stop = host.onSchermoIntero(setOn)
    return () => {
      current = false
      stop()
    }
  }, [host])
  return <Toggle label="Schermo intero (F11)" note={host ? undefined : "Lo schermo intero è nell'app, non nell'anteprima del browser."} value={on} disabled={!host} onChange={() => void host?.schermoIntero().then(setOn)} />
}

function ShowFps() {
  const { showFps, setShowFps } = useSettingsStore()
  return <Toggle label="Mostra fps" note="Il contatore dei fotogrammi al secondo accanto alla qualità grafica, in hangar." value={showFps} onChange={setShowFps} />
}

/** Limite di fps: automatico, fisso o nessuno. */
function FrameRate() {
  const { fpsLimit, setFpsLimit, screen } = useSettingsStore()
  const name = (limit: FpsLimit) => (limit === 'auto' ? `Automatico, segue lo schermo (${screen.hz} Hz)` : limit === 'none' ? 'Nessun limite' : `${limit} fps`)
  const note =
    fpsLimit === 'none'
      ? screen.unlocked
        ? 'La scena va più in fretta che può, anche oltre lo schermo: la scheda video scalda e consuma di più.'
        : `Vale dal prossimo avvio. Fino ad allora il massimo è quello dello schermo, ${screen.hz} fps.`
      : typeof fpsLimit === 'number' && fpsLimit > screen.hz && !screen.unlocked
        ? `Il tuo schermo mostra al massimo ${screen.hz} fps: finché lo usi, il limite è quello.`
        : 'Se il computer non sta dietro, la scena abbassa da sola la risoluzione; l\'interfaccia resta nitida.'
  return (
    <label className="block">
      <SectionLabel>Limite di fotogrammi al secondo</SectionLabel>
      <select className="field mt-2 w-full" value={String(fpsLimit)} onChange={(event) => setFpsLimit(FPS_CHOICES.find((choice) => String(choice) === event.target.value) ?? 'auto')}>
        {FPS_CHOICES.map((choice) => (
          <option key={choice} value={String(choice)}>
            {name(choice)}
          </option>
        ))}
      </select>
      <span className="mt-2 block text-label text-fg-3">{note}</span>
    </label>
  )
}

function Slider({ label, value, min, max, step = 0.05, display, onChange }: { label: string; value: number; min: number; max: number; step?: number; display: string; onChange: (value: number) => void }) {
  return (
    <label className="block">
      <SectionLabel right={display}>{label}</SectionLabel>
      <input type="range" className="slider mt-2 w-full" aria-label={label} value={value} min={min} max={max} step={step} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  )
}

/** Ogni quanto la partita in corso si riscrive nel suo file. */
const LIVE_EVERY_MS = 2 * 60 * 1000

/** Sopra la schermata d'avvio l'avviso non si leggerebbe: aspetta che il simulatore sia partito. */
function quandoAvviato(azione: () => void): void {
  if (useHangarStore.getState().booted) return azione()
  const smetti = useHangarStore.subscribe((state) => {
    if (!state.booted) return
    smetti()
    azione()
  })
}

/**
 * All'avvio: ripristino se la memoria interna è vuota, poi una copia che protegge
 * dalla sessione che sta per cominciare. Durante l'uso la partita si riscrive
 * nel suo file a intervalli e quando l'app sta per chiudersi o aggiornarsi.
 */
export function useStartupBackup(): void {
  useEffect(() => {
    void (async () => {
      const rotte = partiteRotte()
      const esito = await restoreIfMissing({
        avvisa: () => quandoAvviato(() => useHangarStore.getState().notify('warning', 'Non riesco a leggere le copie su disco: riprovo'))
      }).catch(() => 'illeggibile' as const)
      const avviso = avvisoRipristino(rotte, esito)
      const ripresa = typeof esito === 'object' && esito !== null
      if (avviso) quandoAvviato(() => useHangarStore.getState().notify(ripresa ? (rotte.length === 0 ? 'success' : 'warning') : 'critical', avviso))
      await backup()
      await saveLive()
    })().catch(segnalaErroreSalvataggio)
    const timer = setInterval(() => void saveLive().catch(segnalaErroreSalvataggio), LIVE_EVERY_MS)
    const stopFlush = window.aegis?.saves.onFlush(() => saveLive().catch(segnalaErroreSalvataggio))
    return () => {
      clearInterval(timer)
      stopFlush?.()
    }
  }, [])
}
