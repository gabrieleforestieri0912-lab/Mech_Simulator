import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import baseUrl from '@/assets/models/base.glb?inline'
import detailUrl from '@/assets/textures/base-dettaglio.webp?inline'
import buildingsUrl from '@/assets/textures/base-edifici.webp?inline'
import apronUrl from '@/assets/textures/base-piazzale.webp?inline'
import landUrl from '@/assets/textures/base-terreno.webp?inline'
import { WET } from '@/lib/weather'
import { useHangarStore } from '@/store/useHangarStore'
import type { Vec3 } from '@/types/mecha'
import { HORIZON, OVERCAST, SkyDome } from './field/MissionSky'
import { behindBackWall } from './hangarShell'

/* ============================================================================
 * Stazione Mech Simulator
 * Fuori dal capannone c'è la base che gli sta attorno: il piazzale con le vie
 * di rullaggio, le piattaforme d'atterraggio con le navette da sbarco, la torre
 * di controllo con il radar, due hangar gemelli, i portali di montaggio,
 * l'arena di prova, la centrale a fusione, la monorotaia, il muro di cinta, e
 * una valle fra le montagne. Si vede dal portone del Titan, aperto.
 *
 * Tutto è modellato in Blender (`tools/modelli/blender/base.py`) e la luce del
 * sole, con ombre e rimbalzi, l'ha cotta Cycles nelle texture: dentro l'hangar
 * le lampade non illuminano il fuori, e fuori non servono luci. Il costo è una
 * lettura di texture per pixel e dieci draw call, lampeggianti e cielo compresi. Con la pioggia lo stesso
 * materiale spegne il sole, bagna il terreno e allontana le montagne.
 * ========================================================================== */

const TEXTURES = { apron: apronUrl, buildings: buildingsUrl, detail: detailUrl, land: landUrl }
useGLTF.preload(baseUrl)
useTexture.preload(Object.values(TEXTURES))

/** Il radar gira attorno al suo palo: `base.glb` ce l'ha con l'origine lì. I lampeggianti stanno sulla torre e sul bunker dell'arena. */
const RADAR: Vec3 = [-76, 58.4, -149]
const BEACONS: Vec3[] = [[-72, 62.3, -150], [-74, 54, -150], [66, 6.9, -132]]

/** Quanta aria c'è fra l'occhio e la base: 1 da terra; dall'alto, a mezzo chilometro, se ne attraversa molta meno. */
const AIR = { value: 1 }
const AIR_FROM_ABOVE = 0.22

/** Colore già illuminato: qui restano il meteo, l'aria in mezzo e, sul piazzale, la grana del cemento da vicino e le pozzanghere. */
function outdoorMaterial(map: THREE.Texture, detail?: THREE.Texture): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map, fog: false })
  material.customProgramCacheKey = () => `outdoor${detail ? '-ground' : ''}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWet: WET, uOvercast: OVERCAST, uAir: AIR, uClear: { value: HORIZON.clear }, uStorm: { value: HORIZON.storm }, uDetail: { value: detail ?? null } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D uDetail; uniform float uWet; uniform float uOvercast; uniform float uAir; uniform vec3 uClear; uniform vec3 uStorm;')
      .replace(
        '#include <opaque_fragment>',
        `float grey = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
vec3 dull = mix(vec3(grey), outgoingLight, 0.72) * vec3(0.4, 0.43, 0.46) + vec3(0.012, 0.014, 0.016);
outgoingLight = mix(outgoingLight, dull, uOvercast) * (1.0 - 0.28 * uWet);
vec3 horizon = mix(uClear, uStorm, uOvercast);
${
  detail
    ? `outgoingLight *= 0.45 + 1.1 * texture2D(uDetail, vAt.xz / 7.0).r;
// Ridotta di quattro livelli resta solo la macchia larga: pozze dal bordo morbido, non schizzi.
float pool = smoothstep(0.5, 0.6, texture2D(uDetail, vAt.xz / 61.0 + 0.3, 4.0).r * 0.6 + texture2D(uDetail, vAt.zx / 37.0, 4.0).r * 0.4) * uWet;
float graze = 0.06 + 0.94 * pow(1.0 - clamp(normalize(cameraPosition - vAt).y, 0.0, 1.0), 4.0);
outgoingLight = mix(outgoingLight * (1.0 - 0.45 * pool), horizon, graze * mix(0.12 * uWet, 0.36, pool));`
    : ''
}
// L'aria in mezzo: a mezzo chilometro la roccia prende il colore del cielo, con la pioggia molto prima.
outgoingLight = mix(horizon, outgoingLight, exp(-uAir * mix(0.0004, 0.0024, uOvercast) / gl_FragCoord.w));
#include <opaque_fragment>`
      )
  }
  return material
}

