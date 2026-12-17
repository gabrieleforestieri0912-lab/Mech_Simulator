import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useFieldStore, type MapId } from '@/field/fieldState'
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
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType })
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
    }
  }, [gl, scene])

  return null
}
