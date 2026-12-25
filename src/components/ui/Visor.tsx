import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { magazineOf, field, reloadOf, useFieldStore, type WeaponState } from '@/field/fieldState'
import { fleet, muzzleOf } from '@/field/fleet'
import { weaponStatus } from '@/field/instruments'
import { chosenWeapons, foes, heldLock, leadPoint, mechLead, shotSpeed, visor, wearer, type Foe } from '@/field/visor'
import { formatLength } from '@/lib/scale'
import type { MountId } from '@/types/mecha'
import { FIRE_CONTROL_CONE } from '../3d/mecha/useFireControl'

/* ============================================================================
 * Visiera di puntamento, da vedere
 * Un riquadro su ogni ostile riconosciuto, il rombo su quello agganciato, le
 * frecce sul bordo per i mech fuori campo e il cerchietto dove mirare perché il
 * colpo arrivi. Nel mech anche il mirino delle armi. Un solo foglio trasparente, ridisegnato a ogni
 * fotogramma: le regole stanno in `field/visor.ts`.
 * ========================================================================== */

const INK = { foe: '#ff6a6e', lock: '#ffffff', target: '#ffc04d', lead: '#7fe0ff', warn: '#ffb45e' }
/** Mezzo lato minimo del riquadro, pixel. */
const LEAST = { mech: 13, tank: 11, soldier: 6, gun: 8, target: 8 }
const FONT = "500 11px 'IBM Plex Mono', monospace"

const seen = new THREE.Vector3()
const lead = new THREE.Vector3()
const muzzle = new THREE.Vector3()

function corners(ctx: CanvasRenderingContext2D, x: number, y: number, half: number): void {
  const arm = Math.max(4, half * 0.36)
  ctx.beginPath()
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(x + sx * half, y + sy * (half - arm))
      ctx.lineTo(x + sx * half, y + sy * half)
      ctx.lineTo(x + sx * (half - arm), y + sy * half)
    }
  }
  ctx.stroke()
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,0.65)'
  ctx.strokeText(text, x, y)
  ctx.fillText(text, x, y)
}

/** Il quarto di ghiera di ogni arma, disposto come le armi sul mech: centro dell'arco, radianti. */
const QUARTER: Record<MountId, number> = { leftShoulder: -Math.PI * 0.75, rightShoulder: -Math.PI * 0.25, rightHand: Math.PI * 0.25, leftHand: Math.PI * 0.75 }
/** Colpi pronti nel caricatore, o quanto manca alla fine della ricarica, 0-1. */
function charge(state: WeaponState): number {
  if (state.weapon.weaponClass === 'melee') return 1
  if (state.reloadUntil > field.time) return 1 - (state.reloadUntil - field.time) / reloadOf(state.weapon)
  return Math.min(1, state.clip / magazineOf(state.weapon))
}

/**
 * Mirino del mech. Attorno al centro una ghiera in quattro quarti, uno per arma: pieno quanto il caricatore,
 * spento se quell'arma non è scelta, rosso se è perduta. Una croce per ogni canna che non è ancora in linea,
 * e il cerchio sul punto dove cadranno i colpi quando lo sono tutte.
 */
