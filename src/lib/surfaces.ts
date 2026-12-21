import * as THREE from 'three'

/* ============================================================================
 * Superfici procedurali
 * Vernice consumata, lamiera grecata, cemento e sporco: tutto disegnato su
 * canvas al primo uso, ripetibile senza giunte e condiviso da tutti i
 * materiali che lo usano. Nessun file esterno.
 * ========================================================================== */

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

/** Value noise ripetibile: la griglia si richiude sui bordi, quindi la texture non ha giunte. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  const random = mulberry32(seed)
  const grid = new Float32Array(cells * cells)
  for (let i = 0; i < grid.length; i += 1) grid[i] = random()
  // Celle e pesi delle colonne sono gli stessi in ogni riga: calcolati una volta, l'avvio risparmia un secondo.
  const left = new Uint16Array(size)
  const right = new Uint16Array(size)
  const weight = new Float32Array(size)
  for (let x = 0; x < size; x += 1) {
    const gx = (x / size) * cells
    const x0 = Math.floor(gx)
    const fx = gx - x0
    left[x] = x0 % cells
    right[x] = (x0 + 1) % cells
    weight[x] = fx * fx * (3 - 2 * fx)
  }
  const row = new Float32Array(cells)
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    const gy = (y / size) * cells
    const y0 = Math.floor(gy)
    const fy = gy - y0
    const sy = fy * fy * (3 - 2 * fy)
    const r0 = (y0 % cells) * cells
    const r1 = ((y0 + 1) % cells) * cells
    for (let c = 0; c < cells; c += 1) row[c] = grid[r0 + c] * (1 - sy) + grid[r1 + c] * sy
    const at = y * size
    for (let x = 0; x < size; x += 1) {
      const from = row[left[x]]
      out[at + x] = from + (row[right[x]] - from) * weight[x]
    }
  }
  return out
}

/** Somma di ottave di rumore, normalizzata in 0-1. */
export function fbm(size: number, seed: number, octaves: Array<[cells: number, weight: number]>): Float32Array {
  const out = new Float32Array(size * size)
  let total = 0
  octaves.forEach(([cells, weight], index) => {
    const layer = tileNoise(size, cells, seed + index * 101)
    for (let i = 0; i < out.length; i += 1) out[i] += layer[i] * weight
    total += weight
  })
  for (let i = 0; i < out.length; i += 1) out[i] /= total
  return out
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function canvasOf(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D non disponibile')
  return [canvas, ctx]
}

function textureOf(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return texture
}

/** Scrive un campo scalare 0-1 in scala di grigi. */
function putGray(ctx: CanvasRenderingContext2D, size: number, field: Float32Array): void {
  const image = ctx.createImageData(size, size)
  for (let i = 0; i < field.length; i += 1) {
    const v = Math.round(Math.min(1, Math.max(0, field[i])) * 255)
    image.data[i * 4] = v
    image.data[i * 4 + 1] = v
    image.data[i * 4 + 2] = v
    image.data[i * 4 + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}

/** Due campi in una texture sola: verde la rugosità (dove la cerca three.js), blu la mappa delle scrostature. */
function putPacked(ctx: CanvasRenderingContext2D, size: number, green: Float32Array, blue: Float32Array): void {
  const image = ctx.createImageData(size, size)
  for (let i = 0; i < green.length; i += 1) {
    image.data[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, green[i])) * 255)
    image.data[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, blue[i])) * 255)
    image.data[i * 4 + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}

/** Normal map da una mappa di altezze, con le differenze centrali che si richiudono sui bordi. */
function normalCanvas(size: number, height: Float32Array, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(size)
  const image = ctx.createImageData(size, size)
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const length = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      image.data[i] = Math.round((-dx / length) * 127.5 + 127.5)
      image.data[i + 1] = Math.round((dy / length) * 127.5 + 127.5)
      image.data[i + 2] = Math.round((1 / length) * 127.5 + 127.5)
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

/* -------------------------------------------------------------------------- */
/* Vernice dei mecha                                                          */
/* -------------------------------------------------------------------------- */

export interface WornPaint {
  /** Moltiplica il colore della vernice: sporco, colature, graffi. */
  map: THREE.Texture
  /** Verde: moltiplica la rugosità. Blu: dove la vernice si scrosta prima (lo legge `materials.ts`). */
  roughnessMap: THREE.Texture
  /** Ammaccature, giunti fra le lamiere e teste dei rivetti. */
  normalMap: THREE.Texture
}

const PAINT_SIZE = 1024
/**
 * File di lamiere: da riga, a riga, e dove cadono i giunti verticali. Misure tutte
 * diverse, come su una macchina vera: un passo regolare si legge come un muro di mattoni.
 */
const PLATE_ROWS: Array<[from: number, to: number, joints: number[]]> = [
  [0, 214, [90, 402, 760]],
  [214, 330, [236, 640]],
  [330, 604, [48, 330, 512, 880]],
  [604, 696, [420, 930]],
  [696, 1024, [180, 566, 804]]
]
/** Portelli imbullonati: x, y, larghezza, altezza. Uno per lamiera, mai sui giunti. */
const HATCHES: Array<[number, number, number, number]> = [
  [148, 42, 190, 124],
  [470, 60, 110, 96],
  [574, 384, 246, 158],
  [96, 392, 168, 120],
  [240, 762, 250, 176],
  [858, 748, 108, 200]
]
/** Prese d'aria a lamelle: x, y, larghezza, altezza. */
const LOUVRES: Array<[number, number, number, number]> = [
  [820, 58, 132, 104],
  [366, 380, 104, 168],
  [612, 760, 150, 96]
]
/** Righe di scritte di servizio, troppo piccole per leggerle: x, y, larghezza. */
const LEGENDS: Array<[number, number, number]> = [[596, 168, 96], [150, 530, 70], [838, 556, 38], [616, 890, 128], [36, 740, 90]]

let wornPaint: WornPaint | null = null

/**
 * Vernice militare consumata. Una piastrella copre 1,33 m di corazza
 * (le UV sono in metri): lamiere di tono appena diverso, giunti, portelli, prese
 * d'aria, bulloni, ammaccature, sporco che cola verso il basso, graffi.
 */
export function getWornPaint(): WornPaint {
  if (wornPaint) return wornPaint
  const size = PAINT_SIZE
  const random = mulberry32(4242)
  const dents = fbm(size, 17, [[16, 0.5], [48, 0.35], [128, 0.15]])
  const grime = fbm(size, 63, [[5, 0.45], [13, 0.35], [37, 0.2]])
  const speckle = tileNoise(size, 320, 91)
  // Scrostature: macchie a tutte le scale, stirate fino a usare l'intervallo intero.
  const chips = fbm(size, 207, [[46, 0.32], [108, 0.38], [236, 0.3]]).map((value) => smoothstep(0.3, 0.72, value) * 0.8)

  const height = new Float32Array(size * size)
  const albedo = new Float32Array(size * size)
  const rough = new Float32Array(size * size)

  // Distanza dal giunto più vicino e lamiera di ogni colonna, una volta per fila: sul milione di punti si sente.
  const columns = PLATE_ROWS.map(([, , joints]) =>
    Array.from({ length: size }, (_, x) => ({
      across: Math.min(...joints.map((joint) => Math.min(Math.abs(x - joint), size - Math.abs(x - joint)))),
      plate: joints.filter((joint) => joint <= x).length % joints.length
    }))
  )
  for (let y = 0; y < size; y += 1) {
    const row = PLATE_ROWS.findIndex(([from, to]) => y >= from && y < to)
    const [from, to] = PLATE_ROWS[row]
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x
      const { across, plate } = columns[row][x]
      const seamDistance = Math.min(across, y - from, to - 1 - y)
      const seam = seamDistance < 1.8 ? 1 : 0
      // Ogni lamiera ha preso sole e vernice a modo suo; accanto al giunto si ferma lo sporco.
      const tone = (((row * 7 + plate * 5) % 9) / 9 - 0.5) * 0.13
      const grimeLine = smoothstep(9, 0, seamDistance) * 0.13
      height[i] = (dents[i] - 0.5) * 0.35 - seam * 0.55
      const dirt = smoothstep(0.42, 0.78, grime[i])
      albedo[i] = 0.95 + tone - dirt * 0.3 - seam * 0.3 - grimeLine - (speckle[i] > 0.8 ? 0.05 : 0)
      rough[i] = 0.92 + dirt * 0.08 - smoothstep(0.55, 0.2, grime[i]) * 0.18
    }
  }

  const at = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size)
  const bolt = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const d = Math.hypot(dx, dy)
        if (d > 4) continue
        height[at(cx + dx, cy + dy)] += d < 3 ? (1 - d / 3) * 0.8 : -0.12
        if (d >= 3) albedo[at(cx + dx, cy + dy)] -= 0.14
      }
    }
  }
  // Portelli: un gradino in rilievo, la fuga scura attorno, i bulloni negli angoli e la maniglia incassata.
  for (const [hx, hy, w, h] of HATCHES) {
    for (let y = -3; y < h + 3; y += 1) {
      for (let x = -3; x < w + 3; x += 1) {
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y)
        const i = at(hx + x, hy + y)
        if (edge < 0) {
          height[i] -= 0.5
          albedo[i] -= 0.3
        } else {
          height[i] += Math.min(1, edge / 4) * 0.5
          albedo[i] += edge < 2 ? 0.05 : 0.02
        }
      }
    }
    for (const x of [13, w - 14]) for (const y of [13, h - 14]) bolt(hx + x, hy + y)
    const grip = Math.round(w * 0.24)
    for (let y = 0; y < 12; y += 1) {
      for (let x = 0; x < grip; x += 1) {
        const i = at(hx + Math.round((w - grip) / 2) + x, hy + Math.round(h * 0.7) + y)
        const lip = y < 2 || x < 2 || x > grip - 3
        height[i] -= lip ? 0.3 : 0.55
        albedo[i] -= lip ? 0.15 : 0.34
      }
    }
  }
  // Prese d'aria: lamelle inclinate, ognuna in ombra sotto la precedente.
  for (const [lx, ly, w, h] of LOUVRES) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = at(lx + x, ly + y)
        const rim = Math.min(x, y, w - 1 - x, h - 1 - y) < 5
        const slat = (y % 17) / 17
        height[i] += rim ? 0.35 : slat * 0.9 - 0.7
        albedo[i] -= rim ? 0.02 : 0.52 * (1 - slat)
      }
    }
  }
  // Scritte di servizio: righe spezzate, scure sulla vernice.
  for (const [tx, ty, w] of LEGENDS) {
    for (let line = 0; line < 3; line += 1) {
      for (let x = 0; x < w * (1 - line * 0.18); x += 1) {
        if (Math.floor(x / 3) % 2 === 1 || (x + line * 23) % 29 < 6) continue
        for (let y = 0; y < 5; y += 1) albedo[at(tx + x, ty + line * 10 + y)] -= 0.4
      }
    }
  }

  // Rivetti lungo i giunti orizzontali.
  for (const [from, to, joints] of PLATE_ROWS) {
    // Quattro bulloni agli angoli di ogni lamiera: il resto è saldato.
    for (const joint of joints) {
      for (const [cx, cy] of [
        [joint + 11, from + 11],
        [joint - 11, from + 11],
        [joint + 11, to - 12],
        [joint - 11, to - 12]
      ]) {
        bolt(cx, cy)
      }
    }
  }

  // Colature di sporco: partono dai giunti e scendono, schiarendosi.
  for (let n = 0; n < 240; n += 1) {
    const x0 = Math.floor(random() * size)
    const y0 = Math.floor(random() * size)
    const length = 30 + random() * 160
    const strength = 0.08 + random() * 0.14
    const width = 1 + Math.floor(random() * 3)
    for (let t = 0; t < length; t += 1) {
      const fade = 1 - t / length
      for (let w = 0; w < width; w += 1) {
        const i = ((y0 + t) % size) * size + ((x0 + w) % size)
        albedo[i] -= strength * fade
        rough[i] = Math.min(1, rough[i] + 0.04 * fade)
      }
    }
  }

  // Graffi: segmenti sottili dove la vernice è andata via e il metallo luccica.
  for (let n = 0; n < 560; n += 1) {
    let x = random() * size
    let y = random() * size
    const angle = random() * Math.PI
    const length = 6 + random() * 40
    const deep = random() < 0.25
    for (let t = 0; t < length; t += 1) {
      x += Math.cos(angle)
      y += Math.sin(angle)
      const i = ((Math.floor(y) + size) % size) * size + ((Math.floor(x) + size) % size)
      albedo[i] -= deep ? 0.34 : 0.14
      rough[i] = deep ? 0.45 : 0.68
      height[i] -= 0.25
      if (deep) chips[i] = 1
    }
  }

  const [mapCanvas, mapCtx] = canvasOf(size)
  putGray(mapCtx, size, albedo)
  const [roughCanvas, roughCtx] = canvasOf(size)
  putPacked(roughCtx, size, rough, chips)

  wornPaint = {
    map: textureOf(mapCanvas, true),
    roughnessMap: textureOf(roughCanvas, false),
    normalMap: textureOf(normalCanvas(size, height, 2.2), false)
  }
  return wornPaint
}

