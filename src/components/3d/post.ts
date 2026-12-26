import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { weather } from '@/lib/weather'
import { useQualityStore } from '@/store/useQualityStore'

/* ============================================================================
 * Post processing
 * Su qualità alta il mondo si disegna in un bersaglio a mezza virgola mobile,
 * con l'antialias; poi un passaggio solo mette alone delle luci, colore,
 * vignettatura, grana, gocce sul vetro della cabina, e la curva AgX. L'alone
 * nasce da quattro riduzioni e tre ingrandimenti a bassa risoluzione.
 * Su qualità bassa niente di tutto questo: si disegna diretto a schermo.
 * La cabina si disegna dopo, sopra: gli strumenti non passano dalla curva.
 * ========================================================================== */

/** Taratura del colore: la cambia chi cambia luogo (`setLook`). */
export interface Look {
  /** Tinta delle ombre e delle luci, moltiplicatori attorno a 1. */
  shadows: [number, number, number]
  lights: [number, number, number]
  saturation: number
  contrast: number
  vignette: number
  bloom: number
}

export const LOOKS = {
  /** Capannone: ombre fredde, lampade calde, alone sulle plafoniere. */
  hangar: { shadows: [0.94, 0.99, 1.06], lights: [1.03, 1, 0.96], saturation: 1.06, contrast: 1.06, vignette: 0.3, bloom: 0.5 },
  /** Sala del mech: solo il mech, il resto sprofonda. */
  showroom: { shadows: [0.95, 0.99, 1.05], lights: [1.03, 1, 0.97], saturation: 1.05, contrast: 1.08, vignette: 0.42, bloom: 0.4 },
  station: { shadows: [0.97, 1, 1.03], lights: [1.02, 1, 0.98], saturation: 1.08, contrast: 1.05, vignette: 0.16, bloom: 0.25 },
  district: { shadows: [0.96, 0.99, 1.04], lights: [1.03, 1, 0.96], saturation: 0.98, contrast: 1.08, vignette: 0.24, bloom: 0.32 },
  industrial: { shadows: [0.99, 1, 0.99], lights: [1.05, 1, 0.93], saturation: 0.96, contrast: 1.08, vignette: 0.24, bloom: 0.36 }
} satisfies Record<string, Look>

/** Pioggia: colori più spenti e freddi, qualunque sia il luogo. */
const RAIN_SATURATION = 0.8
const RAIN_TINT = new THREE.Vector3(0.95, 1, 1.05)
const LEVELS = 4
const SAMPLES = 4

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, toneMapped = false): FullScreenQuad =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped }))

const SHRINK = /* glsl */ `
  uniform sampler2D map; uniform vec2 texel; uniform float cut; varying vec2 vUv;
  vec3 lit(vec2 at) { vec3 c = min(texture2D(map, at).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return c * mix(1.0, smoothstep(0.85, 1.6, l), cut); }
  void main() {
    vec3 c = lit(vUv) * 4.0 + lit(vUv + texel) + lit(vUv - texel) + lit(vUv + vec2(texel.x, -texel.y)) + lit(vUv + vec2(-texel.x, texel.y));
    gl_FragColor = vec4(c / 8.0, 1.0);
  }`

const GROW = /* glsl */ `
  uniform sampler2D map; uniform sampler2D wide; uniform vec2 texel; varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(wide, vUv + vec2(x, y) * texel).rgb; }
  void main() {
    vec3 soft = (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0) + 2.0 * (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0))) / 12.0;
    gl_FragColor = vec4(texture2D(map, vUv).rgb * 0.45 + soft * 0.8, 1.0);
  }`

const FINISH = /* glsl */ `
  uniform sampler2D map; uniform sampler2D glow;
  uniform vec3 shadows; uniform vec3 lights;
  uniform float saturation; uniform float contrast; uniform float vignette; uniform float bloom;
  uniform float time; uniform float aspect; uniform float drops;
  varying vec2 vUv;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Gocce sul vetro: una per casella, nasce, cola piano e sparisce. Rende di quanto spostano l'immagine.
  vec2 drop(vec2 uv, float cells, float seed) {
    vec2 grid = uv * vec2(aspect, 1.0) * cells; vec2 id = floor(grid);
    float born = hash(id + seed); float age = fract(time * (0.05 + 0.08 * born) + born * 7.0); float turn = floor(time * (0.05 + 0.08 * born) + born * 7.0);
    vec2 centre = 0.25 + 0.5 * vec2(hash(id + turn * 3.1 + seed), hash(id.yx - turn * 1.7 + seed));
    centre.y -= 0.22 * age * age;
    vec2 to = fract(grid) - centre; to.y *= 0.8;
    float size = 0.05 + 0.13 * hash(id * 1.7 + turn); float inside = smoothstep(size, size * 0.2, length(to));
    return to * inside * smoothstep(0.0, 0.05, age) * smoothstep(1.0, 0.75, age) * step(1.0 - drops * 0.55, hash(id + turn + seed * 2.0));
  }
  void main() {
    vec2 uv = vUv;
    if (drops > 0.0) uv -= (drop(vUv, 9.0, 1.0) + drop(vUv, 17.0, 5.0)) * 0.2;
    vec3 c = texture2D(map, uv).rgb + texture2D(glow, vUv).rgb * bloom * 0.35;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(l), c, saturation), 0.0);
    c *= mix(shadows, lights, smoothstep(0.02, 0.6, l));
    c = 0.18 * pow(c / 0.18, vec3(contrast));
    vec2 q = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.45), 1.0);
    c *= 1.0 - vignette * smoothstep(0.12, 0.75, dot(q, q) * 1.9);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash(gl_FragCoord.xy + fract(time) * 91.7) - 0.5) * 0.016;
  }`

