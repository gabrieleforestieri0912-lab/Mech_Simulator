import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildGroundGeometry, groundTint } from '@/components/3d/field/groundTextures'
import { withModels, type Kit } from '@/components/3d/field/kit'
import { FAR, carModels, carVariants, mergeCars, paintFor, placeHash, type CarPlacement } from '@/components/3d/field/vehicles'
import { mergeSolids } from '@/components/3d/staticGeometry'
import { CAR_MODELS, buildFieldLayout, targetSolids } from '@/field/fieldMap'
import { WORLD_SCALE } from '@/lib/scale'
import { readKit } from './kitFile'

/* Pavimento, arredi e auto della mappa, parte pura (niente canvas): `npm test`. */

const kit: Kit = {}
const ready = readKit().then((models) => Object.assign(kit, models))

function test(name: string, run: () => void): void {
  void ready.then(() => {
    run()
    console.log(`ok - ${name}`)
  })
}

const GREY = new THREE.Color('#808080')
const oneCar = (model: string, variant: number, over: Partial<CarPlacement> = {}): THREE.BufferGeometry => mergeCars(kit, [{ model, variant, x: 0, z: 0, yaw: 0, paint: GREY, tone: 1, ...over }])
const triangles = (geometry: THREE.BufferGeometry): number => geometry.index!.count / 3

function extent(geometry: THREE.BufferGeometry): THREE.Box3 {
  geometry.computeBoundingBox()
  return geometry.boundingBox!
}

function sound(geometry: THREE.BufferGeometry, label: string): void {
  for (const key of ['position', 'normal', 'color']) assert.ok(geometry.attributes[key].array.every(Number.isFinite), `${label}: ${key} non valido`)
  const normal = geometry.attributes.normal
  for (let i = 0; i < normal.count; i += 1) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, `${label}: normale non unitaria`)
}

test('ogni scatola della pianta ha il suo modello, e il modello sta dove sta la scatola', () => {
  for (const map of ['district', 'industrial'] as const) {
    const props = buildFieldLayout(map).blocks.flatMap((block) => block.props)
    const kinds = new Map(props.map((solid) => [solid.model, solid]))
    assert.ok(kinds.size > 30 && !kinds.has(undefined), `${kinds.size} modelli`)
    for (const [name, solid] of [...kinds, ['bersaglio', targetSolids()[0]] as const]) for (const light of [false, true]) {
      const { width, height, depth } = (solid.geometry as THREE.BoxGeometry).parameters
      const geometry = mergeSolids(withModels(kit, [{ ...solid, position: [0, height / 2, 0], rotation: undefined }], light))
      sound(geometry, name!)
      const { min, max } = extent(geometry)
      // Può sporgere (rami, bracci, gronde), ma riempie la sua scatola e poggia sulla sua base.
      assert.ok(max.x - min.x > width * 0.75 && max.z - min.z > depth * 0.3 && (height < 0.05 || max.y - Math.max(0, min.y) > height * 0.4), `${name}: più piccolo della sua scatola`)
      assert.ok(min.x < 0 && max.x > 0 && min.z < 0 && max.z > 0, `${name}: fuori centro`)
    }
  }
})

test('fondere due volte gli stessi solidi dà la stessa geometria: cambiare qualità non smonta i palazzi', () => {
  const { facades } = buildFieldLayout('district').blocks[0]
  const [first, second] = [mergeSolids(facades), mergeSolids(facades)]
  for (const key of ['position', 'color']) assert.deepEqual(second.attributes[key].array, first.attributes[key].array, key)
})

test('un gruppo senza solidi (il perimetro non ha facciate né auto) dà una geometria vuota ma valida', () => {
  for (const geometry of [mergeSolids([]), mergeCars(kit, [])]) {
    assert.equal(geometry.index!.count, 0)
    geometry.computeBoundingSphere()
    assert.equal(geometry.boundingSphere!.radius, 0)
  }
})

