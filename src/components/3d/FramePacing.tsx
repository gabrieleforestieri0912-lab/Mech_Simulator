import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { rendered, useQualityStore } from '@/store/useQualityStore'
import { frameCap, targetFps, useSettingsStore } from '@/store/useSettingsStore'
import { adapt, fullResolution } from '@/lib/resolution'

const WINDOW_MS = 1000
/** Un fotogramma più lungo di così è un inciampo isolato (shader, fusione di un modello), non il ritmo della scena. */
const HITCH_MS = 100
/** Un fotogramma pronto con questo anticipo si disegna lo stesso: aspettare il prossimo giro dello schermo dimezzerebbe gli fps. */
const EARLY_MS = 1

/** Il limite da far rispettare qui, o `Infinity` se basta il ritmo dello schermo. */
export function useFrameCap(): number {
  return useSettingsStore((state) => frameCap(state.fpsLimit, state.screen))
}

/**
 * Tiene gli fps sotto il limite scelto. Con `frameloop="never"` è lui a far
 * avanzare la scena: salta i giri dello schermo che arrivano troppo presto.
 */
export function FrameLimiter({ cap }: { cap: number }) {
  const advance = useThree((state) => state.advance)
  const clock = useThree((state) => state.clock)
  useEffect(() => {
    let handle = 0
    let last = performance.now()
    let next = last
    let time = clock.elapsedTime
    const tick = (now: number): void => {
      handle = requestAnimationFrame(tick)
      if (now < next - EARLY_MS) return
      // Chi è in ritardo riparte da adesso: i fotogrammi persi non si recuperano a raffica.
      next = Math.max(next + 1000 / cap, now)
      time += Math.max(0, now - last) / 1000
      last = now
      advance(time)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [advance, clock, cap])
  return null
}

/**
 * Regola la risoluzione di rendering perché la scena stia dietro allo schermo, o
 * al limite scelto (vedi `lib/resolution.ts`). Gli inciampi isolati, come il
 * cambio di baia, non contano. L'interfaccia è DOM e resta nitida.
 */
export function AdaptiveResolution({ highQuality }: { highQuality: boolean }) {
  const setDpr = useThree((state) => state.setDpr)
  const sample = useRef({ frames: 0, since: 0, last: 0, stalled: 0 })
  const max = Math.min(window.devicePixelRatio || 1, highQuality ? 2 : 1)
  const level = useRef(fullResolution(max))

  useEffect(() => {
    level.current = fullResolution(max)
    sample.current.since = 0
    setDpr(max)
  }, [max, setDpr])

  useFrame(({ viewport }) => {
    rendered.frames += 1
    // R3F rimette il `dpr` del Canvas a ogni suo render: senza questo la scena restava a 1 dopo il primo cambio di vista.
    const wanted = Number(level.current.dpr.toFixed(3))
    if (viewport.dpr !== wanted) setDpr(wanted)
    const now = performance.now()
    const window_ = sample.current
    const frame = now - window_.last
    window_.last = now
    if (window_.since) {
      if (frame > HITCH_MS) window_.stalled += frame
      else window_.frames += 1
      if (now - window_.since < WINDOW_MS) return
      const measured = now - window_.since - window_.stalled
      // Una scheda in secondo piano, o una finestra di soli inciampi, non dice nulla sulle prestazioni.
      if (!document.hidden && measured > WINDOW_MS / 2) {
        const { fpsLimit, screen } = useSettingsStore.getState()
        adapt(level.current, (window_.frames * 1000) / measured, targetFps(fpsLimit, screen), max)
        useQualityStore.setState({ scale: level.current.dpr / max })
      }
    }
    window_.since = now
    window_.frames = 0
    window_.stalled = 0
  })

  return null
}
