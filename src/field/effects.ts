import * as THREE from 'three'
import { DEBRIS_SHAPES, pickShape, type DebrisMix } from './debrisShapes'

/* ============================================================================
 * Effetti della missione: detriti, polvere, fumo e fuoco
 * Stato puro, senza React: chi distrugge (proiettili, crolli, esplosioni)
 * chiama le funzioni `spawn…`, e `FieldEffects` disegna i pool a ogni
 * fotogramma con poche mesh istanziate. I pool hanno una dimensione fissa:
 * quando sono pieni, il pezzo più vecchio lascia il posto al nuovo.
 * I detriti hanno forme irregolari (vedi `debrisShapes.ts`): ogni pezzo
 * porta l'indice della sua forma e il miscuglio dipende da ciò che si rompe.
 * ========================================================================== */

export const DEBRIS_POOL = 420
/** Le scie di una pattuglia di caccia ne tengono vive fino a 600 da sole. */
export const PUFF_POOL = 1500
export const FIRE_POOL = 160

export interface Debris {
  active: boolean
  position: THREE.Vector3
  velocity: THREE.Vector3
  rotation: THREE.Euler
  spin: THREE.Vector3
  size: THREE.Vector3
  /** Indice della forma in `DEBRIS_SHAPES`. */
  shape: number
  shade: number
  /** Da 0 a 1: per il metallo, quanto è ruggine invece di acciaio. */
  tone: number
  age: number
  life: number
  resting: boolean
}

export type PuffKind = 'dust' | 'smoke'

export interface Puff {
  active: boolean
  kind: PuffKind
  position: THREE.Vector3
  velocity: THREE.Vector3
  size: number
  grow: number
  age: number
  life: number
  /** Opacità di partenza. */
  alpha: number
  /** Quanto in fretta compare: 8 = in un ottavo della sua vita. */
  fadeIn: number
  shade: number
  seed: number
}

export interface Flame {
  active: boolean
  position: THREE.Vector3
  velocity: THREE.Vector3
  size: number
  age: number
  life: number
  seed: number
}

/** Un fuoco che brucia nel tempo: fiamme alla base e una colonna di fumo sopra. */
export interface Emitter {
  position: THREE.Vector3
  radius: number
  /** Fiamme al secondo; zero per un rogo spento che fuma soltanto. */
  fire: number
  smoke: number
  until: number
  carry: { fire: number; smoke: number }
}

function makeDebris(): Debris {
  return {
    active: false,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    rotation: new THREE.Euler(),
    spin: new THREE.Vector3(),
    size: new THREE.Vector3(1, 1, 1),
    shape: 0,
    shade: 1,
    tone: 0,
    age: 0,
    life: 1,
    resting: false
  }
}

function makePuff(): Puff {
  return { active: false, kind: 'dust', position: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 1, grow: 1, age: 0, life: 1, alpha: 1, fadeIn: 8, shade: 1, seed: 0 }
}

function makeFlame(): Flame {
  return { active: false, position: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 1, age: 0, life: 1, seed: 0 }
}

export const effects = {
  time: 0,
  debris: Array.from({ length: DEBRIS_POOL }, makeDebris),
  puffs: Array.from({ length: PUFF_POOL }, makePuff),
  flames: Array.from({ length: FIRE_POOL }, makeFlame),
  emitters: [] as Emitter[],
  cursor: { debris: 0, puffs: 0, flames: 0 }
}

export function resetEffects(): void {
  for (const piece of effects.debris) piece.active = false
  for (const puff of effects.puffs) puff.active = false
  for (const flame of effects.flames) flame.active = false
  effects.emitters = []
}

function next<T extends { active: boolean }>(pool: T[], key: keyof typeof effects.cursor): T {
  // Prima un posto libero vicino al cursore, poi il più vecchio.
  for (let k = 0; k < pool.length; k += 1) {
    const index = (effects.cursor[key] + k) % pool.length
    if (!pool[index].active) {
      effects.cursor[key] = (index + 1) % pool.length
      return pool[index]
    }
  }
  const index = effects.cursor[key]
  effects.cursor[key] = (index + 1) % pool.length
  return pool[index]
}

const scratch = new THREE.Vector3()
const exhaust = new THREE.Vector3()

/**
 * Pezzi lanciati da `origin`: `speed` m/s, `size` m (il lato più lungo).
 * `mix` dice che cosa si rompe e quindi che forme volano: di default cemento.
 */