test('la mappa intera resta sotto il suo tetto di triangoli', () => {
  for (const map of ['district', 'industrial'] as const) {
    const cost = new Map<string, number>()
    let sum = 0
    for (const { model } of buildFieldLayout(map).blocks.flatMap((block) => block.props)) {
      if (!cost.has(model!)) {
        let count = 0
        kit[model!].traverse((child) => child instanceof THREE.Mesh && (count += triangles(child.geometry)))
        cost.set(model!, count)
      }
      sum += cost.get(model!)!
    }
    assert.ok(sum < 1_350_000, `${map}: ${sum} triangoli`)
  }
})

test('ogni modello dell\'elenco della mappa ha il suo disegno, e nessuno ne manca', () => {
  assert.deepEqual([...carModels()].sort(), [...CAR_MODELS].sort())
  for (const model of CAR_MODELS) assert.ok(carVariants(model) >= 1, model)
})

test('le auto sono ben fatte: numeri validi, normali unitarie, ruote a terra, misure da auto vere', () => {
  for (const model of CAR_MODELS) {
    for (let variant = FAR; variant < carVariants(model); variant += 1) {
      const label = `${model}#${variant}`
      const geometry = oneCar(model, variant)
      sound(geometry, label)
      const { min, max } = extent(geometry)
      assert.ok(Math.abs(min.y) < 0.02, `${label}: le ruote non toccano terra (${min.y})`)
      const [width, height, length] = [max.x - min.x, max.y - min.y, max.z - min.z].map((value) => value * WORLD_SCALE)
      assert.ok(length > 3.4 && length < 6.2, `${label}: lunga ${length.toFixed(2)} m`)
      assert.ok(width > 1.5 && width < 2.3, `${label}: larga ${width.toFixed(2)} m`)
      assert.ok(height > 1.05 && height < 3, `${label}: alta ${height.toFixed(2)} m`)
      assert.ok(Math.abs(max.x + min.x) < 0.1 && Math.abs(max.z + min.z) < 0.6, `${label}: non centrata`)
      // Da vicino ha vetri, ruote e carico; da lontano sono centinaia insieme.
      assert.ok(triangles(geometry) <= (variant === FAR ? 130 : 4600), `${label}: ${triangles(geometry)} triangoli`)
    }
  }
})

test('il pick-up carico è più pesante di quello vuoto', () => {
  const empty = triangles(oneCar('car-pickup', 0))
  for (let variant = 1; variant < carVariants('car-pickup'); variant += 1) assert.ok(triangles(oneCar('car-pickup', variant)) > empty, `carico ${variant}`)
})

test('mettere un\'auto nella mappa: posto, giro, vernice e bruciatura', () => {
  const red = new THREE.Color('#ff0000')
  const place = (over: Partial<CarPlacement>): THREE.BufferGeometry => oneCar('car-sedan', 0, { x: 10, z: -4, paint: red, ...over })
  const straight = extent(place({}))
  const turned = extent(place({ yaw: Math.PI / 2 }))
  // Girata di un quarto di giro, la lunghezza diventa larghezza attorno allo stesso centro.
  assert.ok(Math.abs(straight.getSize(new THREE.Vector3()).z - turned.getSize(new THREE.Vector3()).x) < 1e-3)
  assert.ok(Math.abs(straight.getCenter(new THREE.Vector3()).x - 10) < 0.2 && Math.abs(straight.getCenter(new THREE.Vector3()).z + 4) < 0.5)
  const normals = place({ yaw: 1.1 }).attributes.normal
  for (let i = 0; i < normals.count; i += 1) assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-3)
  // La vernice prende la tinta scelta (rossa: il canale rosso domina) e le gomme restano nere.
  const colour = place({}).attributes.color
  let reddish = 0
  let darkRubber = 0
  for (let i = 0; i < colour.count; i += 1) {
    if (colour.getX(i) > 0.3 && colour.getY(i) < 0.05) reddish += 1
    if (colour.getX(i) < 0.03 && colour.getY(i) < 0.03 && colour.getZ(i) < 0.03) darkRubber += 1
  }
  assert.ok(reddish > 50, `${reddish} vertici rossi`)
  assert.ok(darkRubber > 100, `${darkRubber} vertici di gomma`)
  const sum = (geometry: THREE.BufferGeometry): number => Array.from(geometry.attributes.color.array).reduce((total, value) => total + value, 0)
  assert.ok(Math.abs(sum(place({ tone: 0.22 })) / sum(place({})) - 0.22) < 1e-4, 'un\'auto bruciata è al 22% della luce')
  // Più auto, una geometria: i vertici si sommano.
  const two = mergeCars(kit, [
    { model: 'car-sedan', variant: 0, x: 0, z: 0, yaw: 0, paint: red, tone: 1 },
    { model: 'car-pickup', variant: 2, x: 8, z: 0, yaw: 0.4, paint: red, tone: 1 }
  ])
  assert.equal(triangles(two), triangles(oneCar('car-sedan', 0)) + triangles(oneCar('car-pickup', 2)))
})

