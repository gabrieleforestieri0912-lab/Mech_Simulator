import { WORLD_SCALE } from '@/lib/scale'
import { WALKER_HEIGHT, ceilingAt, groundAt, moveWalker, type FieldSolids } from './solids'

/* ============================================================================
 * Il passo del pilota a piedi: salto, caduta e urti
 * Funzioni pure sulle coordinate della mappa, usate sia dalla camera in
 * missione sia dalle prove. Il pilota ha la sua gravità, quella vera di un
 * uomo in scala (un metro e dieci d'altezza si salta in un secondo scarso);
 * la fisica dei mech ha un'altra, più forte, tarata sul loro modello.
 * ========================================================================== */

/** Il salto: altezza della cima, gravità propria del pilota, fiato che costa. Unità di scena. */
export const JUMP = {
  height: 1.1 / WORLD_SCALE,
  gravity: 9.81 / WORLD_SCALE,
  stamina: 8
}
/** Velocità verticale allo stacco: da qui si arriva esattamente a `JUMP.height`. */
export const JUMP_SPEED = Math.sqrt(2 * JUMP.gravity * JUMP.height)
/** Una caduta più veloce di questa, unità al secondo, fa un atterraggio duro (suono e ginocchia piegate). */
export const HARD_LANDING = 1.2

/** Chi cammina: dove sta, a che quota ha i piedi, a che velocità sale o scende, e se tocca terra. */
export interface Walker {
  x: number
  z: number
  y: number
  vy: number
  grounded: boolean
  /** Velocità con cui ha toccato terra l'ultima volta, unità al secondo: la legge chi deve far sentire il colpo. */
  impact: number
}

export function newWalker(x = 0, z = 0): Walker {
  return { x, z, y: 0, vy: 0, grounded: true, impact: 0 }
}

export type AirEvent = 'jump' | 'land' | null

const spot = { x: 0, z: 0 }

/**
 * Un passo di `delta` secondi: lo spostamento orizzontale (`dx`, `dz`, con gli urti), poi la
 * quota. Il salto parte solo da terra (o dalla cima di un solido): in aria `jump` non fa nulla.
 * Dopo un salto sale, si ferma sotto un soffitto, ricade e si posa sul terreno o su ciò che trova.
 * Restituisce cosa è successo in questo passo.
 */
export function stepWalker(walker: Walker, solids: FieldSolids, dx: number, dz: number, jump: boolean, delta: number, down?: ReadonlySet<number>): AirEvent {
  // Anche da fermi: chi atterra in un solido ne esce.
  moveWalker(solids, walker.x, walker.z, dx, dz, walker.y, spot, undefined, down)
  walker.x = spot.x
  walker.z = spot.z
  const ground = groundAt(solids, walker.x, walker.z, walker.y, down)
  let event: AirEvent = null
  if (walker.grounded) {
    if (jump) {
      walker.grounded = false
      walker.vy = JUMP_SPEED
      event = 'jump'
    } else if (walker.y > ground + 1e-4) {
      // Il bordo è finito: si cade.
      walker.grounded = false
      walker.vy = 0
    } else {
      walker.y = ground
      return null
    }
  }
  // In aria: gravità costante, integrata esattamente.
  const before = walker.vy
  // Il soffitto si cerca da dove stava la testa prima di salire: poi sarebbe già dentro.
  const ceiling = ceilingAt(solids, walker.x, walker.z, walker.y, down)
  walker.y += before * delta - 0.5 * JUMP.gravity * delta * delta
  walker.vy = before - JUMP.gravity * delta
  if (before > 0 && walker.y + WALKER_HEIGHT > ceiling) {
    walker.y = ceiling - WALKER_HEIGHT
    walker.vy = 0
  }
  const floor = groundAt(solids, walker.x, walker.z, Math.max(walker.y, 0) + 1e-6, down)
  if (walker.vy <= 0 && walker.y <= floor) {
    walker.impact = -walker.vy
    walker.y = floor
    walker.vy = 0
    walker.grounded = true
    return 'land'
  }
  return event
}
