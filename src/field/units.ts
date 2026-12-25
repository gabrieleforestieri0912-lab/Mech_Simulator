import * as THREE from 'three'
import { fireBus } from '@/lib/events'
import { claim } from '@/net/claims'
import { leading } from '@/net/role'
import { useDestruction } from './destruction'
import { useFieldStore, field, fieldLayout } from './fieldState'
import { INFANTRY_START } from './fieldMap'
import { movingSolids, type Moving } from './fleet'
import { blastReaches } from './sight'
import { fieldSolids, nearbySolids, signedDistance } from './solids'
import { activePilots, nearestPilot } from './squad'

/* ============================================================================
 * Reparti a terra
 * Soldati e carri armati, alleati e nemici, che combattono insieme ai mech.
 * Ognuno sceglie il bersaglio ostile più vicino che vede entro la sua portata,
 * ci va incontro lungo le strade finché non lo ha a tiro, poi si ferma e spara.
 * Senza bersagli i nemici avanzano verso il mech del pilota e gli alleati gli
 * restano vicino. Un soldato muore come il pilota a piedi; un carro regge
 * qualche colpo di mech. I colpi sono quelli di sempre (`fireBus`): gli alleati
 * sparano come appoggio del pilota, i nemici come i mech ostili.
 * ========================================================================== */

export type UnitKind = 'soldier' | 'tank'
export type UnitTeam = 'ally' | 'enemy'

export interface UnitState {
  id: number
  kind: UnitKind
  team: UnitTeam
  /** Per i carri: quale dei modelli (`TANK_MODELS`). */
  model: number
  position: THREE.Vector3
  heading: number
  /** Salute, 0-1. */
  hp: number
  alive: boolean
  moving: boolean
  nextShot: number
  /** Ultimo colpo sparato, tempo di missione: per la vampata alla volata. */
  shotAt: number
  diedAt: number
}

export const TANK_MODELS = ['tank-cyber', 'tank-panzer', 'tank-mark', 'tank-raam']

/** Numeri per tipo di reparto. Distanze in unità della scena, velocità in unità al secondo. */
export const UNIT_SPEC = {
  soldier: { speed: 1.2, turn: 6, sight: 130, range: 75, every: 0.35, spread: 0.05, damage: 9, bullet: 220, blast: 0, lethal: 120, radius: 0.18, color: '#fde68a', size: 0.12, momentum: 12 },
  tank: { speed: 2, turn: 1.1, sight: 240, range: 150, every: 3.5, spread: 0.012, damage: 140, bullet: 200, blast: 2.5, lethal: 900, radius: 1.1, color: '#fca5a5', size: 0.5, momentum: 2600 }
} as const

/** Quanti reparti per parte, nelle missioni di combattimento. */
const FORCES = { enemy: { soldier: 12, tank: 4 }, ally: { soldier: 6, tank: 2 } }
/** Altezza della volata sopra il terreno, unità. */
export const MUZZLE = { soldier: 0.42, tank: 0.85 }

let sequence = 0

function unit(kind: UnitKind, team: UnitTeam, x: number, z: number, heading: number): UnitState {
  sequence += 1
  return { id: sequence, kind, team, model: kind === 'tank' ? sequence % TANK_MODELS.length : 0, position: new THREE.Vector3(x, 0, z), heading, hp: 1, alive: true, moving: false, nextShot: 1 + Math.random() * 2, shotAt: -1, diedAt: -1 }
}

/** Schiera i reparti: i nemici ai punti d'ingresso degli ostili, gli alleati attorno alla piazzola. */
export function spawnUnits(): UnitState[] {
  if (useFieldStore.getState().mode === 'range') return []
  const units: UnitState[] = []
  const layout = fieldLayout()
  const { centre } = field
  layout.spawns.forEach(([spawnX, spawnZ], index) => {
    // I reparti a piedi partono a metà strada fra l'ingresso degli ostili e la piazzola:
    // dal bordo della mappa un soldato ci metterebbe minuti ad arrivare.
    const sx = spawnX * INFANTRY_START
    const sz = spawnZ * INFANTRY_START
    const heading = Math.atan2(-sx, -sz)
    for (let k = 0; k < FORCES.enemy.soldier / layout.spawns.length; k += 1) units.push(unit('soldier', 'enemy', centre.x + sx + (k - 1) * 2.5, centre.z + sz + (k % 2) * 2.5, heading))
    if (index < FORCES.enemy.tank) units.push(unit('tank', 'enemy', centre.x + sx - 6, centre.z + sz - 6, heading))
  })
  const yaw = field.player.heading
  for (let k = 0; k < FORCES.ally.soldier; k += 1) {
    const angle = yaw + Math.PI + (k - (FORCES.ally.soldier - 1) / 2) * 0.35
    units.push(unit('soldier', 'ally', field.player.position.x + Math.sin(angle) * 14, field.player.position.z + Math.cos(angle) * 14, yaw))
  }
  for (let k = 0; k < FORCES.ally.tank; k += 1) units.push(unit('tank', 'ally', field.player.position.x - Math.sin(yaw) * 22 + 8 - k * 16, field.player.position.z - Math.cos(yaw) * 22, yaw))
  return units
}

