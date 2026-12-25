import * as THREE from 'three'
import { heldLock } from './visor'
import { DRONES, DRONE_RULES, SHIP_LEVELS, SHIP_NAME, SHIP_STRIKE } from '@/data/crew'
import { fireBus, sparkBus } from '@/lib/events'
import { useCrewStore } from '@/store/useCrewStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { field, pushMessage, useFieldStore } from './fieldState'

/* ============================================================================
 * Appoggi in missione
 * Il drone di scorta vola dietro la spalla del mech e fa una cosa sola, da sé:
 * salda, spara o ricarica gli scudi. La nave appoggio sta in quota e non si
 * vede: accumula dati di tiro con il danno che il pilota infligge e, a carica
 * piena, mette una salva sull'ostile agganciato.
 * ========================================================================== */

/** Alla partenza: che drone porta il mech della baia, e a che livello è la nave. */
export function armEscort(bayId: BayId): void {
  const crew = useCrewStore.getState()
  const level = SHIP_LEVELS[crew.shipLevel - 1] ?? SHIP_LEVELS[0]
  field.escort.drone = crew.bayDrones[bayId] ?? null
  field.escort.ship = { shells: level.shells, damage: level.damage, charge: level.charge }
  field.escort.dronePosition.copy(field.player.position).setY(30)
}

/** Carica della nave, da 0 a 1. */
export function shipCharge(): number {
  return Math.min(1, Math.max(0, (field.stats.damageDealt - field.escort.spent) / field.escort.ship.charge))
}

/** L'ostile su cui chiamare la salva: quello agganciato, o l'ultimo colpito da poco. */
function strikeTarget() {
  const { marked } = field.player
  const id = heldLock()?.id ?? (field.time - marked.at < 6 ? marked.id : -1)
  return field.enemies.find((enemy) => enemy.id === id && enemy.alive)
}

export function callStrike(): void {
  if (useFieldStore.getState().phase !== 'combat') return
  const escort = field.escort
  if (escort.incoming.length > 0) return
  if (shipCharge() < 1) {
    pushMessage(`${SHIP_NAME}: dati di tiro al ${Math.floor(shipCharge() * 100)}%, servono altri colpi a segno`, 'info')
    return
  }
  const target = strikeTarget()
  if (!target) {
    pushMessage(`${SHIP_NAME}: aggancia un mech ostile prima di chiamare la salva`, 'warning')
    return
  }
  escort.spent = field.stats.damageDealt
  escort.calledAt = field.time
  escort.incoming = Array.from({ length: escort.ship.shells }, (_, k) => ({ at: field.time + SHIP_STRIKE.delay + k * SHIP_STRIKE.spacing, enemyId: target.id, x: target.position.x, z: target.position.z }))
  pushMessage(`${SHIP_NAME}: salva in arrivo su ${target.loadout.callsign} fra ${SHIP_STRIKE.delay} secondi`, 'warning')
}

const SHELL_HEIGHT = 70
const SHELL_SPEED = 95
const from = new THREE.Vector3()
const aim = new THREE.Vector3()

/** Fa partire dall'alto le granate che sono arrivate al loro momento. Cadono come ogni altro colpo del pilota. */
function stepShip(): void {
  const escort = field.escort
  while (escort.incoming.length > 0 && escort.incoming[0].at - SHELL_HEIGHT / SHELL_SPEED <= field.time) {
    const shell = escort.incoming.shift()
    if (!shell) break
    // La nave corregge il tiro finché l'ostile è vivo; poi batte l'ultimo punto noto.
    const enemy = field.enemies.find((entry) => entry.id === shell.enemyId && entry.alive)
    const [x, z] = enemy ? [enemy.position.x, enemy.position.z] : [shell.x, shell.z]
    const angle = Math.random() * Math.PI * 2
    const miss = Math.random() * SHIP_STRIKE.scatter
    aim.set(x + Math.cos(angle) * miss, 0, z + Math.sin(angle) * miss)
    from.set(aim.x + 6, SHELL_HEIGHT, aim.z - 9)
    field.stats.shots += 1
    fireBus.emit({
      bayId: 1,
      origin: from.toArray() as Vec3,
      velocity: aim.sub(from).normalize().multiplyScalar(SHELL_SPEED).toArray() as Vec3,
      gravityScale: 0,
      damage: escort.ship.damage,
      momentum: 9000,
      color: '#ffd9a0',
      size: 0.5,
      kind: 'ballistic',
      owner: 'player',
      blast: SHIP_STRIKE.radius
    })
  }
}

