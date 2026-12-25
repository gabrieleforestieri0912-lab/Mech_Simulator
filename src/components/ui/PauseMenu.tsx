import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { sound } from '@/audio/engine'
import { field, useFieldStore } from '@/field/fieldState'
import { closesForAll } from '@/field/mission'
import { stranded } from '@/field/outcomes'
import { abandonMission, canPause, openPause, retreat } from '@/field/pause'
import { TEST_FEE } from '@/lib/economy'
import { formatNumber } from '@/lib/format'
import { useHangarStore } from '@/store/useHangarStore'
import { usePauseStore } from '@/store/usePauseStore'
import { useRoomStore } from '@/store/useRoomStore'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'
import { footKeys, pilotKeys, rideKeys } from './HelpOverlay'
import { KeyHint } from './primitives'

/** Dopo un comando del menu il mouse torna al pilota; se il browser rifiuta, basta un clic sulla scena. */
function takeControls(): void {
  try {
    const asked = document.querySelector('canvas')?.requestPointerLock() as unknown as Promise<void> | undefined
    asked?.catch(() => undefined)
  } catch {
    /* Il browser lo concede solo con un gesto: la plancia dice di cliccare. */
  }
}

/**
 * Menu di pausa della missione: si apre da sé quando si perde il puntatore o il
 * fuoco della finestra. Da soli ferma il mondo (vedi `missionHeld`) e l'audio.
 */
