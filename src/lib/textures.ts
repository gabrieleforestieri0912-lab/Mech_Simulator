import * as THREE from 'three'
import type { BayId, ProjectileEvent, ImpactEvent } from '@/types/mecha'

/* ============================================================================
 * Texture procedurali.
 * Niente asset esterni: normal map, decal, strisce di pericolo e segnaletica
 * vengono disegnati su canvas al primo utilizzo e poi riusati.
 * ========================================================================== */

let armorNormal: THREE.Texture | null = null
let hazardTexture: THREE.Texture | null = null
let gratingTexture: THREE.Texture | null = null
let glowTexture: THREE.Texture | null = null
const decalCache = new Map<string, THREE.Texture>()

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Value noise con interpolazione lineare, deterministico. */
function noiseGrid(size: number, cells: number, seed: number): number[] {
  const random = mulberry32(seed)
  const grid: number[] = []
  const gridSize = cells + 1
  for (let i = 0; i < gridSize * gridSize; i += 1) grid.push(random())
  const out: number[] = []
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const gx = (x / size) * cells
      const gy = (y / size) * cells
      const x0 = Math.floor(gx)
      const y0 = Math.floor(gy)
      const fx = gx - x0
      const fy = gy - y0
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const a = grid[y0 * gridSize + x0] ?? 0
      const b = grid[y0 * gridSize + x0 + 1] ?? 0
      const c = grid[(y0 + 1) * gridSize + x0] ?? 0
      const d = grid[(y0 + 1) * gridSize + x0 + 1] ?? 0
      out.push((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy)
    }
  }
  return out
}

/**
 * Normal map procedurale per le piastre: rumore multi-scala + giunzioni
 * pannellate. Restituisce una texture condivisa da tutti i materiali.
 */
export function getArmorNormalMap(): THREE.Texture {
  if (armorNormal) return armorNormal
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx?.createImageData(size, size)
  if (!ctx || !image) {
    armorNormal = new THREE.Texture()
    return armorNormal
  }

  const fine = noiseGrid(size, 48, 1337)
  const coarse = noiseGrid(size, 9, 7331)
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x
      let h = (fine[i] ?? 0.5) * 0.55 + (coarse[i] ?? 0.5) * 0.45
      // Giunzioni dei pannelli
      if (x % 64 === 0 || x % 64 === 1 || y % 64 === 0 || y % 64 === 1) h -= 0.35
      // Rivetti
      if (x % 32 === 8 && y % 32 === 8) h += 0.25
      height[i] = h
    }
  }

  const data = image.data
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const xl = height[y * size + Math.max(0, x - 1)] ?? 0
      const xr = height[y * size + Math.min(size - 1, x + 1)] ?? 0
      const yu = height[Math.max(0, y - 1) * size + x] ?? 0
      const yd = height[Math.min(size - 1, y + 1) * size + x] ?? 0
      const dx = (xl - xr) * 2.2
      const dy = (yu - yd) * 2.2
      const len = Math.sqrt(dx * dx + dy * dy + 1)
      const i = (y * size + x) * 4
      data[i] = ((dx / len) * 0.5 + 0.5) * 255
      data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255
      data[i + 2] = (1 / len) * 255
      data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2.4, 2.4)
  texture.anisotropy = 8
  armorNormal = texture
  return texture
}

/** Strisce di pericolo giallo/nere per i bordi delle piattaforme. */
export function getHazardTexture(): THREE.Texture {
  if (hazardTexture) return hazardTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0b0d0f'
    ctx.fillRect(0, 0, 256, 64)
    ctx.fillStyle = '#c98a1d'
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, 64)
      ctx.lineTo(x + 24, 0)
      ctx.lineTo(x + 48, 0)
      ctx.lineTo(x + 24, 64)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    for (let x = 0; x < 256; x += 8) ctx.fillRect(x, 0, 2, 64)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  hazardTexture = texture
  return texture
}

/** Griglia metallica per il piano delle piattaforme. */
export function getGratingTexture(): THREE.Texture {
  if (gratingTexture) return gratingTexture
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#202830'
    ctx.fillRect(0, 0, size, size)
    ctx.strokeStyle = '#0a0e11'
    ctx.lineWidth = 5
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, size)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i)
      ctx.lineTo(size, i)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(120,160,170,0.14)'
    ctx.lineWidth = 1
    for (let i = 4; i <= size; i += 32) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, size)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(255,255,255,0.05)'
    for (let y = 16; y < size; y += 64) {
      for (let x = 16; x < size; x += 64) {
        ctx.beginPath()
        ctx.arc(x, y, 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(8, 8)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  gratingTexture = texture
  return texture
}

/** Glow radiale usato per scintille, flash di volata e polvere. */
export function getGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.65)')
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.16)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  glowTexture = texture
  return texture
}

