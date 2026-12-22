import { useEffect, useRef, useState } from 'react'
import { canStart, host, join, ownPilot, setReady } from '@/net/squad'
import { NAME_LIMIT, showCode } from '@/net/protocol'
import { useHangarStore } from '@/store/useHangarStore'
import { RELAY_URL, useRoomStore } from '@/store/useRoomStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { Dot, Reason } from './primitives'

/**
 * Collaboratori: aprire una stanza o entrarci con un codice, vedere chi c'è,
 * dichiararsi pronti e partire insieme.
 */
export function SquadPanel() {
  const room = useRoomStore((state) => state.room)
  return (
    <>
      {/* Sempre montata: chi usa un lettore di schermo sente chi entra e chi è pronto. */}
      <p role="status" className="sr-only">
        {room ? `Stanza ${showCode(room.code)}, piloti: ${room.pilots.length}, pronti: ${room.pilots.filter((pilot) => pilot.ready).length}` : ''}
      </p>
      <SquadRoom />
    </>
  )
}

function SquadRoom() {
  const { status, room, error, leave, send } = useRoomStore()
  const pilotName = useSettingsStore((state) => state.pilotName)
  const setPilotName = useSettingsStore((state) => state.setPilotName)
  const notify = useHangarStore((state) => state.notify)
  const [joining, setJoining] = useState(false)
  const [code, setCode] = useState('')
  const [mistake, setMistake] = useState<string | null>(null)
  const problem = mistake ?? error
  // Entrando e uscendo il modulo cambia: il fuoco va alla sezione, mai a «Pronto», che un secondo Invio premerebbe.
  const section = useRef<HTMLElement>(null)
  const inside = room !== null
  const wasInside = useRef(inside)
  useEffect(() => {
    if (wasInside.current !== inside) section.current?.focus()
    wasInside.current = inside
  }, [inside])

  if (room) {
    const me = ownPilot(room)
    const copy = () =>
      navigator.clipboard.writeText(showCode(room.code)).then(
        () => notify('success', 'Codice della stanza copiato'),
        () => notify('warning', 'Copia non riuscita: detta il codice a voce')
      )
    return (
      <section ref={section} tabIndex={-1} className="mb-4 outline-none" aria-label="Collaboratori">
        <p className="label">Collaboratori</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-body text-fg-2">
            Stanza <strong className="num select-text text-fg">{showCode(room.code)}</strong>
          </span>
          <span className="flex gap-1">
            <button type="button" className="btn h-8" onClick={() => void copy()}>
              Copia
            </button>
            <button type="button" className="btn btn-quiet h-8" onClick={leave}>
              Esci
            </button>
          </span>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {room.pilots.map((pilot) => (
            <li key={pilot.seat} className="flex items-baseline justify-between gap-2 py-1.5 text-label">
              <span className="min-w-0 truncate text-fg">
                <span className="num mr-2 text-fg-3">{pilot.seat}</span>
                {pilot.name}
                {pilot.seat === room.you ? ' (tu)' : ''}
                <span className="ml-2 text-fg-3">
                  {pilot.callsign}
                  {pilot.host ? ' · ospita' : ''}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-fg-2">
                <Dot status={pilot.ready ? 'ok' : pilot.busy ? 'warn' : 'neutral'} />
                {pilot.ready ? 'Pronto' : pilot.busy ? 'In officina' : 'In attesa'}
              </span>
            </li>
          ))}
        </ul>
        {room.started ? (
          <p className="mt-2 text-label text-fg-3">Missione in corso: si riparte quando rientra chi ospita.</p>
        ) : (
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn btn-lg flex-1" disabled={me?.busy} onClick={() => setReady(!me?.ready)}>
              {me?.ready ? 'Non sono pronto' : 'Pronto'}
            </button>
            {me?.host ? (
              <button type="button" className="btn btn-primary btn-lg flex-1" disabled={!canStart(room)} onClick={() => send({ t: 'start' })}>
                Avvia missione
              </button>
            ) : null}
          </div>
        )}
        {room.started ? null : (
          <Reason>{me?.busy ? 'Il tuo mech è in officina: non puoi dichiararti pronto' : me?.host && !canStart(room) ? (room.pilots.length < 2 ? 'Per avviare serve almeno un altro pilota' : 'Si avvia quando tutti sono pronti') : null}</Reason>
        )}
        {me?.host || room.started ? null : <p className="mt-2 text-label text-fg-3">Missione, mappa e difficoltà le sceglie chi ospita.</p>}
      </section>
    )
  }

  const connecting = status === 'connecting'
  const offline = RELAY_URL === ''
  const choose = (next: boolean) => {
    setJoining(next)
    setMistake(null)
    leave()
  }
  return (
    <section ref={section} tabIndex={-1} className="mb-4 outline-none" aria-label="Collaboratori">
      <p className="label">Collaboratori</p>
      <div className="seg mt-2">
        <button type="button" className="seg-item" aria-pressed={!joining && !connecting} data-active={!joining && !connecting} onClick={() => choose(false)}>
          Da solo
        </button>
        <button
          type="button"
          className="seg-item"
          aria-pressed={!joining && connecting}
          data-active={!joining && connecting}
          disabled={offline}
          onClick={() => {
            choose(false)
            host()
          }}
        >
          Ospita
        </button>
        <button type="button" className="seg-item" aria-pressed={joining} data-active={joining} disabled={offline} onClick={() => choose(true)}>
          Unisciti
        </button>
      </div>
      <input className="field mt-2" value={pilotName} maxLength={NAME_LIMIT} placeholder="Il tuo nome in squadra" aria-label="Il tuo nome in squadra" onChange={(event) => setPilotName(event.target.value)} />
      {joining ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setMistake(join(code))
          }}
        >
          <input className="field num flex-1 uppercase" value={code} maxLength={12} placeholder="K7M-4QX" aria-label="Codice della stanza" autoComplete="off" spellCheck={false} onChange={(event) => setCode(event.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={connecting}>
            Entra
          </button>
        </form>
      ) : null}
      <p role="status" className="mt-2 text-label text-fg-2 empty:hidden">
        {offline ? 'Il server dei collaboratori non è ancora online' : connecting ? 'Collegamento in corso…' : problem}
      </p>
    </section>
  )
}
