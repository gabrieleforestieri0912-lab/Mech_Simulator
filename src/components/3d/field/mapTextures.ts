import * as THREE from 'three'
import asphaltGrain from '@/assets/textures/terreno-grana-asfalto.webp?inline'
import soilGrain from '@/assets/textures/terreno-grana-terra.webp?inline'

const loader = new THREE.TextureLoader()

/**
 * Una trama ripetibile. Si chiede quando il modulo si carica: la copertina aspetta che ci siano tutte, come per i modelli.
 */
export function tile(url: string, color = false, anisotropy = 16): THREE.Texture {
  const texture = loader.load(url)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = anisotropy
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Due metri di sassi veri: normali in R e G, chiaro e scuro in B. */
const grains = { asfalto: tile(asphaltGrain, false, 8), terra: tile(soilGrain, false, 8) }
export const getGrain = (kind: keyof typeof grains): THREE.Texture => grains[kind]
