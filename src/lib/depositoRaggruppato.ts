import type { PersistStorage, StorageValue } from 'zustand/middleware'

/* ============================================================================
 * Scritture raggruppate per l'azienda. L'orologio simulato cambia lo stato
 * quattro volte al secondo: se è l'unica cosa cambiata, la scrittura aspetta
 * fino a cinque secondi. Tutto il resto (crediti, lavori, prestiti, missioni)
 * si scrive subito, e `scrivi` porta su disco ciò che aspetta: alla chiusura
 * della pagina e prima di leggere la memoria per un file di partita. Se la
 * memoria non c'è, non fa nulla.
 * ========================================================================== */

export const ATTESA_OROLOGIO_MS = 5000

export interface DepositoRaggruppato<S> extends PersistStorage<S> {
  /** Scrive subito ciò che aspetta, se c'è. */
  scrivi: () => void
}

interface Ambiente {
  deposito?: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  ora?: () => number
  dopo?: (azione: () => void, ms: number) => unknown
  annulla?: (timer: unknown) => void
}

export function depositoRaggruppato<S extends object>({
  deposito = () => localStorage,
  ora = () => performance.now(),
  dopo = (azione, ms) => {
    const timer = setTimeout(azione, ms)
    // Fuori dal browser (le prove) un'attesa non deve tenere aperto il processo.
    ;(timer as unknown as { unref?: () => void }).unref?.()
    return timer
  },
  annulla = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)
}: Ambiente = {}): DepositoRaggruppato<S> {
  let scritto: StorageValue<S> | null = null
  let inAttesa: { nome: string; valore: StorageValue<S> } | null = null
  let ultimaScrittura = -Infinity
  let timer: unknown = null

  const archivio = (): ReturnType<NonNullable<Ambiente['deposito']>> | undefined => {
    try {
      return deposito()
    } catch {
      return undefined
    }
  }
  const butta = () => {
    if (timer !== null) annulla(timer)
    timer = null
    inAttesa = null
  }
  const salva = (nome: string, valore: StorageValue<S>) => {
    butta()
    archivio()?.setItem(nome, JSON.stringify(valore))
    scritto = valore
    ultimaScrittura = ora()
  }
  /** Vero se rispetto all'ultima scrittura è cambiato altro che l'orologio. Gli store non modificano sul posto: basta l'identità. */
  const importante = (valore: StorageValue<S>): boolean => {
    if (!scritto || scritto.version !== valore.version) return true
    const prima = scritto.state as Record<string, unknown>
    const adesso = valore.state as Record<string, unknown>
    return Object.keys({ ...prima, ...adesso }).some((campo) => campo !== 'clock' && !Object.is(prima[campo], adesso[campo]))
  }
  const scrivi = () => {
    if (inAttesa) salva(inAttesa.nome, inAttesa.valore)
  }

  return {
    scrivi,
    getItem: (nome) => {
      // Si rilegge quando la memoria è stata cambiata da fuori (partita caricata): ciò che aspettava è vecchio.
      butta()
      scritto = null
      const testo = archivio()?.getItem(nome) ?? null
      return testo === null ? null : (JSON.parse(testo) as StorageValue<S>)
    },
    setItem: (nome, valore) => {
      const resta = ATTESA_OROLOGIO_MS - (ora() - ultimaScrittura)
      if (importante(valore) || resta <= 0) return salva(nome, valore)
      inAttesa = { nome, valore }
      timer ??= dopo(scrivi, resta)
    },
    removeItem: (nome) => {
      butta()
      scritto = null
      archivio()?.removeItem(nome)
    }
  }
}
