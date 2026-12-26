import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import hangarUrl from '@/assets/models/hangar.glb?inline'
import boardUrl from '@/assets/textures/hangar-scheda.webp?inline'
import deckUrl from '@/assets/textures/hangar-piano.webp?inline'
import floorUrl from '@/assets/textures/hangar-pavimento.webp?inline'
import lightUrl from '@/assets/textures/hangar-luce.webp?inline'
import metalUrl from '@/assets/textures/hangar-lamiera.webp?inline'
import wallUrl from '@/assets/textures/hangar-parete.webp?inline'
import { BACK, DOOR_HALF, DOOR_HEIGHT, FRONT, HALF_WIDTH } from './hangarShell'

/* ============================================================================
 * Il capannone fatto in Blender
 * `hangar.glb` (tools/modelli/blender/hangar.py) e le sue trame
 * (hangar_trame.py). La luce globale, lampade e giorno dal portone con i loro
 * rimbalzi, l'ha già calcolata Cycles: sta nel colore dei vertici, e per
 * pavimento e pareti in `hangar-luce.webp`. Qui non si accende nessuna luce: a
 * ogni pixel si legge vernice x luce, si toglie l'ombra di ciò che si muove, e
 * basta. Costa meno di un Lambert e si vede la luce rimbalzata.
 * ========================================================================== */

const TEXTURES = { board: boardUrl, deck: deckUrl, floor: floorUrl, light: lightUrl, metal: metalUrl, wall: wallUrl }
useGLTF.preload(hangarUrl)
useTexture.preload(Object.values(TEXTURES))

/** Quanta luce resta dove cade l'ombra di un mech: quella che rimbalza. Le mappe delle ombre sono ferme e i camion no: a terra, fuori dalle baie, l'ombra si spegne. */
const SHADE = 0.34
/** Lato della trama del pavimento e della lamiera, unità. */
const FLOOR_TILE = 8
const METAL_TILE = 2

const float = (value: number): string => value.toFixed(3)

/** Riflessi del pavimento lisciato: le file di lampade e il vano del portone, allungati verso l'occhio. Il posto lo sa la formula, non serve ridisegnare la scena. */
const GLOSS = `
vec3 floorGloss(vec3 at, float polish) {
  vec3 eye = normalize(at - cameraPosition);
  vec3 ray = vec3(eye.x, max(-eye.y, 0.02), eye.z);
  float far = 13.75 / ray.y;
  vec2 hit = at.xz + ray.xz * far;
  float soft = 0.35 + far * 0.05 * (1.5 - polish);
  float row = abs(fract((hit.x + 32.0) / 8.0) - 0.5) * 8.0;
  float lamps = exp(-row * row / (soft * soft)) * min(1.0, 0.8 / soft) * step(abs(hit.x), 31.0) * smoothstep(${float(BACK - 3)}, ${float(BACK + 2)}, hit.y) * (1.0 - smoothstep(48.0, 56.0, hit.y));
  float back = (${float(BACK)} - at.z) / min(ray.z, -0.001);
  vec2 gate = at.xy + ray.xy * back;
  float blur = 0.3 + back * 0.05;
  float door = ray.z < 0.0 ? (1.0 - smoothstep(-blur, blur, abs(gate.x) - ${float(DOOR_HALF)})) * (1.0 - smoothstep(-blur, blur, gate.y - ${float(DOOR_HEIGHT - 1)})) : 0.0;
  float fresnel = 0.035 + 0.965 * pow(1.0 - ray.y, 5.0);
  return (vec3(2.6, 2.3, 1.85) * lamps + vec3(0.62, 0.74, 0.86) * door) * fresnel * polish;
}
`

interface Baked {
  map?: THREE.Texture
  /** Luce sulla seconda UV; senza, sta nel colore dei vertici insieme alla vernice. */
  lightMap?: THREE.Texture
  /** Ci cade l'ombra dei mech. */
  shaded?: boolean
  /** Il pavimento, o la vernice stesa sopra: trama e luce dal posto nel mondo, più i riflessi. */
  ground?: 'floor' | 'paint'
}

