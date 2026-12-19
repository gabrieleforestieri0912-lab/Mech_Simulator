import { useEffect, useState } from 'react'
import type { AppUpdate } from '@/vite-env'
import { useHangarStore } from '@/store/useHangarStore'
import { BOOT_STAGE_LABEL, useBootStore } from '@/store/useBootStore'

const FADE_TIME = 400

/**
 * Schermata di caricamento. Copre l'hangar mentre `SceneWarmup` carica i modelli,
 * compila la grafica e aspetta che i fotogrammi siano regolari; mostra a che
 * punto è. Se c'è una versione nuova la propone qui, prima di entrare: in hangar
 * resta comunque il pulsante in alto.
 */
export function BootScreen() {
  const setBooted = useHangarStore((state) => state.setBooted)
  const stage = useBootStore((state) => state.stage)
  const progress = useBootStore((state) => state.progress)
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [phase, setPhase] = useState<'cover' | 'fading' | 'gone'>('cover')

  useEffect(() => {
    void window.aegis?.update.get().then(setUpdate)
    return window.aegis?.update.onChange(setUpdate)
  }, [])

  const ready = stage === 'ready'
  const waitingOnUpdate = ready && update !== null && !dismissed

  useEffect(() => {
    if (!ready || waitingOnUpdate || phase !== 'cover') return
    setBooted(true)
    setPhase('fading')
  }, [ready, waitingOnUpdate, phase, setBooted])

  // A dissolvenza finita la copertina si smonta.
  useEffect(() => {
    if (phase !== 'fading') return
    const remove = window.setTimeout(() => setPhase('gone'), FADE_TIME)
    return () => window.clearTimeout(remove)
  }, [phase])

  if (phase === 'gone') return null
  const percent = Math.round(progress * 100)

  return (
    <div
      className={`absolute inset-0 z-[80] flex flex-col items-center justify-center gap-8 bg-surface-page transition-opacity duration-[400ms] ease-out ${
        phase === 'fading' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-live="polite"
      aria-label="Caricamento dell'hangar"
    >
      <p className="wordmark text-[28px]">Mech Simulator</p>

      {waitingOnUpdate && update ? (
        <div className="panel w-[420px] p-5 text-center">
          <p className="text-fg">C'è una versione nuova: {update.version}</p>
          <p className="mt-1 text-body text-fg-2">
            {update.ready ? 'È già scaricata: si installa riavviando il simulatore. Le partite restano.' : 'Si scarica dalla pagina di Mech Simulator.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void window.aegis?.update.apply()}>
              {update.ready ? 'Aggiorna ora' : 'Apri la pagina'}
            </button>
            <button type="button" className="btn" onClick={() => setDismissed(true)}>
              Più tardi
            </button>
          </div>
        </div>
      ) : (
        <div className="w-[360px]">
          <div className="h-1 w-full overflow-hidden rounded-full bg-surface-raised">
            <div className="h-full rounded-full bg-accent transition-[width] duration-200 ease-out" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-3 flex justify-between text-label text-fg-3">
            <span>{BOOT_STAGE_LABEL[stage]}</span>
            <span className="num">{percent}%</span>
          </p>
        </div>
      )}
    </div>
  )
}
