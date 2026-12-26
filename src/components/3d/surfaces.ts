import * as THREE from 'three'

/** Rumore nello spazio a riposo del modello: niente texture, niente coordinate UV. */
export const NOISE = `float surfaceHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float surfaceNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(surfaceHash(i), surfaceHash(i + vec3(1,0,0)), f.x), mix(surfaceHash(i + vec3(0,1,0)), surfaceHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(surfaceHash(i + vec3(0,0,1)), surfaceHash(i + vec3(1,0,1)), f.x), mix(surfaceHash(i + vec3(0,1,1)), surfaceHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`

/**
 * Stoffa per le figure colorate a vertici: macchie mimetiche e sporco dalla
 * posizione a riposo (seguono il corpo in movimento), pieghe e trama come
 * rilievo. `camo: false` per le tute da lavoro; `metres`: metri per unità del modello. Pelle, plastica chiara e nero restano come sono: si riconoscono dal colore.
 */
export function clothMaterial(color: THREE.ColorRepresentation = '#ffffff', { camo = true, metres = 1 } = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, color, metalness: 0, roughness: 0.86 })
  material.customProgramCacheKey = () => `cloth${camo}-${metres}`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position * ' + metres.toFixed(3) + ';')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRest;
${NOISE}float clothMask(vec3 c) { float l = dot(c, vec3(0.3, 0.6, 0.1)); float skin = smoothstep(1.25, 1.7, c.r / max(c.b, 0.001)) * smoothstep(0.14, 0.24, l); return smoothstep(0.008, 0.03, l) * (1.0 - smoothstep(0.3, 0.45, l)) * (1.0 - skin); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float cloth = clothMask(vColor.rgb);
float blot = surfaceNoise(vRest * vec3(9.0, 7.0, 9.0)) * 0.65 + surfaceNoise(vRest * 23.0) * 0.35;
vec3 camo = blot < 0.42 ? vec3(0.52, 0.5, 0.46) : blot < 0.58 ? vec3(1.0) : vec3(1.3, 1.2, 1.0);
diffuseColor.rgb *= mix(vec3(1.0), camo, cloth * ${camo ? '1.0' : '0.12'});
diffuseColor.rgb *= mix(0.82, 1.06, surfaceNoise(vRest * 41.0)) * mix(0.62, 1.0, smoothstep(0.0, 0.45, vRest.y + 0.12 * surfaceNoise(vRest * 12.0)));`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // Pieghe larghe e trama fine; da lontano la trama sparisce da sola, sotto il pixel.
  float px = length(fwidth(vRest));
  float h = surfaceNoise(vRest * vec3(26.0, 13.0, 26.0)) * 0.011 * cloth + surfaceNoise(vRest * 420.0) * 0.0007 * (1.0 - smoothstep(0.0006, 0.002, px));
  vec3 sx = dFdx(-vViewPosition); vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx); float det = dot(sx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * 0.303);
}`
      )
  }
  return material
}

/**
 * Lamiera vissuta per i mezzi colorati a vertici: polvere in basso e sulle
 * superfici in piano, colature, ruggine, vernice sbiadita a chiazze e lamiere
 * non perfettamente tese; i vetri (scuri e bluastri) restano lisci e riflettono.
 * `metres`: quanti metri vale un'unità del modello; `streaks`: quanto si vedono le colature (0 per le macchine al coperto).
 */
export function wornMaterial(metres: number, rust = 0.5, streaks = 1): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.62, envMapIntensity: 0.5 })
  material.customProgramCacheKey = () => `worn${metres}-${rust}-${streaks}`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vFace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position * ${metres.toFixed(3)}; vFace = normal;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec3 vFace;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float glass = step(vColor.r * 1.35, vColor.b) * (1.0 - smoothstep(0.03, 0.06, vColor.r));
vec2 run = abs(vFace.x) > abs(vFace.z) ? vRest.zy : vRest.xy;
float broad = surfaceNoise(vRest * 1.7) * 0.6 + surfaceNoise(vRest * 6.3) * 0.4;
float fine = surfaceNoise(vRest * 31.0);
float streak = surfaceNoise(vec3(run.x * 19.0, run.y * 1.6, 3.0)) * (1.0 - abs(vFace.y));
float worn = (1.0 - glass) * (1.0 - smoothstep(0.55, 0.65, vColor.r)) * smoothstep(0.02, 0.06, dot(vColor.rgb, vec3(0.333)));
diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * broad, worn) * (0.9 + 0.2 * fine);
diffuseColor.rgb *= 1.0 - ${(0.38 * streaks).toFixed(3)} * smoothstep(0.55, 0.9, streak) * worn;
float bite = smoothstep(${(0.86 - 0.16 * rust).toFixed(3)}, ${(0.92 - 0.16 * rust).toFixed(3)}, broad * 0.7 + fine * 0.3 + 0.1 * (1.0 - smoothstep(0.2, 0.9, vRest.y))) * worn;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.042, 0.018) * (0.6 + 0.8 * fine), bite);
float dust = clamp((1.0 - smoothstep(0.1, 1.1, vRest.y + broad * 0.5)) * 0.6 + max(vFace.y, 0.0) * 0.5 * broad + 0.1, 0.0, 0.8);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.07, 0.052), dust * mix(1.0, 0.35, glass) * smoothstep(0.03, 0.12, vRest.y));`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.95, max(dust, bite)), 0.12 + 0.5 * dust, glass);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float h = (surfaceNoise(vRest * 2.6) * 0.012 + bite * 0.002) * (1.0 - glass);
  vec3 sx = dFdx(-vViewPosition); vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx); float det = dot(sx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * 0.303);
}`
      )
  }
  return material
}