function makeDecal(key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  const cached = decalCache.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  decalCache.set(key, texture)
  return texture
}

/** Decal a terra con numero baia e settore. */
export function getBayDecal(id: BayId, name: string, sector: string): THREE.Texture {
  return makeDecal(`bay-${id}`, 512, 512, (ctx) => {
    ctx.clearRect(0, 0, 512, 512)
    ctx.strokeStyle = 'rgba(94,234,212,0.55)'
    ctx.lineWidth = 4
    ctx.strokeRect(36, 36, 440, 440)
    ctx.strokeStyle = 'rgba(94,234,212,0.22)'
    ctx.lineWidth = 1
    ctx.strokeRect(48, 48, 416, 416)
    ctx.fillStyle = 'rgba(94,234,212,0.78)'
    ctx.font = '700 150px Rajdhani, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(id).padStart(2, '0'), 256, 228)
    ctx.fillStyle = 'rgba(148,163,184,0.8)'
    ctx.font = '500 34px "Share Tech Mono", monospace'
    ctx.fillText(name, 256, 340)
    ctx.fillStyle = 'rgba(94,234,212,0.55)'
    ctx.font = '400 22px "Share Tech Mono", monospace'
    ctx.fillText(`SECTOR ${sector} // CLEARANCE 4`, 256, 384)
    ctx.fillStyle = 'rgba(94,234,212,0.3)'
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(170 + i * 58, 420, 34, 6)
    }
  })
}

/** Pannello olografico flottante con nome baia. */
export function getBayHoloLabel(id: BayId, name: string): THREE.Texture {
  return makeDecal(`holo-${id}`, 512, 256, (ctx) => {
    ctx.clearRect(0, 0, 512, 256)
    ctx.fillStyle = 'rgba(3,12,16,0.5)'
    ctx.fillRect(0, 0, 512, 256)
    ctx.strokeStyle = 'rgba(94,234,212,0.8)'
    ctx.lineWidth = 3
    ctx.strokeRect(8, 8, 496, 240)
    ctx.fillStyle = 'rgba(94,234,212,0.95)'
    ctx.font = '700 96px Rajdhani, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(name, 256, 110)
    ctx.fillStyle = 'rgba(125,211,252,0.75)'
    ctx.font = '400 26px "Share Tech Mono", monospace'
    ctx.fillText(`BAY ${String(id).padStart(2, '0')} // STANDBY`, 256, 186)
    ctx.fillStyle = 'rgba(94,234,212,0.5)'
    ctx.fillRect(96, 214, 320, 3)
  })
}

/** Insegna principale sul muro di fondo. */
export function getHangarSign(): THREE.Texture {
  return makeDecal('hangar-sign', 1024, 256, (ctx) => {
    ctx.clearRect(0, 0, 1024, 256)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(94,234,212,0.92)'
    ctx.font = '700 108px Rajdhani, sans-serif'
    ctx.fillText('AEGIS FOUNDRY', 512, 92)
    ctx.fillStyle = 'rgba(148,163,184,0.7)'
    ctx.font = '400 32px "Share Tech Mono", monospace'
    ctx.fillText('MECHBAY CONTROL // SECTOR 07 // CLASSIFIED', 512, 166)
    ctx.strokeStyle = 'rgba(94,234,212,0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(160, 214)
    ctx.lineTo(864, 214)
    ctx.stroke()
  })
}

/** Piccolo marking per spalle e petto. */
export function getMarkingTexture(text: string, color: string): THREE.Texture {
  return makeDecal(`marking-${text}-${color}`, 256, 128, (ctx) => {
    ctx.clearRect(0, 0, 256, 128)
    ctx.fillStyle = color
    ctx.font = '700 52px "Share Tech Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 58)
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.fillRect(58, 88, 140, 4)
  })
}

/* -------------------------------------------------------------------------- */
/* Event bus leggero per collegare HUD, mecha e sistema proiettili            */
/* -------------------------------------------------------------------------- */

type Listener<T> = (payload: T) => void

function createEmitter<T>() {
  const listeners = new Set<Listener<T>>()
  return {
    on(listener: Listener<T>): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit(payload: T): void {
      for (const listener of listeners) listener(payload)
    }
  }
}

export const fireBus = createEmitter<ProjectileEvent>()
export const impactBus = createEmitter<ImpactEvent>()
export const shakeBus = createEmitter<number>()
