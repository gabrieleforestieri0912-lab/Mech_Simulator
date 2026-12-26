// Le cabine sono tante e fitte di pezzi: vertici riordinati e compressi con meshopt, che `useGLTF` sa già leggere. node cabine_comprimi.mjs <in.glb> <out.glb>
import { statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer'

const [src, dst] = process.argv.slice(2)
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(src)
for (const mesh of doc.getRoot().listMeshes())
  for (const prim of mesh.listPrimitives()) {
    const indices = new Uint32Array(prim.getIndices().getArray())
    const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true)
    prim.getIndices().setArray(count <= 65535 ? new Uint16Array(indices) : indices)
    for (const attribute of prim.listAttributes()) {
      const from = attribute.getArray()
      const size = attribute.getElementSize()
      const to = new from.constructor(count * size)
      for (let i = 0; i < remap.length; i += 1) if (remap[i] !== 0xffffffff) to.set(from.subarray(i * size, (i + 1) * size), remap[i] * size)
      attribute.setArray(to)
    }
  }
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
await io.write(dst, doc)
console.log(dst, Math.round(statSync(src).size / 1024), '->', Math.round(statSync(dst).size / 1024), 'KB')
