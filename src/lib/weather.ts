import * as THREE from 'three'

/* ============================================================================
 * Meteo
 * Ogni tanto piove. Lo decide il caso: in missione quando si parte, alla base
 * quando si apre l'hangar. Può piovere da subito, o cominciare (o smettere) a
 * metà. Qui c'è solo lo stato; chi disegna la pioggia, il cielo e la luce lo legge.
 * ========================================================================== */

/** Quota di giornate con la pioggia: più o meno una su tre. */
export const RAIN_CHANCE = 0.35
/** Secondi perché la pioggia arrivi al pieno, e perché il terreno si bagni e si asciughi. */
const RAIN_RISE = 14
const SOAK = 20
const DRY = 75

export interface Forecast {
  /** Secondi dall'inizio dopo i quali comincia (0: piove già), o null se non piove. */
  from: number | null
  /** Secondi dall'inizio dopo i quali smette. */
  until: number
  /** Quanto forte, 0-1. */
  strength: number
}

/** Il tempo di adesso: comincia sereno, `startWeather` decide. */
export const weather = {
  forecast: { from: null, until: 0, strength: 0 } as Forecast,
  /** Secondi da quando è cominciata questa giornata. */
  time: 0,
  /** Pioggia che cade adesso, 0-1. */
  rain: 0,
  /** Quanto è bagnato il terreno, 0-1: resta anche quando ha smesso. */
  wet: 0
}

/** La stessa quantità di bagnato per tutti i materiali all'aperto: un solo valore da aggiornare. */
export const WET = { value: 0 }

/** Che tempo farà. In squadra `random` è lo stesso per tutti; da soli è il caso. */
export function drawForecast(random: () => number = Math.random): Forecast {
  if (random() >= RAIN_CHANCE) return { from: null, until: 0, strength: 0 }
  const strength = 0.45 + random() * 0.55
  // Metà delle volte piove già; se no arriva nei primi minuti.
  const from = random() < 0.5 ? 0 : 30 + random() * 150
  return { from, until: from + 150 + random() * 400, strength }
}

const falling = (forecast: Forecast, time: number): boolean => forecast.from !== null && time >= forecast.from && time < forecast.until

/** Ricomincia da capo con una previsione nuova: se piove già, il terreno è già bagnato. */
export function startWeather(forecast: Forecast = drawForecast()): void {
  weather.forecast = forecast
  weather.time = 0
  weather.rain = falling(forecast, 0) ? forecast.strength : 0
  weather.wet = weather.rain > 0 ? 1 : 0
  WET.value = weather.wet
}

export function stepWeather(delta: number): void {
  // Un vuoto lungo si recupera a passi corti: la pioggia caduta intanto bagna lo stesso.
  for (; delta > 0.5; delta -= 0.5) advance(0.5)
  advance(delta)
}

function advance(delta: number): void {
  weather.time += delta
  const target = falling(weather.forecast, weather.time) ? weather.forecast.strength : 0
  const reach = delta / RAIN_RISE
  weather.rain += THREE.MathUtils.clamp(target - weather.rain, -reach, reach)
  weather.wet = THREE.MathUtils.clamp(weather.wet + (weather.rain > 0.08 ? (delta / SOAK) * (0.4 + weather.rain) : -delta / DRY), 0, 1)
  WET.value = weather.wet
}

/**
 * Fa bagnare un materiale illuminato (Lambert o Standard) quando piove: più scuro e più lucido dove guarda in su.
 * `puddles`: anche pozzanghere, per i terreni; vuole una mesh non istanziata.
 */
export function wettable<T extends THREE.Material>(material: T, puddles = false): T {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.uniforms.uWet = WET
    shader.fragmentShader = `uniform float uWet;\n${shader.fragmentShader}`
    if (puddles) {
      shader.vertexShader = `varying vec3 vWetAt;\n${shader.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\nvWetAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = `varying vec3 vWetAt;
float wetHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float wetNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wetHash(i), wetHash(i + vec2(1, 0)), f.x), mix(wetHash(i + vec2(0, 1)), wetHash(i + vec2(1, 1)), f.x), f.y); }
${shader.fragmentShader}`
    }
    const pool = puddles ? 'smoothstep(0.58, 0.78, wetNoise(vWetAt.xz * 0.33) * 0.7 + wetNoise(vWetAt.xz * 1.4) * 0.3) * smoothstep(0.35, 1.0, uWet)' : '0.0'
    const smooth = shader.fragmentShader.includes('#include <roughnessmap_fragment>') ? 'roughnessFactor = mix(roughnessFactor, mix(0.38, 0.05, wetPool), wetHere * mix(0.75, 1.0, wetPool));' : ''
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
float wetUp = clamp(inverseTransformDirection(normal, viewMatrix).y, 0.0, 1.0);
float wetHere = uWet * mix(0.45, 1.0, wetUp);
float wetPool = 0.0;
if (uWet > 0.35 && wetUp > 0.9) wetPool = ${pool};
diffuseColor.rgb *= mix(1.0, mix(0.62, 0.4, wetPool), wetHere);
normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, wetPool));
// Il cielo coperto riflesso: la mappa d'ambiente è quella dell'hangar, fuori non lo conosce.
float wetSky = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
totalEmissiveRadiance += vec3(0.21, 0.235, 0.26) * wetHere * wetUp * mix(0.35 * wetSky, 0.06 + 0.7 * wetSky, wetPool);
${smooth}`
    )
  }
  material.customProgramCacheKey = () => `${key}-wet${puddles}`
  return material
}