export function spawnDebris(origin: THREE.Vector3, count: number, speed: number, size: number, options: { up?: number; spread?: number; life?: number; mix?: DebrisMix } = {}): void {
  const up = options.up ?? 0.6
  const spread = options.spread ?? 1
  const mix = options.mix ?? 'concrete'
  for (let k = 0; k < count; k += 1) {
    const piece = next(effects.debris, 'debris')
    piece.active = true
    piece.resting = false
    piece.age = 0
    piece.life = (options.life ?? 9) * (0.7 + Math.random() * 0.6)
    piece.position.copy(origin).add(scratch.set((Math.random() - 0.5) * spread, Math.random() * spread * 0.5, (Math.random() - 0.5) * spread))
    const angle = Math.random() * Math.PI * 2
    const horizontal = speed * (0.3 + Math.random() * 0.7)
    piece.velocity.set(Math.cos(angle) * horizontal, speed * up * (0.4 + Math.random() * 0.9), Math.sin(angle) * horizontal)
    piece.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    piece.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9)
    piece.shape = pickShape(mix, Math.random())
    const [ax, ay, az] = DEBRIS_SHAPES[piece.shape].aspect
    const s = size * (0.35 + Math.random() * 0.65)
    piece.size.set(s * ax * (0.85 + Math.random() * 0.3), s * ay * (0.85 + Math.random() * 0.3), s * az * (0.85 + Math.random() * 0.3))
    piece.shade = 0.55 + Math.random() * 0.45
    piece.tone = Math.random()
  }
}

/** Nuvole di polvere o di fumo attorno a `origin`. */
export function spawnPuffs(kind: PuffKind, origin: THREE.Vector3, count: number, options: { radius?: number; size?: number; rise?: number; life?: number; alpha?: number; shade?: number; fadeIn?: number } = {}): void {
  const radius = options.radius ?? 1
  for (let k = 0; k < count; k += 1) {
    const puff = next(effects.puffs, 'puffs')
    puff.active = true
    puff.kind = kind
    puff.age = 0
    puff.seed = Math.random()
    puff.position.copy(origin).add(scratch.set((Math.random() - 0.5) * radius * 2, Math.random() * radius * 0.6, (Math.random() - 0.5) * radius * 2))
    const rise = options.rise ?? (kind === 'smoke' ? 1.6 : 0.5)
    puff.velocity.set((Math.random() - 0.5) * radius * 0.8, rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * radius * 0.8)
    puff.size = (options.size ?? (kind === 'smoke' ? 2.4 : 3)) * (0.6 + Math.random() * 0.6)
    puff.grow = kind === 'smoke' ? 0.9 : 1.6
    puff.life = (options.life ?? (kind === 'smoke' ? 12 : 6)) * (0.7 + Math.random() * 0.6)
    puff.alpha = options.alpha ?? (kind === 'smoke' ? 0.55 : 0.5)
    puff.fadeIn = options.fadeIn ?? 8
    puff.shade = options.shade ?? (kind === 'smoke' ? 0.22 + Math.random() * 0.12 : 0.62 + Math.random() * 0.12)
  }
}

/** Lingue di fuoco: brevi, salgono e si restringono. */
export function spawnFlames(origin: THREE.Vector3, count: number, options: { radius?: number; size?: number; rise?: number; life?: number } = {}): void {
  const radius = options.radius ?? 0.6
  for (let k = 0; k < count; k += 1) {
    const flame = next(effects.flames, 'flames')
    flame.active = true
    flame.age = 0
    flame.seed = Math.random()
    flame.position.copy(origin).add(scratch.set((Math.random() - 0.5) * radius * 2, Math.random() * 0.3, (Math.random() - 0.5) * radius * 2))
    flame.velocity.set((Math.random() - 0.5) * 0.6, (options.rise ?? 2.4) * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.6)
    flame.size = (options.size ?? 1.6) * (0.6 + Math.random() * 0.7)
    flame.life = (options.life ?? 0.9) * (0.7 + Math.random() * 0.6)
  }
}

/** Un incendio che dura `seconds`: fiamme e fumo, il fumo continua un po' dopo le fiamme. */
export function addFire(position: THREE.Vector3, seconds: number, size = 1): void {
  effects.emitters.push({
    position: position.clone(),
    radius: 0.8 * size,
    fire: 9 * size,
    smoke: 2.2 * size,
    until: effects.time + seconds,
    carry: { fire: 0, smoke: 0 }
  })
  if (effects.emitters.length > 24) effects.emitters.shift()
}

