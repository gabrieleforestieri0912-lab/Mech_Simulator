import assert from 'node:assert/strict'
import './localStorage'
import { MAP_HALF, buildFieldLayout } from '@/field/fieldMap'
import { newCourse, steerTo, unstick } from '@/field/autopilot'
import { seeded } from '@/components/3d/city/cityGeometry'
import type { MapId } from '@/field/missions'
import { fieldSolids, moveWalker, nearbySolids, signedDistance, type FieldSolids } from '@/field/solids'

/* Pilota automatico: da punti a caso raggiunge il bersaglio anche con auto, chioschi e tralicci sulla strada. `npm test` */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

/** Un mech di prova: larghezza come l'aria che il pilota automatico lascia (2 unità), 8 unità al secondo avanti, 5 di lato, 1,4 rad/s di virata. */
const MECH = { radius: 2, speed: 8, side: 5, turn: 1.4, step: 1 / 30, seconds: 150, arrive: 25 }

const free = (solids: FieldSolids, x: number, z: number, margin: number): boolean =>
  Math.abs(x) < MAP_HALF - 20 && Math.abs(z) < MAP_HALF - 20 && nearbySolids(solids, x, z, margin + 2).every((solid) => !solid.mech || signedDistance(solid, x, z) > margin)

/** Guida il mech di prova con le stesse funzioni del pilota automatico; `avoid` falso va dritto come prima. */
function drive(solids: FieldSolids, from: [number, number], goal: [number, number], avoid: boolean): boolean {
  let [x, z] = from
  const course = newCourse()
  let heading = Math.atan2(goal[0] - x, goal[1] - z)
  const out = { x: 0, z: 0 }
  for (let step = 0; step < MECH.seconds / MECH.step; step += 1) {
    const time = step * MECH.step
    const distance = Math.hypot(goal[0] - x, goal[1] - z)
    if (distance < MECH.arrive) return true
    const bearing = Math.atan2(goal[0] - x, goal[1] - z)
    const aim = avoid ? steerTo(solids, x, z, goal[0], goal[1], course, time) : bearing
    const error = Math.atan2(Math.sin(aim - heading), Math.cos(aim - heading))
    heading += Math.max(-1, Math.min(1, error * 2.2)) * MECH.turn * MECH.step
    const forward = Math.abs(error) < 0.8 ? 1 : 0
    const strafe = avoid ? unstick(course, x, z, time, forward !== 0) : 0
    const run = strafe !== 0 ? 1 : forward
    const dx = Math.sin(heading) * MECH.speed * run * MECH.step + Math.cos(heading) * -strafe * MECH.side * MECH.step
    const dz = Math.cos(heading) * MECH.speed * run * MECH.step + Math.sin(heading) * strafe * MECH.side * MECH.step
    moveWalker(solids, x, z, dx, dz, 0, out, MECH.radius, undefined, true)
    x = out.x
    z = out.z
  }
  return false
}

for (const map of ['district', 'industrial'] as MapId[]) {
  const solids = fieldSolids(buildFieldLayout(map))
  const random = seeded(map === 'district' ? 11 : 12)
  const pairs: Array<[[number, number], [number, number]]> = []
  while (pairs.length < 60) {
    const a: [number, number] = [(random() - 0.5) * 2 * (MAP_HALF - 30), (random() - 0.5) * 2 * (MAP_HALF - 30)]
    const angle = random() * Math.PI * 2
    const length = 80 + random() * 140
    const b: [number, number] = [a[0] + Math.sin(angle) * length, a[1] + Math.cos(angle) * length]
    if (free(solids, a[0], a[1], MECH.radius + 1) && free(solids, b[0], b[1], MECH.radius + 1)) pairs.push([a, b])
  }
  test(`${map}: il pilota automatico raggiunge il bersaglio da punti a caso, aggirando auto, chioschi e tralicci (almeno il 95%)`, () => {
    const reached = pairs.filter(([a, b]) => drive(solids, a, b, true)).length
    const straight = pairs.filter(([a, b]) => drive(solids, a, b, false)).length
    console.log(`  ${map}: ${reached}/60 aggirando, ${straight}/60 andando dritto`)
    assert.ok(reached >= 57, `${reached}/60`)
    assert.ok(reached > straight, 'aggirare serve: dritto è peggio')
  })
}
