import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useFieldStore, type MapId } from '@/field/fieldState'
import { fbm } from '@/lib/surfaces'
import { Sky } from 'three/examples/jsm/objects/Sky.js'

/* ============================================================================
 * Cielo della missione
 * Un cielo fisico (diffusione di Rayleigh e Mie, il modello di Preetham) con
 * il sole dove sta la luce che proietta le ombre: azzurro velato in alto,
 * bianco di foschia all'orizzonte, come una città dopo giorni di incendi. Si
 * calcola una volta sola in una cubemap all'inizio della missione, che fa da
 * sfondo e da mappa d'ambiente per i riflessi del metallo: a ogni fotogramma
 * costa quanto uno sfondo qualunque. La foschia lega i palazzi lontani al cielo.
 * ========================================================================== */

/** Direzione del sole: la stessa del faro che segue il mech in `Lighting`. */
export const SUN_DIRECTION = new THREE.Vector3(18, 34, 24).normalize()
/** Aria di ogni mappa: torbidità del cielo e colore dell'orizzonte velato, per la foschia. */
const AIR: Record<MapId, { turbidity: number; horizon: string }> = {
  district: { turbidity: 7.5, horizon: '#c3c9cb' },
  industrial: { turbidity: 14, horizon: '#cfc6b4' }
}

const CLOUD_SIZE = 512
let cloudMap: THREE.DataTexture | null = null

/** Nuvole: banchi larghi con il bordo sfilacciato, ripetibili. Il bianco è la luce, l'alfa la copertura. */
function getCloudMap(): THREE.DataTexture {
  if (cloudMap) return cloudMap
  const cover = fbm(CLOUD_SIZE, 303, [[3, 0.4], [7, 0.28], [17, 0.18], [41, 0.14]])
  const data = new Uint8Array(CLOUD_SIZE * CLOUD_SIZE * 4)
  for (let i = 0; i < cover.length; i += 1) {
    const thick = THREE.MathUtils.smoothstep(cover[i], 0.44, 0.7)
    // Dove è più spessa il ventre è in ombra.
    const tone = 255 - thick * 88
    data.set([tone, tone, Math.min(255, tone + 5), thick * 235], i * 4)
  }
  cloudMap = new THREE.DataTexture(data, CLOUD_SIZE, CLOUD_SIZE)
  cloudMap.wrapS = cloudMap.wrapT = THREE.RepeatWrapping
  cloudMap.magFilter = THREE.LinearFilter
  cloudMap.minFilter = THREE.LinearMipmapLinearFilter
  cloudMap.generateMipmaps = true
  cloudMap.needsUpdate = true
  return cloudMap
}

/** Strato piatto di nuvole visto da sotto: la prospettiva le infittisce da sola verso l'orizzonte. */
const CLOUD_SHADER = {
  uniforms: { map: { value: null as THREE.Texture | null } },
  vertexShader: /* glsl */ `varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map;
    varying vec3 vDirection;
    void main() {
      vec3 d = normalize(vDirection);
      if (d.y < 0.015) discard;
      vec4 cloud = texture2D(map, d.xz / (d.y + 0.16) * 0.19);
      gl_FragColor = vec4(cloud.rgb * 0.8, cloud.a * smoothstep(0.015, 0.16, d.y) * 0.85);
    }`
}

export function MissionSky() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    const air = AIR[useFieldStore.getState().map]
    const sky = new Sky()
    sky.scale.setScalar(1000)
    const uniforms = sky.material.uniforms
    uniforms.turbidity.value = air.turbidity
    uniforms.rayleigh.value = 1.3
    uniforms.mieCoefficient.value = 0.012
    uniforms.mieDirectionalG.value = 0.82
    uniforms.sunPosition.value.copy(SUN_DIRECTION)

    const skyScene = new THREE.Scene()
    skyScene.add(sky)
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.ShaderMaterial({ ...CLOUD_SHADER, uniforms: { map: { value: getCloudMap() } }, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide })
    )
    clouds.renderOrder = 1
    skyScene.add(clouds)
    const target = new THREE.WebGLCubeRenderTarget(768, { type: THREE.HalfFloatType })
    const camera = new THREE.CubeCamera(1, 2000, target)
    camera.update(gl, skyScene)

    const generator = new THREE.PMREMGenerator(gl)
    const environment = generator.fromCubemap(target.texture)
    generator.dispose()

    const before = { background: scene.background, environment: scene.environment, intensity: scene.environmentIntensity, fog: scene.fog }
    scene.background = target.texture
    scene.environment = environment.texture
    // Basso: il cielo velato è enorme e chiaro, e schiarirebbe la vernice fino a farla sembrare gesso.
    scene.environmentIntensity = 0.2
    // Sole pieno: il diaframma si chiude, come farebbe un operatore uscendo dal capannone.
    const exposure = gl.toneMappingExposure
    gl.toneMappingExposure = 0.86
    scene.fog = new THREE.Fog(air.horizon, 150, 820)

    return () => {
      gl.toneMappingExposure = exposure
      scene.background = before.background
      scene.environment = before.environment
      scene.environmentIntensity = before.intensity
      scene.fog = before.fog
      environment.dispose()
      target.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      clouds.geometry.dispose()
      clouds.material.dispose()
    }
  }, [gl, scene])

  return null
}
