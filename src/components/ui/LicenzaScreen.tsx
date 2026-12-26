import { useId, useState, type KeyboardEvent } from 'react'
import { PAGINA_ACQUISTO, bloccato, type StatoLicenza } from '@/lib/licenza'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'
import { RichiestaForm } from './RichiestaForm'

/** Campo per incollare la chiave, con «Attiva» e l'errore sotto. Sta nella schermata della licenza e nelle Opzioni. */
export function ChiaveForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const attiva = useLicenzaStore((state) => state.attiva)
  const [testo, setTesto] = useState('')
  const [errore, setErrore] = useState<string | null>(null)
  const [controllo, setControllo] = useState(false)
  const idErrore = useId()
  const vuoto = testo.trim() === ''

  const invia = async () => {
    if (vuoto || controllo) return
    setControllo(true)
    setErrore(null)
    const messaggio = await attiva(testo)
    setControllo(false)
    // Accettata: lo stato è già cambiato e la schermata sparisce da sola.
    if (messaggio === null) setTesto('')
    else setErrore(messaggio)
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        void invia()
      }}
    >
      <textarea
        className="field num block h-auto min-h-[72px] resize-none break-all py-2"
        value={testo}
        rows={3}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        placeholder="Incolla qui la chiave di licenza"
        aria-label="Chiave di licenza"
        aria-invalid={errore !== null}
        aria-describedby={errore !== null ? idErrore : undefined}
        onChange={(event) => {
          setTesto(event.target.value)
          setErrore(null)
        }}
        onKeyDown={(event) => {
          // Invio attiva; Maiusc+Invio resta a capo. Le chiavi incollate con gli a capo vengono ripulite dal controllo.
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            void invia()
          }
        }}
      />
      {errore !== null ? (
        <p id={idErrore} className="text-label text-crit" role="alert">
          {errore}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={vuoto || controllo}>
          {controllo ? 'Controllo…' : 'Attiva'}
        </button>
        {PAGINA_ACQUISTO !== '' ? (
          // Il processo principale apre fuori dall'app solo gli indirizzi https (setWindowOpenHandler).
          <button type="button" className="btn" onClick={() => window.open(PAGINA_ACQUISTO)}>
            Acquista
          </button>
        ) : null}
      </div>
    </form>
  )
}

const TITOLO: Partial<Record<StatoLicenza['tipo'], string>> = {
  scaduta: 'La prova è finita',
  'da-verificare': 'Serve la licenza',
  revocata: 'Serve la licenza'
}

const SPIEGAZIONE: Partial<Record<StatoLicenza['tipo'], string>> = {
  scaduta: 'I 7 giorni di prova sono passati. I tuoi mech e i tuoi progetti restano dove sono. Per continuare incolla la chiave di licenza, o richiedila qui sotto.',
  'da-verificare': 'La licenza non si verifica da troppo tempo. Collegati a internet, oppure incolla di nuovo la chiave di licenza.',
  revocata: 'Questa licenza non è più valida. Per continuare incolla una chiave di licenza valida.'
}

/** Tab e Maiusc+Tab girano fra i comandi della schermata: il fuoco non finisce sul nulla, fuori dalla finestra. */
function tieniIlFuocoDentro(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return
  const attivabili = [...event.currentTarget.querySelectorAll<HTMLElement>('textarea, button, input, a[href], [tabindex]')].filter(
    (elemento) => !elemento.hasAttribute('disabled') && elemento.tabIndex >= 0
  )
  const primo = attivabili[0]
  const ultimo = attivabili[attivabili.length - 1]
  if (!primo || !ultimo) return
  const verso = event.shiftKey ? primo : ultimo
  if (document.activeElement === verso) {
    event.preventDefault()
    ;(event.shiftKey ? ultimo : primo).focus()
  }
}

/**
 * Vero quando la schermata della licenza è sopra al resto. Compare solo nell'app (fuori, nell'anteprima del browser,
 * non c'è nessun controllo) e dopo l'avvio, così non copre la schermata di caricamento.
 */
export function useSchermataLicenza(): boolean {
  const stato = useLicenzaStore((state) => state.stato)
  const booted = useHangarStore((state) => state.booted)
  return Boolean(window.aegis) && booted && stato !== null && bloccato(stato)
}

/**
 * Sopra tutto, a prova finita o licenza da rinnovare. Il resto dell'app è `inert` (vedi `App`): tastiera, puntatore e
 * lettori di schermo restano qui, e il fuoco parte dal campo della chiave. In prova non compare: i giorni rimasti si leggono nelle Opzioni.
 */
export function LicenzaScreen() {
  const stato = useLicenzaStore((state) => state.stato)
  const visibile = useSchermataLicenza()
  const idTitolo = useId()
  if (!visibile || stato === null) return null

  return (
    <div className="absolute inset-0 z-[90] flex items-center justify-center bg-surface-page p-6">
      <section
        className="panel rise-in max-h-full w-[min(520px,100%)] overflow-y-auto p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitolo}
        onKeyDown={tieniIlFuocoDentro}
      >
        <p className="wordmark text-[28px]">Mech Simulator</p>
        <h2 id={idTitolo} className="mt-5 text-[18px] leading-6 text-fg">
          {TITOLO[stato.tipo]}
        </h2>
        <p className="mb-4 mt-1 text-body text-fg-2">{SPIEGAZIONE[stato.tipo]}</p>
        <ChiaveForm autoFocus />
        <div className="divider my-4" />
        <h3 className="mb-2 text-body text-fg">Non hai una licenza?</h3>
        <RichiestaForm />
      </section>
    </div>
  )
}