/** Un ostile da colpire: dove sta (al centro) e quanto è lontano. */
interface Mark {
  at: THREE.Vector3
  distance: number
}
const markAt = new THREE.Vector3()
const scratch = { direction: new THREE.Vector3(), muzzle: new THREE.Vector3() }

function nearestHostile(self: UnitState, sight: number): Mark | null {
  let best: Mark | null = null
  const consider = (x: number, y: number, z: number) => {
    const distance = Math.hypot(x - self.position.x, z - self.position.z)
    if (distance < sight && distance < (best?.distance ?? Infinity)) best = { at: markAt.set(x, y, z).clone(), distance }
  }
  if (self.team === 'enemy') {
    for (const pilot of activePilots()) consider(pilot.at.x, pilot.at.y, pilot.at.z)
  } else {
    for (const enemy of field.enemies) {
      if (!enemy.alive) continue
      const rig = field.enemyRigs.get(enemy.id)
      consider(enemy.position.x, enemy.position.y + (rig ? rig.hull.centerY : 3), enemy.position.z)
    }
  }
  for (const other of field.units) {
    if (!other.alive || other.team === self.team) continue
    consider(other.position.x, other.kind === 'tank' ? 0.6 : 0.3, other.position.z)
  }
  return best
}

/** Sotto questa cima un ostacolo si scavalca, unità. */
const LOW = { soldier: 0.12, tank: 0.35 }

/**
 * Il passo di `self` fino a (`x`, `z`) entra in un palazzo, un'auto, un altro carro? Chi ci si trova già dentro
 * può sempre uscirne: conta solo se ci si avvicina.
 */
function blocked(self: UnitState, x: number, z: number, radius: number, moving: Moving[]): boolean {
  const { centre } = field
  const { down } = useDestruction.getState()
  const enters = (solid: Moving['solid']) => {
    const next = signedDistance(solid, x - centre.x, z - centre.z)
    return next < radius && next < signedDistance(solid, self.position.x - centre.x, self.position.z - centre.z)
  }
  for (const solid of nearbySolids(fieldSolids(fieldLayout()), x - centre.x, z - centre.z, radius)) {
    if (solid.top > LOW[self.kind] && solid.bottom < 0.8 && !(solid.footprint !== undefined && down.has(solid.footprint)) && enters(solid)) return true
  }
  return moving.some(({ solid, unit }) => unit !== self && Math.hypot(solid.x + centre.x - x, solid.z + centre.z - z) < 5 && enters(solid))
}

const DETOURS = [0, 0.6, -0.6, 1.2, -1.2, 2, -2]

/** Dove andare senza nessuno a tiro: dal pilota di questo computer, o dal compagno più vicino se lui è fuori combattimento. */
function rally(self: UnitState): THREE.Vector3 {
  const { phase } = useFieldStore.getState()
  if (phase === 'ejecting' || phase === 'over') return nearestPilot(self.position, activePilots())?.at ?? self.position
  return field.foot.active ? field.foot.position : field.player.position
}

