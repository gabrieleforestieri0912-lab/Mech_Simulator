import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DEBRIS_MIXES, DEBRIS_SHAPES, buildDebrisGeometry, pickShape, type DebrisMix } from '@/field/debrisShapes'
import { DEBRIS_POOL, effects, halfHeight, resetEffects, spawnDebris, stepEffects } from '@/field/effects'

/* Detriti non rettangolari: forme, miscugli, serbatoio fisso e atterraggio: `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const NO_WIND = { direction: 0, speed: 0 }
const geometries = DEBRIS_SHAPES.map((shape) => buildDebrisGeometry(shape.id))

test('ci sono almeno sei forme diverse, ciascuna con il suo materiale', () => {
  assert.ok(DEBRIS_SHAPES.length >= 6)
  assert.equal(new Set(DEBRIS_SHAPES.map((shape) => shape.id)).size, DEBRIS_SHAPES.length)
  assert.deepEqual([...new Set(DEBRIS_SHAPES.map((shape) => shape.material))].sort(), ['concrete', 'glass', 'metal'])
  // Nessuna coppia di forme ha la stessa geometria.
  const prints = geometries.map((geometry) => {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute
    return `${position.count}:${Array.from(position.array.slice(0, 24), (value) => value.toFixed(3)).join(',')}`
  })
  assert.equal(new Set(prints).size, geometries.length)
})

test('nessuna forma è una scatola: tutte hanno facce oblique', () => {
  for (const [index, geometry] of geometries.entries()) {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
    assert.ok(position.count >= 18, `${DEBRIS_SHAPES[index].id}: troppo pochi triangoli`)
    let oblique = 0
    for (let i = 0; i < normal.count; i += 3) {
      const max = Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i)))
      if (max < 0.97) oblique += 1
    }
    assert.ok(oblique >= 2, `${DEBRIS_SHAPES[index].id}: solo facce allineate agli assi`)
  }
})

test('le geometrie sono deterministiche, finite e dentro il cubo unitario centrato', () => {
  for (const [index, geometry] of geometries.entries()) {
    const again = buildDebrisGeometry(DEBRIS_SHAPES[index].id)
    const a = geometry.getAttribute('position').array as Float32Array
    const b = again.getAttribute('position').array as Float32Array
    assert.deepEqual(Array.from(a), Array.from(b), `${DEBRIS_SHAPES[index].id}: cambia da una generazione all'altra`)
    again.dispose()
    assert.ok(a.every(Number.isFinite))
    const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute)
    const size = box.getSize(new THREE.Vector3())
    const centre = box.getCenter(new THREE.Vector3())
    for (const axis of ['x', 'y', 'z'] as const) {
      assert.ok(Math.abs(size[axis] - 1) < 1e-4, `${DEBRIS_SHAPES[index].id}: ${axis} non misura 1`)
      assert.ok(Math.abs(centre[axis]) < 1e-4)
    }
    assert.ok(geometry.getAttribute('uv') && geometry.getAttribute('normal'))
  }
})

test('i miscugli danno solo le forme del loro materiale, e il palazzo le ha tutte e tre', () => {
  const materialsOf = (mix: DebrisMix) => {
    const found = new Set<string>()
    for (let k = 0; k <= 1000; k += 1) found.add(DEBRIS_SHAPES[pickShape(mix, k / 1000)].material)
    return [...found].sort()
  }
  assert.deepEqual(materialsOf('concrete'), ['concrete'])
  assert.deepEqual(materialsOf('metal'), ['metal'])
  assert.deepEqual(materialsOf('building'), ['concrete', 'glass', 'metal'])
  assert.deepEqual(materialsOf('blast'), ['concrete', 'metal'])
  for (const mix of Object.keys(DEBRIS_MIXES) as DebrisMix[]) {
    assert.equal(DEBRIS_MIXES[mix].length, DEBRIS_SHAPES.length)
    assert.ok(Math.abs(DEBRIS_MIXES[mix].reduce((sum, weight) => sum + weight, 0) - 1) < 1e-9, `${mix}: i pesi non fanno 1`)
    for (let k = 0; k <= 200; k += 1) assert.ok(DEBRIS_MIXES[mix][pickShape(mix, k / 200)] > 0, `${mix}: scelta una forma con peso zero`)
  }
  // Ogni forma appare in qualche miscuglio, altrimenti sarebbe codice morto.
  for (let shape = 0; shape < DEBRIS_SHAPES.length; shape += 1) {
    assert.ok((Object.keys(DEBRIS_MIXES) as DebrisMix[]).some((mix) => DEBRIS_MIXES[mix][shape] > 0), `${DEBRIS_SHAPES[shape].id} non esce mai`)
  }
})

test('il serbatoio è fisso: migliaia di colpi non creano né perdono pezzi', () => {
  resetEffects()
  const pool = effects.debris.slice()
  const first = effects.debris[0]
  const origin = new THREE.Vector3(0, 2, 0)
  for (let k = 0; k < 40; k += 1) spawnDebris(origin, 100, 6, 0.6, { mix: 'building' })
  assert.equal(effects.debris.length, DEBRIS_POOL)
  assert.ok(effects.debris.every((piece, index) => piece === pool[index]), 'il serbatoio è stato ricreato')
  assert.equal(effects.debris[0], first)
  assert.ok(effects.debris.filter((piece) => piece.active).length <= DEBRIS_POOL)
  assert.equal(effects.debris.filter((piece) => piece.active).length, DEBRIS_POOL, 'pieno dopo 4000 pezzi')
})

test('un palazzo che crolla spezza pezzi di tutte le forme e dimensioni proporzionate alla forma', () => {
  resetEffects()
  spawnDebris(new THREE.Vector3(0, 3, 0), 400, 5, 0.7, { mix: 'building' })
  const seen = new Set(effects.debris.filter((piece) => piece.active).map((piece) => piece.shape))
  assert.equal(seen.size, DEBRIS_SHAPES.length, 'mancano forme nel crollo')
  const pipe = DEBRIS_SHAPES.findIndex((shape) => shape.id === 'pipe')
  for (const piece of effects.debris) {
    if (!piece.active || piece.shape !== pipe) continue
    assert.ok(piece.size.x > piece.size.y * 4 && piece.size.x > piece.size.z * 4, 'un tubo è lungo e sottile')
  }
  const pane = DEBRIS_SHAPES.findIndex((shape) => shape.id === 'pane')
  for (const piece of effects.debris) {
    if (piece.active && piece.shape === pane) assert.ok(piece.size.y < piece.size.x * 0.2, 'un vetro è un foglio')
  }
})

test('i pezzi cadono, rimbalzano e si adagiano senza mai scendere sotto terra', () => {
  resetEffects()
  spawnDebris(new THREE.Vector3(0, 6, 0), 300, 8, 0.8, { mix: 'building', life: 60 })
  const dt = 1 / 60
  let bounced = false
  for (let step = 0; step < 60 * 20; step += 1) {
    stepEffects(dt, NO_WIND)
    for (const piece of effects.debris) {
      if (!piece.active) continue
      assert.ok(Number.isFinite(piece.position.y) && Number.isFinite(piece.rotation.x))
      assert.ok(piece.position.y >= halfHeight(piece) - 1e-6, 'un pezzo è sotto terra')
      if (!piece.resting && piece.velocity.y > 0 && piece.position.y < 1) bounced = true
    }
  }
  assert.ok(bounced, 'nessun pezzo ha rimbalzato')
  const alive = effects.debris.filter((piece) => piece.active)
  assert.ok(alive.length > 250)
  for (const piece of alive) {
    assert.ok(piece.resting, 'dopo venti secondi tutto è fermo')
    assert.equal(piece.rotation.x, 0)
    assert.equal(piece.rotation.z, 0)
    assert.ok(Math.abs(piece.position.y - piece.size.y / 2) < 1e-6, 'adagiato sul terreno, né in aria né dentro')
  }
})

test('un pezzo che scade lascia il posto e il pezzo successivo riusa lo stesso oggetto', () => {
  resetEffects()
  spawnDebris(new THREE.Vector3(0, 1, 0), 5, 4, 0.4, { life: 1 })
  const used = effects.debris.filter((piece) => piece.active)
  assert.equal(used.length, 5)
  for (let step = 0; step < 200; step += 1) stepEffects(1 / 60, NO_WIND)
  assert.equal(effects.debris.filter((piece) => piece.active).length, 0)
  spawnDebris(new THREE.Vector3(0, 1, 0), 1, 4, 0.4)
  assert.equal(effects.debris.filter((piece) => piece.active).length, 1)
  resetEffects()
})
