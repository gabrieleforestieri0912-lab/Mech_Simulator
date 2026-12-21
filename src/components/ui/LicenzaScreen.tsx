import { useId, useState } from 'react'
import { PAGINA_ACQUISTO, bloccato, type StatoLicenza } from '@/lib/licenza'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'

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
  scaduta: 'I 7 giorni di prova sono passati. Per continuare incolla la chiave di licenza: si attiva una volta sola.',
  'da-verificare': 'La licenza non si verifica da troppo tempo. Collegati a internet, oppure incolla di nuovo la chiave di licenza.',
  revocata: 'Questa licenza non è più valida. Per continuare incolla una chiave di licenza valida.'
}

/**
 * Sopra tutto, a prova finita o licenza da rinnovare. Compare solo nell'app (fuori, nell'anteprima del browser,
 * non c'è nessun controllo) e dopo l'avvio, così non copre la schermata di caricamento. In prova non compare:
 * i giorni rimasti si leggono nelle Opzioni.
 */
export function LicenzaScreen() {
  const stato = useLicenzaStore((state) => state.stato)
  const booted = useHangarStore((state) => state.booted)
  const idTitolo = useId()
  if (!window.aegis || !booted || stato === null || !bloccato(stato)) return null

  return (
    <div className="absolute inset-0 z-[90] flex items-center justify-center bg-surface-page p-6">
      <section className="panel rise-in w-[min(480px,100%)] p-6" role="dialog" aria-modal="true" aria-labelledby={idTitolo}>
        <p className="wordmark text-[28px]">Mech Simulator</p>
        <h2 id={idTitolo} className="mt-5 text-[18px] leading-6 text-fg">
          {TITOLO[stato.tipo]}
        </h2>
        <p className="mb-4 mt-1 text-body text-fg-2">{SPIEGAZIONE[stato.tipo]}</p>
        <ChiaveForm autoFocus />
      </section>
    </div>
  )
}
