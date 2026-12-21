import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { DEBRIS_POOL, FIRE_POOL, PUFF_POOL, effects, explode, resetEffects, spawnDebris, spawnPuffs, stepEffects } from '@/field/effects'
import { DEBRIS_SHAPES, buildDebrisGeometry, type DebrisMaterial } from '@/field/debrisShapes'
import { field, useFieldStore } from '@/field/fieldState'
import { blastBus, impactBus, stepBus } from '@/lib/events'
import { getWeatheringTexture } from '@/lib/surfaces'

/* ============================================================================
 * Effetti a schermo, in missione e in hangar (vapore dei mech accesi)
 * Mesh istanziate: i detriti (una per forma irregolare, otto in tutto, nello
 * stesso serbatoio fisso di pezzi; cemento, metallo e vetro hanno ciascuno il
 * suo materiale), le nuvole di polvere e fumo (quadrati sempre rivolti alla camera, con una
 * texture di nuvola) e le fiamme (stessa forma, in somma di luce). Ogni
 * fotogramma si riscrivono solo le istanze attive.
 * ========================================================================== */

const PUFF_VERTEX = /* glsl */ `
attribute float aAlpha;
attribute float aSeed;
attribute float aShade;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vShade;
void main() {
  vUv = uv;
  vSeed = aSeed;
  vShade = aShade;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  // Una nuvola addosso alla camera sparisce invece di coprire lo schermo.
  vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vAlpha = aAlpha * clamp((-centre.z - 1.5) / 6.0, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}
`