/** Materiale con la luce già dentro. `map` da sola su una geometria senza UV si proietta dai tre lati. */
export function bakedMaterial({ map, lightMap, shaded = false, ground }: Baked): THREE.MeshLambertMaterial {
  const projected = map !== undefined && lightMap === undefined && !shaded
  const material = new THREE.MeshLambertMaterial({ map: projected ? null : map ?? null, lightMap: lightMap ?? null, vertexColors: lightMap === undefined || ground === 'paint' })
  material.customProgramCacheKey = () => `baked${projected}-${shaded}-${ground}`
  material.onBeforeCompile = (shader) => {
    if (projected) shader.uniforms.uMetal = { value: map }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vRest;').replace('#include <project_vertex>', '#include <project_vertex>\nvRest = position; vAt = (modelMatrix * vec4(position, 1.0)).xyz;')
    const light = lightMap === undefined ? 'vec3(1.0)' : `texture2D(lightMap, ${ground ? `vec2((vAt.z - ${float(BACK)}) / ${float(FRONT - BACK)}, 1.0 - (vAt.x + ${float(HALF_WIDTH + 1)}) / 117.0)` : 'vLightMapUv'}).rgb * 2.0`
    const surface = ground
      ? `vec4 slab = texture2D(map, vAt.xz / ${float(FLOOR_TILE)});
float polish = slab.a * 1.5 - 0.5;
diffuseColor.rgb = slab.rgb;${ground === 'paint' ? '\nfloat grip = dot(slab.rgb, vec3(0.333));\ndiffuseColor.rgb = mix(slab.rgb, vColor.rgb * (0.5 + 2.2 * grip), 0.86 * smoothstep(0.07, 0.17, grip));' : ''}`
      : projected
        ? `vec3 facing = abs(cross(dFdx(vRest), dFdy(vRest)));
vec2 sheet = facing.y > max(facing.x, facing.z) ? vRest.xz : facing.x > facing.z ? vRest.zy : vRest.xy;
diffuseColor.rgb *= texture2D(uMetal, sheet / ${float(METAL_TILE)}).rgb * 1.2 * 2.0 * vColor.rgb * vColor.rgb;`
        : `#include <map_fragment>${lightMap === undefined ? '\ndiffuseColor.rgb *= 2.0 * vColor.rgb * vColor.rgb;' : ''}`
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vRest;${projected ? '\nuniform sampler2D uMetal;' : ''}${ground ? GLOSS : ''}`)
      .replace('#include <shadowmap_pars_fragment>', shaded ? '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>' : '')
      .replace('#include <map_fragment>', surface)
      .replace(/#include <(color|normal|lights_lambert|lights)_fragment(_begin|_maps|_end)?>/g, '')
      .replace(/vec3 outgoingLight = [^;]+;/, `float shade = ${shaded ? `mix(${float(SHADE)}, 1.0, getShadowMask())` : '1.0'};${ground ? '\nshade = mix(shade, 1.0, max(smoothstep(8.5, 12.0, vAt.z), smoothstep(23.0, 26.0, abs(vAt.x))));' : ''}
vec3 outgoingLight = diffuseColor.rgb * ${light} * shade${ground ? ' + floorGloss(vAt, max(polish, 0.0)) * mix(0.5, 1.0, shade)' : ''};`)
  }
  return material
}

function prepare(map: Record<keyof typeof TEXTURES, THREE.Texture>) {
  for (const texture of Object.values(map)) {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    // Le UV vengono dal glTF, con l'origine in alto; la scheda invece sta su un piano di three.js.
    texture.flipY = texture === map.board
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.needsUpdate = true
  }
  map.light.wrapS = map.light.wrapT = THREE.ClampToEdgeWrapping
  map.light.channel = 1
  const paint = bakedMaterial({ map: map.floor, lightMap: map.light, shaded: true, ground: 'paint' })
  paint.polygonOffset = true
  paint.polygonOffsetFactor = -1
  return {
    board: map.board,
    floor: bakedMaterial({ map: map.floor, lightMap: map.light, shaded: true, ground: 'floor' }),
    paint,
    wall: bakedMaterial({ map: map.wall, lightMap: map.light }),
    backWall: bakedMaterial({ map: map.wall, lightMap: map.light, shaded: true }),
    metal: bakedMaterial({ map: map.metal }),
    deck: bakedMaterial({ map: map.deck, shaded: true }),
    room: bakedMaterial({ shaded: true })
  }
}

type Materials = ReturnType<typeof prepare>
/** Una copia sola per tutta la scena: li usano capannone, piattaforme, carroponte e sala del mech. */
let materials: Materials | null = null

export function useHangarModel(): { shape: (name: string) => THREE.BufferGeometry; materials: Materials; metalMap: THREE.Texture } {
  const { nodes } = useGLTF(hangarUrl)
  const textures = useTexture(TEXTURES)
  materials ??= prepare(textures)
  return {
    shape: (name) => {
      const { geometry } = nodes[name] as THREE.Mesh
      // Nel file non ci sono normali: servono solo al calcolo delle ombre, su ciò che le riceve ed è piatto.
      if (!geometry.attributes.normal) geometry.computeVertexNormals()
      return geometry
    },
    materials,
    metalMap: textures.metal
  }
}
