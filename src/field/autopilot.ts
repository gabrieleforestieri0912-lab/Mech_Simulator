import * as THREE from 'three'
import { field, pushMessage } from './fieldState'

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
  input.turn = THREE.MathUtils.clamp(error * TURN_GAIN, -1, 1)

  const keep = target ? KEEP.enemy : KEEP.pilot
  if (Math.abs(error) < WALK_CONE) {
    if (distance > keep + KEEP.slack) input.forward = 1
    else if (target && distance < keep - KEEP.slack) input.forward = -0.6
  }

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
