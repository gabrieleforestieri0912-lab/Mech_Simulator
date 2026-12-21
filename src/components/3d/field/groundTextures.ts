import * as THREE from 'three'
import { seeded } from '@/components/3d/city/cityGeometry'
import type { MapId } from '@/field/missions'
import { BLOCK_PITCH, STREET_WIDTH } from '@/field/fieldMap'

/* ============================================================================
 * Il suolo della mappa
 * Una piastrella da 2048 punti disegnata su canvas all'avvio, che si ripete ogni
 * isolato (60 unità, 198 m): il distretto ha viali d'asfalto, la zona industriale
 * di cemento a lastre con i giunti. Sopra, a ogni punto della piastrella, ci sono
 * crepe, rattoppi, buche, tombini, griglie, segnaletica consumata, frenate e
 * macchie d'olio. Una tinta a bassa frequenza nei vertici del piano, che cambia
 * ogni trenta o cento unità, toglie la ripetizione da lontano. Una sola texture
 * e un solo materiale per mappa. Una mappa di rilievo a grana fine sopra il
 * terreno costava 2,4 ms di scheda video (+14%) e non c'è.
 * ========================================================================== */

export type GroundStyle = 'asphalt' | 'concrete'

/** Che superficie ha ogni mappa. */
export const GROUND_STYLE: Record<MapId, GroundStyle> = { district: 'asphalt', industrial: 'concrete' }

/** Lato del terreno che una ripetizione copre: un isolato con mezza strada per parte. */
export const GROUND_TILE = BLOCK_PITCH
const TILE_PIXELS = 2048

type Context = CanvasRenderingContext2D

function canvasOf(size: number): { canvas: HTMLCanvasElement; ctx: Context } {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D non disponibile')
  return { canvas, ctx }
}

const cache: Partial<Record<GroundStyle, THREE.CanvasTexture>> = {}