/** Un passo di tutti i reparti: movimento e fuoco. */
export function stepUnits(delta: number): void {
  const moving = movingSolids()
  for (const self of field.units) {
    if (!self.alive) continue
    const spec = UNIT_SPEC[self.kind]
    const mark = nearestHostile(self, spec.sight)
    // Senza bersagli: i nemici vanno verso il mech del pilota, gli alleati gli stanno vicino.
    const goal = mark ? mark.at : rally(self)
    const distance = Math.hypot(goal.x - self.position.x, goal.z - self.position.z)
    const want = mark ? spec.range * 0.75 : self.team === 'ally' ? 18 : 0
    const bearing = Math.atan2(goal.x - self.position.x, goal.z - self.position.z)
    self.moving = false
    if (distance > want + 3) {
      // Si prova la direzione voluta, poi deviazioni sempre più larghe attorno agli ostacoli.
      for (const detour of DETOURS) {
        const heading = bearing + detour
        const step = spec.speed * delta
        const nx = self.position.x + Math.sin(heading) * step
        const nz = self.position.z + Math.cos(heading) * step
        if (blocked(self, nx, nz, spec.radius + 0.3, moving)) continue
        const turn = Math.atan2(Math.sin(heading - self.heading), Math.cos(heading - self.heading))
        self.heading += THREE.MathUtils.clamp(turn, -spec.turn * delta, spec.turn * delta)
        // Un carro gira prima di andare: avanza solo quando ha il muso quasi sulla rotta.
        if (self.kind === 'soldier' || Math.abs(turn) < 0.6) self.position.set(nx, 0, nz)
        self.moving = true
        break
      }
    } else if (mark) {
      const turn = Math.atan2(Math.sin(bearing - self.heading), Math.cos(bearing - self.heading))
      self.heading += THREE.MathUtils.clamp(turn, -spec.turn * delta, spec.turn * delta)
    }

    if (!mark || mark.distance > spec.range || field.time < self.nextShot) continue
    const facing = Math.abs(Math.atan2(Math.sin(bearing - self.heading), Math.cos(bearing - self.heading)))
    if (facing > (self.kind === 'tank' ? 0.25 : 0.5)) continue
    self.nextShot = field.time + spec.every * (0.8 + Math.random() * 0.4)
    self.shotAt = field.time
    const muzzle = scratch.muzzle.set(self.position.x + Math.sin(self.heading) * spec.radius, MUZZLE[self.kind], self.position.z + Math.cos(self.heading) * spec.radius)
    const direction = scratch.direction.subVectors(mark.at, muzzle).normalize()
    direction.x += (Math.random() - 0.5) * 2 * spec.spread
    direction.y += (Math.random() - 0.5) * 2 * spec.spread + (spec.blast > 0 ? mark.distance / (spec.bullet * spec.bullet) * 9.81 * 0.5 : 0)
    direction.z += (Math.random() - 0.5) * 2 * spec.spread
    direction.normalize()
    fireBus.emit({
      bayId: 1,
      origin: muzzle.toArray() as [number, number, number],
      velocity: direction.multiplyScalar(spec.bullet).toArray() as [number, number, number],
      gravityScale: spec.blast > 0 ? 1 : 0,
      damage: spec.damage,
      momentum: spec.momentum,
      color: spec.color,
      size: spec.size,
      kind: 'ballistic',
      owner: self.team === 'enemy' ? 'enemy' : 'player',
      blast: spec.blast,
      support: self.team === 'ally',
      ally: self.team === 'ally',
      splashPlayer: self.team === 'enemy' && spec.blast > 0
    })
  }
}

const segment = new THREE.Line3()
const closest = new THREE.Vector3()
const centre = new THREE.Vector3()

function unitCentre(self: UnitState, out: THREE.Vector3): THREE.Vector3 {
  return out.set(self.position.x, self.kind === 'tank' ? 0.6 : 0.3, self.position.z)
}

/** Danno a un reparto, in unità di danno dei mech. */
export function hurtUnit(self: UnitState, damage: number): void {
  if (!self.alive) return
  // Chi non conduce la battaglia lo segnala: la salute dei reparti la tiene chi ospita.
  if (!leading()) {
    claim({ k: 'unit', id: self.id, damage })
    return
  }
  self.hp = Math.max(0, self.hp - damage / UNIT_SPEC[self.kind].lethal)
  if (self.hp <= 0) {
    self.alive = false
    self.moving = false
    self.diedAt = field.time
  }
}

/**
 * Un colpo che nel suo passo da `from` a `to` prende un reparto della parte avversa
 * a chi spara (`fromEnemy`): restituisce il reparto colpito e la quota del danno
 * (pieno, o di striscio per i soldati), oppure null.
 */
export function unitStruck(from: THREE.Vector3, to: THREE.Vector3, fromEnemy: boolean): { self: UnitState; share: number; at: THREE.Vector3 } | null {
  segment.set(from, to)
  for (const self of field.units) {
    if (!self.alive || (self.team === 'enemy') === fromEnemy) continue
    const spec = UNIT_SPEC[self.kind]
    unitCentre(self, centre)
    segment.closestPointToPoint(centre, true, closest)
    const across = Math.hypot(closest.x - centre.x, closest.z - centre.z)
    const up = Math.abs(closest.y - centre.y)
    const height = self.kind === 'tank' ? 0.8 : 0.32
    if (across < spec.radius && up < height) return { self, share: 1, at: closest.clone() }
    if (self.kind === 'soldier' && Math.hypot(across, Math.max(0, up - height)) < 0.6) return { self, share: 0.25, at: closest.clone() }
  }
  return null
}

/** Uno scoppio: investe i reparti nel raggio, di entrambe le parti. */
export function blastUnits(point: THREE.Vector3, damage: number, radius: number): void {
  if (radius <= 0) return
  for (const self of field.units) {
    if (!self.alive) continue
    const spec = UNIT_SPEC[self.kind]
    const distance = point.distanceTo(unitCentre(self, centre))
    if (distance > radius + spec.radius || !blastReaches(point, centre)) continue
    hurtUnit(self, damage * (1 - 0.6 * Math.min(1, Math.max(0, distance - spec.radius) / radius)))
  }
}