/* -------------------------------------------------------------------------- */
/* Oggetti dell'officina                                                      */
/* -------------------------------------------------------------------------- */

let weathering: THREE.Texture | null = null

/**
 * Sporco per faccia. Le scatole e i cilindri dell'hangar hanno UV 0-1 su ogni
 * faccia: questa texture scurisce i bordi e la parte bassa di ciascuna, come
 * succede a un armadio o a una cassa che sta da anni in officina.
 */
export function getWeatheringTexture(): THREE.Texture {
  if (weathering) return weathering
  const size = 256
  const noise = fbm(size, 5, [[4, 0.5], [12, 0.3], [40, 0.2]])
  const field = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    // Con flipY la riga 0 del canvas è la parte alta della faccia.
    const v = 1 - y / (size - 1)
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1)
      const edge = Math.min(u, 1 - u, v, 1 - v)
      const rim = 1 - smoothstep(0, 0.12, edge)
      const bottom = 1 - smoothstep(0, 0.35, v)
      const i = y * size + x
      field[i] = 1 - rim * 0.28 - bottom * 0.22 - smoothstep(0.5, 0.85, noise[i]) * 0.2
    }
  }
  const [canvas, ctx] = canvasOf(size)
  putGray(ctx, size, field)
  const texture = textureOf(canvas, true)
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  weathering = texture
  return texture
}

