import * as THREE from 'three'
import { getWornPaint } from '@/lib/surfaces'
import { getMarkingSheet, getPortholes } from '@/lib/textures'
import type { PaintDefinition } from '@/types/mecha'

/**
 * I materiali con cui è costruito ogni pezzo: acciaio verniciato e consumato,
 * acciaio nudo per perni e steli dei pistoni, gomma e vetro. La vernice
 * condivide una sola serie di texture procedurali (`getWornPaint`): sporco che
 * cola, graffi, giunti fra le lamiere e rivetti. L'unico che emette luce è
 * `lens`, le ottiche dei sensori e l'oblò del reattore, e lo fa quanto una
 * spia, non quanto un faro.
 */
export interface MechaMaterials {
  /** Corazza nella tinta della livrea. */
  primary: THREE.MeshStandardMaterial
  /** Struttura e piastre interne. */
  secondary: THREE.MeshStandardMaterial
  /** Meccanica: snodi, canne, griglie. */
  dark: THREE.MeshStandardMaterial
  /** Marcature verniciate. */
  accent: THREE.MeshStandardMaterial
  /** Acciaio nudo lavorato: perni, anelli, steli dei pistoni. */
  steel: THREE.MeshStandardMaterial
  /** Ottiche e oblò. */
  lens: THREE.MeshStandardMaterial
  /** Vetro scuro delle cupole. */
  glass: THREE.MeshStandardMaterial
  /** Tettuccio della cabina: vetro blindato fumé, riflette il cielo. */
  canopy: THREE.MeshStandardMaterial
  /** Schermi della consolle di pilotaggio. */
  screen: THREE.MeshStandardMaterial
  /** Spie di stato: verde fissa che pulsa piano e ambra a lampi (`animateStatusLights`). */
  statusGreen: THREE.MeshStandardMaterial
  statusAmber: THREE.MeshStandardMaterial
  /** Luci di via e fari: il colore sta nei vertici, così tutte insieme sono una draw call. */
  beacon: THREE.MeshBasicMaterial
  /** File di oblò accesi: dicono che dentro ci vive qualcuno. */
  portholes: THREE.MeshBasicMaterial
  /** Scritte e strisce di servizio, tutte nello stesso foglio. */
  decal: THREE.MeshLambertMaterial
  rubber: THREE.MeshStandardMaterial
}

const LENS_EMISSION = 0.28
/** Rilievo dei giunti e delle ammaccature: abbastanza da prendere la luce radente. */
const PAINT_RELIEF = new THREE.Vector2(0.8, 0.8)

/**
 * Vernice su lamiera: satinata, come una macchina da lavoro. Niente mano di
 * trasparente: a mech pieno schermo costava 3 ms di scheda video, e su una
 * vernice opaca e sporca non si vedeva.
 */
function painted(color: string, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  const wear = getWornPaint()
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    map: wear.map,
    roughnessMap: wear.roughnessMap,
    normalMap: wear.normalMap,
    normalScale: PAINT_RELIEF
  })
}

/** Acciaio lavorato a macchina, unto e rigato: riflette l'officina. */
function bareSteel(): THREE.MeshStandardMaterial {
  const wear = getWornPaint()
  return new THREE.MeshStandardMaterial({
    color: '#9aa1a7',
    roughness: 0.2,
    metalness: 0.95,
    roughnessMap: wear.roughnessMap,
    normalMap: wear.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25)
  })
}

/**
 * Vernice che se ne va a scaglie. Il quarto canale del colore dei vertici dice
 * quanto un punto è esposto: sopra 1 è uno spigolo, sotto 1 è un giunto unto.
 * Sommato alla mappa delle scrostature dà scaglie dal bordo netto: acciaio nudo
 * al centro, un orlo di fondo scuro attorno. Nessuna lettura di texture in più.
 */
export function exposeMetal(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      /* glsl */ `#include <metalnessmap_fragment>
      #if defined(USE_COLOR_ALPHA) && defined(USE_ROUGHNESSMAP)
      {
        float exposure = max(0.0, vColor.a - 1.0) * 0.8 + texelRoughness.b * 0.7;
        float bare = smoothstep(0.68, 0.75, exposure);
        float primer = smoothstep(0.58, 0.68, exposure) - bare;
        float oil = clamp(1.0 - vColor.a, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.5 * primer), vec3(0.36, 0.365, 0.37), bare);
        roughnessFactor = mix(roughnessFactor, 0.36, bare);
        metalnessFactor = mix(metalnessFactor, 0.85, bare);
        diffuseColor.rgb *= 1.0 - 0.62 * oil;
        roughnessFactor = mix(roughnessFactor, 0.2, oil * 0.8);
      }
      #endif`
    )
  }
  material.customProgramCacheKey = () => 'vernice-scrostata'
}

