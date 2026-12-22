import * as THREE from 'three'
import { field, fieldLayout, onRuntimeReset, pushMessage } from './fieldState'
import { MAP_HALF } from './fieldMap'
import { fieldSolids, signedDistance, type FieldSolids } from './solids'

/* ============================================================================
 * Pilota automatico
 * Con il pilota automatico inserito il mech si guida da solo: sceglie l'ostile
 * vivo più vicino (al poligono il bersaglio più vicino), gli si gira contro, lo
 * tiene a distanza di tiro e spara quando la canna è sulla linea. Se non c'è
 * nessuno a tiro e il pilota è sceso a terra, gli resta vicino per coprirlo.
 * Scrive gli stessi comandi della tastiera (`field.input`) e il punto mirato:
 * la marcia, la fisica e le armi sono quelle di sempre.
 * ========================================================================== */

/** Oltre questa distanza un ostile non si insegue: si aspetta che venga avanti. Unità. */
const SEEK_RANGE = 320
/** Distanza a cui il mech tiene l'ostile, e la tolleranza prima di avvicinarsi o arretrare. */
const KEEP = { enemy: 75, pilot: 14, slack: 12 }
/** Sotto questo scarto di direzione si cammina, sotto quest'altro si spara. Radianti. */
const WALK_CONE = 0.8
const FIRE_CONE = 0.3
/** Quanto si gira per radiante di scarto: oltre, a fondo corsa. */
const TURN_GAIN = 2.2

const goal = new THREE.Vector3()

/* -------------------------------------------------------------------------- */
/* Aggirare ciò che ferma il mech                                              */
/* -------------------------------------------------------------------------- */

/** Ingombro del mech per la strada libera, unità: mezza larghezza più un po' d'aria. */
export const CLEARANCE = 2
/** Lato di una cella della mappa delle strade libere, unità. */
const CELL = 2
const SIDE = Math.round((MAP_HALF * 2) / CELL)
/** Ogni quanto si ricalcola il percorso, secondi, e quanto si deve spostare il bersaglio per ricalcolarlo prima. */
const REPLAN = { seconds: 1.5, moved: 12 }
/** Il punto da seguire è il più lontano del percorso, entro questa distanza, che si raggiunge in linea retta. */
const LOOK = 26
/** Se in questi secondi si è fatta meno strada di così, il mech è bloccato e fa un passo di lato. */
const STUCK = { seconds: 1.2, distance: 1.2, sidestep: 1.6 }

/** Stato della guida: il percorso, il lato del passo di lato e il controllo del blocco. */
export interface Course {
  side: 1 | -1
  checkAt: number
  x: number
  z: number
  sidestepUntil: number
  /** Percorso come coppie x, z (coordinate della mappa), il punto già raggiunto e quando lo si è calcolato. */
  route: number[]
  reached: number
  plannedAt: number
  goalX: number
  goalZ: number
}

export function newCourse(): Course {
  return { side: 1, checkAt: -Infinity, x: 0, z: 0, sidestepUntil: -Infinity, route: [], reached: 0, plannedAt: -Infinity, goalX: 0, goalZ: 0 }
}

const grids = new WeakMap<FieldSolids, Uint8Array>()

/** Le celle della mappa dove un mech largo `CLEARANCE` non passa: dentro o troppo vicino a un solido che lo ferma. */
function blockedCells(solids: FieldSolids): Uint8Array {
  const known = grids.get(solids)
  if (known) return known
  const blocked = new Uint8Array(SIDE * SIDE)
  for (const solid of solids.list) {
    if (!solid.mech) continue
    const reach = (solid.round ? solid.w / 2 : Math.hypot(solid.w, solid.d) / 2) + CLEARANCE
    const c0 = Math.max(0, Math.floor((solid.x - reach + MAP_HALF) / CELL))
    const c1 = Math.min(SIDE - 1, Math.floor((solid.x + reach + MAP_HALF) / CELL))
    const r0 = Math.max(0, Math.floor((solid.z - reach + MAP_HALF) / CELL))
    const r1 = Math.min(SIDE - 1, Math.floor((solid.z + reach + MAP_HALF) / CELL))
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (!blocked[r * SIDE + c] && signedDistance(solid, -MAP_HALF + (c + 0.5) * CELL, -MAP_HALF + (r + 0.5) * CELL) < CLEARANCE) blocked[r * SIDE + c] = 1
      }
    }
  }
  grids.set(solids, blocked)
  return blocked
}