/* -------------------------------------------------------------------------- */
/* Pareti e pavimento                                                         */
/* -------------------------------------------------------------------------- */

let cladding: THREE.Texture | null = null

/**
 * Lamiera grecata delle pareti: nervature verticali ogni 25 cm su un modulo
 * di 4 m, con le colature di ruggine e polvere che scendono dai sormonti.
 * La texture è in scala di grigi e prende il colore dal materiale.
 */
export function getCladdingTexture(): THREE.Texture {
  if (cladding) return cladding
  const size = 512
  const random = mulberry32(77)
  const grime = fbm(size, 31, [[4, 0.5], [9, 0.3], [27, 0.2]])
  const field = new Float32Array(size * size)
  const ribs = 16
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const phase = ((x / size) * ribs) % 1
      // Profilo trapezoidale: cresta in luce, fianchi in ombra, fondo in mezza luce.
      const shade = phase < 0.18 ? 1.05 : phase < 0.3 ? 0.72 : phase < 0.82 ? 0.9 : phase < 0.94 ? 0.8 : 1.05
      const i = y * size + x
      field[i] = shade * (0.94 - smoothstep(0.45, 0.85, grime[i]) * 0.22)
    }
  }
  // Sormonto orizzontale fra due lastre a metà altezza.
  for (let y = 254; y < 258; y += 1) for (let x = 0; x < size; x += 1) field[y * size + x] *= 0.6
  // Colature dalle viti del sormonto e dall'alto.
  for (let n = 0; n < 90; n += 1) {
    const x0 = Math.floor(random() * size)
    const y0 = random() < 0.5 ? 258 : 0
    const length = 40 + random() * 200
    const strength = 0.05 + random() * 0.12
    for (let t = 0; t < length; t += 1) {
      const i = ((y0 + t) % size) * size + x0
      field[i] -= strength * (1 - t / length)
    }
  }
  const [canvas, ctx] = canvasOf(size)
  putGray(ctx, size, field)
  cladding = textureOf(canvas, true)
  return cladding
}

