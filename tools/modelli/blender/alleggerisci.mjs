// Come `comprimi.mjs`, senza pacchetti da installare: colori a 8 bit e normali a 8 bit (KHR_mesh_quantization). node alleggerisci.mjs <in.glb> <out.glb>
import { readFileSync, writeFileSync } from 'node:fs'

const [src, dst] = process.argv.slice(2)
const file = readFileSync(src)
const jsonSize = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + jsonSize).toString())
const bin = file.subarray(28 + jsonSize)
const READ = { 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5126: ['readFloatLE', 4, 1] }
const WIDTH = { VEC2: 2, VEC3: 3, VEC4: 4 }
const pack = new Map()
for (const { primitives } of gltf.meshes) for (const { attributes } of primitives) {
  if (attributes.NORMAL !== undefined) pack.set(attributes.NORMAL, 127)
  if (attributes.COLOR_0 !== undefined) pack.set(attributes.COLOR_0, 255)
}
const chunks = []
let size = 0
const put = (data) => {
  const at = size
  chunks.push(data, Buffer.alloc((4 - (data.length % 4)) % 4))
  size += Math.ceil(data.length / 4) * 4
  return at
}
const views = gltf.bufferViews.map(() => null)
gltf.accessors.forEach((accessor, index) => {
  const view = gltf.bufferViews[accessor.bufferView]
  const max = pack.get(index)
  if (!max) return
  const [read, bytes, unit] = READ[accessor.componentType]
  const n = WIDTH[accessor.type]
  const out = Buffer.alloc(accessor.count * 4)
  const from = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  for (let i = 0; i < accessor.count; i += 1) for (let k = 0; k < n; k += 1) {
    const v = Math.max(-1, Math.min(1, bin[read](from + i * (view.byteStride ?? n * bytes) + k * bytes) / unit))
    out[max === 127 ? 'writeInt8' : 'writeUInt8'](Math.round(v * max), i * 4 + k)
  }
  views[accessor.bufferView] = { buffer: 0, byteOffset: put(out), byteLength: out.length, byteStride: 4, target: 34962 }
  delete accessor.byteOffset; delete accessor.min; delete accessor.max
  accessor.componentType = max === 127 ? 5120 : 5121
  accessor.normalized = true
})
gltf.bufferViews.forEach((view, index) => {
  if (!views[index]) views[index] = { ...view, byteOffset: put(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)) }
})
gltf.bufferViews = views
gltf.buffers = [{ byteLength: size }]
for (const key of ['extensionsUsed', 'extensionsRequired']) gltf[key] = [...new Set([...(gltf[key] ?? []), 'KHR_mesh_quantization'])]
let json = Buffer.from(JSON.stringify(gltf))
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
const head = Buffer.alloc(20)
head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + size, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16)
const mid = Buffer.alloc(8)
mid.writeUInt32LE(size); mid.write('BIN\0', 4)
writeFileSync(dst, Buffer.concat([head, json, mid, ...chunks]))
console.log(dst, Math.round(file.length / 1024), '->', Math.round((28 + json.length + size) / 1024), 'KB')