test('la scelta dell\'auto dipende solo dal posto: stabile, varia da un\'auto all\'altra', () => {
  for (let i = 0; i < 200; i += 1) {
    const value = placeHash(i * 7.3, -i * 2.1, 3)
    assert.ok(value >= 0 && value < 1)
    assert.equal(value, placeHash(i * 7.3, -i * 2.1, 3))
  }
  const paints = new Set<string>()
  for (let i = 0; i < 100; i += 1) paints.add(paintFor(i * 11.7, i * 3.3).getHexString())
  assert.ok(paints.size > 20, `${paints.size} vernici diverse su 100 auto`)
  const variants = new Set<number>()
  for (let i = 0; i < 100; i += 1) variants.add(Math.floor(placeHash(i * 5.1, i * 9.7, 3) * carVariants('car-pickup')))
  assert.equal(variants.size, carVariants('car-pickup'))
})

test('la tinta a grande scala: in un intervallo stretto, stabile, e cambia da un posto all\'altro', () => {
  let min = Infinity
  let max = -Infinity
  const seen = new Set<string>()
  for (let x = -280; x <= 280; x += 7) {
    for (let z = -280; z <= 280; z += 7) {
      const tint = groundTint(x, z)
      assert.deepEqual(tint, groundTint(x, z))
      for (const channel of tint) {
        assert.ok(channel > 0.8 && channel < 1.2, `${channel}`)
        min = Math.min(min, channel)
        max = Math.max(max, channel)
      }
      seen.add(tint[1].toFixed(2))
    }
  }
  assert.ok(max - min > 0.12, `varia solo di ${(max - min).toFixed(3)}`)
  assert.ok(seen.size > 15)
  // Liscia: due punti vicini hanno quasi la stessa tinta, così il piano non fa a scacchi.
  for (let x = -100; x < 100; x += 5) assert.ok(Math.abs(groundTint(x, 30)[1] - groundTint(x + 1, 30)[1]) < 0.02)
})

test('il piano del terreno: piatto, della misura giusta, con la tinta in ogni vertice', () => {
  const span = 560
  const geometry = buildGroundGeometry(span)
  const position = geometry.attributes.position
  const color = geometry.attributes.color
  assert.equal(color.count, position.count)
  let reach = 0
  for (let i = 0; i < position.count; i += 1) {
    assert.ok(Math.abs(position.getY(i)) < 1e-6)
    reach = Math.max(reach, Math.abs(position.getX(i)), Math.abs(position.getZ(i)))
  }
  assert.ok(Math.abs(reach - span / 2) < 1e-6)
  // Rivolto verso l'alto.
  const normal = geometry.attributes.normal
  for (let i = 0; i < normal.count; i += 1) assert.ok(normal.getY(i) > 0.99)
  // Celle da una decina di unità: qualche migliaio di triangoli, non decine di migliaia.
  assert.ok(position.count < 8000, `${position.count} vertici`)
})