export interface FloorSurface {
  map: THREE.Texture
}

let floor: FloorSurface | null = null

/**
 * Cemento industriale lisciato: lastre da 6 m con giunti segati, macchie
 * d'olio, segni di pneumatici e crepe.
 */
export function getFloorSurface(): FloorSurface {
  if (floor) return floor
  const size = 1024
  const random = mulberry32(2024)
  const coarse = fbm(size, 11, [[3, 0.4], [8, 0.35], [21, 0.25]])
  const fine = tileNoise(size, 220, 29)
  const albedo = new Float32Array(size * size)
  for (let i = 0; i < albedo.length; i += 1) {
    albedo[i] = 0.5 + (coarse[i] - 0.5) * 0.18 + (fine[i] - 0.5) * 0.07
  }

  const stain = (cx: number, cy: number, radius: number, depth: number): void => {
    const r2 = radius * radius
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const d2 = dx * dx + dy * dy
        if (d2 > r2) continue
        const falloff = 1 - Math.sqrt(d2) / radius
        const k = falloff * falloff * (0.6 + fine[((cy + dy + size) % size) * size + ((cx + dx + size) % size)] * 0.8)
        const i = ((cy + dy + size) % size) * size + ((cx + dx + size) % size)
        albedo[i] -= depth * k
      }
    }
  }
  // Macchie d'olio: poche grandi e molte piccole, raccolte a gruppi.
  for (let n = 0; n < 9; n += 1) {
    const cx = Math.floor(random() * size)
    const cy = Math.floor(random() * size)
    stain(cx, cy, 30 + Math.floor(random() * 50), 0.16)
    for (let k = 0; k < 6; k += 1) {
      stain(cx + Math.floor((random() - 0.5) * 140), cy + Math.floor((random() - 0.5) * 140), 4 + Math.floor(random() * 12), 0.12)
    }
  }

  // Segni di pneumatici e di trascinamento.
  for (let n = 0; n < 14; n += 1) {
    let x = random() * size
    let y = random() * size
    let angle = random() * Math.PI * 2
    const length = 200 + random() * 500
    const width = 5 + random() * 7
    for (let t = 0; t < length; t += 1) {
      angle += (random() - 0.5) * 0.02
      x += Math.cos(angle)
      y += Math.sin(angle)
      for (let w = -width / 2; w < width / 2; w += 1) {
        const px = Math.floor(x - Math.sin(angle) * w)
        const py = Math.floor(y + Math.cos(angle) * w)
        const i = ((py % size) + size) % size * size + (((px % size) + size) % size)
        albedo[i] -= 0.035
      }
    }
  }

  // Crepe sottili che partono dai giunti.
  for (let n = 0; n < 22; n += 1) {
    let x = random() < 0.5 ? Math.floor(random() * 2) * (size / 2) : random() * size
    let y = random() * size
    let angle = random() * Math.PI * 2
    for (let t = 0; t < 60 + random() * 160; t += 1) {
      angle += (random() - 0.5) * 0.5
      x += Math.cos(angle)
      y += Math.sin(angle)
      const i = (((Math.floor(y) % size) + size) % size) * size + (((Math.floor(x) % size) + size) % size)
      albedo[i] -= 0.14
    }
  }

  // Giunti segati fra le lastre: la piastrella copre quattro lastre.
  for (const line of [0, size / 2]) {
    for (let k = 0; k < size; k += 1) {
      for (let w = 0; w < 3; w += 1) {
        albedo[(line + w) * size + k] *= 0.55
        albedo[k * size + line + w] *= 0.55
      }
    }
  }

  const [mapCanvas, mapCtx] = canvasOf(size)
  putGray(mapCtx, size, albedo)
  floor = { map: textureOf(mapCanvas, true) }
  return floor
}