/**
 * Ordine di disegno: il fuori va dopo l'hangar (che usa 1–3), così dall'interno i
 * pixel coperti dalle pareti vengono scartati dal test di profondità invece di
 * essere colorati due volte. Il cielo per ultimo: riempie solo ciò che resta vuoto.
 */
const OUTSIDE = 4
const SKY = 5

const HANGAR_FAR = 900
/** Nella vista della stazione le pareti del capannone si abbassano a questa frazione: si vede dentro. */
const CUTAWAY = 0.3

export function StationExterior() {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const { nodes } = useGLTF(baseUrl)
  const textures = useTexture(TEXTURES)
  const radar = useRef<THREE.Mesh>(null)
  const walls = useRef<THREE.Mesh>(null)
  const beacon = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff3b2f', fog: false, toneMapped: false }), [])
  const station = useHangarStore((state) => state.cameraMode === 'station')
  AIR.value = station ? AIR_FROM_ABOVE : 1
  const shape = (name: string): THREE.BufferGeometry => (nodes[name] as THREE.Mesh).geometry

  const materials = useMemo(() => {
    for (const [name, texture] of Object.entries(textures)) {
      texture.colorSpace = name === 'detail' ? THREE.NoColorSpace : THREE.SRGBColorSpace
      texture.anisotropy = 8
      // Le UV vengono dal glTF, con l'origine in alto.
      texture.flipY = false
      if (name === 'detail') texture.wrapS = texture.wrapT = THREE.RepeatWrapping
      texture.needsUpdate = true
    }
    return { buildings: outdoorMaterial(textures.buildings), apron: outdoorMaterial(textures.apron, textures.detail), land: outdoorMaterial(textures.land) }
  }, [textures])

  // Dal portone si vede fino alle prime montagne.
  useEffect(() => {
    const previous = camera.far
    camera.far = HANGAR_FAR
    camera.updateProjectionMatrix()
    return () => {
      camera.far = previous
      camera.updateProjectionMatrix()
    }
  }, [camera])

  useFrame((state, delta) => {
    if (radar.current) radar.current.rotation.y += delta * 0.9
    if (walls.current) walls.current.visible = !behindBackWall(state.camera)
    const t = state.clock.elapsedTime % 1.6
    beacon.color.set(t < 0.18 ? '#ff3b2f' : '#3a1210')
  })

  return (
    <group name="station">
      <SkyDome sky="clear" renderOrder={SKY} />
      <mesh geometry={shape('edifici')} material={materials.buildings} renderOrder={OUTSIDE} />
      {/* Pareti e tetto del capannone sono pezzi a parte: nella vista della stazione il tetto si toglie e le pareti si abbassano a mezzo taglio. */}
      <mesh ref={walls} geometry={shape('guscio')} material={materials.buildings} renderOrder={OUTSIDE} scale={[1, station ? CUTAWAY : 1, 1]} />
      <mesh geometry={shape('tetto')} material={materials.buildings} renderOrder={OUTSIDE} visible={!station} />
      <mesh ref={radar} geometry={shape('radar')} material={materials.buildings} position={RADAR} renderOrder={OUTSIDE} />
      <mesh geometry={shape('piazzale')} material={materials.apron} renderOrder={OUTSIDE} />
      <mesh geometry={shape('terreno')} material={materials.land} renderOrder={OUTSIDE} />
      {BEACONS.map((position, index) => (
        <mesh key={index} position={position} material={beacon}>
          <sphereGeometry args={[0.45, 10, 8]} />
        </mesh>
      ))}
    </group>
  )
}
