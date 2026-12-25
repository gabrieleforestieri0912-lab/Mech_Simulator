import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec3 } from '@/types/mecha'

/* ============================================================================
 * Geometria statica fusa
 * L'hangar è fatto di centinaia di scatole e cilindri che non si muovono mai.
 * Disegnarli uno per uno costerebbe una draw call ciascuno: qui si descrivono
 * come elenco di solidi colorati e si fondono in un'unica geometria con il
 * colore per vertice, da disegnare con un solo materiale.
 * ========================================================================== */

export interface Solid {
  geometry: THREE.BufferGeometry
  position: Vec3
  rotation?: Vec3
  color: string
}

export function box(size: Vec3, position: Vec3, color: string, rotation?: Vec3): Solid {
  return { geometry: new THREE.BoxGeometry(size[0], size[1], size[2]), position, rotation, color }
}

/** Cilindro con asse verticale (ruotabile con `rotation`). */
export function cylinder(radius: number, height: number, position: Vec3, color: string, segments = 16, rotation?: Vec3): Solid {
  return { geometry: new THREE.CylinderGeometry(radius, radius, height, segments), position, rotation, color }
}

/** Cilindro steso fra due punti: tubi, aste, cavi. */
export function rod(from: Vec3, to: Vec3, radius: number, color: string, segments = 8): Solid {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const direction = new THREE.Vector3().subVectors(b, a)
  const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), segments)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()))
  const middle = a.add(b).multiplyScalar(0.5)
  return { geometry, position: [middle.x, middle.y, middle.z], color }
}

/** Tronco di cono con asse verticale: riflettori delle lampade, imbuti. */
export function cone(radiusTop: number, radiusBottom: number, height: number, position: Vec3, color: string, segments = 16): Solid {
  return { geometry: new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), position, color }
}

/** Rettangolo steso a terra, per la segnaletica verniciata. */
export function floorPatch(size: [number, number], position: Vec3, color: string, yaw = 0): Solid {
  return { geometry: new THREE.PlaneGeometry(size[0], size[1]), position, rotation: [-Math.PI / 2, 0, yaw], color }
}

/** Corona circolare stesa a terra. */
export function floorRing(inner: number, outer: number, position: Vec3, color: string, segments = 64): Solid {
  return { geometry: new THREE.RingGeometry(inner, outer, segments), position, rotation: [-Math.PI / 2, 0, 0], color }
}

/**
 * Luce della scena che non cambia mai, cotta nel colore per vertice: ciò che
 * il materiale Lambert calcolerebbe a ogni pixel per una superficie che non
 * riceve ombre. Deve restare allineata con `HangarLighting` (emisfero e faro).
 */
export const BAKED_LIGHT = {
  sky: new THREE.Color('#cfd9e2'),
  ground: new THREE.Color('#57524b'),
  hemisphere: 0.8,
  key: new THREE.Color('#fff0dc'),
  keyIntensity: 2.1,
  keyDirection: new THREE.Vector3(18, 34, 24).normalize()
}

/** Quanta luce riceve una superficie con normale `normal`, già divisa per π come fa Lambert. */
export function bakedIrradiance(normal: THREE.Vector3, target: THREE.Color): THREE.Color {
  const w = 0.5 + 0.5 * normal.y
  target.copy(BAKED_LIGHT.ground).lerp(BAKED_LIGHT.sky, w).multiplyScalar(BAKED_LIGHT.hemisphere)
  const direct = Math.max(0, normal.dot(BAKED_LIGHT.keyDirection)) * BAKED_LIGHT.keyIntensity
  target.r += BAKED_LIGHT.key.r * direct
  target.g += BAKED_LIGHT.key.g * direct
  target.b += BAKED_LIGHT.key.b * direct
  return target.multiplyScalar(1 / Math.PI)
}

/** Moltiplica il colore per vertice per la luce cotta: la geometria si disegna poi senza luci. */
export function bakeLighting(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const normal = geometry.attributes.normal
  const color = geometry.attributes.color
  if (!normal || !color) return geometry
  const n = new THREE.Vector3()
  const light = new THREE.Color()
  for (let i = 0; i < color.count; i += 1) {
    n.fromBufferAttribute(normal, i)
    bakedIrradiance(n, light)
    color.setXYZ(i, color.getX(i) * light.r, color.getY(i) * light.g, color.getZ(i) * light.b)
  }
  color.needsUpdate = true
  return geometry
}

/** Fonde i solidi in una geometria con attributo `color`. Le geometrie di partenza vengono distrutte. */
export function mergeSolids(solids: Solid[]): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Euler()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3(1, 1, 1)
  const origin = new THREE.Vector3()
  const color = new THREE.Color()

  const parts = solids.map((solid) => {
    const geometry = solid.geometry
    const [rx, ry, rz] = solid.rotation ?? [0, 0, 0]
    quaternion.setFromEuler(rotation.set(rx, ry, rz, 'YXZ'))
    geometry.applyMatrix4(matrix.compose(origin.set(...solid.position), quaternion, scale))
    color.set(solid.color)
    const count = geometry.attributes.position.count
    const colors = new Float32Array(count * 3)
    // I prismi portano già nel colore l'usura degli spigoli: la tinta la moltiplica.
    const wear = geometry.attributes.color as THREE.BufferAttribute | undefined
    for (let i = 0; i < count; i += 1) {
      const tone = wear ? wear.getX(i) : 1
      colors[i * 3] = color.r * tone
      colors[i * 3 + 1] = color.g * tone
      colors[i * 3 + 2] = color.b * tone
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geometry
  })

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  // Primo vertice di ogni solido nella geometria fusa (e il totale in fondo): chi deve
  // muovere un pezzo solo, un palazzo che crolla, sa quali vertici sono suoi.
  const starts = new Int32Array(parts.length + 1)
  parts.forEach((part, index) => (starts[index + 1] = starts[index] + part.attributes.position.count))
  merged.userData.solidStarts = starts
  for (const part of parts) part.dispose()
  return merged
}

/** Nasconde (o rimette) i triangoli dei solidi `[from, to)`: gli indici diventano triangoli senza area. */
export function hideSolids(geometry: THREE.BufferGeometry, from: number, to: number, hidden: boolean): void {
  if (to <= from) return
  const index = geometry.index!
  const starts = geometry.userData.solidStarts as Int32Array
  const whole = (geometry.userData.wholeIndex ??= index.array.slice()) as Uint32Array
  // I solidi stanno in fila anche negli indici: il primo triangolo di ognuno si trova per bisezione.
  const seek = (vertex: number) => {
    let [low, high] = [0, whole.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (whole[middle] < vertex) low = middle + 1
      else high = middle
    }
    return low
  }
  const [a, b] = [seek(starts[from]), seek(starts[to])]
  if (hidden) index.array.fill(0, a, b)
  else (index.array as Uint32Array).set(whole.subarray(a, b), a)
  index.addUpdateRange(a, b - a)
  index.needsUpdate = true
}