let hazard: THREE.Texture | null = null

/** Strisce di pericolo gialle e nere, calpestate: per i bordi delle piattaforme. */
export function getWornHazardTexture(): THREE.Texture {
  if (hazard) return hazard
  const width = 512
  const height = 64
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D non disponibile')
  ctx.fillStyle = '#1a1a19'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#b08a22'
  for (let x = -64; x < width + 64; x += 64) {
    ctx.beginPath()
    ctx.moveTo(x, height)
    ctx.lineTo(x + 32, 0)
    ctx.lineTo(x + 64, 0)
    ctx.lineTo(x + 32, height)
    ctx.closePath()
    ctx.fill()
  }
  // Vernice consumata dal passaggio: chiazze di cemento sotto.
  const random = mulberry32(13)
  for (let n = 0; n < 380; n += 1) {
    ctx.fillStyle = `rgba(${70 + random() * 30},${70 + random() * 30},${66 + random() * 30},${0.25 + random() * 0.6})`
    const w = 2 + random() * 14
    ctx.fillRect(random() * width, random() * height, w, w * (0.3 + random()))
  }
  ctx.fillStyle = 'rgba(20,18,16,0.25)'
  for (let n = 0; n < 40; n += 1) ctx.fillRect(random() * width, 0, 1 + random() * 3, height)
  hazard = textureOf(canvas, true)
  return hazard
}
