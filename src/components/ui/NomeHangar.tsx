import { useEffect, useId, useRef, useState } from 'react'
import { bloccato, type StatoLicenza } from '@/lib/licenza'
import { useModalFocus } from '@/lib/focus'
import { useBootStore } from '@/store/useBootStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'
import { HANGAR_NAME_LIMIT, useSettingsStore } from '@/store/useSettingsStore'

/** La domanda aspetta l'hangar acceso, e la schermata della licenza passa prima. */
export function useNomeDaChiedere(): boolean {
  const manca = useSettingsStore((state) => state.hangarName === null)
  const pronto = useBootStore((state) => state.stage === 'ready')
  const avviato = useHangarStore((state) => state.booted)
  const licenza = useLicenzaStore((state) => state.stato !== null && bloccato(state.stato as StatoLicenza))
  return manca && pronto && avviato && !licenza
}

/** Alla prima partenza: come si chiama l'hangar. Si chiede una volta sola; poi si cambia nelle Opzioni. */
export function NomeHangar() {
  return useNomeDaChiedere() ? <Domanda /> : null
}

function Domanda() {
  const setHangarName = useSettingsStore((state) => state.setHangarName)
  const [nome, setNome] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const idTitolo = useId()
  useModalFocus(root, true)

  // Finché la domanda è aperta le scorciatoie tacciono; Esc lascia l'hangar senza nome.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (root.current?.closest('[inert]') || event.code === 'F11') return
      event.stopImmediatePropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        setHangarName('')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [setHangarName])

  return (
    <div ref={root} className="absolute inset-0 z-[70] flex items-center justify-center bg-black/60 p-6">
      <section className="panel rise-in max-h-full w-[min(440px,100%)]" role="dialog" aria-modal="true" aria-labelledby={idTitolo}>
        <header className="panel-head">
          <h2 id={idTitolo} className="panel-title">
            Come si chiama il tuo hangar?
          </h2>
        </header>
        <form
          className="panel-body"
          onSubmit={(event) => {
            event.preventDefault()
            setHangarName(nome)
          }}
        >
          <p className="text-body text-fg-2">Il nome compare in alto e sull'insegna del portone. Lo cambi quando vuoi nelle Opzioni.</p>
          <input className="field mt-4 w-full" value={nome} maxLength={HANGAR_NAME_LIMIT} placeholder="Per esempio: Hangar Vega" aria-label="Nome dell'hangar" data-autofocus onChange={(event) => setNome(event.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setHangarName('')}>
              Senza nome
            </button>
            <button type="submit" className="btn btn-primary" disabled={!nome.trim()}>
              Conferma
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
