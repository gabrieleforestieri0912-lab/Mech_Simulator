import * as THREE from 'three'

/* ============================================================================
 * Texture procedurali.
 * Niente asset esterni: cemento, strisce di pericolo e scritte a stencil
 * vengono disegnati su canvas al primo utilizzo e poi riusati.
 * ========================================================================== */

let hazardTexture: THREE.Texture | null = null
let glowTexture: THREE.Texture | null = null
let concreteTexture: THREE.Texture | null = null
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

/** Strisce di pericolo giallo/nere per i bordi delle piattaforme. */
export function getHazardTexture(): THREE.Texture {
  if (hazardTexture) return hazardTexture
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#17181a'
    ctx.fillRect(0, 0, 256, 64)
    ctx.fillStyle = '#d8a21c'
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, 64)
      ctx.lineTo(x + 24, 0)
      ctx.lineTo(x + 48, 0)
      ctx.lineTo(x + 24, 64)
      ctx.closePath()
      ctx.fill()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  hazardTexture = texture
  return texture
}

/** Alone radiale per le scintille e la vampa di volata. */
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

const STENCIL_FONT = '"Saira Stencil One"'

/**
 * Disegna una texture con scritte a stencil. Il font si carica in modo
 * asincrono: la texture viene disegnata subito e ridisegnata quando è pronto.
 */
function makeStencil(key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  const cached = decalCache.get(key)
  if (cached) return cached
  const texture = makeDecal(key, width, height, draw)
  const fonts = typeof document === 'undefined' ? undefined : document.fonts
  if (fonts && !fonts.check(`64px ${STENCIL_FONT}`)) {
    void fonts.load(`64px ${STENCIL_FONT}`).then(() => {
      const ctx = (texture.image as HTMLCanvasElement).getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, width, height)
      draw(ctx)
      texture.needsUpdate = true
      // Il font può non arrivare (file mancante, disco lento): le scritte restano nel carattere di riserva, non è un errore da segnalare.
    }, () => undefined)
  }
  return texture
}

const PAINT_WHITE = '#d9d6cc'

