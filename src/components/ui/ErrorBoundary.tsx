import { Component, type ErrorInfo, type ReactNode } from 'react'
import { rapportoCorrente, registraErrore } from '@/lib/erroriFinestra'

interface Props {
  children: ReactNode
}

interface Stato {
  errore: Error | null
  /** Ogni «Riprova» ricomincia da componenti nuovi: niente stato rimasto a metà dell'errore. */
  tentativo: number
  copiato: 'no' | 'si' | 'a-mano'
}

/**
 * Se un componente lancia durante il disegno (anche dentro la scena 3D) React smonta tutto e lo schermo resta nero.
 * Qui al suo posto c'è la spiegazione, con «Riprova» e il rapporto da copiare. I salvataggi non si toccano:
 * lo stato è quello di prima dell'errore, e nessuno lo scrive su disco da qui.
 */
export class ErrorBoundary extends Component<Props, Stato> {
  state: Stato = { errore: null, tentativo: 0, copiato: 'no' }

  static getDerivedStateFromError(errore: unknown): Partial<Stato> {
    return { errore: errore instanceof Error ? errore : new Error(String(errore)), copiato: 'no' }
  }

  /** Con la schermata dell'errore sopra, l'app non risponde più alla richiesta di scrivere la partita: si risponde subito, senza scrivere nulla, così chiudere la finestra non aspetta 10 secondi. */
  private smettiDiRispondere: (() => void) | undefined

  componentDidCatch(errore: Error, info: ErrorInfo): void {
    this.smettiDiRispondere?.()
    this.smettiDiRispondere = window.aegis?.saves.onFlush(() => Promise.resolve())
    // I componenti prima: la traccia di React in sviluppo è lunga e il rapporto la taglia.
    registraErrore(`Schermata di errore: ${errore.name}: ${errore.message}`, `Componenti:${info.componentStack ?? ''}\n${errore.stack ?? ''}`)
  }

  private rapporto = (): string => {
    const { errore } = this.state
    return rapportoCorrente(errore ? `${errore.name}: ${errore.message}` : '', errore?.stack)
  }

  private copia = (): void => {
    const testo = this.rapporto()
    const riuscita = () => this.setState({ copiato: 'si' })
    const fallita = () => this.setState({ copiato: 'a-mano' })
    if (!navigator.clipboard?.writeText) fallita()
    else navigator.clipboard.writeText(testo).then(riuscita, fallita)
  }

  componentWillUnmount(): void {
    this.smettiDiRispondere?.()
  }

  private riprova = (): void => {
    this.smettiDiRispondere?.()
    this.smettiDiRispondere = undefined
    this.setState((stato) => ({ errore: null, tentativo: stato.tentativo + 1, copiato: 'no' }))
  }

  render(): ReactNode {
    const { errore, tentativo, copiato } = this.state
    if (!errore) return <div key={tentativo} className="contents">{this.props.children}</div>
    return (
      <div className="flex h-full w-full items-center justify-center bg-surface-page p-6" role="alert">
        <section className="panel w-[min(640px,100%)]" aria-labelledby="errore-titolo">
          <header className="panel-head">
            <h1 id="errore-titolo" className="panel-title">
              Qualcosa è andato storto
            </h1>
          </header>
          <div className="panel-body space-y-4">
            <p className="text-body text-fg-2">Il simulatore ha incontrato un errore e si è fermato. I tuoi salvataggi non sono stati toccati.</p>
            <p className="num max-h-24 overflow-y-auto break-words rounded-md border border-line bg-surface-sunken px-3 py-2 text-label text-crit">
              {errore.name}: {errore.message}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary" onClick={this.riprova} autoFocus>
                Riprova
              </button>
              <button type="button" className="btn" onClick={this.copia}>
                Copia il rapporto
              </button>
              {copiato === 'si' ? (
                <span className="text-label text-fg-2" role="status">
                  Rapporto copiato negli appunti.
                </span>
              ) : null}
            </div>
            {copiato === 'a-mano' ? (
              <div className="space-y-1">
                <p className="text-label text-fg-2" role="status">
                  Non riesco a usare gli appunti: seleziona il testo e copialo da qui.
                </p>
                <textarea className="field num block h-40 w-full resize-none py-2" readOnly value={this.rapporto()} aria-label="Rapporto dell'errore" onFocus={(evento) => evento.currentTarget.select()} />
              </div>
            ) : null}
            <p className="text-label text-fg-3">Se si ripete, manda il rapporto a chi ti ha dato il simulatore: contiene solo versione, pagina, messaggio e traccia.</p>
          </div>
        </section>
      </div>
    )
  }
}