function mechSight(ctx: CanvasRenderingContext2D, width: number, height: number, camera: THREE.PerspectiveCamera): void {
  const { weapons, barrels, aimPoint, aiming } = field.player
  const cx = width / 2
  const cy = height / 2
  const radius = aiming ? 74 : 46
  const chosen = chosenWeapons()
  ctx.lineCap = 'round'
  for (const state of weapons) {
    const middle = QUARTER[state.mount]
    const status = weaponStatus(state)
    const lost = state.health <= 0 || state.ejected || state.melted
    const on = chosen.includes(state)
    const from = middle - 0.62
    ctx.strokeStyle = lost ? INK.foe : status.level === 'ok' ? INK.lead : INK.warn
    ctx.lineWidth = on ? 4 : 2
    ctx.globalAlpha = lost ? 0.5 : on ? 0.28 : 0.16
    ctx.setLineDash(lost ? [2, 7] : [])
    ctx.beginPath()
    ctx.arc(cx, cy, radius, from, from + 1.24)
    ctx.stroke()
    if (lost) continue
    ctx.globalAlpha = on ? 1 : 0.35
    ctx.beginPath()
    ctx.arc(cx, cy, radius, from, from + 1.24 * charge(state))
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.lineCap = 'butt'
  ctx.globalAlpha = 1
  let inLine = 0
  for (const state of chosen) {
    const barrel = barrels[state.mount]
    if (!barrel || state.weapon.weaponClass === 'melee') continue
    seen.copy(aimPoint).sub(barrel.from)
    const reach = Math.max(6, seen.length())
    // Un lanciatore a parabola guarda il cielo: per lui conta solo la direzione in pianta.
    const off = state.weapon.arc ? Math.abs(Math.atan2(Math.sin(Math.atan2(seen.x, seen.z) - Math.atan2(barrel.dir.x, barrel.dir.z)), Math.cos(Math.atan2(seen.x, seen.z) - Math.atan2(barrel.dir.x, barrel.dir.z)))) : seen.angleTo(barrel.dir)
    if (off < FIRE_CONTROL_CONE) {
      inLine += 1
      continue
    }
    seen.copy(barrel.from).addScaledVector(barrel.dir, reach).project(camera)
    if (seen.z >= 1) continue
    const x = ((seen.x + 1) / 2) * width
    const y = ((1 - seen.y) / 2) * height
    ctx.strokeStyle = INK.warn
    ctx.fillStyle = INK.warn
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x - 6, y - 6)
    ctx.lineTo(x + 6, y + 6)
    ctx.moveTo(x + 6, y - 6)
    ctx.lineTo(x - 6, y + 6)
    ctx.stroke()
    label(ctx, String(weapons.indexOf(state) + 1), x + 14, y + 4)
  }
  if (inLine > 0) {
    seen.copy(aimPoint).project(camera)
    if (seen.z < 1) {
      ctx.strokeStyle = INK.lock
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.arc(((seen.x + 1) / 2) * width, ((1 - seen.y) / 2) * height, 13, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  if (!aiming) return
  // Ottica aperta: quattro squadre attorno alla ghiera.
  ctx.strokeStyle = INK.lead
  ctx.lineWidth = 1.5
  ctx.globalAlpha = 0.8
  corners(ctx, cx, cy, Math.min(width, height) * 0.3)
  ctx.globalAlpha = 1
}

function draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const { camera } = visor
  const { phase } = useFieldStore.getState()
  if (!camera || phase !== 'combat' || field.eject.active || field.foot.bagOpen || field.foot.hp <= 0) return
  const eye = wearer()
  const ride = field.foot.active ? fleet.ride : null
  const lock = heldLock()
  const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360)
  ctx.font = FONT
  ctx.textAlign = 'center'
  /** L'ostile per cui calcolare l'anticipo: quello agganciato, o il più vicino al mirino. */
  let marked: { foe: Foe; x: number; y: number } | null = null
  let nearest = height * 0.22
  /** Dove sono già scritti i nomi: due che si coprirebbero ne lasciano uno. */
  const written: Array<[number, number]> = []
  for (const foe of foes()) {
    const locked = lock?.id === foe.id
    const depth = -seen.copy(foe.at).applyMatrix4(camera.matrixWorldInverse).z
    const distance = foe.at.distanceTo(eye)
    seen.applyMatrix4(camera.projectionMatrix)
    const x = ((seen.x + 1) / 2) * width
    const y = ((1 - seen.y) / 2) * height
    const inside = depth > 0.5 && x > 0 && x < width && y > 0 && y < height
    ctx.globalAlpha = foe.hidden && !locked ? 0.42 : 1
    const ink = foe.kind === 'target' ? INK.target : INK.foe
    if (!inside) {
      if (foe.kind !== 'mech' && !locked) continue
      // Fuori campo: una freccia sul bordo, dalla parte da cui girarsi.
      const angle = Math.atan2(depth > 0 ? -seen.y : Math.abs(seen.y), depth > 0 ? seen.x : -seen.x)
      const ex = width / 2 + Math.cos(angle) * width * 0.36
      const ey = height / 2 + Math.sin(angle) * height * 0.3
      ctx.fillStyle = locked ? INK.lock : ink
      ctx.save()
      ctx.translate(ex, ey)
      ctx.rotate(angle)
      ctx.beginPath()
      ctx.moveTo(11, 0)
      ctx.lineTo(-5, -8)
      ctx.lineTo(-1, 0)
      ctx.lineTo(-5, 8)
      ctx.fill()
      ctx.restore()
      label(ctx, formatLength(distance), ex, ey + 22)
      continue
    }
    const half = Math.min(height * 0.3, Math.max(LEAST[foe.kind], (foe.half * 1.12 * focal) / depth))
    const off = Math.hypot(x - width / 2, y - height / 2)
    ctx.strokeStyle = locked ? INK.lock : ink
    ctx.fillStyle = locked ? INK.lock : ink
    ctx.lineWidth = locked ? 2.4 : 1.5
    ctx.setLineDash(foe.hidden ? [3, 3] : [])
    // Appena agganciato il riquadro si stringe sul bersaglio.
    const closing = locked ? Math.max(0, 1 - (field.time - lock.since) / 0.35) : 0
    corners(ctx, x, y, (half + (locked ? 5 : 0)) * (1 + closing * 1.4))
    ctx.setLineDash([])
    if (locked) {
      ctx.beginPath()
      ctx.moveTo(x, y - 8)
      ctx.lineTo(x + 6, y)
      ctx.lineTo(x, y + 8)
      ctx.lineTo(x - 6, y)
      ctx.closePath()
      ctx.stroke()
    }
    // Nome e distanza dei mech, dell'agganciato e di ciò che sta vicino al mirino: il resto affollerebbe il vetro.
    const low = y + half + (locked ? 20 : 15)
    const free = !written.some(([wx, wy]) => Math.abs(wx - x) < 150 && Math.abs(wy - low) < 24)
    if (locked || (free && (foe.kind === 'mech' || off < height * 0.12))) {
      written.push([x, low])
      label(ctx, `${foe.name} · ${formatLength(distance)}`, x, low)
      if (foe.kind !== 'target' && foe.kind !== 'soldier') {
        ctx.fillStyle = 'rgba(0,0,0,0.55)'
        ctx.fillRect(x - 23, low + 5, 46, 5)
        ctx.fillStyle = foe.hp < 0.35 ? INK.foe : INK.lock
        ctx.fillRect(x - 22, low + 6, 44 * Math.max(0, Math.min(1, foe.hp)), 3)
      }
    }
    if (locked || (marked?.foe.id !== lock?.id && off < nearest && !foe.hidden)) {
      if (!locked) nearest = off
      marked = { foe, x, y }
    }
  }
  ctx.globalAlpha = 1
  const mech = !field.foot.active && !field.autopilot
  if (mech) mechSight(ctx, width, height, camera)
  if (!marked) return
  // Anticipo: chi spara lì colpisce, se il bersaglio non cambia strada. Agganciato, il mech lo tiene da solo.
  if (mech) {
    if (lock || chosenWeapons().length === 0) return
    mechLead(marked.foe, eye, lead).project(camera)
  } else {
    const speed = ride?.alive ? shotSpeed(ride) : 0
    if (!ride || speed <= 0) return
    leadPoint(marked.foe, muzzleOf(ride, muzzle), ride, speed, lead).project(camera)
  }
  if (lead.z >= 1) return
  const x = ((lead.x + 1) / 2) * width
  const y = ((1 - lead.y) / 2) * height
  ctx.strokeStyle = INK.lead
  ctx.fillStyle = INK.lead
  ctx.lineWidth = 1.6
  if (Math.hypot(x - marked.x, y - marked.y) > 14) {
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    ctx.moveTo(marked.x, marked.y)
    ctx.lineTo(x, y)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.beginPath()
  ctx.arc(x, y, 9, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y, 2, 0, Math.PI * 2)
  ctx.fill()
}

export function Visor() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = requestAnimationFrame(update)
      const sheet = canvas.current
      const ctx = sheet?.getContext('2d')
      if (!sheet || !ctx) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const width = sheet.clientWidth
      const height = sheet.clientHeight
      if (sheet.width !== Math.round(width * ratio) || sheet.height !== Math.round(height * ratio)) {
        sheet.width = Math.round(width * ratio)
        sheet.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      ctx.globalAlpha = 1
      draw(ctx, width, height)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <canvas ref={canvas} className="absolute inset-0 -z-10 h-full w-full" aria-hidden />
}