/** Sbuffo di scarico dai due tubi sul retro dello scafo. `hull` in metri reali. */
export function spawnExhaust(position: THREE.Vector3, heading: number, hull: { width: number; depth: number; deckY: number }, effort: number): void {
  for (const side of [-1, 1]) {
    const x = side * hull.width * 0.36
    const z = -hull.depth / 2 - 0.15
    exhaust.set(position.x + Math.cos(heading) * x + Math.sin(heading) * z, hull.deckY + 0.35, position.z - Math.sin(heading) * x + Math.cos(heading) * z)
    spawnPuffs('smoke', exhaust, 1, { radius: 0.06, size: 0.3 + effort * 0.2, rise: 2, life: 0.9, alpha: 0.05 + effort * 0.06, shade: 0.2 })
  }
}

/** Un mech malridotto fuma dal vano motore, e sotto un terzo d'integrità si vedono le fiamme. */
export function spawnDamageSmoke(position: THREE.Vector3, heading: number, hull: { depth: number; deckY: number }, integrity: number, delta: number): void {
  const hurt = Math.max(0, 0.6 - integrity) / 0.6
  if (hurt <= 0 || Math.random() > hurt * 14 * delta) return
  const back = hull.depth * 0.45
  exhaust.set(position.x - Math.sin(heading) * back, position.y + hull.deckY, position.z - Math.cos(heading) * back)
  spawnPuffs('smoke', exhaust, 1, { radius: 0.4, size: 0.9 + hurt * 1.3, rise: 2, life: 4.5, alpha: 0.25 + hurt * 0.35, shade: 0.2 })
  if (integrity < 0.33) spawnFlames(exhaust, 1, { radius: 0.35, size: 0.9, rise: 1.8, life: 0.5 })
}

/** Aria calda e vapore dalle due ventole dorsali: chiara, lenta, si disfa in un paio di metri. */
export function spawnVentHeat(position: THREE.Vector3, heading: number, hull: { width: number; height: number; depth: number; bottomY: number }, strength: number): void {
  const side = Math.random() < 0.5 ? -1 : 1
  const x = side * hull.width * 0.17
  const z = -hull.depth / 2 - 0.3
  exhaust.set(position.x + Math.cos(heading) * x + Math.sin(heading) * z, position.y + hull.bottomY + hull.height * 0.74, position.z - Math.sin(heading) * x + Math.cos(heading) * z)
  spawnPuffs('smoke', exhaust, 1, { radius: 0.1, size: 0.34 + strength * 0.2, rise: 1.3, life: 2.1, alpha: 0.07 + strength * 0.09, shade: 0.72 })
}

/** Polvere spazzata via dal flusso di un elicottero: un anello che corre verso l'esterno. `strength` 0-1. */
export function spawnWash(centre: THREE.Vector3, strength: number): void {
  for (let k = 0; k < 2; k += 1) {
    const angle = Math.random() * Math.PI * 2
    const radius = 5 + Math.random() * 6
    const puff = next(effects.puffs, 'puffs')
    puff.active = true
    puff.kind = 'dust'
    puff.age = 0
    puff.seed = Math.random()
    puff.position.set(centre.x + Math.cos(angle) * radius, 0.4 + Math.random() * 0.5, centre.z + Math.sin(angle) * radius)
    const speed = (7 + Math.random() * 7) * strength
    puff.velocity.set(Math.cos(angle) * speed, 0.5 + Math.random() * 0.9, Math.sin(angle) * speed)
    puff.size = 1.6 + Math.random() * 1.6
    puff.grow = 1.4
    puff.life = 2 + Math.random() * 1.6
    puff.alpha = 0.12 + strength * 0.16
    puff.shade = 0.46 + Math.random() * 0.1
  }
}

/** Esplosione: palla di fuoco, fumo nero, schegge. `power` 0-1+, `rubble` se ha preso cemento. */
export function explode(position: THREE.Vector3, power: number, rubble: boolean): void {
  const p = Math.max(0.3, power)
  spawnFlames(position, Math.round(10 * p), { radius: 0.9 * p, size: 2.6 * p, rise: 3, life: 0.55 })
  spawnPuffs('smoke', position, Math.round(5 * p), { radius: 1.2 * p, size: 3.2 * p, rise: 2.2, life: 9, alpha: 0.6 })
  spawnPuffs('dust', position, Math.round(4 * p), { radius: 1.5 * p, size: 3.5 * p, rise: 0.8, life: 5 })
  if (rubble) spawnDebris(position, Math.round(10 * p), 9 * p, 0.45, { up: 0.8, mix: 'blast' })
}

const tilt = new THREE.Matrix4()

