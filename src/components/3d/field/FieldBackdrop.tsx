import { useMemo } from 'react'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import backdropUrl from '@/assets/models/sfondo.glb?inline'
import smokeUrl from '@/assets/textures/cielo-fumo.webp?inline'
import { projectFacadeUvs } from '@/field/fieldMap'
import { mapCentre, useFieldStore } from '@/field/fieldState'
import { wettable } from '@/lib/weather'
import type { BayId } from '@/types/mecha'
import { mergeSolids } from '../staticGeometry'
import { facadeMaterial } from './facadeTextures'
import { HORIZON, OVERCAST } from './MissionSky'

/* ============================================================================
 * Orizzonte del campo
 * Oltre il quartiere vero la città continua: isolati e torri fino a mezzo
 * chilometro, un punto di riferimento per ogni mappa, colline, colonne di fumo.
 * Serve anche a orientarsi: la torre televisiva e la centrale si vedono sempre
 * dalla stessa parte. Non ci si arriva, quindi niente collider né ombre. I
 * modelli stanno in `sfondo.glb` (`tools/modelli/blender/sfondo.py`); la
 * foschia della scena fa il resto.
 * ========================================================================== */

useGLTF.preload(backdropUrl)
useTexture.preload(smokeUrl)

/** [direzione in gradi, distanza, larghezza, altezza] di ogni colonna di fumo. */
const PLUMES: Array<[number, number, number, number]> = [
  [12, 430, 74, 190],
  [58, 520, 60, 150],
  [118, 400, 66, 170],
  [171, 500, 92, 230],
  [236, 440, 58, 140],
  [301, 540, 84, 210]
]

function plumes(): THREE.BufferGeometry {
  return mergeSolids(
    PLUMES.map(([bearing, distance, width, height]) => {
      const angle = THREE.MathUtils.degToRad(bearing)
      return { geometry: new THREE.PlaneGeometry(width, height), position: [Math.sin(angle) * distance, height / 2 + 2, Math.cos(angle) * distance], rotation: [0, angle + Math.PI, 0], color: '#ffffff' }
    })
  )
}

/** Colline oltre la nebbia della scena, che le cancellerebbe: la loro parte di foschia è questa, intera al piede e quasi intera quando piove. */
function hillMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uOvercast: OVERCAST, uClear: { value: HORIZON.clear }, uStorm: { value: HORIZON.storm } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHeight;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeight = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeight; uniform float uOvercast; uniform vec3 uClear; uniform vec3 uStorm;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, mix(uClear, uStorm, uOvercast), mix(1.0, mix(0.5, 0.95, uOvercast), smoothstep(0.0, 42.0, vHeight)));\n#include <opaque_fragment>')
  }
  return material
}

export function FieldBackdrop({ bayId }: { bayId: BayId }) {
  const map = useFieldStore((state) => state.map)
  const pad = useFieldStore((state) => state.pad)
  const centre = mapCentre(bayId, pad)
  const { nodes } = useGLTF(backdropUrl)
  const smoke = useTexture(smokeUrl)
  const shape = (name: string): THREE.BufferGeometry => (nodes[name] as THREE.Mesh).geometry
  const facades = useMemo(() => {
    const geometry = (nodes[`facciate-${map}`] as THREE.Mesh).geometry
    // La trama delle finestre si stende qui, alla stessa scala dei palazzi veri.
    if (!geometry.attributes.uv) projectFacadeUvs(geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2)))
    return geometry
  }, [nodes, map])
  const facade = useMemo(() => facadeMaterial(map, 'low'), [map])
  const far = useMemo(() => {
    smoke.colorSpace = THREE.SRGBColorSpace
    return { plumes: plumes(), hills: hillMaterial(), plain: wettable(new THREE.MeshLambertMaterial({ vertexColors: true })) }
  }, [smoke])

  return (
    <group position={[centre.x, 0, centre.z]} name="backdrop">
      {/* Terra fino alle colline; sotto il campo vero, che le sta sopra. */}
      <mesh geometry={shape('terra')} material={far.plain} position={[0, -0.06, 0]} renderOrder={4} />
      <mesh geometry={facades} material={facade} renderOrder={3} />
      <mesh geometry={shape(`altro-${map}`)} material={far.plain} renderOrder={3} />
      <mesh geometry={shape('colline')} material={far.hills} renderOrder={4} />
      <mesh geometry={far.plumes} renderOrder={5}>
        <meshBasicMaterial map={smoke} transparent depthWrite={false} fog={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}
