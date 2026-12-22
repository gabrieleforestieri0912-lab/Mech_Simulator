import { useEffect, useId, useRef } from 'react'
import { useModalFocus } from '@/lib/focus'
import { useConfirmStore, type Pending } from '@/store/useConfirmStore'

/**
 * La conferma di una spesa o di un'azione che non si annulla: che cosa si fa,
 * quanto costa, cosa resta in cassa e cos'altro succede. Il fuoco parte da
 * «Annulla»: Invio conferma solo se il fuoco è sul pulsante di conferma.
 */
export function ConfirmDialog() {
  const pending = useConfirmStore((state) => state.pending)
  return pending ? <Question pending={pending} /> : null
}

function Question({ pending }: { pending: Pending }) {
  const close = useConfirmStore((state) => state.close)
  const root = useRef<HTMLDivElement>(null)
  const idTitle = useId()
  useModalFocus(root, true)

  // Finché la domanda è aperta le scorciatoie tacciono. Esc annulla; Tab, Invio e Spazio restano del browser.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Sotto la schermata della licenza i tasti sono suoi.
      if (root.current?.closest('[inert]')) return
      // Lo schermo intero è della finestra, non del simulatore: passa anche con la domanda aperta.
      if (event.code === 'F11') return
      event.stopImmediatePropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        useConfirmStore.getState().close()
      } else if (event.key === 'Enter' && event.repeat) event.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <div ref={root} className="absolute inset-0 z-[80] flex items-center justify-center bg-black/60 p-6" onClick={close} role="presentation">
      <section className="panel rise-in max-h-full w-[min(440px,100%)]" onClick={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby={idTitle}>
        <header className="panel-head">
          <h2 id={idTitle} className="panel-title">
            {pending.title}
          </h2>
        </header>
        <div className="panel-body overflow-y-auto">
          {pending.rows.length > 0 ? (
            <dl>
              {pending.rows.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line py-1.5">
                  <dt className="text-label text-fg-2">{label}</dt>
                  <dd className="num text-right text-label text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {pending.effects.length > 0 ? (
            <ul className="mt-3 space-y-1 text-label text-warn">
              {pending.effects.map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ul>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn" onClick={close} data-autofocus>
              Annulla
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                pending.onConfirm()
                close()
              }}
            >
              {pending.confirmLabel}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