/** Quanto il pezzo, così com'è ruotato, scende sotto il suo centro: metà dell'altezza della sua scatola. */
export function halfHeight(piece: Pick<Debris, 'rotation' | 'size'>): number {
  const e = tilt.makeRotationFromEuler(piece.rotation).elements
  return 0.5 * (Math.abs(e[1]) * piece.size.x + Math.abs(e[5]) * piece.size.y + Math.abs(e[9]) * piece.size.z)
}

/** Porta un angolo nell'intervallo da -π a π. */
function wrapAngle(angle: number): number {
  return angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2))
}

/** Un pezzo fermo si adagia: inclinazione che si spegne in pochi istanti, senza scatti, e il pezzo resta appoggiato. */
function settleFlat(piece: Debris, delta: number): void {
  // Già adagiato: la quota è quella giusta e non c'è altro da calcolare.
  if (Math.abs(piece.rotation.x) + Math.abs(piece.rotation.z) === 0) return
  const keep = Math.exp(-delta * 14)
  piece.rotation.x = wrapAngle(piece.rotation.x) * keep
  piece.rotation.z = wrapAngle(piece.rotation.z) * keep
  if (Math.abs(piece.rotation.x) + Math.abs(piece.rotation.z) < 0.002) {
    piece.rotation.x = 0
    piece.rotation.z = 0
  }
  piece.position.y = halfHeight(piece)
}

/**
 * Un passo della simulazione degli effetti: i detriti cadono, rimbalzano sul
 * terreno e si posano; polvere e fumo salgono e si allargano spinti dal
 * vento; gli incendi buttano fuori fiamme e fumo.
 */
export function stepEffects(delta: number, wind: { direction: number; speed: number }): void {
  effects.time += delta
  const windX = Math.sin(wind.direction) * wind.speed
  const windZ = Math.cos(wind.direction) * wind.speed

  for (const piece of effects.debris) {
    if (!piece.active) continue
    piece.age += delta
    if (piece.age > piece.life) {
      piece.active = false
      continue
    }
    if (piece.resting) {
      settleFlat(piece, delta)
      continue
    }
    piece.velocity.y -= 9.81 * delta
    piece.position.addScaledVector(piece.velocity, delta)
    piece.rotation.x += piece.spin.x * delta
    piece.rotation.y += piece.spin.y * delta
    piece.rotation.z += piece.spin.z * delta
    const floor = halfHeight(piece)
    if (piece.position.y < floor) {
      piece.position.y = floor
      if (Math.abs(piece.velocity.y) < 1.2) {
        piece.resting = true
      } else {
        piece.velocity.y *= -0.32
        piece.velocity.x *= 0.55
        piece.velocity.z *= 0.55
        piece.spin.multiplyScalar(0.5)
      }
    }
  }

  for (const puff of effects.puffs) {
    if (!puff.active) continue
    puff.age += delta
    if (puff.age > puff.life) {
      puff.active = false
      continue
    }
    const drag = puff.kind === 'smoke' ? 0.25 : 0.6
    puff.velocity.x += (windX * 0.18 - puff.velocity.x) * drag * delta
    puff.velocity.z += (windZ * 0.18 - puff.velocity.z) * drag * delta
    puff.velocity.y *= 1 - 0.15 * delta
    puff.position.addScaledVector(puff.velocity, delta)
  }

  for (const flame of effects.flames) {
    if (!flame.active) continue
    flame.age += delta
    if (flame.age > flame.life) {
      flame.active = false
      continue
    }
    flame.velocity.x += windX * 0.05 * delta
    flame.velocity.z += windZ * 0.05 * delta
    flame.position.addScaledVector(flame.velocity, delta)
  }

  effects.emitters = effects.emitters.filter((emitter) => emitter.until + 20 > effects.time)
  for (const emitter of effects.emitters) {
    const burning = effects.time < emitter.until
    emitter.carry.fire += (burning ? emitter.fire : 0) * delta
    emitter.carry.smoke += emitter.smoke * (burning ? 1 : 0.5) * delta
    if (emitter.carry.fire >= 1) {
      const count = Math.floor(emitter.carry.fire)
      emitter.carry.fire -= count
      spawnFlames(emitter.position, count, { radius: emitter.radius, size: 1.2 + emitter.radius })
    }
    if (emitter.carry.smoke >= 1) {
      const count = Math.floor(emitter.carry.smoke)
      emitter.carry.smoke -= count
      scratch.copy(emitter.position)
      scratch.y += 1.2
      spawnPuffs('smoke', scratch, count, { radius: emitter.radius, size: 2 + emitter.radius * 2, rise: 2.4, life: 14 })
    }
  }
}
