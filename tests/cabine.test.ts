import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHASSIS_PARTS } from '@/data/partsCatalog'
import table from '@/assets/models/cabine.json'

/* Cabine: ogni telaio ha la sua, con tutti i pezzi, gli strumenti al loro posto e un peso che regge anche la grafica integrata. */

type Frame = { position: number[] }
const layouts = table as unknown as Record<string, Record<string, Frame>>
const file = readFileSync('src/assets/models/cabine.glb')
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number }[] }[]; accessors: { count: number }[]; nodes: { name: string; scale: number[] }[] }
const triangles = new Map(gltf.meshes.map(({ name, primitives }) => [name, gltf.accessors[primitives[0].indices].count / 3]))

for (const { id } of CHASSIS_PARTS) {
  const layout = layouts[id]
  assert.ok(layout, `${id} non ha una cabina`)
  for (const part of ['', '-luci', '-carte', '-allarme']) assert.ok(triangles.has(id + part), `manca ${id}${part}`)
  assert.ok(triangles.get(id)! <= 60_000, `${id}: ${triangles.get(id)} triangoli`)
  // Gli schermi si leggono a occhi dritti: campo di 68 gradi in altezza, 16:9.
  for (const name of ['condition', 'navigation', 'armament', 'fuel', 'speed']) {
    const [x, y, z] = layout[name].position
    assert.ok(z > 0.4 && Math.abs(x / z) < 1.15 && Math.abs(y / z) < 0.66, `${id}: ${name} fuori vista`)
    assert.ok(Math.hypot(x, y) / z > 0.2126, `${id}: ${name} davanti al mirino`) // dodici gradi
  }
}
assert.equal(new Set(CHASSIS_PARTS.map(({ id }) => triangles.get(id))).size, CHASSIS_PARTS.length, 'due telai hanno la stessa cabina')
for (const kind of ['moderna', 'leva', 'staffa']) for (const side of ['sx', 'dx']) assert.ok(triangles.has(`cloche-${kind}-${side}`))
for (const name of ['lancetta', 'pale', 'piastrine']) assert.ok(triangles.has(name))
assert.ok(gltf.nodes.every(({ scale }) => scale[0] === 2.5), 'la scala del file non è più MODEL_SCALE')
assert.ok(file.length <= 8 * 1024 * 1024, `cabine.glb pesa ${file.length} byte`)
console.log(`ok  ${CHASSIS_PARTS.length} cabine, una per telaio`)
