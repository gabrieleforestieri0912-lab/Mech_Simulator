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
const ENEMY_NAMES = ['OSTILE ALFA', 'OSTILE BRAVO', 'OSTILE CHARLIE', 'OSTILE DELTA', 'OSTILE ECO', 'OSTILE FOXTROT']
/** Distanza minima dal pilota a cui compare un ostile, metri. */
const SPAWN_CLEARANCE = 110

export function spawnEnemies(crew: Loadout[], count = 3): EnemyState[] {
  const level = crew.reduce((sum, loadout) => sum + computeBuildLevel(loadout), 0) / crew.length
  // I più vicini al livello della squadra, armati: niente bersagli facili né impossibili.
  const pool = STANDARD_BAYS.filter((id) => Object.values(DEFAULT_LOADOUTS[id].weapons).some(Boolean))
    .sort((a, b) => Math.abs(computeBuildLevel(DEFAULT_LOADOUTS[a]) - level) - Math.abs(computeBuildLevel(DEFAULT_LOADOUTS[b]) - level))
  // Un'ondata arriva a partita in corso: mai addosso al pilota.
  const far = ([x, z]: [number, number]) => Math.hypot(field.centre.x + x - field.player.position.x, field.centre.z + z - field.player.position.z) > SPAWN_CLEARANCE
  const all = fieldLayout().spawns
  const spawns = [...all.filter(far), ...all.filter((spot) => !far(spot))]
  field.enemyRigs.clear()
  return Array.from({ length: count }, (_, id) => {
    const enemy = enemyFrom(id, pool[id % pool.length])
    const [sx, sz] = spawns[id % spawns.length]
    // Oltre il numero degli ingressi si parte affiancati, non uno dentro l'altro.
    const aside = Math.floor(id / spawns.length) * 14
    enemy.position.set(field.centre.x + sx - Math.sign(sx) * aside, 0, field.centre.z + sz)
    enemy.heading = Math.atan2(-sx, -sz)
    return enemy
  })
}

/** L'ostile numero `id`, dal mech di serie `source`: uguale su ogni computer della squadra. */
export function enemyFrom(id: number, source: BayId): EnemyState {
  const serial = DEFAULT_LOADOUTS[source]
  const loadout: Loadout = { ...serial, weapons: { ...serial.weapons }, paint: ENEMY_PAINTS[id % ENEMY_PAINTS.length], callsign: ENEMY_NAMES[id % ENEMY_NAMES.length], pilotId: undefined, stock: true }
  field.enemyRigs.set(id, computeMechRig(loadout, resolveLoadout(loadout)))
  const hp = computeBuildStats(loadout).totalArmor * DIFFICULTIES[useFieldStore.getState().difficulty].armor
  return {
    id,
    source,
    by: 0,
    loadout,
    position: new THREE.Vector3(),
    heading: 0,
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
}

/** Armi di un nemico, a carico pieno: le munizioni contano anche per loro. */
export function enemyWeapons(enemy: EnemyState) {
  return loadoutWeapons(enemy.loadout, 1)
}