const cellOf = (value: number): number => Math.max(0, Math.min(SIDE - 1, Math.floor((value + MAP_HALF) / CELL)))
const centreOf = (cell: number): number => -MAP_HALF + (cell + 0.5) * CELL

/** La cella libera più vicina a quella data (stessa se è libera): il bersaglio può stare sotto un'auto o contro un muro. */
function nearestFree(blocked: Uint8Array, c: number, r: number): number {
  for (let ring = 0; ring < 12; ring += 1) {
    let best = -1
    let bestDistance = Infinity
    for (let dr = -ring; dr <= ring; dr += 1) {
      for (let dc = -ring; dc <= ring; dc += 1) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== ring) continue
        const cc = c + dc
        const rr = r + dr
        if (cc < 0 || rr < 0 || cc >= SIDE || rr >= SIDE || blocked[rr * SIDE + cc]) continue
        if (dc * dc + dr * dr < bestDistance) {
          bestDistance = dc * dc + dr * dr
          best = rr * SIDE + cc
        }
      }
    }
    if (best >= 0) return best
  }
  return -1
}

/**
 * Il percorso più corto fra due punti sulle celle libere (A* a otto direzioni), come coppie x, z. Parte
 * anche da una cella occupata (il mech può toccare un'auto) e arriva alla cella libera più vicina al bersaglio.
 * Vuoto se non c'è strada.
 */
export function planRoute(solids: FieldSolids, fromX: number, fromZ: number, toX: number, toZ: number): number[] {
  const blocked = blockedCells(solids)
  const start = cellOf(fromZ) * SIDE + cellOf(fromX)
  const goal = nearestFree(blocked, cellOf(toX), cellOf(toZ))
  if (goal < 0) return []
  const goalC = goal % SIDE
  const goalR = (goal - goalC) / SIDE
  const cost = new Float32Array(SIDE * SIDE).fill(Infinity)
  const from = new Int32Array(SIDE * SIDE).fill(-1)
  const open: Array<[number, number]> = [[0, start]]
  cost[start] = 0
  const push = (item: [number, number]) => {
    open.push(item)
    let i = open.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (open[parent][0] <= open[i][0]) break
      ;[open[parent], open[i]] = [open[i], open[parent]]
      i = parent
    }
  }
  const pop = (): [number, number] => {
    const top = open[0]
    const last = open.pop() as [number, number]
    if (open.length > 0) {
      open[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < open.length && open[l][0] < open[m][0]) m = l
        if (r < open.length && open[r][0] < open[m][0]) m = r
        if (m === i) break
        ;[open[m], open[i]] = [open[i], open[m]]
        i = m
      }
    }
    return top
  }
  let found = false
  for (let guard = 0; open.length > 0 && guard < SIDE * SIDE * 4; guard += 1) {
    const [, current] = pop()
    if (current === goal) {
      found = true
      break
    }
    const c = current % SIDE
    const r = (current - c) / SIDE
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dc === 0 && dr === 0) continue
        const cc = c + dc
        const rr = r + dr
        if (cc < 0 || rr < 0 || cc >= SIDE || rr >= SIDE) continue
        const next = rr * SIDE + cc
        if (blocked[next]) continue
        // Le diagonali non tagliano gli spigoli.
        if (dc !== 0 && dr !== 0 && (blocked[r * SIDE + cc] || blocked[rr * SIDE + c])) continue
        const total = cost[current] + (dc !== 0 && dr !== 0 ? 1.414 : 1)
        if (total >= cost[next]) continue
        cost[next] = total
        from[next] = current
        push([total + Math.hypot(goalC - cc, goalR - rr), next])
      }
    }
  }
  if (!found) return []
  const route: number[] = []
  for (let at = goal; at >= 0 && at !== start; at = from[at]) route.push(centreOf(at % SIDE), centreOf(Math.floor(at / SIDE)))
  // Dal primo all'ultimo punto: le coppie sono state messe all'indietro.
  const out: number[] = []
  for (let i = route.length - 2; i >= 0; i -= 2) out.push(route[i], route[i + 1])
  return out
}