/** Consuma la vernice a chiazze, come su un pavimento calpestato. */
function wear(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number, amount: number): void {
  const random = mulberry32(seed)
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < amount; i += 1) {
    ctx.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.5})`
    const size = 2 + random() * 9
    ctx.fillRect(random() * width, random() * height, size * (1 + random() * 3), size)
  }
  ctx.globalCompositeOperation = 'source-over'
}

let portholes: THREE.Texture | null = null
/** Lato di una ripetizione delle finestre, in unità della scena: dodici file da otto oblò. */
export const PORTHOLE_TILE = 0.62

/** Ponti abitati: file di oblò accesi a caso, sul trasparente. */
export function getPortholes(): THREE.Texture {
  if (portholes) return portholes
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  const random = mulberry32(91)
  if (ctx) {
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        if (random() < 0.4) continue
        const lit = random()
        ctx.fillStyle = lit < 0.62 ? '#ffdf9e' : lit < 0.82 ? '#d9ecf5' : '#3c3a33'
        ctx.fillRect(col * 21.3 + 5, row * 32 + 11, 12, 9)
      }
    }
  }
  portholes = new THREE.CanvasTexture(canvas)
  portholes.wrapS = portholes.wrapT = THREE.RepeatWrapping
  portholes.colorSpace = THREE.SRGBColorSpace
  portholes.anisotropy = 8
  return portholes
}

export type Marking = 'warning' | 'lift' | 'hydraulic' | 'serial' | 'unit' | 'stripes'

interface MarkingSheet {
  texture: THREE.Texture
  /** Riquadro di ogni scritta, in coordinate UV. */
  marks: Record<Marking, { u: number; v: number; w: number; h: number }>
}

const SHEET = 512
/** Riquadri in pixel dall'alto: x, y, larghezza, altezza. */
const MARK_BOXES: Record<Marking, [number, number, number, number]> = {
  warning: [0, 0, 256, 128],
  lift: [256, 0, 256, 128],
  hydraulic: [0, 128, 256, 128],
  serial: [256, 128, 256, 128],
  unit: [0, 256, 256, 160],
  stripes: [0, 424, 512, 88]
}

/** Tutte le scritte di servizio in un foglio solo, condiviso dai sei mech: un materiale, una texture. */
export function getMarkingSheet(): MarkingSheet {
  const texture = makeStencil('marking-sheet', SHEET, SHEET, (ctx) => {
    const line = (text: string, x: number, y: number, size: number, color = PAINT_WHITE) => {
      ctx.fillStyle = color
      ctx.font = `${size}px ${STENCIL_FONT}, sans-serif`
      ctx.fillText(text, x, y)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Triangolo di pericolo con le parti in movimento.
    ctx.fillStyle = '#d8a21c'
    ctx.beginPath()
    ctx.moveTo(50, 14)
    ctx.lineTo(92, 88)
    ctx.lineTo(8, 88)
    ctx.closePath()
    ctx.fill()
    line('!', 50, 62, 52, '#17181a')
    line('PARTI IN', 172, 36, 30)
    line('MOVIMENTO', 172, 72, 26)
    // Punto di sollevamento, con la freccia.
    line('SOLLEVARE QUI', 384, 34, 28)
    ctx.fillStyle = PAINT_WHITE
    ctx.beginPath()
    ctx.moveTo(384, 112)
    ctx.lineTo(356, 72)
    ctx.lineTo(412, 72)
    ctx.closePath()
    ctx.fill()
    line('OLIO IDR.', 128, 162, 38, '#d8a21c')
    line('MAX 320 BAR', 128, 204, 30)
    line('AF 0417', 384, 162, 44)
    line('REV. 2031', 384, 208, 30)
    // Insegna di reparto: un gallone e il numero.
    ctx.strokeStyle = PAINT_WHITE
    ctx.lineWidth = 16
    for (const y of [318, 352]) {
      ctx.beginPath()
      ctx.moveTo(20, y + 26)
      ctx.lineTo(62, y - 10)
      ctx.lineTo(104, y + 26)
      ctx.stroke()
    }
    line('07', 182, 338, 104)
    // Strisce di pericolo.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 424, 512, 88)
    ctx.clip()
    ctx.fillStyle = '#17181a'
    ctx.fillRect(0, 424, 512, 88)
    ctx.fillStyle = '#c9961a'
    for (let x = -88; x < 600; x += 76) {
      ctx.beginPath()
      ctx.moveTo(x, 512)
      ctx.lineTo(x + 50, 424)
      ctx.lineTo(x + 88, 424)
      ctx.lineTo(x + 38, 512)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    wear(ctx, SHEET, SHEET, 99, 520)
  })
  const marks = Object.fromEntries(
    (Object.entries(MARK_BOXES) as Array<[Marking, [number, number, number, number]]>).map(([mark, [x, y, w, h]]) => [mark, { u: x / SHEET, v: 1 - (y + h) / SHEET, w: w / SHEET, h: h / SHEET }])
  ) as MarkingSheet['marks']
  return { texture, marks }
}

/** Scritta a stencil verniciata: sigle sugli scafi, numeri sulle pareti. */
export function getStencilTexture(text: string, color: string = PAINT_WHITE): THREE.Texture {
  return makeStencil(`stencil-${text}-${color}`, 512, 128, (ctx) => {
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let size = 100
    ctx.font = `${size}px ${STENCIL_FONT}, sans-serif`
    const measured = ctx.measureText(text).width
    if (measured > 480) {
      size = Math.floor((size * 480) / measured)
      ctx.font = `${size}px ${STENCIL_FONT}, sans-serif`
    }
    ctx.fillText(text, 256, 68)
    wear(ctx, 512, 128, text.length * 31 + text.charCodeAt(0), 90)
  })
}

/**
 * Cemento industriale: lastre con giunti, chiazze e segni di gomma.
 * Ripetibile, una piastrella copre quattro lastre.
 */
export function getConcreteTexture(): THREE.Texture {
  if (concreteTexture) return concreteTexture
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const coarse = noiseGrid(size, 6, 11)
    const fine = noiseGrid(size, 48, 29)
    const image = ctx.createImageData(size, size)
    for (let i = 0; i < size * size; i += 1) {
      const value = 132 + (coarse[i] - 0.5) * 34 + (fine[i] - 0.5) * 22
      image.data[i * 4] = value
      image.data[i * 4 + 1] = value + 1
      image.data[i * 4 + 2] = value - 2
      image.data[i * 4 + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    // Giunti di dilatazione tra le lastre.
    ctx.fillStyle = 'rgba(40,40,38,0.75)'
    for (const line of [0, size / 2]) {
      ctx.fillRect(line, 0, 3, size)
      ctx.fillRect(0, line, size, 3)
    }
    const random = mulberry32(7)
    for (let i = 0; i < 26; i += 1) {
      ctx.strokeStyle = `rgba(30,30,30,${0.05 + random() * 0.08})`
      ctx.lineWidth = 3 + random() * 7
      ctx.beginPath()
      const x = random() * size
      const y = random() * size
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + (random() - 0.5) * 220, y + (random() - 0.5) * 60, x + (random() - 0.5) * 320, y + (random() - 0.5) * 120)
      ctx.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  concreteTexture = texture
  return texture
}

/* -------------------------------------------------------------------------- */
/* Segnale di arma mancante                                                   */
/* -------------------------------------------------------------------------- */

let prohibitedTexture: THREE.CanvasTexture | null = null

/**
 * Cerchio barrato del segnale di divieto, in bianco: il colore lo dà il
 * materiale. Le righe orizzontali vuote sono la trama di scansione
 * dell'ologramma; sotto, la scritta di servizio.
 */
export function getProhibitedTexture(): THREE.CanvasTexture {
  if (prohibitedTexture) return prohibitedTexture
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  const draw = () => {
    if (!ctx) return
    ctx.clearRect(0, 0, size, size)
    const cx = size / 2
    const cy = size * 0.42
    const r = size * 0.32
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = size * 0.055
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - r * Math.SQRT1_2, cy - r * Math.SQRT1_2)
    ctx.lineTo(cx + r * Math.SQRT1_2, cy + r * Math.SQRT1_2)
    ctx.stroke()
    // Sagoma di una canna dietro il divieto.
    ctx.globalAlpha = 0.55
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(cx - r * 0.55, cy - r * 0.12, r * 1.1, r * 0.24)
    ctx.fillRect(cx - r * 0.55, cy + r * 0.12, r * 0.3, r * 0.3)
    ctx.globalAlpha = 1
    ctx.font = `${Math.round(size * 0.075)}px ${STENCIL_FONT}, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('ARMAMENTO ASSENTE', cx, size * 0.88)
    // Trama di scansione: righe sottili tolte dall'immagine.
    ctx.globalCompositeOperation = 'destination-out'
    for (let y = 0; y < size; y += 6) ctx.fillRect(0, y, size, 2)
    ctx.globalCompositeOperation = 'source-over'
    texture.needsUpdate = true
  }
  draw()
  const fonts = typeof document === 'undefined' ? undefined : document.fonts
  if (fonts && !fonts.check(`64px ${STENCIL_FONT}`)) void fonts.load(`64px ${STENCIL_FONT}`).then(draw, () => undefined)
  texture.colorSpace = THREE.SRGBColorSpace
  prohibitedTexture = texture
  return texture
}
