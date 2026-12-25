// Vertici più leggeri (KHR_mesh_quantization, letto da three.js senza decodificatori): node comprimi.mjs <in.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions'

const [src, dst] = process.argv.slice(2)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(src)
doc.createExtension(KHRMeshQuantization).setRequired(true)

/** Riscrive l'attributo con un tipo intero normalizzato. */
function pack(attribute, Type, max) {
  const from = attribute.getArray()
  const scale = attribute.getNormalized() ? (from instanceof Uint16Array ? 65535 : 255) : 1
  attribute.setArray(Type.from(from, (v) => Math.round((v / scale) * max))).setNormalized(true)
}
const seen = new Set()
for (const mesh of doc.getRoot().listMeshes())
  for (const prim of mesh.listPrimitives()) {
    const once = (name) => { const a = prim.getAttribute(name); if (!a || seen.has(a)) return null; seen.add(a); return a }
    const normal = once('NORMAL'), color = once('COLOR_0'), uv = once('TEXCOORD_0')
    if (normal) pack(normal, Int8Array, 127)
    if (color) pack(color, Uint8Array, 255)
    // Le UV che escono da 0-1 (texture ripetute) restano in virgola mobile.
    if (uv && uv.getArray().every((v) => v >= 0 && v <= 1)) pack(uv, Uint16Array, 65535)
  }
await io.write(dst, doc)
