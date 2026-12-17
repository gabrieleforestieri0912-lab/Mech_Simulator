import * as THREE from 'three'
import { getWornPaint } from '@/lib/surfaces'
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
  /** Corazza nella tinta della livrea, sotto una mano di trasparente lucido. */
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
  /** Tettuccio della cabina: vetro azzurrato e lucido, riflette il cielo. */
  canopy: THREE.MeshStandardMaterial
  /** Schermi della consolle di pilotaggio. */
  screen: THREE.MeshStandardMaterial
  /** Spie di stato: verde fissa che pulsa piano e ambra a lampi (`animateStatusLights`). */
  statusGreen: THREE.MeshStandardMaterial
  statusAmber: THREE.MeshStandardMaterial
  rubber: THREE.MeshStandardMaterial
}

const LENS_EMISSION = 0.28
/** Rilievo dei giunti e delle ammaccature: abbastanza da prendere la luce radente. */
const PAINT_RELIEF = new THREE.Vector2(0.55, 0.55)

/**
 * Vernice su lamiera. `gloss` è la mano di trasparente: solo la corazza ce l'ha e
 * riflette l'officina e il cielo come una carrozzeria (costa circa il 10% di scheda
 * video quando un mech riempie lo schermo, per questo non va sulle parti interne).
 * La rugosità della vernice sotto resta quella della livrea, con lo sporco sopra.
 */
function painted(color: string, roughness: number, metalness: number, gloss = 0): THREE.MeshStandardMaterial {
  const wear = getWornPaint()
  const options = {
    color,
    roughness,
    metalness,
    map: wear.map,
    roughnessMap: wear.roughnessMap,
    normalMap: wear.normalMap,
    normalScale: PAINT_RELIEF
  }
  if (gloss <= 0) return new THREE.MeshStandardMaterial(options)
  return new THREE.MeshPhysicalMaterial({ ...options, clearcoat: gloss, clearcoatRoughness: 0.14 })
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

let canopy: THREE.MeshStandardMaterial | null = null
let screen: THREE.MeshStandardMaterial | null = null

function canopyMaterial(): THREE.MeshStandardMaterial {
  // Opaco e lucido: un vetro trasparente su sei mech costava quasi due millisecondi di scheda video.
  // Il riflesso lo fa la mano di trasparente: vetro scuro sotto, specchio sopra.
  canopy ??= new THREE.MeshPhysicalMaterial({ color: '#2f5468', roughness: 0.04, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.4 })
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
    primary: painted(palette.primary, palette.roughness * 0.75, palette.metalness, 0.85),
    secondary: painted(palette.secondary, 0.45, 0.25),
    dark: painted(palette.dark, 0.38, 0.45),
    accent: painted(palette.accent, 0.42, 0.1),
    steel: steelMaterial(),
    lens: lensOf(palette.lens),
    // Vetro fumé: abbastanza chiaro da leggerne la forma, scuro quanto basta da non vederci dentro.
    glass: new THREE.MeshStandardMaterial({ color: '#46545e', roughness: 0.22, metalness: 0.45 }),
    canopy: canopyMaterial(),
    screen: screenMaterial(),
    statusGreen: (statusGreen ??= statusLight('#62e08a')),
    statusAmber: (statusAmber ??= statusLight('#ffb02e')),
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
