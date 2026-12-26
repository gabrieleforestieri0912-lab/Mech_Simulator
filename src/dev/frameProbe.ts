import type { RootState } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { field, useFieldStore } from '@/field/fieldState'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useCrewStore } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'
import { rendered } from '@/store/useQualityStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { damagePlayer } from '@/field/damage'
import { damageAt, destruction, useDestruction } from '@/field/destruction'
import { jetPosition } from '@/field/airstrike'
import { effects } from '@/field/effects'
import { weather } from '@/lib/weather'
import { drawWorld } from '@/components/3d/post'

/* ============================================================================
 * Sonda del fotogramma (solo sviluppo)
 * Il contatore di fps dice se si arriva a 60, non quanto margine c'è né dove
 * va il tempo. Questa sonda disegna la scena alla risoluzione richiesta e
 * riporta il tempo GPU (misurato dal driver) e il tempo CPU di invio.
 *
 * Dalla console del renderer, in `npm run dev`:
 *   await __hangar.measure()            // 1920x1080
 *   await __hangar.measure(2560, 1440)
 * ========================================================================== */

export interface FrameCost {
  width: number
  height: number
  /** Millisecondi di GPU per fotogramma, o null se il driver non li espone. */
  gpuMs: number | null
  /** Millisecondi di CPU per inviare il fotogramma. */
  cpuMs: number
  drawCalls: number
  triangles: number
}

const WARMUP_FRAMES = 2
const POLL_MS = 40
const POLL_LIMIT = 50
const TIME_ELAPSED_EXT = 0x88bf

async function measure(state: RootState, width = 1920, height = 1080, frames = 6): Promise<FrameCost> {
  const { gl, scene } = state
  const camera = state.camera as RootState['camera'] & { aspect?: number }
  const context = gl.getContext() as WebGL2RenderingContext
  const timer = context.getExtension('EXT_disjoint_timer_query_webgl2')
  const pixel = new Uint8Array(4)
  const previousRatio = gl.getPixelRatio()
  const { clientWidth, clientHeight } = gl.domElement

  const resize = (w: number, h: number, ratio: number): void => {
    gl.setPixelRatio(ratio)
    gl.setSize(w, h, false)
    if (camera.aspect !== undefined) camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  resize(width, height, 1)
  const queries: WebGLQuery[] = []
  let cpu = 0
  for (let i = 0; i < frames + WARMUP_FRAMES; i += 1) {
    const query = timer ? context.createQuery() : null
    if (query) context.beginQuery(TIME_ELAPSED_EXT, query)
    const start = performance.now()
    drawWorld(gl, scene, camera, field.cabin.active)
    if (i >= WARMUP_FRAMES) cpu += performance.now() - start
    if (query) context.endQuery(TIME_ELAPSED_EXT)
    // Leggere un pixel obbliga il driver a finire il fotogramma prima del successivo.
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel)
    if (query && i >= WARMUP_FRAMES) queries.push(query)
  }
  const drawCalls = gl.info.render.calls
  const triangles = gl.info.render.triangles
  resize(clientWidth, clientHeight, previousRatio)

  let gpuMs: number | null = null
  for (let attempt = 0; attempt < POLL_LIMIT && queries.length > 0; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, POLL_MS))
    if (!queries.every((query) => context.getQueryParameter(query, context.QUERY_RESULT_AVAILABLE))) continue
    const total = queries.reduce<number>((sum, query) => sum + (context.getQueryParameter(query, context.QUERY_RESULT) as number), 0)
    gpuMs = Number((total / queries.length / 1e6).toFixed(2))
    break
  }
  for (const query of queries) context.deleteQuery(query)

  return { width, height, gpuMs, cpuMs: Number((cpu / frames).toFixed(2)), drawCalls, triangles }
}

/** Espone la sonda su `window.__hangar`. Chiamata solo nelle build di sviluppo. */
export function installFrameProbe(state: RootState): void {
  const target = window as unknown as { __hangar?: unknown }
  target.__hangar = {
    state,
    // Per provare luci e materiali dalla console senza toccare il codice.
    THREE,
    // Il motore audio, per misurarne l'uscita senza ascoltarla.
    sound,
    // Missione sul campo: stato mutabile e store, per guidare le prove da fuori.
    field,
    fieldStore: useFieldStore,
    company: useCompanyStore,
    crew: useCrewStore,
    hangar: useHangarStore,
    settings: useSettingsStore,
    rendered,
    damagePlayer,
    destruction,
    damageAt,
    useDestruction,
    effects,
    jetPosition,
    weather,
    measure: (width?: number, height?: number, frames?: number) => measure(state, width, height, frames)
  }
}
