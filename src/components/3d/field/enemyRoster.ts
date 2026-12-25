import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { MECH_CATALOG, SPECIAL_FOES } from '@/data/mechCatalog'
import { resolveLoadout } from '@/data/partsCatalog'
import { DELIVERY, carry, landingSpots } from '@/field/delivery'
import { foeSpec } from '@/field/missions'
import { SPIDER, field, useFieldStore, loadoutWeapons, type EnemySource, type EnemyState } from '@/field/fieldState'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { computeMechRig } from '@/sim/rig'
import type { BayId, Loadout } from '@/types/mecha'

/* ============================================================================
 * Nemici: chi sono e da dove partono
 * Mech di serie della Fonderia ridipinti, scelti vicini al livello di quello
 * del pilota, più uno o due mech speciali del catalogo (`SPECIAL_FOES`), diversi a ogni
 * battaglia. Gli elicotteri li calano agli incroci (`delivery.ts`). La loro condotta sta in `Enemies.tsx`.
 * ========================================================================== */

const STANDARD_BAYS: BayId[] = [1, 2, 3, 4, 5]
const ENEMY_PAINTS: Loadout['paint'][] = ['void', 'crimson', 'gunmetal']
const ENEMY_NAMES = ['OSTILE ALFA', 'OSTILE BRAVO', 'OSTILE CHARLIE', 'OSTILE DELTA', 'OSTILE ECO', 'OSTILE FOXTROT']
const SPECIAL_LOADOUTS = SPECIAL_FOES.map((id) => MECH_CATALOG.find((offer) => offer.id === id)!.loadout)

export function spawnEnemies(crew: Loadout[], count = 3): EnemyState[] {
  const level = crew.reduce((sum, loadout) => sum + computeBuildLevel(loadout), 0) / crew.length
  // I più vicini al livello della squadra, armati: niente bersagli facili né impossibili.
  const pool = STANDARD_BAYS.filter((id) => Object.values(DEFAULT_LOADOUTS[id].weapons).some(Boolean))
    .sort((a, b) => Math.abs(computeBuildLevel(DEFAULT_LOADOUTS[a]) - level) - Math.abs(computeBuildLevel(DEFAULT_LOADOUTS[b]) - level))
  const specials = SPECIAL_FOES.map((_, index) => ({ source: (SPIDER + index) as EnemySource, order: Math.random() })).sort((a, b) => a.order - b.order)
  field.enemyRigs.clear()
  const spots = landingSpots(count, useFieldStore.getState().mode === 'range')
  return spots.map(([sx, sz], id) => {
    // Gli ultimi due del gruppo sono speciali, diversi fra loro; il primo è sempre un mech di serie.
    const enemy = enemyFrom(id, id > 0 && id >= count - 2 ? specials[count - 1 - id].source : pool[id % pool.length])
    enemy.landing = [field.centre.x + sx, field.centre.z + sz]
    enemy.heading = Math.atan2(field.player.position.x - enemy.landing[0], field.player.position.z - enemy.landing[1])
    enemy.arrives = field.time + DELIVERY.seconds + id * DELIVERY.every
    carry(enemy)
    return enemy
  })
}

/** L'ostile numero `id`, dal mech `source`: uguale su ogni computer della squadra. */
export function enemyFrom(id: number, source: EnemySource): EnemyState {
  const special = source >= SPIDER
  const serial = special ? SPECIAL_LOADOUTS[source - SPIDER] : DEFAULT_LOADOUTS[source as BayId]
  const name = ENEMY_NAMES[id % ENEMY_NAMES.length]
  const loadout: Loadout = { ...serial, weapons: { ...serial.weapons }, paint: ENEMY_PAINTS[id % ENEMY_PAINTS.length], callsign: special ? name.replace('OSTILE', serial.callsign) : name, pilotId: undefined, stock: true }
  field.enemyRigs.set(id, computeMechRig(loadout, resolveLoadout(loadout)))
  const hp = computeBuildStats(loadout).totalArmor * foeSpec(useFieldStore.getState().mode, useFieldStore.getState().difficulty).armor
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
    arrives: 0,
    landing: [0, 0],
    jolt: 0,
    lost: {},
    shield: enemyWeapons({ loadout } as EnemyState).reduce((sum, state) => sum + state.shieldMax, 0)
  }
}

/** Armi di un nemico, a carico pieno: le munizioni contano anche per loro. */
export function enemyWeapons(enemy: EnemyState) {
  return loadoutWeapons(enemy.loadout, 1)
}