let beacon: THREE.MeshBasicMaterial | null = null
let decal: THREE.MeshLambertMaterial | null = null
let portholes: THREE.MeshBasicMaterial | null = null

function decalMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ map: getMarkingSheet().texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
}

let canopy: THREE.MeshStandardMaterial | null = null
let screen: THREE.MeshStandardMaterial | null = null

function canopyMaterial(): THREE.MeshStandardMaterial {
  // Vetro blindato fumé, semitrasparente: da fuori si intravede il pilota seduto. Misurato con sei
  // mech in vista costa qualche decimo di millisecondo; il riflesso lo fa la mano di trasparente sopra.
  canopy ??= new THREE.MeshPhysicalMaterial({ color: '#1a2226', roughness: 0.06, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.4, transparent: true, opacity: 0.5, depthWrite: false })
  return canopy
}

function screenMaterial(): THREE.MeshStandardMaterial {
  screen ??= new THREE.MeshStandardMaterial({ color: '#0c1418', emissive: new THREE.Color('#5ad1ff'), emissiveIntensity: 0.35, roughness: 0.3, metalness: 0 })
  return screen
}

let statusGreen: THREE.MeshStandardMaterial | null = null
let statusAmber: THREE.MeshStandardMaterial | null = null

function statusLight(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#0b0d0e', emissive: new THREE.Color(color), emissiveIntensity: 0.6, roughness: 0.3, metalness: 0 })
}

/** Spie di tutti i mech: la verde respira, l'ambra lampeggia due volte ogni due secondi. */
export function animateStatusLights(time: number): void {
  if (statusGreen) statusGreen.emissiveIntensity = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time * 2.1))
  if (statusAmber) {
    const t = time % 2
    statusAmber.emissiveIntensity = (t < 0.08 || (t > 0.22 && t < 0.3)) ? 1.6 : 0.05
  }
}

let steel: THREE.MeshStandardMaterial | null = null

function steelMaterial(): THREE.MeshStandardMaterial {
  steel ??= bareSteel()
  return steel
}

function createLens(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: '#0c0f12',
    emissive: new THREE.Color(color),
    emissiveIntensity: LENS_EMISSION,
    roughness: 0.25,
    metalness: 0.2
  })
}

function createMechaMaterials(palette: PaintDefinition): MechaMaterials {
  return {
    primary: painted(palette.primary, palette.roughness * 0.85, palette.metalness),
    secondary: painted(palette.secondary, 0.45, 0.25),
    dark: painted(palette.dark, 0.38, 0.45),
    accent: painted(palette.accent, 0.42, 0.1),
    steel: steelMaterial(),
    lens: lensOf(palette.lens),
    // Vetro fumé: abbastanza chiaro da leggerne la forma, scuro quanto basta da non vederci dentro.
    glass: new THREE.MeshStandardMaterial({ color: '#262e33', roughness: 0.16, metalness: 0.45 }),
    canopy: canopyMaterial(),
    screen: screenMaterial(),
    statusGreen: (statusGreen ??= statusLight('#62e08a')),
    statusAmber: (statusAmber ??= statusLight('#ffb02e')),
    beacon: (beacon ??= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    decal: (decal ??= decalMaterial()),
    portholes: (portholes ??= new THREE.MeshBasicMaterial({ map: getPortholes(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
    rubber: new THREE.MeshStandardMaterial({ color: '#0d0f11', roughness: 0.95, metalness: 0 })
  }
}

const lenses = new Map<string, THREE.MeshStandardMaterial>()
const cache = new Map<string, MechaMaterials>()

function lensOf(color: string): THREE.MeshStandardMaterial {
  let lens = lenses.get(color)
  if (!lens) {
    lens = createLens(color)
    lenses.set(color, lens)
  }
  return lens
}

function materialsOf(palette: PaintDefinition): MechaMaterials {
  let materials = cache.get(palette.id)
  if (!materials) {
    materials = createMechaMaterials(palette)
    cache.set(palette.id, materials)
  }
  return materials
}

/**
 * Materiali di una livrea. Sono condivisi da tutti i pezzi che la usano:
 * è questo che permette di fondere un mecha intero in una mesh per materiale.
 * Le livree sono poche e fisse, quindi i materiali non vengono mai distrutti.
 * @param lensColor colore delle ottiche, se diverso da quello della livrea:
 *   cambia solo `lens`, il resto resta quello condiviso
 */
export function useMechaMaterials(palette: PaintDefinition, lensColor: string = palette.lens): MechaMaterials {
  const key = `${palette.id}:${lensColor}`
  let materials = cache.get(key)
  if (!materials) {
    materials = { ...materialsOf(palette), lens: lensOf(lensColor) }
    cache.set(key, materials)
  }
  return materials
}
