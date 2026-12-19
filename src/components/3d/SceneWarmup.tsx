import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { useThumbStore } from '@/components/thumbs/thumbStore'
import { useBootStore } from '@/store/useBootStore'

/* ============================================================================
 * Riscaldamento della scena, dietro la copertina d'avvio
 * 1. aspetta che modelli e texture siano caricati (gestore dei caricamenti);
 * 2. compila tutti gli shader della scena in una volta, invece che uno alla
 *    volta quando ogni oggetto compare per la prima volta;
 * 3. lascia girare l'hangar finché i fotogrammi diventano regolari: lì si
 *    fondono i batch dei mech e si fanno le anteprime del catalogo.
 * Solo allora la copertina si toglie: il primo fotogramma visto è già liscio.
 * ========================================================================== */

/** Fotogrammi regolari di fila che servono per dire che la scena gira liscia. */
const SMOOTH_FRAMES = 40
/** Un fotogramma è regolare sotto questa durata, secondi: trenta al secondo con margine. */
const SMOOTH_FRAME = 1 / 28
/** Oltre questo tempo dall'avvio si entra comunque: meglio un po' di scatti che una copertina infinita. */
const GIVE_UP = 30

export function SceneWarmup() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const { active, loaded, total } = useProgress()
  const setStage = useBootStore((state) => state.setStage)
  const stage = useBootStore((state) => state.stage)
  const smooth = useRef(0)
  const started = useRef(performance.now())
  const compiling = useRef(false)

  // 1. Caricamenti: finché il gestore ne ha in corso, l'avanzamento è la loro quota.
  useEffect(() => {
    if (stage !== 'assets') return
    if (active || loaded < total) {
      setStage('assets', total > 0 ? (loaded / total) * 0.6 : 0)
      return
    }
    setStage('compile', 0.6)
  }, [active, loaded, total, stage, setStage])

  // 2. Compilazione di tutti i materiali visibili, senza bloccare la pagina dove il driver lo permette.
  useEffect(() => {
    if (stage !== 'compile' || compiling.current) return
    compiling.current = true
    gl.compileAsync(scene, camera)
      .catch(() => undefined)
      .finally(() => setStage('settle', 0.8))
  }, [stage, gl, scene, camera, setStage])

  // 3. Fotogrammi regolari, e anteprime del catalogo finite.
  useFrame((_, delta) => {
    if (stage === 'ready') return
    const elapsed = (performance.now() - started.current) / 1000
    if (elapsed > GIVE_UP) {
      setStage('ready', 1)
      return
    }
    if (stage !== 'settle') return
    const thumbs = useThumbStore.getState().queue.length
    smooth.current = delta < SMOOTH_FRAME && thumbs === 0 ? smooth.current + 1 : 0
    setStage('settle', 0.8 + 0.2 * Math.min(1, smooth.current / SMOOTH_FRAMES))
    if (smooth.current >= SMOOTH_FRAMES) setStage('ready', 1)
  })

  return null
}
