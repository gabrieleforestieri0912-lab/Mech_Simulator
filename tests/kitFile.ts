import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Kit } from '@/components/3d/field/kit'

/** I modelli di `arredi.glb` letti da disco, come li dà `useGLTF` a schermo. */
export async function readKit(): Promise<Kit> {
  const bytes = readFileSync('src/assets/models/arredi.glb')
  // Il caricatore cerca `self`, che in Node non c'è.
  Object.assign(globalThis, { self: globalThis })
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
  return Object.fromEntries(scene.children.map((node) => [node.name, node]))
}
