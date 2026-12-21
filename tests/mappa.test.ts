import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildGroundGeometry, GROUND_STYLE, groundTint } from '@/components/3d/field/groundTextures'
import { carModels, carTemplate, carVariants, mergeCars, paintFor, placeHash, type CarPlacement } from '@/components/3d/field/vehicles'
import { CAR_MODELS } from '@/field/fieldMap'
import { MAPS } from '@/field/missions'
import { WORLD_SCALE } from '@/lib/scale'

/* Pavimento e auto della mappa, parte pura (niente canvas): `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

/** Triangoli di un'auto che hanno quel colore fisso. */
function trianglesColoured(model: string, variant: number, hex: string): number {
  const template = carTemplate(model, variant)
  const wanted = new THREE.Color(hex)
  let count = 0
  for (let tri = 0; tri < template.triangles; tri += 1) {
    const i = tri * 3
    if (template.paint[i] > 0) continue
    if (Math.abs(template.color[i * 3] - wanted.r) + Math.abs(template.color[i * 3 + 1] - wanted.g) + Math.abs(template.color[i * 3 + 2] - wanted.b) < 0.01) count += 1
  }
  return count
}

function extent(model: string, variant: number): { min: number[]; max: number[] } {
  const { position } = carTemplate(model, variant)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < position.length; i += 1) {
    min[i % 3] = Math.min(min[i % 3], position[i])
    max[i % 3] = Math.max(max[i % 3], position[i])
  }
  return { min, max }
}

test('ogni modello dell\'elenco della mappa ha il suo disegno, e nessuno ne manca', () => {
  assert.deepEqual([...carModels()].sort(), [...CAR_MODELS].sort())
  for (const model of CAR_MODELS) assert.ok(carVariants(model) >= 1, model)
})

test('le auto sono ben fatte: numeri validi, normali unitarie, ruote a terra, misure da auto vere', () => {
  for (const model of CAR_MODELS) {
    for (let variant = 0; variant < carVariants(model); variant += 1) {
      const template = carTemplate(model, variant)
      const label = `${model}#${variant}`
      assert.equal(template.position.length, template.triangles * 9, label)
      for (const value of [...template.position, ...template.normal, ...template.color, ...template.paint]) assert.ok(Number.isFinite(value), `${label}: valore non valido`)
      for (let i = 0; i < template.normal.length; i += 3) assert.ok(Math.abs(Math.hypot(template.normal[i], template.normal[i + 1], template.normal[i + 2]) - 1) < 1e-4, `${label}: normale non unitaria`)
      const { min, max } = extent(model, variant)
      assert.ok(Math.abs(min[1]) < 0.01, `${label}: le ruote non toccano terra (${min[1]})`)
      const length = (max[2] - min[2]) * WORLD_SCALE
      const width = (max[0] - min[0]) * WORLD_SCALE
      const height = (max[1] - min[1]) * WORLD_SCALE
      assert.ok(length > 3.4 && length < 6.2, `${label}: lunga ${length.toFixed(2)} m`)
      assert.ok(width > 1.5 && width < 2.3, `${label}: larga ${width.toFixed(2)} m`)
      assert.ok(height > 1.1 && height < 3, `${label}: alta ${height.toFixed(2)} m`)
      // Il muso sta davanti, in +z: la targa e i fari non sono dalla parte sbagliata, e l'auto è centrata sulla sua pianta.
      assert.ok(Math.abs((max[0] + min[0]) / 2) < 0.05 && Math.abs((max[2] + min[2]) / 2) < 0.3, `${label}: non centrata`)
    }
  }
})