/** Disegna una forma e la ripete sui bordi opposti: ciò che esce da un lato rientra dall'altro, la piastrella non ha giunte. */
function wrapped(size: number, ctx: Context, draw: () => void): void {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      ctx.setTransform(1, 0, 0, 1, dx, dy)
      draw()
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

/** Suolo a misura d'uomo, visto dall'alto. Vedi il commento d'apertura del file. */
export function getGroundTexture(style: GroundStyle): THREE.CanvasTexture {
  const known = cache[style]
  if (known) return known
  const size = TILE_PIXELS
  const { canvas, ctx } = canvasOf(size)
  const random = seeded(style === 'asphalt' ? 313 : 727)
  const concrete = style === 'concrete'
  const unit = size / GROUND_TILE
  const street = (STREET_WIDTH / 2) * unit
  const block = size - street * 2
  const sprinkle = (count: number, area: [number, number, number, number], tone: () => string, grain: [number, number]) => {
    for (let k = 0; k < count; k += 1) {
      ctx.fillStyle = tone()
      ctx.fillRect(area[0] + random() * area[2], area[1] + random() * area[3], grain[0] + random() * grain[1], grain[0] + random() * grain[1])
    }
  }

  /* ---- Fondo dei viali, con la grana ---- */
  ctx.fillStyle = concrete ? '#7b786f' : '#4c4a46'
  ctx.fillRect(0, 0, size, size)
  sprinkle(40000, [0, 0, size, size], () => (random() < 0.5 ? `rgba(20,19,18,${0.1 + random() * 0.2})` : `rgba(150,146,136,${0.06 + random() * 0.12})`), [1, 1.6])

  if (concrete) {
    // Lastre di sei metri: tono diverso per ognuna, giunto scuro con il bordo chiaro, qualche lastra incrinata ad angolo.
    const slabs = 34
    const slab = size / slabs
    for (let i = 0; i < slabs; i += 1) {
      for (let k = 0; k < slabs; k += 1) {
        const x = i * slab
        const y = k * slab
        ctx.fillStyle = random() < 0.5 ? `rgba(20,19,18,${random() * 0.1})` : `rgba(190,184,168,${random() * 0.09})`
        ctx.fillRect(x, y, slab, slab)
        if (random() < 0.12) {
          ctx.strokeStyle = `rgba(22,20,18,${0.35 + random() * 0.3})`
          ctx.lineWidth = 1.2
          const fromRight = random() < 0.5
          const startX = x + (fromRight ? slab : 0)
          const startY = y + (random() < 0.5 ? slab : 0)
          ctx.beginPath()
          ctx.moveTo(startX, startY)
          ctx.lineTo(startX + (fromRight ? -1 : 1) * slab * (0.2 + random() * 0.35), startY + (startY > y + 1 ? -1 : 1) * slab * (0.2 + random() * 0.35))
          ctx.stroke()
        }
      }
    }
    for (let t = 0; t < slabs; t += 1) {
      const at = t * slab
      ctx.fillStyle = 'rgba(24,22,20,0.55)'
      ctx.fillRect(at - 0.75, 0, 1.5, size)
      ctx.fillRect(0, at - 0.75, size, 1.5)
      ctx.fillStyle = 'rgba(205,200,186,0.18)'
      ctx.fillRect(at + 0.75, 0, 1, size)
      ctx.fillRect(0, at + 0.75, size, 1)
    }
  } else {
    // Le due tracce di ogni ruota, scurite dal passaggio, lungo le corsie a tratti lunghi e di intensità diversa.
    for (const vertical of [true, false]) {
      for (const side of [-1, 1]) {
        for (const lane of [1.2, 3.25, 5.4]) {
          for (const wheelTrack of [-0.3, 0.3]) {
            const across = side * unit * (lane + wheelTrack)
            for (let from = street; from < size - street; ) {
              const length = unit * (4 + random() * 9)
              ctx.fillStyle = `rgba(22,21,20,${0.03 + random() * 0.07})`
              for (const shift of [0, size]) {
                if (vertical) ctx.fillRect(across + shift - unit * 0.15, from, unit * 0.3, length)
                else ctx.fillRect(from, across + shift - unit * 0.15, length, unit * 0.3)
              }
              from += length
            }
          }
        }
      }
    }
  }

  /* ---- Rattoppi con il bordo sigillato, e rappezzi di crepe a ragnatela ---- */
  for (let k = 0; k < 60; k += 1) {
    const along = random() * size
    const across = (random() - 0.5) * street * 1.8
    const vertical = random() < 0.5
    const w = unit * (0.6 + random() * 2.4)
    const h = unit * (0.5 + random() * 1.2)
    const px = (shift: number) => (vertical ? across + shift - w / 2 : along)
    const py = (shift: number) => (vertical ? along : across + shift - h / 2)
    for (const shift of [0, size]) {
      const x = px(shift)
      const y = py(shift)
      ctx.fillStyle = concrete ? `rgba(${70 + random() * 20},${69 + random() * 18},${66 + random() * 16},0.45)` : `rgba(${38 + random() * 16},${37 + random() * 14},${35 + random() * 12},${0.3 + random() * 0.15})`
      ctx.fillRect(x, y, w, h)
      ctx.strokeStyle = 'rgba(18,17,16,0.55)'
      ctx.lineWidth = 1
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
      ctx.strokeStyle = 'rgba(160,156,146,0.16)'
      ctx.strokeRect(x + 2, y + 2, w - 4, h - 4)
    }
    if (k % 5 === 0) {
      // Tombino: disco scuro con il bordo chiaro e la croce dei ferri.
      const cx = vertical ? across : along
      const cy = vertical ? along : across
      for (const shift of [0, size]) {
        const x = vertical ? cx + shift : cx
        const y = vertical ? cy : cy + shift
        ctx.fillStyle = '#2b2a28'
        ctx.beginPath()
        ctx.arc(x, y, unit * 0.11, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(150,146,136,0.4)'
        ctx.lineWidth = 1.2
        ctx.stroke()
        ctx.strokeStyle = 'rgba(8,8,8,0.7)'
        ctx.beginPath()
        ctx.moveTo(x - unit * 0.09, y)
        ctx.lineTo(x + unit * 0.09, y)
        ctx.moveTo(x, y - unit * 0.09)
        ctx.lineTo(x, y + unit * 0.09)
        ctx.stroke()
      }
    }
    if (k % 7 === 3) {
      // Crepe a ragnatela attorno al rattoppo.
      ctx.strokeStyle = 'rgba(18,17,16,0.4)'
      ctx.lineWidth = 0.9
      const cx = vertical ? across : along
      const cy = vertical ? along : across
      ctx.beginPath()
      for (let n = 0; n < 22; n += 1) {
        const angle = random() * Math.PI * 2
        const from = unit * (0.15 + random() * 0.8)
        ctx.moveTo(cx + Math.cos(angle) * from, cy + Math.sin(angle) * from)
        ctx.lineTo(cx + Math.cos(angle + (random() - 0.5)) * (from + unit * 0.3), cy + Math.sin(angle + (random() - 0.5)) * (from + unit * 0.3))
      }
      ctx.stroke()
    }
  }

  /* ---- Buche: sagoma irregolare scura, bordo sbriciolato più chiaro ---- */
  for (let k = 0; k < 34; k += 1) {
    const cx = random() * size
    const cy = random() * size
    const radius = unit * (0.12 + random() * random() * 0.5)
    const points = 7 + Math.floor(random() * 3)
    const outline = Array.from({ length: points }, (_, i) => {
      const angle = (i / points) * Math.PI * 2
      const r = radius * (0.65 + random() * 0.55)
      return [Math.cos(angle) * r, Math.sin(angle) * r * 0.8] as const
    })
    wrapped(size, ctx, () => {
      ctx.beginPath()
      outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(cx + x, cy + y) : ctx.lineTo(cx + x, cy + y)))
      ctx.closePath()
      ctx.fillStyle = 'rgba(16,15,14,0.78)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(170,164,150,0.35)'
      ctx.lineWidth = 2
      ctx.stroke()
    })
    sprinkle(14, [cx - radius * 1.6, cy - radius * 1.6, radius * 3.2, radius * 3.2], () => `rgba(150,144,132,${0.25 + random() * 0.3})`, [1, 2])
  }

  /* ---- Segnaletica consumata: spartitraffico, corsie, bordi, strisce pedonali, linee d'arresto ---- */
  const paint = (alpha: number) => (concrete ? `rgba(214,176,52,${alpha})` : `rgba(206,200,182,${alpha})`)
  const white = (alpha: number) => `rgba(214,210,196,${alpha})`
  for (const vertical of [true, false]) {
    const line = (across: number, from: number, length: number, width: number, alpha: number, color = paint) => {
      ctx.fillStyle = color(alpha * (0.6 + random() * 0.4))
      for (const shift of [0, size]) {
        if (vertical) ctx.fillRect(across + shift - width / 2, from, width, length)
        else ctx.fillRect(from, across + shift - width / 2, length, width)
      }
    }
    for (const side of [-1, 1]) {
      // Doppia linea centrale gialla o crema; linea d'orlo; corsie a tratti.
      line(side * unit * 0.14, street, block, 2.5, 0.75)
      line(side * (street - unit * 0.5), street, block, 2, 0.55, white)
      for (const lane of [2.2, 4.3]) {
        for (let t = street + unit; t < size - street - unit; t += unit * 3) line(side * unit * lane, t, unit * 1.2, 2, 0.6, white)
      }
      // Strisce pedonali ai due capi, larghe quattro metri, e la linea d'arresto prima di entrare nell'incrocio.
      for (const at of [street + unit * 0.4, size - street - unit * 1.6]) {
        for (let across = unit * 0.5; across < street - unit * 0.3; across += unit * 0.34) line(side * across, at, unit * 1.2, unit * 0.16, 0.6, white)
      }
      for (const at of [street + unit * 1.75, size - street - unit * 1.95]) line(side * (street / 2 + unit * 0.2), at, unit * 0.2, street - unit * 1.3, 0.62, white)
    }
  }
  // Le frecce di svolta, mezze scancellate, a ogni lato dell'incrocio.
  ctx.fillStyle = white(0.38)
  for (const vertical of [true, false]) {
    for (const side of [-1, 1]) {
      for (const lane of [1.2, 3.25, 5.4]) {
        const along = street + unit * 3.6
        const across = side * unit * lane
        for (const shift of [0, size]) {
          const x = vertical ? across + shift : along
          const y = vertical ? along : across + shift
          ctx.beginPath()
          if (vertical) {
            ctx.rect(x - 1.5, y, 3, unit * 0.9)
            ctx.moveTo(x - unit * 0.22, y)
            ctx.lineTo(x + unit * 0.22, y)
            ctx.lineTo(x, y - unit * 0.42)
          } else {
            ctx.rect(x, y - 1.5, unit * 0.9, 3)
            ctx.moveTo(x, y - unit * 0.22)
            ctx.lineTo(x, y + unit * 0.22)
            ctx.lineTo(x - unit * 0.42, y)
          }
          ctx.closePath()
          ctx.fill()
        }
      }
    }
  }
  if (concrete) {
    // Piazzole di carico: rettangoli gialli a bordo, due metri per sei, lungo i cordoli.
    ctx.strokeStyle = 'rgba(214,176,52,0.6)'
    ctx.lineWidth = 3
    for (let k = 0; k < 16; k += 1) {
      const t = street + unit * 4 + random() * (block - unit * 10)
      const across = (random() < 0.5 ? -1 : 1) * unit * (5 + random() * 0.4)
      for (const shift of [0, size]) {
        if (k % 2 === 0) ctx.strokeRect(across + shift - unit * 0.3, t, unit * 0.6, unit * 1.8)
        else ctx.strokeRect(t, across + shift - unit * 0.3, unit * 1.8, unit * 0.6)
      }
    }
  }
  // Un velo d'asfalto sopra la vernice: la scancella a puntini, come il passaggio delle ruote.
  sprinkle(14000, [0, street, size, block], () => (concrete ? `rgba(123,120,111,${0.25 + random() * 0.35})` : `rgba(76,74,70,${0.25 + random() * 0.35})`), [1, 2.2])
  sprinkle(14000, [street, 0, block, size], () => (concrete ? `rgba(123,120,111,${0.25 + random() * 0.35})` : `rgba(76,74,70,${0.25 + random() * 0.35})`), [1, 2.2])

  /* ---- Isolato: marciapiede a lastre, cortile in terra battuta e ghiaia ---- */
  ctx.fillStyle = '#8b877d'
  ctx.fillRect(street, street, block, block)
  const yard = unit * 2.4
  ctx.fillStyle = concrete ? '#625e55' : '#6f6a5d'
  ctx.fillRect(street + yard, street + yard, block - yard * 2, block - yard * 2)
  sprinkle(40000, [street, street, block, block], () => (random() < 0.5 ? `rgba(40,37,32,${0.08 + random() * 0.16})` : `rgba(210,204,188,${0.06 + random() * 0.12})`), [1, 2])
  // Le lastre del marciapiede, due metri l'una: ognuna con la sua tinta, qualcuna sporca di terra.
  const slabSize = unit * 0.6
  for (let along = street; along < size - street; along += slabSize) {
    for (let band = 0; band < yard; band += slabSize) {
      for (const [x, y] of [
        [along, street + band],
        [along, size - street - yard + band],
        [street + band, along],
        [size - street - yard + band, along]
      ]) {
        ctx.fillStyle = random() < 0.5 ? `rgba(30,28,25,${random() * 0.1})` : `rgba(205,200,186,${random() * 0.1})`
        ctx.fillRect(x, y, slabSize, slabSize)
        if (random() < 0.035) {
          ctx.fillStyle = 'rgba(70,58,40,0.45)'
          ctx.fillRect(x, y, slabSize, slabSize)
        }
      }
    }
  }
  // Giunti delle lastre, e i ciuffi d'erba che ci spuntano.
  ctx.fillStyle = 'rgba(40,38,34,0.3)'
  for (let t = street; t <= size - street; t += slabSize) {
    for (const edge of [street, size - street - yard]) {
      ctx.fillRect(t, edge, 1, yard)
      ctx.fillRect(edge, t, yard, 1)
    }
  }
  for (const edge of [street + yard / 2, size - street - yard / 2]) {
    ctx.fillRect(street, edge, block, 1)
    ctx.fillRect(edge, street, 1, block)
  }
  for (let k = 0; k < 420; k += 1) {
    const along = street + random() * block
    const near = random() < 0.5 ? street + random() * yard : size - street - random() * yard
    const horizontal = random() < 0.5
    ctx.fillStyle = `rgba(${60 + random() * 30},${70 + random() * 30},${34 + random() * 20},${0.55 + random() * 0.3})`
    ctx.fillRect(horizontal ? along : near, horizontal ? near : along, 1.5 + random() * 2.5, 1.5 + random() * 2.5)
  }
  // Cordolo chiaro verso la strada, con l'ombra scura accanto.
  for (const edge of [street, size - street - 3]) {
    ctx.fillStyle = 'rgba(190,186,174,0.8)'
    ctx.fillRect(street, edge, block, 3)
    ctx.fillRect(edge, street, 3, block)
    ctx.fillStyle = 'rgba(16,15,14,0.35)'
    const outer = edge === street ? edge - 3 : edge + 3
    ctx.fillRect(street, outer, block, 3)
    ctx.fillRect(outer, street, 3, block)
  }
  // Vialetti e piazzali di cemento nel cortile.
  for (let k = 0; k < 14; k += 1) {
    const w = unit * (2 + random() * 7)
    const h = unit * (2 + random() * 7)
    const x = street + yard + random() * (block - yard * 2 - w)
    const y = street + yard + random() * (block - yard * 2 - h)
    ctx.fillStyle = `rgba(${132 + random() * 22},${128 + random() * 20},${118 + random() * 18},0.55)`
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(40,38,34,0.25)'
    ctx.strokeRect(x + 0.5, y + 0.5, w, h)
    // Giunti di dilatazione ogni cinque metri e mezzo.
    ctx.fillStyle = 'rgba(34,32,28,0.32)'
    for (let gx = x + unit * 1.6; gx < x + w; gx += unit * 1.6) ctx.fillRect(gx, y, 1, h)
    for (let gy = y + unit * 1.6; gy < y + h; gy += unit * 1.6) ctx.fillRect(x, gy, w, 1)
  }
  // Tracce di ruote nel cortile e polvere lungo i cordoli.
  ctx.lineCap = 'round'
  for (let k = 0; k < 6; k += 1) {
    const y0 = street + yard + random() * (block - yard * 2)
    const x0 = street + yard + random() * (block - yard * 2) * 0.4
    const reach = unit * (8 + random() * 14)
    const sway = (random() - 0.5) * unit * 3
    ctx.strokeStyle = 'rgba(30,26,20,0.13)'
    ctx.lineWidth = 3
    for (const off of [-unit * 0.24, unit * 0.24]) {
      ctx.beginPath()
      ctx.moveTo(x0, y0 + off)
      ctx.quadraticCurveTo(x0 + reach / 2, y0 + off + sway, x0 + reach, y0 + off + sway * 0.4)
      ctx.stroke()
    }
  }
  for (const edge of [street - unit * 1.2, size - street]) {
    const stripe = ctx.createLinearGradient(0, edge, 0, edge + unit * 1.2)
    const reverse = edge < size / 2
    stripe.addColorStop(reverse ? 1 : 0, 'rgba(176,164,142,0.2)')
    stripe.addColorStop(reverse ? 0 : 1, 'rgba(176,164,142,0)')
    ctx.fillStyle = stripe
    ctx.fillRect(street, edge, block, unit * 1.2)
    const stripeX = ctx.createLinearGradient(edge, 0, edge + unit * 1.2, 0)
    stripeX.addColorStop(reverse ? 1 : 0, 'rgba(176,164,142,0.2)')
    stripeX.addColorStop(reverse ? 0 : 1, 'rgba(176,164,142,0)')
    ctx.fillStyle = stripeX
    ctx.fillRect(edge, street, unit * 1.2, block)
  }

  /* ---- Griglie di scolo lungo i cordoli ---- */
  for (let k = 0; k < 18; k += 1) {
    const t = street + unit * 2 + random() * (block - unit * 4)
    const near = random() < 0.5
    const edge = near ? street - unit * 0.34 : size - street + unit * 0.06
    const vertical = random() < 0.5
    const w = unit * 0.5
    const h = unit * 0.28
    ctx.fillStyle = '#1f1e1c'
    if (vertical) ctx.fillRect(edge, t, h, w)
    else ctx.fillRect(t, edge, w, h)
    ctx.fillStyle = 'rgba(120,116,106,0.55)'
    for (let bar = 1; bar < 5; bar += 1) {
      if (vertical) ctx.fillRect(edge, t + (bar * w) / 5, h, 1)
      else ctx.fillRect(t + (bar * w) / 5, edge, 1, h)
    }
  }

  /* ---- Crepe: sottili, e di tanto in tanto sigillate con il catrame ---- */
  for (let k = 0; k < 150; k += 1) {
    let x = random() * size
    let y = random() * size
    let heading = random() * Math.PI * 2
    const sealed = k % 4 === 0
    const steps = 6 + Math.floor(random() * 10)
    const path: Array<[number, number]> = [[x, y]]
    for (let n = 0; n < steps; n += 1) {
      heading += (random() - 0.5) * 1.3
      x += Math.cos(heading) * unit * (0.2 + random() * 0.5)
      y += Math.sin(heading) * unit * (0.2 + random() * 0.5)
      path.push([x, y])
    }
    const trace = (offset: number) => {
      ctx.beginPath()
      path.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px + offset, py + offset) : ctx.lineTo(px + offset, py + offset)))
      ctx.stroke()
    }
    if (sealed) {
      ctx.lineWidth = 3.2
      ctx.strokeStyle = 'rgba(14,13,12,0.55)'
      trace(0)
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(150,146,134,0.16)'
      trace(1.6)
    } else {
      ctx.lineWidth = 1.2
      ctx.strokeStyle = `rgba(22,20,18,${0.3 + random() * 0.35})`
      trace(0)
      if (random() < 0.4) {
        // Una biforcazione.
        const at = path[Math.floor(path.length / 2)]
        ctx.lineWidth = 0.9
        ctx.beginPath()
        ctx.moveTo(at[0], at[1])
        ctx.lineTo(at[0] + Math.cos(heading + 1) * unit * 0.5, at[1] + Math.sin(heading + 1) * unit * 0.5)
        ctx.stroke()
      }
    }
  }

  /* ---- Frenate e gocce d'olio ---- */
  ctx.lineCap = 'round'
  for (let k = 0; k < 26; k += 1) {
    const x = random() * size
    const y = random() * size
    const heading = random() < 0.5 ? 0 : Math.PI / 2
    const length = unit * (3 + random() * 6)
    const bend = (random() - 0.5) * unit * 1.4
    ctx.lineWidth = 3
    ctx.strokeStyle = `rgba(14,13,12,${0.16 + random() * 0.14})`
    for (const off of [-unit * 0.25, unit * 0.25]) {
      wrapped(size, ctx, () => {
        ctx.beginPath()
        if (heading === 0) {
          ctx.moveTo(x, y + off)
          ctx.quadraticCurveTo(x + length / 2, y + off + bend, x + length, y + off + bend * 0.3)
        } else {
          ctx.moveTo(x + off, y)
          ctx.quadraticCurveTo(x + off + bend, y + length / 2, x + off + bend * 0.3, y + length)
        }
        ctx.stroke()
      })
    }
  }
  for (let k = 0; k < 260; k += 1) {
    const x = random() * size
    const y = random() * size
    ctx.fillStyle = `rgba(14,13,12,${0.15 + random() * 0.18})`
    ctx.beginPath()
    ctx.ellipse(x, y, 1.5 + random() * 3.2, 1.2 + random() * 2.4, random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  /* ---- Macchie larghe di cenere, olio e polvere ---- */
  for (let n = 0; n < 70; n += 1) {
    const x = random() * size
    const y = random() * size
    const r = 30 + random() * 170
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, random() < 0.55 ? `rgba(30,27,24,${0.2 + random() * 0.25})` : `rgba(176,166,146,${0.12 + random() * 0.16})`)
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    wrapped(size, ctx, () => ctx.fillRect(x - r, y - r, r * 2, r * 2))
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 16
  cache[style] = texture
  return texture
}

/* -------------------------------------------------------------------------- */
/* Tinta a grande scala                                                       */
/* -------------------------------------------------------------------------- */

const hash2 = (x: number, z: number, seed: number): number => {
  const value = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453
  return value - Math.floor(value)
}

/** Rumore a valori su un reticolo di passo `period`, liscio, in [0, 1]. */
function valueNoise(x: number, z: number, period: number, seed: number): number {
  const gx = x / period
  const gz = z / period
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const sx = fx * fx * (3 - 2 * fx)
  const sz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz
}

/**
 * Di quanto schiarire o scurire il terreno al punto (x, z) della mappa, e con che
 * velo di caldo o freddo: tre ottave, a 120, 55 e 28 unità. Moltiplica il colore
 * della piastrella e ne rompe la ripetizione, che a 198 m si vedrebbe da un tetto.
 */
export function groundTint(x: number, z: number): [number, number, number] {
  const broad = valueNoise(x, z, 120, 1)
  const middle = valueNoise(x, z, 55, 2)
  const fine = valueNoise(x, z, 28, 3)
  const light = 0.88 + 0.24 * (0.5 * broad + 0.3 * middle + 0.2 * fine)
  const warm = valueNoise(x, z, 90, 4) - 0.5
  return [light * (1 + 0.05 * warm), light, light * (1 - 0.05 * warm)]
}

/** Il piano del terreno: `span` unità di lato, a celle quadrate, con la tinta a grande scala nei vertici. */
export function buildGroundGeometry(span: number, cell = 10): THREE.BufferGeometry {
  const segments = Math.max(1, Math.round(span / cell))
  const geometry = new THREE.PlaneGeometry(span, span, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i += 1) {
    const [r, g, b] = groundTint(position.getX(i), position.getZ(i))
    colors[i * 3] = r
    colors[i * 3 + 1] = g
    colors[i * 3 + 2] = b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
