import { INTERVALLO_AVVISI_MS, avvisoConsentito, buildErrorReport, eventoNuovo } from './errorReport'
import { useHangarStore } from '@/store/useHangarStore'

/*
 * Errori della pagina: finiscono nel registro del processo principale (se c'è: nel browser non c'è) e,
 * quelli che nessuno ha preso, diventano un avviso non bloccante. Il testo dei rapporti sta in ./errorReport.
 */

let ultimoRegistrato: { chiave: string; ora: number } | null = null
let ultimoAvviso: number | null = null

/** Scrive un evento nel registro `errori.log`. Non lancia mai: chi lo chiama sta già gestendo un errore. */
export function registraErrore(messaggio: string, traccia?: string, ora: number = Date.now()): void {
  try {
    const chiave = `${messaggio}\n${(traccia ?? '').split('\n', 2).join('\n')}`
    if (!eventoNuovo(ultimoRegistrato, chiave, ora)) return
    ultimoRegistrato = { chiave, ora }
    const scrivi = window.aegis?.errori?.scrivi
    if (!scrivi) return
    void Promise.resolve(scrivi(buildErrorReport({ versione: __APP_VERSION__, messaggio, traccia }))).catch(() => undefined)
  } catch {
    // Il registro è un aiuto: se non riesce, l'app non deve cadere per questo.
  }
}

/** Il testo del rapporto per l'utente: stessa forma del registro, più la pagina. */
export function rapportoCorrente(messaggio: string, traccia?: string): string {
  return buildErrorReport({ versione: __APP_VERSION__, messaggio, traccia, pagina: window.location.href })
}

function avvisa(): void {
  const ora = Date.now()
  if (!avvisoConsentito(ultimoAvviso, ora, INTERVALLO_AVVISI_MS)) return
  ultimoAvviso = ora
  useHangarStore.getState().notify('warning', window.aegis?.errori ? 'Qualcosa non ha funzionato: il simulatore continua. Il dettaglio è nel registro degli errori.' : 'Qualcosa non ha funzionato: il simulatore continua.')
}

/** Il browser ripete questo a ogni cambio di dimensione che non fa in tempo a disegnare: non è un errore del simulatore. */
const RUMORE = /ResizeObserver loop/

function descrivi(motivo: unknown): { messaggio: string; traccia?: string } {
  if (motivo instanceof Error) return { messaggio: `${motivo.name}: ${motivo.message}`, traccia: motivo.stack }
  if (typeof motivo === 'string') return { messaggio: motivo }
  try {
    return { messaggio: JSON.stringify(motivo) ?? String(motivo) }
  } catch {
    return { messaggio: String(motivo) }
  }
}

/** `window.onerror` e `unhandledrejection`: registro più avviso. Si chiama una volta, prima di disegnare l'app. */
export function installaGestoriErrori(): void {
  window.addEventListener('error', (evento) => {
    if (RUMORE.test(evento.message)) return
    const { messaggio, traccia } = evento.error !== undefined && evento.error !== null ? descrivi(evento.error) : { messaggio: evento.message, traccia: undefined }
    registraErrore(messaggio, traccia ?? `${evento.filename}:${evento.lineno}:${evento.colno}`)
    avvisa()
  })
  window.addEventListener('unhandledrejection', (evento) => {
    const { messaggio, traccia } = descrivi(evento.reason)
    registraErrore(`Promessa rifiutata: ${messaggio}`, traccia)
    avvisa()
  })
}
