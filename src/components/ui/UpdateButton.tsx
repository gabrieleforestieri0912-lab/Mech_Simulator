import { useEffect, useState } from 'react'
import type { AppUpdate } from '@/vite-env'

/** Compare in hangar quando c'è una versione nuova. In missione no: riavviare la farebbe perdere. */
export function UpdateButton() {
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  useEffect(() => {
    void window.aegis?.update.get().then(setUpdate)
    return window.aegis?.update.onChange(setUpdate)
  }, [])
  if (!update) return null
  return (
    <button
      type="button"
      className="btn btn-primary mr-2"
      onClick={() => void window.aegis?.update.apply()}
      title={update.ready ? 'Riavvia il simulatore e installa la versione nuova. Le partite restano.' : 'Apre la pagina di download'}
    >
      {update.ready ? 'Aggiorna alla' : 'Scarica la'} {update.version}
    </button>
  )
}
