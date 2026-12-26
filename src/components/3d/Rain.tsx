import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { field } from '@/field/fieldState'
import { startWeather, stepWeather, weather } from '@/lib/weather'
import { inSquad } from '@/net/role'
import { useQualityTier } from '@/store/useQualityStore'
import { BACK, FRONT, HALF_WIDTH, HEIGHT } from './hangarShell'
import { seeded } from './city/cityGeometry'

/* ============================================================================
 * Pioggia
 * Una scatola di gocce attorno all'occhio, mosse dalla scheda video: ognuna sta
 * ferma nel mondo mentre l'occhio si sposta, e chi esce da un lato rientra
 * dall'altro. A terra gli schizzi, solo da vicino. Due disegni in tutto.
 * Nel capannone non piove: da dentro la scatola sta fuori dal portone.
 * shortcut: piove anche sotto i solai dei palazzi; se un giorno si entrerà a piedi negli interni servirà una maschera dei tetti.
 * ========================================================================== */

const BOX = new THREE.Vector3(46, 26, 46)
/** Fuori dal portone: dove si mette la pioggia quando l'occhio è nel capannone. */
const DOORSTEP = new THREE.Vector3(0, 11, BACK - 24)
const DROPS = { high: 9000, low: 3000 }
const SPLASHES = { high: 700, low: 260 }
/** Velocità di caduta, unità al secondo. */
const FALL = 11
const SPLASH_REACH = 30
/** Sopra quest'altezza gli schizzi non si distinguono. */
const SPLASH_CEILING = 22
const SHED = `bool inShed(vec3 p) { return uShed > 0.5 && abs(p.x) < ${HALF_WIDTH.toFixed(1)} && p.y < ${HEIGHT.toFixed(1)} && p.z > ${BACK.toFixed(1)} && p.z < ${FRONT.toFixed(1)}; }`

const DROP_VERTEX = /* glsl */ `
  attribute vec3 seed;
  uniform vec3 uEye; uniform vec3 uBox; uniform vec2 uWind; uniform float uTime; uniform float uShed; uniform float uThin;
  varying vec2 vAt; varying float vAlpha;
  ${SHED}
  void main() {
    vec3 velocity = vec3(uWind.x, -${FALL.toFixed(1)} * (0.8 + 0.4 * seed.x), uWind.y);
    vec3 p = mod(seed * uBox + velocity * uTime - uEye + 0.5 * uBox, uBox) - 0.5 * uBox + uEye;
    vec3 away = p - cameraPosition; float far = length(away);
    // Mai più sottile di un pixel, o sfarfalla: sotto, sbiadisce.
    float width = 0.007; float shown = max(width, far * uThin);
    vec3 axis = normalize(velocity); vec3 side = normalize(cross(axis, away));
    vec3 at = p + axis * position.y * (0.55 + 0.4 * seed.z) + side * position.x * shown;
    vAt = position.xy * 2.0;
    vAlpha = (width / shown) * smoothstep(1.5, 5.0, far) * (1.0 - smoothstep(0.32, 0.5, length((p.xz - uEye.xz) / uBox.xz)));
    gl_Position = p.y < 0.0 || inShed(p) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(at, 1.0);
  }`

const DROP_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; varying vec2 vAt; varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha * (1.0 - vAt.x * vAt.x) * (1.0 - vAt.y * vAt.y) * 0.8);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const SPLASH_VERTEX = /* glsl */ `
  attribute vec3 seed;
  uniform vec3 uEye; uniform float uTime; uniform float uShed;
  varying vec2 vAt; varying float vAge;
  ${SHED}
  void main() {
    float clock = uTime * (2.2 + seed.z) + seed.y * 9.0; vAge = fract(clock);
    vec2 jump = fract(vec2(floor(clock) * 0.618, floor(clock) * 0.377) + seed.xz);
    vec2 at = mod(jump * ${SPLASH_REACH.toFixed(1)} - uEye.xz + ${(SPLASH_REACH / 2).toFixed(1)}, ${SPLASH_REACH.toFixed(1)}) - ${(SPLASH_REACH / 2).toFixed(1)} + uEye.xz;
    vAt = position.xy * 2.0;
    vec3 p = vec3(at.x, 0.035, at.y) + vec3(position.x, 0.0, position.y) * (0.05 + 0.22 * vAge);
    gl_Position = inShed(p) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`

const SPLASH_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; varying vec2 vAt; varying float vAge;
  void main() {
    float r = length(vAt); float ring = smoothstep(0.55, 0.8, r) * smoothstep(1.0, 0.85, r) + (1.0 - smoothstep(0.0, 0.3, r)) * (1.0 - smoothstep(0.0, 0.3, vAge));
    gl_FragColor = vec4(uColor, ring * (1.0 - vAge) * 0.22);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** Un quadretto ripetuto, con tre numeri a caso per ogni copia. */
function scatter(count: number): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  const random = seeded(17)
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 3 }, random), 3))
  return geometry
}

// Alla base il tempo lo decide il caso all'avvio; ogni missione poi porta il suo.
startWeather()

/** `hidden`: nella sala del mech e al banco non si vede fuori, ma il tempo va avanti. */
export function Rain({ outdoor, hidden }: { outdoor: boolean; hidden: boolean }) {
  const tier = useQualityTier()
  const root = useRef<THREE.Group>(null)
  const splash = useRef<THREE.Mesh>(null)
  const { uniforms, materials } = useMemo(() => {
    const uniforms = {
      uEye: { value: new THREE.Vector3() },
      uBox: { value: BOX },
      uWind: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uShed: { value: 0 },
      uThin: { value: 0.001 },
      uColor: { value: new THREE.Color('#c4d0da') }
    }
    const make = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    return { uniforms, materials: [make(DROP_VERTEX, DROP_FRAGMENT), make(SPLASH_VERTEX, SPLASH_FRAGMENT)] }
  }, [])
  const geometries = useMemo(() => [scatter(DROPS[tier]), scatter(SPLASHES[tier])], [tier])

  useFrame(({ camera, size, viewport }, delta) => {
    // In squadra vale il tempo vero: chi si blocca per qualche secondo resterebbe indietro, con la pioggia che smette in momenti diversi.
    stepWeather(inSquad() ? delta : Math.min(delta, 0.1))
    const { rain } = weather
    if (!root.current || !splash.current) return
    root.current.visible = rain > 0.01 && !hidden
    if (!root.current.visible) return
    const { position } = camera
    const sheltered = !outdoor && Math.abs(position.x) < HALF_WIDTH && position.y < HEIGHT && position.z > BACK && position.z < FRONT
    uniforms.uShed.value = outdoor ? 0 : 1
    uniforms.uEye.value.copy(sheltered ? DOORSTEP : position)
    uniforms.uTime.value += delta
    const { direction, speed } = field.wind
    uniforms.uWind.value.set(Math.sin(direction), Math.cos(direction)).multiplyScalar(speed * 0.35)
    uniforms.uThin.value = (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2)) / (size.height * viewport.dpr)
    geometries[0].instanceCount = Math.round(DROPS[tier] * rain)
    geometries[1].instanceCount = Math.round(SPLASHES[tier] * rain)
    splash.current.visible = !sheltered && position.y < SPLASH_CEILING
  })

  return (
    <group ref={root} visible={false}>
      <mesh geometry={geometries[0]} material={materials[0]} frustumCulled={false} renderOrder={20} />
      <mesh ref={splash} geometry={geometries[1]} material={materials[1]} frustumCulled={false} renderOrder={20} />
    </group>
  )
}