test('più dettaglio delle vecchie auto, ma entro lo stesso costo: meno di 340 triangoli in media, mai oltre 450', () => {
  // Le auto della mappa: ottanta su cento sono auto (sette modelli), venti furgoni, pick-up e fuoristrada (tre modelli), e ogni variante pesa uguale.
  let weighted = 0
  for (const model of CAR_MODELS) {
    const share = CAR_MODELS.indexOf(model) < 7 ? 0.8 / 7 : 0.2 / 3
    let sum = 0
    const variants = carVariants(model)
    for (let variant = 0; variant < variants; variant += 1) {
      const triangles = carTemplate(model, variant).triangles
      assert.ok(triangles <= 450, `${model}#${variant}: ${triangles} triangoli`)
      sum += triangles
    }
    weighted += (share * sum) / variants
  }
  assert.ok(weighted < 340, `${weighted.toFixed(0)} triangoli in media`)
})

test('le parti riconoscibili ci sono: ruote con il battistrada, fari davanti e dietro, vetri', () => {
  for (const model of CAR_MODELS) {
    // Quattro ruote a dieci tasselli, due triangoli l'uno, nei due toni del battistrada.
    const tread = trianglesColoured(model, 0, '#161617') + trianglesColoured(model, 0, '#272729')
    assert.ok(tread >= 80, `${model}: ${tread} triangoli di battistrada`)
    assert.ok(trianglesColoured(model, 0, '#d7d3bf') >= 4, `${model}: mancano i fari`)
    assert.ok(trianglesColoured(model, 0, '#8a1f1a') >= 4, `${model}: mancano i fanali`)
    assert.ok(trianglesColoured(model, 0, '#1b242c') >= 8, `${model}: mancano i vetri`)
    assert.ok(trianglesColoured(model, 0, '#8e8f8c') >= 40, `${model}: mancano i cerchi`)
  }
  // Il pick-up ha il cassone: con il carico è più pesante e più alto che vuoto; il telone lo copre.
  const empty = carTemplate('car-pickup', 0)
  for (let variant = 1; variant < carVariants('car-pickup'); variant += 1) assert.ok(carTemplate('car-pickup', variant).triangles > empty.triangles, `pick-up con carico ${variant}`)
  assert.ok(trianglesColoured('car-minivan', 0, '#c9c5b8') >= 2, 'il furgone ha la fascia sul fianco')
})

test('mettere un\'auto nella mappa: posto, giro, vernice e bruciatura', () => {
  const red = new THREE.Color('#ff0000')
  const place = (over: Partial<CarPlacement>): THREE.BufferGeometry => mergeCars([{ model: 'car-sedan', variant: 0, x: 10, z: -4, yaw: 0, paint: red, tone: 1, ...over }])
  const bounds = (geometry: THREE.BufferGeometry) => {
    geometry.computeBoundingBox()
    return geometry.boundingBox as THREE.Box3
  }
  const straight = bounds(place({}))
  const turned = bounds(place({ yaw: Math.PI / 2 }))
  // Girata di un quarto di giro, la lunghezza diventa larghezza attorno allo stesso centro.
  assert.ok(Math.abs(straight.getSize(new THREE.Vector3()).z - turned.getSize(new THREE.Vector3()).x) < 1e-3)
  assert.ok(Math.abs(straight.getCenter(new THREE.Vector3()).x - 10) < 0.2 && Math.abs(straight.getCenter(new THREE.Vector3()).z + 4) < 0.5)
  const normals = place({ yaw: 1.1 }).attributes.normal
  for (let i = 0; i < normals.count; i += 1) assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-4)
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
  const two = mergeCars([
    { model: 'car-sedan', variant: 0, x: 0, z: 0, yaw: 0, paint: red, tone: 1 },
    { model: 'car-pickup', variant: 2, x: 8, z: 0, yaw: 0.4, paint: red, tone: 1 }
  ])
  assert.equal(two.attributes.position.count, (carTemplate('car-sedan', 0).triangles + carTemplate('car-pickup', 2).triangles) * 3)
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

test('il terreno: una superficie diversa per ogni mappa', () => {
  for (const map of Object.keys(MAPS)) assert.ok(GROUND_STYLE[map as keyof typeof MAPS], map)
  assert.notEqual(GROUND_STYLE.district, GROUND_STYLE.industrial)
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
