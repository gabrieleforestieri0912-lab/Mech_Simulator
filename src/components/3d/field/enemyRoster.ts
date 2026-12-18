import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { resolveLoadout } from '@/data/partsCatalog'
import { DIFFICULTIES } from '@/field/missions'
import { field, fieldLayout, useFieldStore, loadoutWeapons, type EnemyState } from '@/field/fieldState'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { computeMechRig } from '@/sim/rig'
import type { BayId, Loadout } from '@/types/mecha'

/* ============================================================================
 * Nemici: chi sono e da dove partono
 * Mech di serie della Fonderia ridipinti, scelti vicini al livello di quello
 * del pilota, che partono dagli angoli del quartiere. La loro condotta sta in
 * `Enemies.tsx`.
 * ========================================================================== */

const STANDARD_BAYS: BayId[] = [1, 2, 3, 4, 5]
const ENEMY_PAINTS: Loadout['paint'][] = ['void', 'crimson', 'gunmetal']
const ENEMY_NAMES = ['OSTILE ALFA', 'OSTILE BRAVO', 'OSTILE CHARLIE', 'OSTILE DELTA']
/** Distanza minima dal pilota a cui compare un ostile, metri. */
const SPAWN_CLEARANCE = 110

export function spawnEnemies(player: Loadout, count = 3): EnemyState[] {
  const level = computeBuildLevel(player)
  // I più vicini al livello del pilota, armati: niente bersagli facili né impossibili.
  const pool = STANDARD_BAYS.map((id) => DEFAULT_LOADOUTS[id])
    .filter((loadout) => Object.values(loadout.weapons).some(Boolean))
    .sort((a, b) => Math.abs(computeBuildLevel(a) - level) - Math.abs(computeBuildLevel(b) - level))
  // Un'ondata arriva a partita in corso: mai addosso al pilota.
  const far = ([x, z]: [number, number]) => Math.hypot(field.centre.x + x - field.player.position.x, field.centre.z + z - field.player.position.z) > SPAWN_CLEARANCE
  const all = fieldLayout().spawns
  const spawns = [...all.filter(far), ...all.filter((spot) => !far(spot))]
  const { armor } = DIFFICULTIES[useFieldStore.getState().difficulty]
  field.enemyRigs.clear()
  return Array.from({ length: count }, (_, id) => {
    const source = pool[id % pool.length]
    const loadout: Loadout = { ...source, weapons: { ...source.weapons }, paint: ENEMY_PAINTS[id % ENEMY_PAINTS.length], callsign: ENEMY_NAMES[id], pilotId: undefined, stock: true }
    const rig = computeMechRig(loadout, resolveLoadout(loadout))
    field.enemyRigs.set(id, rig)
    const hp = computeBuildStats(loadout).totalArmor * armor
    const [sx, sz] = spawns[id % spawns.length]
    const position = new THREE.Vector3(field.centre.x + sx, 0, field.centre.z + sz)
    return {
      id,
      loadout,
      position,
      heading: Math.atan2(-sx, -sz),
      hp,
      maxHp: hp,
      zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 },
      alive: true,
      spottedAt: -100,
      aimPoint: new THREE.Vector3(),
      route: [],
      nextShot: {},
      state: 'patrol',
      jolt: 0,
      shield: enemyWeapons({ loadout } as EnemyState).reduce((sum, state) => sum + state.shieldMax, 0)
    }
  })
}

/** Armi di un nemico, a carico pieno: le munizioni contano anche per loro. */
export function enemyWeapons(enemy: EnemyState) {
  return loadoutWeapons(enemy.loadout, 1)
}
