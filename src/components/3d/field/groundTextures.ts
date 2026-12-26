import * as THREE from 'three'
import { BLOCK_PITCH } from '@/field/fieldMap'

/* ============================================================================
 * Il piano del terreno e la sua tinta a grande scala. La foto dell'isolato che
 * ci sta sopra è in `groundMaterial.ts`.
 * ========================================================================== */

/** Lato del terreno che una ripetizione copre: un isolato con mezza strada per parte. */
export const GROUND_TILE = BLOCK_PITCH

const hash2 = (x: number, z: number, seed: number): number => {
  const value = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453
  return value - Math.floor(value)
}

/** Rumore a valori su un reticolo di passo `period`, liscio, in [0, 1]. */
function valueNoise(x: number, z: number, period: number, seed: number): number {
  const gx = x / period
  const gz = z / period
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const sx = fx * fx * (3 - 2 * fx)
  const sz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz
}

/**
 * Di quanto schiarire o scurire il terreno al punto (x, z) della mappa, e con che
 * velo di caldo o freddo: tre ottave, a 120, 55 e 28 unità. Moltiplica il colore
 * della foto e ne rompe la ripetizione, che a 198 m si vedrebbe da un tetto.
 */
export function groundTint(x: number, z: number): [number, number, number] {
  const broad = valueNoise(x, z, 120, 1)
  const middle = valueNoise(x, z, 55, 2)
  const fine = valueNoise(x, z, 28, 3)
  const light = 0.88 + 0.24 * (0.5 * broad + 0.3 * middle + 0.2 * fine)
  const warm = valueNoise(x, z, 90, 4) - 0.5
  return [light * (1 + 0.05 * warm), light, light * (1 - 0.05 * warm)]
}

/** Il piano del terreno: `span` unità di lato, a celle quadrate, con la tinta a grande scala nei vertici. */
export function buildGroundGeometry(span: number, cell = 10): THREE.BufferGeometry {
  const segments = Math.max(1, Math.round(span / cell))
  const geometry = new THREE.PlaneGeometry(span, span, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i += 1) {
    const [r, g, b] = groundTint(position.getX(i), position.getZ(i))
    colors[i * 3] = r
    colors[i * 3 + 1] = g
    colors[i * 3 + 2] = b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
