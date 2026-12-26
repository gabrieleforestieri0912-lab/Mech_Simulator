import { useMemo } from 'react'
import * as THREE from 'three'
import districtColor from '@/assets/textures/terreno-distretto-colore.webp?inline'
import districtMask from '@/assets/textures/terreno-distretto-maschera.webp?inline'
import districtNormal from '@/assets/textures/terreno-distretto-normali.webp?inline'
import industryColor from '@/assets/textures/terreno-industria-colore.webp?inline'
import industryMask from '@/assets/textures/terreno-industria-maschera.webp?inline'
import industryNormal from '@/assets/textures/terreno-industria-normali.webp?inline'
import type { MapId } from '@/field/missions'
import { wettable } from '@/lib/weather'
import { useQualityTier, type QualityTier } from '@/store/useQualityStore'
import { GROUND_TILE } from './groundTextures'
import { getGrain, tile } from './mapTextures'

/* ============================================================================
 * Il suolo della mappa
 * Un isolato intero modellato in Blender e fotografato dall'alto
 * (`tools/modelli/blender/terreni.py`): viali, cordoli, marciapiedi, tombini,
 * buche e cortili, che si ripetono ogni 60 unità (198 m). Contro la ripetizione
 * ogni isolato prende la foto girata di un quarto diverso, e la tinta larga sta
 * nei vertici (`groundTextures.ts`). A quattro centimetri per punto da vicino
 * sarebbe sfocato: sopra c'è la grana, due metri di sassi veri, d'asfalto o di
 * terra secondo la maschera.
 * ========================================================================== */

const grounds: Record<MapId, { color: THREE.Texture; normal: THREE.Texture; mask: THREE.Texture }> = {
  district: { color: tile(districtColor, true), normal: tile(districtNormal), mask: tile(districtMask) },
  industrial: { color: tile(industryColor, true), normal: tile(industryNormal), mask: tile(industryMask) }
}

const HEAD = /* glsl */ `
varying vec2 vGround;
uniform sampler2D uTile; uniform sampler2D uMask; uniform sampler2D uStones; uniform sampler2D uSoil;
`

/** Dove guardare nella foto dell'isolato. I gradienti sono quelli di prima del giro: al confine fra due isolati non resta il segno. */
const TILE = /* glsl */ `
#include <map_fragment>
vec2 tileAt = vec2(vGround.x, -vGround.y) / ${GROUND_TILE.toFixed(1)} + 0.5;
vec2 block = floor(tileAt);
float quarter = floor(fract(sin(dot(block, vec2(12.9898, 78.233))) * 43758.5453) * 4.0);
vec2 spin = quarter < 1.0 ? vec2(1.0, 0.0) : quarter < 2.0 ? vec2(0.0, 1.0) : quarter < 3.0 ? vec2(-1.0, 0.0) : vec2(0.0, -1.0);
mat2 turned = mat2(spin.x, spin.y, -spin.y, spin.x);
vec2 tileUv = turned * (tileAt - block - 0.5) + 0.5;
vec2 tileX = turned * dFdx(tileAt);
vec2 tileY = turned * dFdy(tileAt);
diffuseColor.rgb *= textureGrad(uTile, tileUv, tileX, tileY).rgb;
vec3 kind = textureGrad(uMask, tileUv, tileX, tileY).rgb;
vec2 grainUv = vec2(vGround.x, -vGround.y);
`

const GRAIN_HIGH = /* glsl */ `
vec3 stones = texture2D(uStones, grainUv * 1.65).rgb;
vec3 soil = texture2D(uSoil, grainUv * 1.03).rgb;
vec3 grain = mix(stones, soil, kind.r);
float patches = texture2D(uSoil, grainUv * 0.031, 1.0).b * 0.6 + texture2D(uSoil, grainUv.yx * 0.11, 1.0).b * 0.4;
diffuseColor.rgb *= (1.0 + (grain.b - 0.5) * 1.5 * kind.b) * (0.78 + 0.44 * patches);
`
/** Livello basso: una lettura sola, senza scegliere fra asfalto e terra. */
const GRAIN_LOW = /* glsl */ `
diffuseColor.rgb *= 1.0 + (texture2D(uSoil, grainUv * 1.03).b - 0.5) * 1.1 * kind.b;
`

/** Il piano guarda in su: le normali della foto si girano indietro con l'isolato e vanno diritte nel mondo. */
const NORMAL = /* glsl */ `
#include <normal_fragment_begin>
vec2 bend = (textureGrad(uRelief, tileUv, tileX, tileY).xy * 2.0 - 1.0) * turned * 1.2 + (grain.xy * 2.0 - 1.0) * 0.8 * kind.b;
normal = normalize((viewMatrix * vec4(bend.x, 1.0, -bend.y, 0.0)).xyz);
`

function groundMaterial(map: MapId, tier: QualityTier): THREE.Material {
  const { color, normal, mask } = grounds[map]
  const high = tier === 'high'
  const material = high ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 1 }) : new THREE.MeshLambertMaterial({ vertexColors: true })
  material.customProgramCacheKey = () => `suolo-${tier}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTile: { value: color }, uMask: { value: mask }, uRelief: { value: normal }, uStones: { value: getGrain('asfalto') }, uSoil: { value: getGrain('terra') } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${HEAD}${high ? 'uniform sampler2D uRelief;' : ''}`)
      .replace('#include <map_fragment>', TILE + (high ? GRAIN_HIGH : GRAIN_LOW))
    if (!high) return
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = kind.g;').replace('#include <normal_fragment_begin>', NORMAL)
  }
  return wettable(material, true)
}

export function useGroundMaterial(map: MapId): THREE.Material {
  const tier = useQualityTier()
  const material = useMemo(() => groundMaterial(map, tier), [map, tier])
  return material
}