const value = <T>(v: T): { value: T } => ({ value: v })

function createChain() {
  const options = { type: THREE.HalfFloatType, depthBuffer: false } as const
  return {
    world: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: SAMPLES }),
    down: Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, options)),
    up: Array.from({ length: LEVELS - 1 }, () => new THREE.WebGLRenderTarget(4, 4, options)),
    shrink: pass({ map: value(null), texel: value(new THREE.Vector2()), cut: value(0) }, SHRINK),
    grow: pass({ map: value(null), wide: value(null), texel: value(new THREE.Vector2()) }, GROW),
    finish: pass(
      {
        map: value(null), glow: value(null), shadows: value(new THREE.Vector3()), lights: value(new THREE.Vector3()), saturation: value(1), contrast: value(1),
        vignette: value(0), bloom: value(0), time: value(0), aspect: value(1), drops: value(0)
      },
      FINISH,
      true
    )
  }
}

const size = new THREE.Vector2()
/** Una catena per ogni contesto grafico: se la scena rinasce, rinasce anche lei. */
const chains = new WeakMap<THREE.WebGLRenderer, ReturnType<typeof createChain>>()
let look: Look = LOOKS.hangar

export function setLook(next: Look): void {
  look = next
}

function chainOf(gl: THREE.WebGLRenderer): ReturnType<typeof createChain> {
  let chain = chains.get(gl)
  if (!chain) chains.set(gl, (chain = createChain()))
  gl.getDrawingBufferSize(size)
  if (chain.world.width !== size.x || chain.world.height !== size.y) {
    chain.world.setSize(size.x, size.y)
    const at = (level: number): [number, number] => [Math.max(1, size.x >> level), Math.max(1, size.y >> level)]
    chain.down.forEach((target, k) => target.setSize(...at(k + 1)))
    chain.up.forEach((target, k) => target.setSize(...at(k + 1)))
  }
  return chain
}

const active = (): boolean => useQualityStore.getState().tier === 'high'

/** Compila gli shader del mondo per il bersaglio in cui verranno disegnati davvero: a schermo sarebbero altri. */
export function compileWorld(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  gl.setRenderTarget(active() ? chainOf(gl).world : null)
  gl.compile(scene, camera)
  gl.setRenderTarget(null)
}

/** Disegna il mondo a schermo. `glass`: si guarda attraverso il vetro della cabina, che con la pioggia si riempie di gocce. */
export function drawWorld(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, glass = false): void {
  if (!active()) {
    gl.render(scene, camera)
    return
  }
  const { world, down, up, shrink, grow, finish } = chainOf(gl)
  gl.setRenderTarget(world)
  gl.render(scene, camera)

  const draw = (quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null, uniforms: Record<string, unknown>): void => {
    const material = quad.material as THREE.ShaderMaterial
    for (const [name, next] of Object.entries(uniforms)) material.uniforms[name].value = next
    gl.setRenderTarget(target)
    quad.render(gl)
  }
  // `render` conta le chiamate da capo a ogni passaggio: chi le legge vuole quelle del mondo.
  const { calls, triangles } = gl.info.render
  const texel = (target: THREE.WebGLRenderTarget): THREE.Vector2 => new THREE.Vector2(1 / target.width, 1 / target.height)
  let from = world
  for (const target of down) {
    draw(shrink, target, { map: from.texture, texel: texel(from), cut: from === world ? 1 : 0 })
    from = target
  }
  for (let k = up.length - 1; k >= 0; k -= 1) {
    draw(grow, up[k], { map: down[k].texture, wide: from.texture, texel: texel(from) })
    from = up[k]
  }

  const { rain } = weather
  const uniforms = (finish.material as THREE.ShaderMaterial).uniforms
  uniforms.shadows.value.fromArray(look.shadows).lerp(RAIN_TINT, rain * 0.6)
  uniforms.lights.value.fromArray(look.lights).lerp(RAIN_TINT, rain * 0.6)
  draw(finish, null, {
    map: world.texture,
    glow: from.texture,
    saturation: look.saturation * THREE.MathUtils.lerp(1, RAIN_SATURATION, rain),
    contrast: THREE.MathUtils.lerp(look.contrast, 1, rain),
    vignette: look.vignette,
    bloom: look.bloom,
    time: (performance.now() / 1000) % 1000,
    aspect: size.x / size.y,
    drops: glass ? rain : 0
  })
  gl.info.render.calls = calls
  gl.info.render.triangles = triangles
}
