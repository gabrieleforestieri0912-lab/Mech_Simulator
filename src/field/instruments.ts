import { formatClock } from '@/lib/format'
import { WORLD_SCALE, formatLength, worldKmh } from '@/lib/scale'
import { matePositions } from '@/net/mates'
import { playerIntegrity } from './damage'
import { destruction } from './destruction'
import { MAP_HALF } from './fieldMap'
import { DROP_SECONDS, ZONE_LABEL, detected, field, fieldLayout, type WeaponState, type Zone } from './fieldState'
import { fleet } from './fleet'
import { SMOKE_CHARGES } from './smoke'

/* ============================================================================
 * Strumenti di bordo
 * Le stesse letture servono due volte: sul vetro, nella vista esterna, e sugli
 * schermi della cabina. Qui ci sono i dati e il disegno su canvas.
 * ========================================================================== */

export const ZONES: Zone[] = ['structure', 'core', 'tank', 'legs', 'arms']

export type Level = 'ok' | 'warn' | 'crit'

export function weaponStatus(state: WeaponState): { text: string; level: Level } {
  if (state.ejected) return { text: 'sganciata', level: 'crit' }
  if (state.melted) return { text: 'fusa', level: 'crit' }
  if (state.health <= 0) return { text: 'distrutta', level: 'crit' }
  if (state.heat >= 1) return { text: 'surriscaldata', level: 'crit' }
  if (state.jammedUntil > field.time) return { text: 'inceppata', level: 'warn' }
  if (state.weapon.weaponClass === 'shield') return state.shield > 0 ? { text: `scudo ${Math.round((state.shield / Math.max(1, state.shieldMax)) * 100)}%`, level: state.shield < state.shieldMax * 0.3 ? 'warn' : 'ok' } : { text: 'scudo distrutto', level: 'crit' }
  if (state.ammo <= 0) return { text: 'scarica', level: 'warn' }
  if (state.reloadUntil > field.time) return { text: `ricarica ${Math.ceil(state.reloadUntil - field.time)} s`, level: 'warn' }
  if (state.heat >= 0.75) return { text: 'calda', level: 'warn' }
  return { text: state.health < 0.35 ? 'danneggiata' : 'pronta', level: state.health < 0.35 ? 'warn' : 'ok' }
}

/** Il mech visto da dietro, 136 × 150: ogni pezzo è un tracciato SVG. */
export const SCHEMATIC: Array<{ part: Zone | WeaponState['mount']; d: string }> = [
  { part: 'leftShoulder', d: 'M28 6h22v14H28z' },
  { part: 'rightShoulder', d: 'M86 6h22v14H86z' },
  { part: 'structure', d: 'M40 22H96L104 36V62L94 74H42L32 62V36Z' },
  { part: 'core', d: 'M59 46a9 9 0 1 0 18 0a9 9 0 1 0-18 0z' },
  { part: 'tank', d: 'M56 60h24v9H56z' },
  { part: 'arms', d: 'M30 34 18 40 14 70 22 72 28 46ZM106 34 118 40 122 70 114 72 108 46Z' },
  { part: 'leftHand', d: 'M8 72h16v20H8z' },
  { part: 'rightHand', d: 'M112 72h16v20h-16z' },
  { part: 'legs', d: 'M48 76 40 104 48 120 40 142H56L58 120 56 100 60 76ZM88 76 96 104 88 120 96 142H80L78 120 80 100 76 76Z' }
]

export type PartCondition = 'ok' | 'warn' | 'crit' | 'lost' | 'hit' | 'hot' | 'empty' | 'gone'

