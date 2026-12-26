import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import type * as THREE from 'three'
import { useThumbStore } from '@/components/thumbs/thumbStore'
import { inSquad } from '@/net/role'
import { MOUNT_STEPS, drawingHeld, useBootStore, type BootReason } from '@/store/useBootStore'
import { compileWorld } from './post'

/* ============================================================================
 * Riscaldamento della scena, dietro la copertina
 * All'avvio:
 * 1. aspetta modelli e texture. Sta fuori dal `Suspense` della scena, che si
 *    monta solo dopo: dentro, nascerebbe a caricamento finito e la barra
 *    resterebbe a zero, e ogni modello in arrivo farebbe rifare la scena;
 * 2. monta la scena a passi, uno per fotogramma;
 * 3. compila tutti gli shader insieme, senza disegnare finché non sono pronti:
 *    disegnando, il primo fotogramma si fermerebbe ad aspettarli;
 * 4. lascia girare finché i fotogrammi diventano regolari: lì si fondono i
 *    batch dei mech e si fanno le anteprime del catalogo.
 * Andando sul campo e tornando si ripetono gli ultimi tre: cambiano le luci,
 * quindi gli shader.
 * ========================================================================== */

/** Fotogrammi regolari di fila che servono per dire che la scena gira liscia. */
const SMOOTH_FRAMES: Record<BootReason, number> = { boot: 40, enter: 15, exit: 15 }
/** Un fotogramma è regolare sotto questa durata, secondi: trenta al secondo con margine. Su uno schermo a 165 Hz trenta al secondo sono 36,4 ms. */
const SMOOTH_FRAME = 1 / 24
/** Oltre questo tempo si entra comunque: meglio un po' di scatti che una copertina infinita. */
const GIVE_UP: Record<BootReason, number> = { boot: 30, enter: 12, exit: 12 }
/** In squadra la battaglia va avanti sotto la copertina: si toglie prima che finisca lo sgancio. */
const GIVE_UP_SQUAD = 6
/** Il tempo per leggere la schermata andando sul campo o tornando, secondi. In squadra non si aspetta: la battaglia è già cominciata. */
const READ_TIME = 3
/** Fotogrammi lasciati a React e ai suoi effetti per montare il luogo nuovo. */
const PLACE_FRAMES = 4
/** Dove comincia ogni fase sulla barra. */
const AT: Record<'boot' | 'travel', { mount: number; compile: number; settle: number }> = {
  boot: { mount: 0.4, compile: 0.7, settle: 0.8 },
  travel: { mount: 0.1, compile: 0.4, settle: 0.8 }
}

type Program = { isReady: () => boolean }

export function SceneWarmup() {
  const { active, loaded, total } = useProgress()
  const reason = useBootStore((state) => state.reason)
  const stage = useBootStore((state) => state.stage)
  const setStage = useBootStore((state) => state.setStage)
  const count = useRef(0)

  useEffect(() => {
    count.current = 0
  }, [stage])

  // 1. Caricamenti: l'avanzamento è la loro quota.
  useEffect(() => {
    if (stage !== 'assets') return
    if (active || loaded < total) setStage('assets', total > 0 ? (loaded / total) * AT.boot.mount : 0)
    else setStage('mount', AT.boot.mount)
  }, [active, loaded, total, stage, setStage])

  useFrame((state, delta) => {
    if (stage === 'ready' || stage === 'cover') return
    const at = reason === 'boot' ? AT.boot : AT.travel
    const elapsed = (performance.now() - useBootStore.getState().since) / 1000
    if (elapsed > (reason !== 'boot' && inSquad() ? GIVE_UP_SQUAD : GIVE_UP[reason])) {
      while (useBootStore.getState().mounted < MOUNT_STEPS) useBootStore.getState().mountNext()
      setStage('ready', 1)
      return
    }

    // 2. All'avvio un passo della scena per fotogramma; poi solo il tempo di montare il luogo nuovo.
    if (stage === 'mount') {
      const { mounted, mountNext } = useBootStore.getState()
      count.current += 1
      const share = reason === 'boot' ? mounted / MOUNT_STEPS : count.current / PLACE_FRAMES
      if (share < 1) {
        if (reason === 'boot') mountNext()
        setStage('mount', at.mount + share * (at.compile - at.mount))
      } else setStage('compile', at.compile)
      return
    }

    // 3. Gli shader si compilano in parallelo nel driver: la quota di quelli pronti è l'avanzamento.
    if (stage === 'compile') {
      if (count.current === 0) compileWorld(state.gl, state.scene, state.camera)
      count.current += 1
      const programs = (state.gl.info.programs ?? []) as unknown as Program[]
      const done = programs.filter((program) => program.isReady()).length
      if (done < programs.length) setStage('compile', at.compile + (done / programs.length) * (at.settle - at.compile))
      else setStage('settle', at.settle)
      return
    }

    // 4. Fotogrammi regolari, e all'avvio anteprime del catalogo finite.
    if (stage === 'settle') {
      const busy = reason === 'boot' && useThumbStore.getState().queue.length > 0
      count.current = delta < SMOOTH_FRAME && !busy ? count.current + 1 : 0
      const share = Math.min(1, count.current / SMOOTH_FRAMES[reason], reason === 'boot' || inSquad() ? 1 : elapsed / READ_TIME)
      setStage('settle', at.settle + share * (1 - at.settle))
      if (share >= 1) setStage('ready', 1)
    }
  })

  return drawingHeld(stage) ? <HeldRender /> : null
}

/** Con una priorità sopra lo zero R3F lascia il disegno a chi l'ha chiesta: qui nessuno disegna. */
function HeldRender() {
  useFrame(() => undefined, 1)
  return null
}

/** Disegna una volta una scena nascosta, così shader, geometrie e texture sono già sulla scheda video. */
export function warmDraw(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, root: THREE.Object3D): void {
  const { visible } = root
  root.visible = true
  gl.render(scene, camera)
  root.visible = visible
}