const PUFF_FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vShade;
void main() {
  vec2 p = vUv - 0.5;
  float a = vSeed * 6.2831;
  p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  vec4 cloud = texture2D(map, p + 0.5);
  float alpha = cloud.a * vAlpha;
  if (alpha < 0.008) discard;
  vec3 colour = tint * vShade * (0.7 + 0.45 * cloud.r);
  gl_FragColor = vec4(colour, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const FLAME_FRAGMENT = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vShade;
void main() {
  vec2 p = vUv - 0.5;
  float a = (vSeed - 0.5) * 0.8;
  p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  vec4 core = texture2D(map, p + 0.5);
  // vShade è l'età della fiamma: bianco-giallo appena nata, arancio, poi rosso cupo.
  vec3 young = vec3(1.0, 0.86, 0.55);
  vec3 mid = vec3(1.0, 0.48, 0.12);
  vec3 old = vec3(0.45, 0.1, 0.03);
  vec3 colour = vShade < 0.4 ? mix(young, mid, vShade / 0.4) : mix(mid, old, (vShade - 0.4) / 0.6);
  float alpha = core.a * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(colour * 1.35 * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Nuvola morbida: tante macchie sfumate in un cerchio, con il bordo irregolare. */
function cloudTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    for (let k = 0; k < 26; k += 1) {
      const angle = Math.random() * Math.PI * 2
      const distance = Math.random() * size * 0.22
      const x = size / 2 + Math.cos(angle) * distance
      const y = size / 2 + Math.sin(angle) * distance
      const r = size * (0.12 + Math.random() * 0.18)
      const shade = 200 + Math.floor(Math.random() * 55)
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(${shade},${shade},${shade},0.32)`)
      g.addColorStop(1, `rgba(${shade},${shade},${shade},0)`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  return texture
}

/** Lingua di fuoco: un nucleo morbido, più largo in basso che in alto. */
function flameTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    for (let k = 0; k < 6; k += 1) {
      const y = size * (0.62 - k * 0.07)
      const r = size * (0.36 - k * 0.045)
      const g = ctx.createRadialGradient(size / 2, y, 0, size / 2, y, r)
      g.addColorStop(0, 'rgba(255,255,255,0.45)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
  }
  return new THREE.CanvasTexture(canvas)
}

/** Colore base di un pezzo per materiale: cemento grigio, acciaio con un po' di ruggine, vetro verdino. */
function tintDebris(kind: DebrisMaterial, shade: number, tone: number, into: THREE.Color): THREE.Color {
  if (kind === 'concrete') return into.setRGB(0.42 * shade, 0.4 * shade, 0.37 * shade)
  if (kind === 'metal') {
    // Un pezzo su tre è arrugginito, gli altri sono lamiera grigia.
    const rust = Math.max(0, tone - 0.65) / 0.35
    return into.setRGB((0.5 + 0.02 * rust) * shade, (0.52 - 0.25 * rust) * shade, (0.54 - 0.38 * rust) * shade)
  }
  return into.setRGB(0.6 * shade, 0.8 * shade, 0.82 * shade)
}

function instanced(geometry: THREE.BufferGeometry, count: number, attributes: string[]): THREE.BufferGeometry {
  const copy = geometry.clone()
  for (const name of attributes) copy.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count), 1))
  return copy
}

/** Nel capannone non c'è vento. */
const STILL_AIR = { direction: 0, speed: 0 }

export function FieldEffects() {
  const idle = useFieldStore((state) => state.phase === 'idle')
  // Al cambio di luogo si riparte puliti: gli incendi della città non devono finire in hangar.
  useEffect(() => resetEffects(), [idle])
  return <EffectMeshes />
}

function EffectMeshes() {
  const camera = useThree((state) => state.camera)
  const debrisMeshes = useRef<Array<THREE.InstancedMesh | null>>([])
  const puffMesh = useRef<THREE.InstancedMesh>(null)
  const flameMesh = useRef<THREE.InstancedMesh>(null)

  const assets = useMemo(() => {
    const quad = new THREE.PlaneGeometry(1, 1)
    return {
      debrisGeometries: DEBRIS_SHAPES.map((shape) => buildDebrisGeometry(shape.id)),
      debrisMaterials: {
        concrete: new THREE.MeshLambertMaterial({ color: '#ffffff', map: getWeatheringTexture() }),
        metal: new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.55, roughness: 0.5, side: THREE.DoubleSide }),
        glass: new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true })
      } satisfies Record<DebrisMaterial, THREE.Material>,
      puffGeometry: instanced(quad, PUFF_POOL, ['aAlpha', 'aSeed', 'aShade']),
      flameGeometry: instanced(quad, FIRE_POOL, ['aAlpha', 'aSeed', 'aShade']),
      puffMaterial: new THREE.ShaderMaterial({
        uniforms: { map: { value: cloudTexture() }, tint: { value: new THREE.Color('#d9d4ca') } },
        vertexShader: PUFF_VERTEX,
        fragmentShader: PUFF_FRAGMENT,
        transparent: true,
        depthWrite: false
      }),
      flameMaterial: new THREE.ShaderMaterial({
        uniforms: { map: { value: flameTexture() } },
        vertexShader: PUFF_VERTEX,
        fragmentShader: FLAME_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    }
  }, [])
  useEffect(
    () => () => {
      for (const geometry of assets.debrisGeometries) geometry.dispose()
      for (const material of Object.values(assets.debrisMaterials)) material.dispose()
      assets.puffGeometry.dispose()
      assets.flameGeometry.dispose()
      // Le texture nelle uniform non le libera il materiale.
      ;(assets.puffMaterial.uniforms.map.value as THREE.Texture).dispose()
      ;(assets.flameMaterial.uniforms.map.value as THREE.Texture).dispose()
      assets.puffMaterial.dispose()
      assets.flameMaterial.dispose()
    },
    [assets]
  )

  // Colpi a terra e sui muri alzano polvere e schegge; le esplosioni fanno il resto.
  useEffect(() => {
    const point = new THREE.Vector3()
    const offImpact = impactBus.on((impact) => {
      if (impact.surface !== 'floor') return
      point.set(...impact.position)
      spawnPuffs('dust', point, 1, { radius: 0.3, size: 1.4 * (impact.scale ?? 1), rise: 0.6, life: 3, alpha: 0.4 })
      spawnDebris(point, 2, 4, 0.18, { up: 0.9, spread: 0.2, life: 5 })
    })
    // Solo le esplosioni hanno la palla di fuoco: crolli e urti portano già polvere e macerie.
    const offBlast = blastBus.on((blast) => blast.sound === 'explosion' && explode(point.set(...blast.position), blast.power, blast.rubble))
    // Il piede che si posa solleva la polvere della strada, di più se il mech pesa.
    const offStep = stepBus.on((step) => spawnPuffs('dust', point.set(step.position[0], 0.15, step.position[2]), 4, { radius: 0.55, size: 0.45 + Math.min(1, step.tons / 70), rise: 0.22, life: 1.5, alpha: 0.13, shade: 0.42 }))
    return () => {
      offStep()
      offImpact()
      offBlast()
    }
  }, [])

  // Il colore per istanza deve esistere prima della prima compilazione del materiale.
  useLayoutEffect(() => {
    for (const debris of debrisMeshes.current) {
      if (debris && !debris.instanceColor) debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS_POOL * 3), 3)
    }
  }, [])

  const warm = useRef(3)
  const scratch = useMemo(() => ({ matrix: new THREE.Matrix4(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), colour: new THREE.Color(), counts: new Int32Array(DEBRIS_SHAPES.length) }), [])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    stepEffects(delta, useFieldStore.getState().phase === 'idle' ? STILL_AIR : field.wind)
    const { matrix, quaternion, scale, colour, counts } = scratch

    const meshes = debrisMeshes.current
    counts.fill(0)
    for (const piece of effects.debris) {
      if (!piece.active) continue
      const mesh = meshes[piece.shape]
      if (!mesh) continue
      // Gli ultimi due secondi il pezzo si fa piccolo e sparisce.
      const fade = Math.min(1, (piece.life - piece.age) / 2)
      quaternion.setFromEuler(piece.rotation)
      matrix.compose(piece.position, quaternion, scale.copy(piece.size).multiplyScalar(fade))
      const slot = counts[piece.shape]
      counts[piece.shape] = slot + 1
      mesh.setMatrixAt(slot, matrix)
      mesh.setColorAt(slot, tintDebris(DEBRIS_SHAPES[piece.shape].material, piece.shade, piece.tone, colour))
    }
    for (let shape = 0; shape < meshes.length; shape += 1) {
      const mesh = meshes[shape]
      if (!mesh) continue
      mesh.count = counts[shape]
      // Una forma che non vola non costa nemmeno la preparazione del disegno. Nei primi fotogrammi
      // restano tutte in scena, vuote, così i materiali si compilano subito e non a metà scontro.
      mesh.visible = warm.current > 0 || counts[shape] > 0
      if (counts[shape] === 0) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    if (warm.current > 0) warm.current -= 1

    const cameraQuaternion = camera.quaternion
    const puffs = puffMesh.current
    if (puffs) {
      const alpha = assets.puffGeometry.getAttribute('aAlpha') as THREE.InstancedBufferAttribute
      const seed = assets.puffGeometry.getAttribute('aSeed') as THREE.InstancedBufferAttribute
      const shade = assets.puffGeometry.getAttribute('aShade') as THREE.InstancedBufferAttribute
      let count = 0
      for (const puff of effects.puffs) {
        if (!puff.active) continue
        const t = puff.age / puff.life
        const size = puff.size * (1 + puff.grow * Math.sqrt(t) * 2)
        matrix.compose(puff.position, cameraQuaternion, scale.set(size, size, size))
        puffs.setMatrixAt(count, matrix)
        alpha.setX(count, puff.alpha * Math.min(1, t * puff.fadeIn) * (1 - t) * (1 - t))
        seed.setX(count, puff.seed + t * 0.15)
        shade.setX(count, puff.shade)
        count += 1
      }
      puffs.count = count
      puffs.instanceMatrix.needsUpdate = true
      alpha.needsUpdate = true
      seed.needsUpdate = true
      shade.needsUpdate = true
    }

    const flames = flameMesh.current
    if (flames) {
      const alpha = assets.flameGeometry.getAttribute('aAlpha') as THREE.InstancedBufferAttribute
      const seed = assets.flameGeometry.getAttribute('aSeed') as THREE.InstancedBufferAttribute
      const age = assets.flameGeometry.getAttribute('aShade') as THREE.InstancedBufferAttribute
      let count = 0
      for (const flame of effects.flames) {
        if (!flame.active) continue
        const t = flame.age / flame.life
        const size = flame.size * (1 - t * 0.5)
        matrix.compose(flame.position, cameraQuaternion, scale.set(size, size * 1.5, size))
        flames.setMatrixAt(count, matrix)
        alpha.setX(count, Math.min(1, t * 10) * (1 - t))
        seed.setX(count, flame.seed)
        age.setX(count, t)
        count += 1
      }
      flames.count = count
      flames.instanceMatrix.needsUpdate = true
      alpha.needsUpdate = true
      seed.needsUpdate = true
      age.needsUpdate = true
    }
  })

  return (
    <>
      {DEBRIS_SHAPES.map((shape, index) => (
        <instancedMesh
          key={shape.id}
          ref={(mesh) => {
            debrisMeshes.current[index] = mesh
          }}
          args={[assets.debrisGeometries[index], assets.debrisMaterials[shape.material], DEBRIS_POOL]}
          frustumCulled={false}
          receiveShadow
        />
      ))}
      <instancedMesh ref={puffMesh} args={[assets.puffGeometry, assets.puffMaterial, PUFF_POOL]} frustumCulled={false} renderOrder={8} />
      <instancedMesh ref={flameMesh} args={[assets.flameGeometry, assets.flameMaterial, FIRE_POOL]} frustumCulled={false} renderOrder={9} />
    </>
  )
}