/** Condizione di un pezzo dello schema: integro, danneggiato, perso; `hit` appena colpito. */
export function partCondition(part: Zone | WeaponState['mount']): PartCondition {
  const { zones, hitAt, weapons } = field.player
  let health: number
  if (part in zones) health = zones[part as Zone]
  else {
    const state = weapons.find((entry) => entry.mount === part)
    if (!state) return 'empty'
    if (state.ejected) return 'gone'
    if (state.melted) return 'lost'
    if (state.heat >= 1) return 'hot'
    health = state.health
  }
  const hit = hitAt[part]
  if (hit !== undefined && field.time - hit < 0.6) return 'hit'
  return health <= 0 ? 'lost' : health < 0.3 ? 'crit' : health < 0.6 ? 'warn' : 'ok'
}

/* -------------------------------------------------------------------------- */
/* Disegno                                                                    */
/* -------------------------------------------------------------------------- */

const INK = { text: '#c9f3ff', soft: '#7cc4da', line: 'rgba(120,215,245,0.35)', fill: 'rgba(90,200,235,0.16)', warn: '#ffb45e', crit: '#ff7f82' }
const LEVEL_INK: Record<Level, string> = { ok: INK.soft, warn: INK.warn, crit: INK.crit }
const CONDITION_INK: Record<PartCondition, [fill: string, stroke: string]> = {
  ok: [INK.fill, INK.text],
  warn: ['rgba(255,180,94,0.35)', INK.warn],
  crit: ['rgba(255,110,114,0.45)', INK.crit],
  lost: ['rgba(255,110,114,0.12)', INK.crit],
  hit: ['#ffffff', '#ffffff'],
  hot: ['rgba(255,150,60,0.6)', INK.warn],
  empty: ['rgba(0,0,0,0)', 'rgba(120,215,245,0.25)'],
  gone: ['rgba(0,0,0,0)', 'rgba(255,127,130,0.35)']
}

/** Chi legge gli strumenti: il mech, oppure il pilota quando è fuori, a piedi o alla guida. */
export function bearer(): { x: number; z: number; heading: number } {
  const { foot, player } = field
  const { position, heading } = foot.active ? foot : player
  return { x: position.x, z: position.z, heading }
}

