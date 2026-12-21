import { create } from 'zustand'
import { registraErrore } from '@/lib/erroriFinestra'

/** Dopo tanto senza che la grafica torni, si smette di aspettare e si propone di riavviare. */
export const ATTESA_RIPRISTINO_MS = 8000

/** `ripristino`: la scheda video ha interrotto il contesto WebGL e il browser può rimetterlo; `bloccata`: non è tornato in tempo. */
export type StatoGrafica = 'ok' | 'ripristino' | 'bloccata'

interface GraficaStore {
  stato: StatoGrafica
  persa: () => void
  ripristinata: () => void
  /** Una scena nuova parte da capo: l'eventuale interruzione della precedente non conta più. */
  azzera: () => void
}

let attesa: number | undefined

export const useGraficaStore = create<GraficaStore>((set) => ({
  stato: 'ok',
  persa: () => {
    window.clearTimeout(attesa)
    attesa = window.setTimeout(() => set({ stato: 'bloccata' }), ATTESA_RIPRISTINO_MS)
    set({ stato: 'ripristino' })
  },
  ripristinata: () => {
    window.clearTimeout(attesa)
    set({ stato: 'ok' })
  },
  azzera: () => {
    window.clearTimeout(attesa)
    set({ stato: 'ok' })
  }
}))

/**
 * Ascolta la scheda video che interrompe e ridà il contesto WebGL della scena; restituisce la funzione che smette di ascoltare.
 * `preventDefault` sull'interruzione è ciò che permette al browser di ripristinarlo.
 * Quando la scena viene smontata (ad esempio da «Riprova») R3F forza lui stesso la perdita del contesto: quella non è un guasto, e
 * non la si ascolta più (la funzione di chiusura la toglie, e un canvas già staccato dalla pagina si ignora).
 */
export function osservaContestoGrafico(canvas: HTMLCanvasElement): () => void {
  useGraficaStore.getState().azzera()
  const persa = (evento: Event) => {
    evento.preventDefault()
    if (!canvas.isConnected) return
    registraErrore('WebGL: contesto grafico perso (la scheda video ha interrotto la scena)')
    useGraficaStore.getState().persa()
  }
  const ripristinata = () => {
    if (!canvas.isConnected) return
    registraErrore('WebGL: contesto grafico ripristinato')
    useGraficaStore.getState().ripristinata()
  }
  canvas.addEventListener('webglcontextlost', persa)
  canvas.addEventListener('webglcontextrestored', ripristinata)
  return () => {
    canvas.removeEventListener('webglcontextlost', persa)
    canvas.removeEventListener('webglcontextrestored', ripristinata)
    // Se la scena se ne va mentre si aspettava il ripristino, l'attesa non ha più senso.
    useGraficaStore.getState().azzera()
  }
}
