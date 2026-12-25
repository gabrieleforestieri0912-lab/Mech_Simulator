import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import kitUrl from '@/assets/models/weapons.glb?inline'
import type { MechaMaterials } from '../materials'

/* Pezzi componibili delle armi (`tools/modelli/blender/armi.py`): sola forma, le vernici le mette la livrea. */

useGLTF.preload(kitUrl)

/** Tratto di canna che si allunga: prima e dopo, attacchi e bocca tengono la loro misura. */
const STRETCH = [0.2, 0.88] as const

export interface KitMesh {
  slot: keyof MechaMaterials
  geometry: THREE.BufferGeometry
}

const cache = new Map<string, KitMesh[]>()

/** Dal formato compatto del file a quello che il batch fonde; una canna lunga 1 diventa lunga `length`. */
function unpack(source: THREE.BufferGeometry, length: number): THREE.BufferGeometry {
  const { position, normal, color } = source.attributes
  const count = position.count
  const at = new Float32Array(count * 3)
  const facing = new Float32Array(count * 3)
  const tone = new Float32Array(count * 3)
  const [from, to] = STRETCH
  for (let i = 0; i < count; i += 1) {
    const z = position.getZ(i)
    const along = z <= from ? z : z >= to ? z + length - 1 : from + ((z - from) * (to - from + length - 1)) / (to - from)
    at.set([position.getX(i), position.getY(i), along], i * 3)
    facing.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 3)
    // Nel file sta dimezzato: oltre 1 è uno spigolo che si scrosta, sotto è un giunto unto.
    tone.fill(color.getX(i) * 2, i * 3, i * 3 + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(facing, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3))
  geometry.setIndex(source.index)
  return geometry
}

/** Le mesh di un pezzo del kit, una per vernice. */
export function useWeaponPiece(name: string, length = 1): KitMesh[] {
  const { nodes } = useGLTF(kitUrl)
  const key = `${name}:${length}`
  let piece = cache.get(key)
  if (!piece) {
    piece = []
    nodes[name]?.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) piece?.push({ slot: (mesh.material as THREE.Material).name as KitMesh['slot'], geometry: unpack(mesh.geometry, length) })
    })
    cache.set(key, piece)
  }
  return piece
}
