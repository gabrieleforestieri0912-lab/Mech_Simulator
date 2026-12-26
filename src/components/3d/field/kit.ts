import * as THREE from 'three'
import { WORLD_SCALE } from '@/lib/scale'
import { wettable } from '@/lib/weather'
import { useQualityStore } from '@/store/useQualityStore'
import type { Vec3 } from '@/types/mecha'
import type { Solid } from '../staticGeometry'
import { NOISE } from '../surfaces'

/* ============================================================================
 * Arredi e auto della mappa, dai modelli di Blender (`arredi.py`, `auto_civili.py`)
 * La pianta è fatta di scatole (`fieldMap.ts`): quelle con un `model` a schermo
 * diventano il modello, portato alle misure della scatola. Collisioni, impronte
 * e indici dei solidi restano quelli delle scatole, e le prove non aprono il file.
 * ========================================================================== */

/** I nodi di `arredi.glb`, come li dà `useGLTF`. */
export type Kit = Record<string, THREE.Object3D>

interface Piece {
  position: Float32Array
  normal: Float32Array
  color: Float32Array
  index: Uint32Array
  /** Da questo vertice in poi il colore è una tinta da moltiplicare; prima è già quello giusto. */
  tinted: number
  /** Le misure della scatola che il modello sostituisce. */
  size: Vec3 | undefined
}

const pieces = new WeakMap<THREE.Object3D, Piece>()

/** Le parti di un modello (materiale `fisso` e `tinta`) messe in fila. */
function pieceOf(kit: Kit, name: string): Piece {
  const node = kit[name]
  if (!node) throw new Error(`arredi.glb: manca il modello ${name}`)
  const known = pieces.get(node)
  if (known) return known
  const meshes: THREE.Mesh[] = []
  node.traverse((child) => child instanceof THREE.Mesh && meshes.push(child))
  const isTint = (mesh: THREE.Mesh): boolean => (mesh.material as THREE.Material).name === 'tinta'
  meshes.sort((a, b) => Number(isTint(a)) - Number(isTint(b)))
  const count = meshes.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count, 0)
  const piece: Piece = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), index: Uint32Array.from([]), tinted: count, size: node.userData.misura as Vec3 | undefined }
  const index: number[] = []
  let at = 0
  for (const { geometry, material } of meshes) {
    if ((material as THREE.Material).name === 'tinta') piece.tinted = Math.min(piece.tinted, at)
    for (const key of ['position', 'normal', 'color'] as const) {
      const source = geometry.attributes[key]
      for (let i = 0; i < source.count; i += 1) piece[key].set([source.getX(i), source.getY(i), source.getZ(i)], (at + i) * 3)
    }
    for (const vertex of geometry.index!.array) index.push(at + vertex)
    at += geometry.attributes.position.count
  }
  piece.index = Uint32Array.from(index)
  pieces.set(node, piece)
  return piece
}

/** Una copia del modello, con la base su y = 0: `scale` per asse, `tint` sulle parti da tingere, `tone` su tutto. */
export function kitGeometry(kit: Kit, name: string, scale: Vec3, tint: THREE.Color, tone = 1): THREE.BufferGeometry {
  const piece = pieceOf(kit, name)
  const [position, normal, color] = [piece.position.slice(), piece.normal.slice(), piece.color.slice()]
  const paint = [tint.r, tint.g, tint.b]
  for (let i = 0; i < position.length; i += 3) {
    const n = [normal[i] / scale[0], normal[i + 1] / scale[1], normal[i + 2] / scale[2]]
    const length = Math.hypot(...n) || 1
    for (let k = 0; k < 3; k += 1) {
      position[i + k] *= scale[k]
      normal[i + k] = n[k] / length
      color[i + k] *= tone * (i / 3 >= piece.tinted ? paint[k] : 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.setIndex(new THREE.BufferAttribute(piece.index, 1))
  return geometry
}

/** I solidi pronti da fondere: al posto di ogni scatola il suo modello, con la base sul fondo della scatola. `light`: le versioni `-bassa`, dove ci sono. */
export function withModels(kit: Kit, solids: Solid[], light = false): Solid[] {
  return solids.map((solid) => {
    const { width, height, depth } = (solid.geometry as THREE.BoxGeometry).parameters
    const name = light && kit[`${solid.model}-bassa`] ? `${solid.model}-bassa` : solid.model!
    const [w, h, d] = pieceOf(kit, name).size!
    const geometry = kitGeometry(kit, name, [width / w, height / h, depth / d], new THREE.Color(solid.color)).translate(0, -height / 2, 0)
    return { geometry, position: solid.position, rotation: solid.rotation, color: '#ffffff' }
  })
}

/** Arredi: opachi, con chiazze di sporco dal posto in cui stanno e più scuri verso terra; bagnati quando piove. Su qualità bassa le chiazze si calcolano per vertice. */
const STAIN = '(0.68 + 0.42 * surfaceNoise(vRest * 0.8) + 0.24 * surfaceNoise(vRest * 5.3))'
const RICH = { get value(): boolean { return useQualityStore.getState().tier === 'high' } }
export const KIT_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true })
KIT_MATERIAL.customProgramCacheKey = () => 'arredi'
KIT_MATERIAL.onBeforeCompile = (shader) => {
  shader.uniforms.uRich = RICH
  const shared = `#include <common>\nuniform bool uRich;\nvarying vec3 vRest;\nvarying float vStain;\n${NOISE}`
  shader.vertexShader = shader.vertexShader.replace('#include <common>', shared).replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position * ${WORLD_SCALE.toFixed(2)};\nvStain = 1.0;\nif (!uRich) vStain = ${STAIN};`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', shared)
    .replace('#include <color_fragment>', `#include <color_fragment>\nfloat stain = vStain;\nif (uRich) stain = ${STAIN};\ndiffuseColor.rgb *= stain * mix(0.78, 1.0, smoothstep(0.05, 0.9, vRest.y));`)
}
wettable(KIT_MATERIAL)