export function PauseMenu() {
  const view = usePauseStore((state) => state.view)
  const show = usePauseStore((state) => state.show)
  const close = usePauseStore((state) => state.close)
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const help = useHangarStore((state) => state.helpOpen)
  const options = useSettingsStore((state) => state.open)
  const bindings = useSettingsStore((state) => state.bindings)
  const phase = useFieldStore((state) => state.phase)
  const squad = useRoomStore((state) => state.room !== null)
  const dialog = useRef<HTMLElement>(null)

  useEffect(() => {
    const lost = () => {
      // Con lo zaino, la guida o le opzioni il puntatore si libera apposta.
      if (document.pointerLockElement || field.foot.bagOpen) return
      if (useHangarStore.getState().helpOpen || useSettingsStore.getState().open || usePauseStore.getState().view) return
      openPause()
    }
    const blur = () => {
      if (!usePauseStore.getState().view) openPause()
    }
    document.addEventListener('pointerlockchange', lost)
    window.addEventListener('blur', blur)
    return () => {
      document.removeEventListener('pointerlockchange', lost)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // A missione chiusa (rientro, esito) il menu se ne va.
  useEffect(() => {
    if (view && !canPause()) close()
  }, [view, testing, phase, close])

  useEffect(() => sound.setPaused(view !== null && testing && !squad), [view, testing, squad])

  const covered = help || options
  // Il fuoco parte da «Riprendi» (o da «Annulla») e torna lì quando si chiudono guida e opzioni.
  useEffect(() => {
    if (view && !covered) dialog.current?.querySelector<HTMLElement>('[data-first]')?.focus()
  }, [view, covered])

  // Tab e Maiusc+Tab girano dentro il menu, anche se il fuoco è finito fuori.
  useEffect(() => {
    if (!view || covered) return
    const trap = (event: KeyboardEvent) => {
      const box = dialog.current
      if (event.key !== 'Tab' || !box) return
      const items = [...box.querySelectorAll<HTMLButtonElement>('button:not([disabled])')]
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      const inside = box.contains(document.activeElement)
      if (!inside || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => document.removeEventListener('keydown', trap)
  }, [view, covered])

  if (!view || !testing) return null

  const resume = () => {
    close()
    takeControls()
  }
  const lost = stranded()
  const title = view === 'keys' ? 'Comandi' : view === 'abandon' ? 'Abbandonare la missione?' : view === 'retreat' ? 'Ritirarsi?' : squad ? 'Menu di missione' : 'In pausa'

  return (
    <div className="absolute inset-0 z-[65] flex items-center justify-center bg-black/60 p-6" onMouseDown={(event) => event.target === event.currentTarget && event.preventDefault()} role="presentation">
      <section ref={dialog} className={`panel rise-in flex max-h-full flex-col ${view === 'keys' ? 'w-[min(720px,100%)]' : 'w-[min(420px,100%)]'}`} role="dialog" aria-modal="true" aria-labelledby="pausa-titolo" data-pausa={view}>
        <header className="panel-head">
          <h2 id="pausa-titolo" className="panel-title">{title}</h2>
        </header>
        <div className="panel-body flex-1 overflow-y-auto">
          {squad ? <p className="mb-3 text-label text-warn">In squadra la missione continua</p> : null}
          {view === 'menu' ? (
            <div className="flex flex-col gap-2">
              <Item first primary onClick={resume} hint="Esc">Riprendi</Item>
              <Item onClick={() => show('keys')}>Comandi</Item>
              <Item onClick={() => useSettingsStore.getState().setOpen(true)} hint="P">Opzioni</Item>
              {lost && phase === 'combat' ? <Item onClick={() => show('retreat')}>Ritirata</Item> : null}
              <Item onClick={() => show('abandon')} hint="T">Abbandona la missione</Item>
            </div>
          ) : view === 'keys' ? (
            <>
              <Keys title="In missione" list={[...pilotKeys(bindings), { keys: [bindings.autopilot], label: 'Pilota automatico' }, { keys: [bindings.bailout], label: 'Lancio, e a piedi salita a bordo' }, { keys: ['Esc'], label: 'Pausa' }, { keys: ['T'], label: 'Abbandona, con conferma' }]} />
              <Keys title="A piedi" list={footKeys(bindings)} />
              <Keys title="Alla guida e col paracadute" list={rideKeys(bindings)} />
              <div className="mt-4 flex justify-end">
                <Item first onClick={() => show('menu')} hint="Esc">Indietro</Item>
              </div>
            </>
          ) : (
            <>
              <p className="text-body text-fg-2">
                {view === 'retreat'
                  ? 'La missione è persa come con un’espulsione: collaudo non superato, la squadra di recupero riporta il mech in officina in 8 ore.'
                  : lost
                    ? 'Il mech è fuori uso: abbandonare vale come una ritirata, con la squadra di recupero.'
                    : phase === 'ejecting'
                      ? 'L’espulsione è in corso: la missione è persa comunque.'
                      : 'La missione non viene certificata e i danni restano da riparare.'}{' '}
                La quota di {formatNumber(TEST_FEE)} cr non torna.
                {view === 'abandon' && squad && closesForAll() ? ' Ospiti tu: la missione finisce per tutti.' : ''}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <Item first onClick={() => show('menu')} hint="Esc">Annulla</Item>
                <Item primary onClick={view === 'retreat' ? retreat : abandonMission}>{view === 'retreat' ? 'Ritirati' : 'Abbandona'}</Item>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function Item({ children, onClick, hint, primary = false, first = false }: { children: ReactNode; onClick: () => void; hint?: string; primary?: boolean; first?: boolean }) {
  return (
    <button type="button" className={`btn btn-lg justify-between gap-3 ${primary ? 'btn-primary' : ''}`} onClick={onClick} data-first={first || undefined}>
      {children}
      {hint ? <KeyHint>{hint}</KeyHint> : null}
    </button>
  )
}

function Keys({ title, list }: { title: string; list: Array<{ keys: string[]; label: string }> }) {
  return (
    <section className="mt-3 first:mt-0">
      <h3 className="label">{title}</h3>
      <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
        {list.map((entry) => (
          <div key={entry.label} className="flex min-h-8 items-center justify-between gap-3">
            <dt className="text-body text-fg-2">{entry.label}</dt>
            <dd className="flex shrink-0 items-center gap-1 text-fg-3">
              {entry.keys.map((key, index) => (
                <Fragment key={key}>
                  {index > 0 ? <span aria-hidden>·</span> : null}
                  <KeyHint>{keyName(key)}</KeyHint>
                </Fragment>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