/** Minimappa quadrata di lato `size`: +Z in alto, quindi +X cade a sinistra. */
export function drawMap(ctx: CanvasRenderingContext2D, size: number): void {
  const scale = size / (MAP_HALF * 2)
  const toX = (x: number) => (MAP_HALF - (x - field.centre.x)) * scale
  const toY = (z: number) => (MAP_HALF - (z - field.centre.z)) * scale
  const unit = size / 216
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = 'rgba(12,22,28,0.9)'
  ctx.fillRect(0, 0, size, size)
  fieldLayout().footprints.forEach((print, index) => {
    if (destruction.structures[index]?.down) return
    ctx.fillStyle = field.objectives.includes(index) ? '#ff8a3d' : 'rgba(150,170,178,0.45)'
    ctx.fillRect(toX(field.centre.x + print.x + print.w / 2), toY(field.centre.z + print.z + print.d / 2), Math.max(1, print.w * scale), Math.max(1, print.d * scale))
  })
  fieldLayout().depots.forEach((depot, index) => {
    ctx.fillStyle = field.depotUses[index] > 0 ? '#e3a81c' : 'rgba(227,168,28,0.3)'
    ctx.fillRect(toX(field.centre.x + depot.x) - 4 * unit, toY(field.centre.z + depot.z) - 4 * unit, 8 * unit, 8 * unit)
  })
  ctx.fillStyle = '#ededed'
  for (const target of field.targets) if (target.alive) ctx.fillRect(toX(target.position.x) - 1.5 * unit, toY(target.position.z) - 1.5 * unit, 3 * unit, 3 * unit)
  ctx.fillStyle = '#ff5b60'
  for (const enemy of field.enemies) {
    if (!detected(enemy)) continue
    ctx.beginPath()
    ctx.arc(toX(enemy.position.x), toY(enemy.position.z), 3.5 * unit, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#7fc8ff'
  for (const mate of matePositions()) {
    ctx.beginPath()
    ctx.arc(toX(mate.x), toY(mate.z), 3.5 * unit, 0, Math.PI * 2)
    ctx.fill()
  }
  // La pista e i mezzi che si possono guidare.
  if (fleet.runway) {
    const { x, z, length, width } = fleet.runway
    ctx.strokeStyle = 'rgba(200,225,232,0.55)'
    ctx.lineWidth = unit
    ctx.strokeRect(toX(field.centre.x + x + length / 2), toY(field.centre.z + z + width / 2), length * scale, width * scale)
  }
  ctx.fillStyle = '#8fe3a0'
  for (const v of fleet.list) {
    if (!v.alive || v === fleet.ride) continue
    ctx.fillRect(toX(v.body.at.x / WORLD_SCALE) - 2 * unit, toY(v.body.at.z / WORLD_SCALE) - 3 * unit, 4 * unit, 6 * unit)
  }
  const me = bearer()
  // Il proprio mech, quando il pilota è fuori: un triangolo vuoto.
  if (field.foot.active) {
    ctx.save()
    ctx.translate(toX(field.player.position.x), toY(field.player.position.z))
    ctx.rotate(-field.player.heading)
    ctx.scale(unit, unit)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.2
    ctx.stroke(pathOf('M 0 -6 L 4.5 5 L -4.5 5 Z'))
    ctx.restore()
  }
  // Chi guarda, il raggio del radar e il cono dello sguardo.
  const px = toX(me.x)
  const py = toY(me.z)
  ctx.strokeStyle = 'rgba(227,168,28,0.4)'
  ctx.lineWidth = unit
  ctx.setLineDash([3 * unit, 4 * unit])
  ctx.beginPath()
  ctx.arc(px, py, field.player.sensors.range * scale, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  const look = me.heading + field.look.yaw
  // Lo sguardo (sin, cos) nel mondo diventa (−sin, −cos) sulla tela.
  const angle = Math.atan2(-Math.cos(look), -Math.sin(look))
  ctx.fillStyle = 'rgba(237,237,237,0.14)'
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.arc(px, py, 34 * unit, angle - 0.6, angle + 0.6)
  ctx.closePath()
  ctx.fill()
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(-(fleet.ride ? fleet.ride.body.heading : me.heading))
  ctx.scale(unit, unit)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(0, -6)
  ctx.lineTo(4.5, 5)
  ctx.lineTo(-4.5, 5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function screen(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#061016'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'alphabetic'
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', mono = false): void {
  ctx.font = `${mono ? 500 : 600} ${size}px ${mono ? '"IBM Plex Mono"' : '"IBM Plex Sans"'}, sans-serif`
  ctx.textAlign = align
  ctx.fillStyle = color
  ctx.fillText(value, x, y)
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, value: number, color: string): void {
  ctx.fillStyle = INK.fill
  ctx.fillRect(x, y, width, height)
  ctx.fillStyle = color
  ctx.fillRect(x, y, width * Math.max(0, Math.min(1, value)), height)
}

const paths = new Map<string, Path2D>()
function pathOf(d: string): Path2D {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  return path
}

/** Schermo di sinistra: integrità, schema dei danni, riserve. */
export function drawCondition(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  screen(ctx, width, height)
  const { player } = field
  const integrity = playerIntegrity()
  ctx.save()
  ctx.translate(18, 58)
  ctx.scale(1.62, 1.62)
  ctx.lineWidth = 1.4
  for (const { part, d } of SCHEMATIC) {
    const [fill, stroke] = CONDITION_INK[partCondition(part)]
    ctx.fillStyle = fill
    ctx.strokeStyle = stroke
    ctx.fill(pathOf(d))
    ctx.stroke(pathOf(d))
  }
  ctx.restore()
  const tone = integrity < 0.3 ? INK.crit : integrity < 0.55 ? INK.warn : INK.text
  text(ctx, 'Integrità', 18, 38, 22, INK.soft)
  text(ctx, `${Math.round(integrity * 100)}%`, width - 18, 48, 46, tone, 'right', true)
  ZONES.forEach((zone, index) => {
    const y = 92 + index * 34
    const health = player.zones[zone]
    const color = health < 0.3 ? INK.crit : health < 0.6 ? INK.warn : INK.text
    text(ctx, ZONE_LABEL[zone], 262, y, 19, INK.soft)
    bar(ctx, 364, y - 12, width - 382, 11, health, color)
  })
  const reserve = (label: string, value: number, y: number) => {
    const color = value < 0.15 ? INK.crit : value < 0.3 ? INK.warn : INK.text
    text(ctx, label, 262, y, 19, INK.soft)
    text(ctx, `${Math.round(value * 100)}%`, width - 18, y, 22, color, 'right', true)
  }
  reserve('Carburante', player.fuel, 276)
  reserve('Batteria', player.battery, 304)
  text(ctx, `Lamiere ${player.plates}   Bulloni ${player.bolts}`, 262, 336, 18, INK.soft)
}

/** Schermo centrale: la mappa con il radar e, sotto, rotta e velocità. */
export function drawNavigation(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const size = height
  drawMap(ctx, size)
  ctx.fillStyle = '#061016'
  ctx.fillRect(size, 0, width - size, height)
  const heading = (((-(field.player.heading + field.look.yaw) * 180) / Math.PI) % 360 + 360) % 360
  const row = (label: string, value: string, y: number, color = INK.text) => {
    text(ctx, label, size + 14, y, 18, INK.soft)
    text(ctx, value, size + 14, y + 32, 30, color, 'left', true)
  }
  row('Rotta', `${String(Math.round(heading) % 360).padStart(3, '0')}°`, 30)
  row('km/h', String(worldKmh(field.player.speed)), 106)
  row('Mira', field.player.rangeReading > 0 ? formatLength(field.player.rangeReading) : '—', 182)
  row('Vento', field.wind.speed.toLocaleString('it-IT', { maximumFractionDigits: 1 }), 258)
  // Freccia del vento rispetto allo sguardo: a destra spinge i colpi a destra (+X sta a sinistra).
  const look = field.player.heading + field.look.yaw
  ctx.save()
  ctx.translate(width - 34, 282)
  ctx.rotate(look - field.wind.direction)
  ctx.fillStyle = INK.warn
  ctx.fill(pathOf('M0-20 9-4H3V18H-3V-4H-9Z'))
  ctx.restore()
}

/** Schermo di destra: le armi, quella selezionata in evidenza. */
export function drawArmament(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  screen(ctx, width, height)
  const { weapons } = field.player
  text(ctx, 'Armi', 18, 38, 22, INK.soft)
  text(ctx, field.selection === 'all' ? 'tutte' : 'singola', width - 18, 38, 20, INK.soft, 'right')
  if (weapons.length === 0) text(ctx, 'Nessuna arma montata', 18, 100, 24, INK.crit)
  weapons.forEach((state, index) => {
    const y = 58 + index * 74
    const status = weaponStatus(state)
    const selected = field.selection === 'all' || field.selection === state.mount
    ctx.globalAlpha = selected ? 1 : 0.45
    if (selected) {
      ctx.fillStyle = INK.fill
      ctx.fillRect(10, y, width - 20, 66)
      ctx.fillStyle = INK.text
      ctx.fillRect(10, y, 4, 66)
    }
    const name = state.weapon.name.length > 20 ? `${state.weapon.name.slice(0, 19)}…` : state.weapon.name
    text(ctx, `${index + 1}  ${name}`, 26, y + 26, 21, INK.text)
    text(ctx, state.ejected ? '—' : state.weapon.weaponClass === 'shield' ? `${Math.round(state.shield)}` : Number.isFinite(state.capacity) ? `${state.clip}·${state.ammo - state.clip}` : 'lama', width - 22, y + 28, 26, INK.text, 'right', true)
    text(ctx, status.text, 26, y + 52, 18, LEVEL_INK[status.level])
    bar(ctx, 190, y + 42, width - 212, 10, state.heat, state.heat >= 1 ? INK.crit : state.heat >= 0.75 ? INK.warn : INK.soft)
    ctx.globalAlpha = 1
  })
}

/** Quadretto di destra: una spia per arma, con il numero del suo tasto, e le salve di fumogeni. */
export function drawStores(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  screen(ctx, width, height)
  text(ctx, 'Armi', 14, 32, 22, INK.soft)
  text(ctx, 'Fumo', 14, 106, 22, INK.soft)
  field.player.weapons.slice(0, 4).forEach((state, index) => {
    const status = weaponStatus(state)
    const gone = state.ejected || state.melted
    ctx.fillStyle = gone ? '#15262d' : LEVEL_INK[status.level]
    ctx.globalAlpha = gone ? 1 : 0.85
    ctx.fillRect(96 + index * 70, 10, 56, 40)
    ctx.globalAlpha = 1
    text(ctx, String(index + 1), 124 + index * 70, 40, 28, gone ? INK.soft : '#061016', 'center', true)
  })
  for (let k = 0; k < SMOKE_CHARGES; k += 1) {
    ctx.fillStyle = k < field.player.smokeCharges ? INK.text : '#15262d'
    ctx.fillRect(96 + k * 70, 84, 56, 34)
  }
}

/** Orologio di sinistra: tempo sul campo, e ricambi per le riparazioni. */
export function drawClock(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  screen(ctx, width, height)
  const seconds = Math.max(0, field.time - DROP_SECONDS)
  text(ctx, formatClock(seconds), width / 2, 74, 72, INK.text, 'center', true)
  text(ctx, `${field.player.plates} lamiere, ${field.player.bolts} bulloni`, width / 2, 124, 24, INK.soft, 'center')
}

/** Spie dei braccioli: etichetta e quando si accendono. Lampeggiano le critiche. */
export const CAUTIONS: Array<{ label: string; level: () => Level | null }> = [
  { label: 'NUCLEO', level: () => (field.player.zones.core < 0.3 ? 'crit' : field.player.zones.core < 0.6 ? 'warn' : null) },
  { label: 'SERBATOIO', level: () => (field.player.leak > 0 ? 'crit' : null) },
  { label: 'GAMBE', level: () => (field.player.stalled ? 'crit' : field.player.zones.legs < 0.5 ? 'warn' : null) },
  { label: 'CALORE', level: () => (field.player.weapons.some((state) => state.heat >= 1) ? 'crit' : field.player.weapons.some((state) => state.heat >= 0.75) ? 'warn' : null) },
  { label: 'BATTERIA', level: () => (field.player.battery < 0.1 ? 'crit' : field.player.battery < 0.3 ? 'warn' : null) },
  { label: 'CARBUR.', level: () => (field.player.fuel <= 0 ? 'crit' : field.player.fuel <= 0.15 ? 'warn' : null) }
]

/** Tre spie per bracciolo: `side` 0 le prime, 1 le altre. */
export function drawCautions(ctx: CanvasRenderingContext2D, width: number, height: number, side: 0 | 1): void {
  const row = CAUTIONS.slice(side * 3, side * 3 + 3)
  ctx.fillStyle = '#0b0d0f'
  ctx.fillRect(0, 0, width, height)
  const cell = width / row.length
  const blink = field.time % 0.8 < 0.45
  row.forEach(({ label, level }, index) => {
    const state = level()
    const lit = state === 'warn' || (state === 'crit' && blink)
    ctx.fillStyle = lit ? (state === 'crit' ? '#d8343a' : '#d98b1f') : '#1a1d20'
    ctx.fillRect(index * cell + 4, 5, cell - 8, height - 10)
    text(ctx, label, (index + 0.5) * cell, height / 2 + 7, 19, lit ? '#140606' : '#4a5055', 'center')
  })
}
