import assert from 'node:assert/strict'
import test from 'node:test'
import { buildingWalls } from '@/components/3d/field/buildingWalls'
import { FAR, carModels, carTemplate } from '@/components/3d/field/vehicles'
import { box, hideSolids, mergeSolids } from '@/components/3d/staticGeometry'
import { LINTEL, OPENING_FROM, OPENING_TO, openingsOf, wallsOf, type BuildingPlan } from '@/field/buildingPlan'
import { buildFieldLayout } from '@/field/fieldMap'

/* Palazzi da vicino, armi appostate e caricamento a distanza, parte pura (niente canvas): `npm test`. */

const layout = buildFieldLayout('district')
const plans = layout.footprints.flatMap((print) => (print.plan ? [print.plan] : [])) as BuildingPlan[]

test('i vani delle finestre stanno dentro il muro, sotto la sua cima', () => {
  assert.ok(plans.length > 20, `${plans.length} palazzi`)
  let count = 0
  for (const plan of plans) {
    for (const wall of wallsOf(plan)) {
      for (const { cell, row } of openingsOf(plan, wall)) {
        count += 1
        const [a, b] = [cell + OPENING_FROM, cell + OPENING_TO]
        assert.ok(a > wall.from && b < wall.to, 'fuori dal muro')
        for (const panel of wall.panels) if (panel.to > a && panel.from < b) assert.ok(panel.h > row + LINTEL, 'sopra la cima spezzata')
      }
    }
  }
  assert.ok(count > 1000, `${count} vani`)
})

test('i muri con i vani veri hanno solo numeri finiti e restano nella pianta', () => {
  for (const plan of plans) {
    const { walls, rough } = buildingWalls(plan)
    for (const geometry of [walls, rough]) {
      const { array } = geometry.attributes.position
      assert.ok(array.length > 0 && array.every(Number.isFinite), 'posizioni')
      geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox!
      assert.ok(min.x > plan.x - plan.w / 2 - 1 && max.x < plan.x + plan.w / 2 + 1 && min.z > plan.z - plan.d / 2 - 1 && max.z < plan.z + plan.d / 2 + 1, 'pianta')
      assert.ok(max.y < plan.full + 2, 'altezza')
    }
  }
})

test('ogni arma appostata sta in un vano che esiste o su un tetto', () => {
  assert.ok(layout.emplacements.length >= 8, `${layout.emplacements.length} posti`)
  for (const spot of layout.emplacements) {
    const print = layout.footprints[spot.footprint]
    const plan = print.plan!
    assert.ok(Math.abs(spot.x - plan.x) <= plan.w / 2 + 0.5 && Math.abs(spot.z - plan.z) <= plan.d / 2 + 0.5 && spot.y >= 0, 'sul suo palazzo')
    if (spot.place !== 'window') continue
    const { alongX, side, cell, row } = spot.opening!
    const wall = wallsOf(plan).find((item) => item.alongX === alongX && item.side === side)!
    assert.ok(openingsOf(plan, wall).some((opening) => opening.cell === cell && opening.row === row), 'vano')
  }
})

test('i solidi nascosti tornano identici', () => {
  const geometry = mergeSolids([0, 1, 2, 3].map((k) => box([1, 1, 1], [k * 2, 0, 0], '#888888')))
  const before = geometry.index!.array.slice()
  hideSolids(geometry, 1, 3, true)
  const live = geometry.index!.array.filter((_, i) => i % 3 === 0 && new Set(geometry.index!.array.slice(i, i + 3)).size === 3).length
  assert.equal(live, before.length / 3 / 2, 'metà dei triangoli')
  hideSolids(geometry, 1, 3, false)
  assert.deepEqual(geometry.index!.array, before)
})

test('da lontano ogni auto costa poche decine di triangoli e tiene l\'ingombro', () => {
  for (const model of carModels()) {
    const [far, near] = [carTemplate(model, FAR), carTemplate(model, 0)]
    assert.ok(far.triangles <= 60, `${model}: ${far.triangles}`)
    const top = (positions: ArrayLike<number>) => Array.from(positions).reduce((high, value, i) => (i % 3 === 1 ? Math.max(high, value) : high), 0)
    assert.ok(Math.abs(top(far.position) - top(near.position)) < 0.15, `${model}: altezza ${top(far.position)} e ${top(near.position)}`)
  }
})