/** Fra due punti c'è strada libera in linea retta (si guarda ogni cella)? */
function clearLine(blocked: Uint8Array, x0: number, z0: number, x1: number, z1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (CELL * 0.5))
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    if (blocked[cellOf(z0 + (z1 - z0) * t) * SIDE + cellOf(x0 + (x1 - x0) * t)]) return false
  }
  return true
}

/**
 * La direzione in cui andare, in coordinate della mappa, per arrivare a (`goalX`, `goalZ`) da (`x`, `z`) senza
 * urtare nulla di ciò che ferma il mech: segue il percorso fra le strade libere, ricalcolato ogni poco e quando il
 * bersaglio si sposta, e punta al tratto più lontano che si raggiunge in linea retta.
 */
export function steerTo(solids: FieldSolids, x: number, z: number, goalX: number, goalZ: number, course: Course, time: number): number {
  const blocked = blockedCells(solids)
  const straight = Math.atan2(goalX - x, goalZ - z)
  if (clearLine(blocked, x, z, goalX, goalZ)) {
    course.route = []
    return straight
  }
  if (time - course.plannedAt > REPLAN.seconds || Math.hypot(goalX - course.goalX, goalZ - course.goalZ) > REPLAN.moved) {
    course.route = planRoute(solids, x, z, goalX, goalZ)
    course.reached = 0
    course.plannedAt = time
    course.goalX = goalX
    course.goalZ = goalZ
  }
  const { route } = course
  if (route.length === 0) return straight
  // I punti già superati si lasciano indietro.
  while (course.reached < route.length / 2 - 1 && Math.hypot(route[course.reached * 2] - x, route[course.reached * 2 + 1] - z) < CELL * 1.5) course.reached += 1
  let pick = course.reached
  for (let k = course.reached; k < route.length / 2; k += 1) {
    if (Math.hypot(route[k * 2] - x, route[k * 2 + 1] - z) > LOOK) break
    if (clearLine(blocked, x, z, route[k * 2], route[k * 2 + 1])) pick = k
  }
  return Math.atan2(route[pick * 2] - x, route[pick * 2 + 1] - z)
}

/** Il passo di lato da fare per uscire da un blocco: 0 se si cammina, ±1 per qualche istante se il mech è fermo contro qualcosa. */
export function unstick(course: Course, x: number, z: number, time: number, walking: boolean): number {
  if (time < course.sidestepUntil) return course.side
  if (!walking) {
    course.checkAt = time + STUCK.seconds
    course.x = x
    course.z = z
    return 0
  }
  if (time >= course.checkAt) {
    if (course.checkAt > 0 && Math.hypot(x - course.x, z - course.z) < STUCK.distance) {
      course.side = course.side === 1 ? -1 : 1
      course.sidestepUntil = time + STUCK.sidestep
      // Il percorso era sbagliato o il mech è più largo del previsto: se ne cerca un altro.
      course.plannedAt = -Infinity
    }
    course.checkAt = time + STUCK.seconds
    course.x = x
    course.z = z
  }
  return 0
}

const course = newCourse()
// Percorso, passo di lato e controllo del blocco sono della missione in corso: l'orologio riparte da zero.
onRuntimeReset(() => Object.assign(course, newCourse()))

