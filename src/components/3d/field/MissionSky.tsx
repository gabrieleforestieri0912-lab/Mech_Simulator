import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import stormUrl from '@/assets/textures/cielo-pioggia.webp?inline'
import clearUrl from '@/assets/textures/cielo-sereno.webp?inline'
import dustyUrl from '@/assets/textures/cielo-torbido.webp?inline'
import { useFieldStore, type MapId } from '@/field/fieldState'
import { weather } from '@/lib/weather'

/* ============================================================================
 * Cieli
 * Tre panorami con le nuvole volumetriche fatti in Blender (`cieli.py`):
 * sereno velato, torbido sopra la zona industriale, coperto di pioggia. Una
 * cupola sola li mescola secondo il meteo: in missione, e alla base. Da loro
 * vengono anche i riflessi del metallo e il colore della foschia, che è quello
 * dell'orizzonte: i palazzi lontani si perdono nel cielo giusto.
 * ========================================================================== */

/** Direzione del sole: la stessa del faro che segue il mech in `Lighting`, e quella che illumina le nuvole in Blender. */
export const SUN_DIRECTION = new THREE.Vector3(18, 34, 24).normalize()

const SKIES = { clear: clearUrl, dusty: dustyUrl, storm: stormUrl }
useTexture.preload(Object.values(SKIES))

/** Luce del cielo rispetto al panorama, che ha il bianco a 1. */
const GAIN = 1.15
/** Colore dell'orizzonte, lineare: lo stampa `cieli.py` (riga ORIZZONTE). */
const haze = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b).multiplyScalar(GAIN)
export const HORIZON = { clear: haze(0.504, 0.541, 0.566), dusty: haze(0.704, 0.644, 0.541), storm: haze(0.278, 0.303, 0.319) }
const SKY_OF: Record<MapId, 'clear' | 'dusty'> = { district: 'clear', industrial: 'dusty' }

/** Aria della missione, sereno e pioggia: dove comincia e finisce la foschia, diaframma, forza dei riflessi. */
const AIR = { near: [60, 22], far: [620, 400], exposure: [0.86, 0.98], reflections: [0.26, 0.42] }
const between = ([clear, storm]: number[]): number => THREE.MathUtils.lerp(clear, storm, OVERCAST.value)

/** Quanto è coperto il cielo, 0-1: basta una pioggia media perché il sole sparisca. Un uniform solo per cupola e luoghi all'aperto. */
export const OVERCAST = { value: 0 }

const DOME = {
  vertexShader: /* glsl */ `
    varying vec3 vDirection;
    // Sempre sul piano lontano: copre solo ciò che è rimasto vuoto, qualunque sia la distanza delle colline.
    void main() { vDirection = position; vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = at.xyww; }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D clear; uniform sampler2D storm; uniform float overcast; uniform float gain;
    varying vec3 vDirection;
    void main() {
      vec3 d = normalize(vDirection);
      vec2 at = vec2(atan(d.x, -d.z) * 0.15915494 + 0.5, (degrees(asin(clamp(d.y, -1.0, 1.0))) + 4.0) / 94.0);
      gl_FragColor = vec4(mix(texture2D(clear, at).rgb, texture2D(storm, at).rgb, overcast) * gain, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}
const SPHERE = new THREE.SphereGeometry(1, 32, 24)

function useSkies(): Record<keyof typeof SKIES, THREE.Texture> {
  const textures = useTexture(SKIES)
  useMemo(() => {
    for (const texture of Object.values(textures)) {
      texture.colorSpace = THREE.SRGBColorSpace
      texture.wrapS = THREE.RepeatWrapping
      // Senza riduzioni: dove il giro si chiude farebbero una riga.
      texture.generateMipmaps = false
      texture.minFilter = THREE.LinearFilter
    }
  }, [textures])
  return textures
}

const domeMaterial = (clear: THREE.Texture, storm: THREE.Texture, overcast: { value: number }): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ ...DOME, uniforms: { clear: { value: clear }, storm: { value: storm }, overcast, gain: { value: GAIN } }, side: THREE.BackSide, depthWrite: false })

/** La cupola del cielo. Si disegna dopo tutto ciò che è opaco. */
export function SkyDome({ sky, renderOrder = 5 }: { sky: 'clear' | 'dusty'; renderOrder?: number }) {
  const skies = useSkies()
  const material = useMemo(() => domeMaterial(skies[sky], skies.storm, OVERCAST), [skies, sky])
  useEffect(() => () => material.dispose(), [material])
  useFrame(() => {
    OVERCAST.value = THREE.MathUtils.smoothstep(weather.rain, 0, 0.45)
  })
  return <mesh geometry={SPHERE} material={material} renderOrder={renderOrder} frustumCulled={false} />
}

export function MissionSky() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const skies = useSkies()
  const sky = SKY_OF[useFieldStore((state) => state.map)]

  /** Che cosa riflette il metallo, col sereno e con la pioggia: la volta e sotto la terra scura. */
  const reflections = useMemo(() => {
    const generator = new THREE.PMREMGenerator(gl)
    const room = new THREE.Scene()
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2).translate(0, -1.5, 0), new THREE.MeshBasicMaterial({ color: '#4d4a42' }))
    const targets = [0, 1].map((value) => {
      const dome = new THREE.Mesh(SPHERE, domeMaterial(skies[sky], skies.storm, { value }))
      dome.frustumCulled = false
      room.clear().add(dome, ground)
      const target = generator.fromScene(room, 0, 0.1, 100)
      dome.material.dispose()
      return target
    })
    ground.geometry.dispose()
    ground.material.dispose()
    generator.dispose()
    return targets
  }, [gl, skies, sky])
  useEffect(() => () => reflections.forEach((target) => target.dispose()), [reflections])

  useEffect(() => {
    const before = { environment: scene.environment, intensity: scene.environmentIntensity, fog: scene.fog, exposure: gl.toneMappingExposure }
    scene.environment = reflections[0].texture
    scene.fog = new THREE.Fog(HORIZON[sky], AIR.near[0], AIR.far[0])
    return () => {
      gl.toneMappingExposure = before.exposure
      scene.environment = before.environment
      scene.environmentIntensity = before.intensity
      scene.fog = before.fog
    }
  }, [gl, scene, sky, reflections])

  useFrame(() => {
    const fog = scene.fog as THREE.Fog | null
    if (!fog) return
    fog.color.lerpColors(HORIZON[sky], HORIZON.storm, OVERCAST.value)
    fog.near = between(AIR.near)
    fog.far = between(AIR.far)
    // Sole pieno: il diaframma si chiude, come farebbe un operatore uscendo dal capannone; con la pioggia si riapre.
    gl.toneMappingExposure = between(AIR.exposure)
    // I riflessi cambiano a metà strada, quando i due cieli si somigliano: due mappe uguali per misura, nessuno shader da rifare.
    scene.environment = reflections[OVERCAST.value > 0.5 ? 1 : 0].texture
    // Basso: la volta è enorme e chiara, e schiarirebbe la vernice fino a farla sembrare gesso.
    scene.environmentIntensity = between(AIR.reflections)
  })

  return <SkyDome sky={sky} />
}
