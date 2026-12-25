import type * as THREE from 'three'

/**
 * Foschia per ciò che vola lontano: oltre `near` la macchina si confonde con il cielo e oltre `far` non c'è più.
 * Il colore lo porta già verso l'orizzonte la nebbia della scena; qui se ne va anche la sagoma. Unità della scena.
 */
export const HAZE = { near: 230, far: 430 }

export function hazed<T extends THREE.Material>(material: T): T {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.transparent = true
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#ifdef USE_FOG\ndiffuseColor.a *= 1.0 - smoothstep(${HAZE.near.toFixed(1)}, ${HAZE.far.toFixed(1)}, vFogDepth);\n#endif\n#include <opaque_fragment>`
    )
  }
  material.customProgramCacheKey = () => `${key}-haze`
  return material
}