/** La guida del pilota automatico di questa missione, per le prove. */
export function autopilotCourse(): Course {
  return course
}

/** Il bersaglio del pilota automatico: ostile, bersaglio del poligono, o nessuno. */
function pickTarget(): { position: THREE.Vector3; height: number; enemy: number | null } | null {
  const from = field.player.position
  let best: { position: THREE.Vector3; height: number; enemy: number | null } | null = null
  let nearest = SEEK_RANGE
  for (const enemy of field.enemies) {
    if (!enemy.alive) continue
    const distance = Math.hypot(enemy.position.x - from.x, enemy.position.z - from.z)
    if (distance >= nearest) continue
    nearest = distance
    const rig = field.enemyRigs.get(enemy.id)
    best = { position: enemy.position, height: rig ? rig.hull.centerY : 3, enemy: enemy.id }
  }
  for (const target of field.targets) {
    if (!target.alive) continue
    const distance = Math.hypot(target.position.x - from.x, target.position.z - from.z)
    if (distance >= nearest) continue
    nearest = distance
    best = { position: target.position, height: 2.4, enemy: null }
  }
  return best
}

/** Un passo del pilota automatico: comandi di marcia, punto mirato e grilletto. */
export function stepAutopilot(): void {
  const { player, input } = field
  input.forward = 0
  input.strafe = 0
  input.turn = 0
  input.trigger = false
  input.fireAll = false
  const target = pickTarget()
  const followPilot = !target && field.foot.active
  if (!target && !followPilot) return

  goal.copy(target ? target.position : field.foot.position)
  const dx = goal.x - player.position.x
  const dz = goal.z - player.position.z
  const distance = Math.hypot(dx, dz)
  const bearing = Math.atan2(dx, dz)
  const error = Math.atan2(Math.sin(bearing - player.heading), Math.cos(bearing - player.heading))
  const keep = target ? KEEP.enemy : KEEP.pilot
  const wantsForward = distance > keep + KEEP.slack
  // Auto, chioschi, tralicci e palazzi fermano il mech: si gira attorno a ciò che sta sulla strada, senza perdere di vista il bersaglio.
  const mapX = player.position.x - field.centre.x
  const mapZ = player.position.z - field.centre.z
  const solids = fieldSolids(fieldLayout())
  const heading = wantsForward ? steerTo(solids, mapX, mapZ, goal.x - field.centre.x, goal.z - field.centre.z, course, field.time) : bearing
  const steer = Math.atan2(Math.sin(heading - player.heading), Math.cos(heading - player.heading))
  input.turn = THREE.MathUtils.clamp(steer * TURN_GAIN, -1, 1)
  if (Math.abs(steer) < WALK_CONE) {
    if (wantsForward) input.forward = 1
    else if (target && distance < keep - KEEP.slack) input.forward = -0.6
  }
  input.strafe = unstick(course, mapX, mapZ, field.time, input.forward !== 0) * 1
  if (input.strafe !== 0) input.forward = 1

  if (!target) return
  // Le armi puntano il centro del bersaglio; i missili a ricerca lo agganciano.
  player.aimPoint.set(goal.x, goal.y + target.height, goal.z)
  player.range = distance
  if (target.enemy !== null && player.lock?.id !== target.enemy) {
    player.lock = { id: target.enemy, since: field.time, screen: { x: 0, y: 0, visible: false } }
  }
  input.trigger = Math.abs(error) < FIRE_CONE
}

/** Inserisce o toglie il pilota automatico. Da terra non si toglie: il mech non avrebbe nessuno. */
export function toggleAutopilot(): void {
  if (field.foot.active || field.eject.active) return
  field.autopilot = !field.autopilot
  if (!field.autopilot) {
    field.input = { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false }
    field.player.lock = null
  }
  pushMessage(field.autopilot ? 'Pilota automatico inserito: il mech cerca il nemico più vicino' : 'Pilota automatico disinserito', 'info')
}
