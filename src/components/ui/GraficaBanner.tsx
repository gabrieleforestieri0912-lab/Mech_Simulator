import { saveLive } from '@/lib/saves'
import { useGraficaStore } from '@/store/useGraficaStore'

/** Banda sotto la barra superiore quando la scheda video interrompe la scena: avvisa, e dopo 8 secondi offre di riavviare. */
export function GraficaBanner() {
  const stato = useGraficaStore((state) => state.stato)
  if (stato === 'ok') return null

  const riavvia = () => {
    // La partita va su file prima di ricaricare: questa non è colpa dei dati, quindi si possono salvare.
    void saveLive()
      .catch(() => undefined)
      .finally(() => window.location.reload())
  }

  return (
    <div
      className="fixed inset-x-0 top-14 z-[85] flex items-center justify-center gap-3 border-y border-line bg-surface-raised px-4 py-2 text-body text-fg"
      role="alert"
      data-grafica={stato}
    >
      {stato === 'ripristino' ? (
        <span>La grafica si è interrotta, ripristino in corso…</span>
      ) : (
        <>
          <span>La grafica non è tornata.</span>
          <button type="button" className="btn btn-primary h-8" onClick={riavvia}>
            Riavvia il simulatore
          </button>
        </>
      )}
    </div>
  )
}