const hover = new THREE.Vector3()
const muzzle = new THREE.Vector3()
const toward = new THREE.Vector3()

/** Il drone segue il mech e lavora. `delta` in secondi. */
function stepDrone(delta: number): void {
  const escort = field.escort
  const player = field.player
  if (!escort.drone) return
  const rig = field.playerRig
  const top = rig ? rig.hull.bottomY + rig.hull.height : 4
  // Dietro la spalla sinistra, un poco sopra lo scafo, con il respiro di chi sta in volo.
  hover.set(player.position.x - Math.cos(player.heading) * 2.2 - Math.sin(player.heading) * 1.6, player.position.y + top + 1.3 + Math.sin(field.time * 1.7) * 0.18, player.position.z + Math.sin(player.heading) * 2.2 - Math.cos(player.heading) * 1.6)
  escort.dronePosition.lerp(hover, 1 - Math.exp(-delta * 3.2))
  if (useFieldStore.getState().phase !== 'combat' || player.hp <= 0) return

  const sinceHit = field.time - Math.max(player.lastHit.at, ...Object.values(player.hitAt).map((at) => at ?? -100), -100)
  if (escort.drone === 'repair') {
    const rule = DRONE_RULES.repair
    if (sinceHit < rule.calm || player.hp >= player.maxHp * rule.ceiling) return
    player.hp = Math.min(player.maxHp * rule.ceiling, player.hp + player.maxHp * rule.perSecond * delta)
    // Le zone risalgono con la struttura, la più malconcia per prima, senza mai tornare nuove.
    const worst = (Object.keys(player.zones) as Array<keyof typeof player.zones>).sort((a, b) => player.zones[a] - player.zones[b])[0]
    if (player.zones[worst] < rule.ceiling) player.zones[worst] = Math.min(rule.ceiling, player.zones[worst] + rule.perSecond * 1.5 * delta)
    if (Math.random() < delta * 5) sparkBus.emit({ position: [player.position.x + (Math.random() - 0.5) * 1.5, player.position.y + top * (0.4 + Math.random() * 0.5), player.position.z + (Math.random() - 0.5) * 1.5], color: '#ffd9a0', size: 0.12 })
    return
  }
  if (escort.drone === 'shield') {
    const rule = DRONE_RULES.shield
    if (sinceHit < rule.calm) return
    for (const state of player.weapons) {
      if (state.shieldMax <= 0 || state.ejected || state.shield <= 0 || state.shield >= state.shieldMax) continue
      state.shield = Math.min(state.shieldMax, state.shield + state.shieldMax * rule.perSecond * delta)
      state.health = state.shield / state.shieldMax
    }
    return
  }
  const rule = DRONE_RULES.gun
  if (field.time < escort.droneShot) return
  const target = strikeTarget()
  if (!target) return
  const hull = field.enemyRigs.get(target.id)?.hull
  toward.set(target.position.x, target.position.y + (hull ? hull.bottomY + hull.height * 0.5 : 3), target.position.z)
  if (toward.distanceTo(escort.dronePosition) > rule.reach) return
  escort.droneShot = field.time + rule.every
  muzzle.copy(escort.dronePosition)
  // Un colpo come quelli del pilota: vola, può mancare un ostile che scarta, e conta nel rapporto.
  field.stats.shots += 1
  fireBus.emit({ bayId: 1, origin: muzzle.toArray() as Vec3, velocity: toward.sub(muzzle).normalize().multiplyScalar(170).toArray() as Vec3, gravityScale: 0, damage: rule.damage, momentum: 40, color: DRONES.gun.color, size: 0.12, kind: 'ballistic', owner: 'player' })
}

export function stepEscort(delta: number): void {
  stepDrone(delta)
  stepShip()
}
