import { useMemo } from 'react'
import * as THREE from 'three'
import panelsColor from '@/assets/textures/facciata-pannelli-colore.webp?inline'
import panelsNormal from '@/assets/textures/facciata-pannelli-normali.webp?inline'
import panelsOrm from '@/assets/textures/facciata-pannelli-orm.webp?inline'
import bricksColor from '@/assets/textures/facciata-mattoni-colore.webp?inline'
import bricksNormal from '@/assets/textures/facciata-mattoni-normali.webp?inline'
import bricksOrm from '@/assets/textures/facciata-mattoni-orm.webp?inline'
import { FACADE_LIGHT } from '@/field/fieldMap'
import type { MapId } from '@/field/missions'
import { wettable } from '@/lib/weather'
import { useQualityTier, type QualityTier } from '@/store/useQualityStore'
import { getGrain, tile } from './mapTextures'

/* ============================================================================
 * Facciate dei palazzi
 * Otto finestre per quattro piani modellati in Blender e fotografati dritti
 * (`tools/modelli/blender/facciate.py`): pannelli prefabbricati nel distretto,
 * mattoni con l'intonaco che cade nella zona industriale. In toni chiari: la
 * tinta del palazzo sta nei vertici.
 * ========================================================================== */

interface FacadeTextures {
  map: THREE.Texture
  normal: THREE.Texture
  orm: THREE.Texture
}

const facades: Record<MapId, FacadeTextures> = {
  district: { map: tile(panelsColor, true), normal: tile(panelsNormal), orm: tile(panelsOrm) },
  industrial: { map: tile(bricksColor, true), normal: tile(bricksNormal), orm: tile(bricksOrm) }
}

/** Il muro di tutti i palazzi di una mappa. Sul livello alto rilievo e riflessi dei vetri, sul basso solo il colore. */
export function facadeMaterial(map: MapId, tier: QualityTier): THREE.Material {
  const textures = facades[map]
  const base = { vertexColors: true, color: FACADE_LIGHT, map: textures.map }
  const material =
    tier === 'high'
      ? new THREE.MeshStandardMaterial({ ...base, normalMap: textures.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: textures.orm, roughness: 1, metalness: 0 })
      : new THREE.MeshLambertMaterial(base)
  if (tier === 'high') {
    // Chiazze larghe diverse da palazzo a palazzo: la stessa finestra non sembra mai lo stesso muro.
    material.customProgramCacheKey = () => 'facciata'
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrime = { value: getGrain('terra') }
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWallAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWallAt = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWallAt; uniform sampler2D uGrime;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.72 + 0.56 * texture2D(uGrime, vec2(vWallAt.x + vWallAt.z, vWallAt.y * 0.45) * 0.043, 2.0).b;')
    }
  }
  return wettable(material)
}

export function useFacadeMaterial(map: MapId): THREE.Material {
  const tier = useQualityTier()
  return useMemo(() => facadeMaterial(map, tier), [map, tier])
}
