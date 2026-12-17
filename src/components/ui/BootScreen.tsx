import { useEffect, useState } from 'react'
import { useHangarStore } from '@/store/useHangarStore'

/** Tempo concesso alla scena 3D per montarsi dietro la copertina, ms. */
const COVER_TIME = 600
const FADE_TIME = 300

/**
 * Copertina di avvio: nasconde il primo montaggio della scena e poi sfuma.
 * Nessuna sequenza simulata: solo il nome del prodotto.
 */
export function BootScreen() {
  const setBooted = useHangarStore((state) => state.setBooted)
  const [phase, setPhase] = useState<'cover' | 'fading' | 'gone'>('cover')

  useEffect(() => {
    const reveal = window.setTimeout(() => {
      setBooted(true)
      setPhase('fading')
    }, COVER_TIME)
    const remove = window.setTimeout(() => setPhase('gone'), COVER_TIME + FADE_TIME)
    return () => {
      window.clearTimeout(reveal)
      window.clearTimeout(remove)
    }
  }, [setBooted])

  if (phase === 'gone') return null

  return (
    <div
      className={`absolute inset-0 z-[80] flex items-center justify-center bg-surface-page transition-opacity duration-300 ease-out ${
        phase === 'fading' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-label="Caricamento dell'hangar"
    >
      <p className="wordmark">Mech Simulator</p>
    </div>
  )
}
