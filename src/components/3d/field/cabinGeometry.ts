import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import type { Vec3 } from '@/types/mecha'
import type { PilotProfile } from '@/data/crew'
import cabinUrl from '@/assets/models/cabine.glb?inline'
import table from '@/assets/models/cabine.json'
import cardsUrl from '@/assets/textures/cabina-carte.webp?inline'
import grainUrl from '@/assets/textures/cabina-grana.webp?inline'
import glassUrl from '@/assets/textures/cabina-vetro.webp?inline'
import { paintFigure, pilotPalette } from '../figures'
import { tile } from './mapTextures'

/* ============================================================================
 * Abitacolo
 * Ogni telaio ha la sua cabina, modellata in Blender (`tools/modelli/blender/cabine.py`)
 * attorno agli occhi del pilota, che sono l'origine. +Z è avanti, +Y in alto;
 * guardando avanti la destra del pilota è −X. È grande quanto una cabina vera
 * su qualunque mech: dentro c'è sempre una persona. La luce è già cotta nei
 * vertici. Schermi, lancette, ventola e cloche stanno dove dice `cabine.json`,
 * scritto insieme al modello.
 * ========================================================================== */

export interface ScreenFrame {
  position: Vec3
  yaw: number
  /** Inclinazione verso l'alto, radianti. */
  tilt: number
  size: [number, number]
}

export const DIALS = ['fuel', 'battery', 'heat', 'speed'] as const
type FrameName = 'condition' | 'navigation' | 'armament' | 'caution0' | 'caution1' | 'stores' | 'clock' | 'fan' | (typeof DIALS)[number]
export type CabinLayout = Record<FrameName, ScreenFrame> & {
  /** Snodo della cloche sinistra; la destra è speculare. */
  stick: Vec3
  /** Chiodo a cui sono appese le piastrine. */
  tag: Vec3
  cloche: 'moderna' | 'leva' | 'staffa'
}
export const CABINS = table as unknown as Record<string, CabinLayout>
export const DEFAULT_CABIN = 'chassis-aegis-7'
/** Vernici scure e vetri stretti: queste cabine escono buie dalla cottura, e si schiariscono qui. */
export const CABIN_LIGHT: Record<string, number> = { 'chassis-scorpione-s4': 2.2, 'chassis-titan-3': 1.9, 'chassis-arachne-q4': 2.4, 'chassis-pike-p0': 2.2 }

/** Orientamento di uno schermo: il piano guarda il pilota. */
export function screenRotation({ yaw, tilt }: ScreenFrame): THREE.Euler {
  return new THREE.Euler(-tilt, Math.PI + yaw, 0, 'YXZ')
}

/** Da sinistra in basso a destra in alto: tre quarti di giro. Restituisce l'angolo della lancetta. */
export function needleAngle(value: number): number {
  return Math.PI * 0.75 - THREE.MathUtils.clamp(value, 0, 1) * Math.PI * 1.5
}

/** I pezzi di `cabine.glb`: `<telaio>`, `<telaio>-luci`, `-carte`, `-allarme`, le cloche e le minuterie che si muovono. */
export function useCabinModel(): (name: string) => THREE.BufferGeometry {
  const { nodes } = useGLTF(cabinUrl)
  return useMemo(() => (name) => (nodes[name] as THREE.Mesh).geometry, [nodes])
}
useGLTF.preload(cabinUrl)

/** Le posizioni del file vanno da −1 a 1 in interi: questa scala le riporta in metri. */
export const MODEL_SCALE = 2.5

const cards = tile(cardsUrl, true, 8)
cards.flipY = false // le UV del glTF contano dall'alto
export const getCards = (): THREE.Texture => cards
const grain = tile(grainUrl, false, 8)
const glass = tile(glassUrl, true, 4)
glass.repeat.set(0.5, 1)
const cracked = glass.clone()
cracked.offset.x = 0.5
/** Polvere e aloni sul vetro, e la ragnatela di un colpo: le due metà della stessa immagine. */
export const getSmudges = (): THREE.Texture => glass
export const getCrack = (): THREE.Texture => cracked

/**
 * Guscio, mani e corpo: luce cotta nei vertici (in radice quadrata) e, nell'alfa, il numero del
 * materiale in settimi: 0 vernice, 1 metallo, 2 plastica, da 3 in su tessuto. La grana si proietta
 * dai tre assi, senza UV; vernice e metallo rimandano un poco il cielo del parabrezza.
 */
export function createCabinMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCabin;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCabin = transformed * length(modelMatrix[0].xyz);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCabin;\nuniform sampler2D grain;').replace(
      '#include <color_fragment>',
      /* glsl */ `
      vec3 across = dFdx(vCabin), along = dFdy(vCabin);
      vec3 facing = normalize(cross(across, along));
      vec3 w = abs(facing);
      vec2 at, da, db;
      if (w.y > max(w.x, w.z)) { at = vCabin.xz; da = across.xz; db = along.xz; }
      else if (w.x > w.z) { at = vCabin.zy; da = across.zy; db = along.zy; }
      else { at = vCabin.xy; da = across.xy; db = along.xy; }
      vec3 texel = textureGrad(grain, at * 2.5, da * 2.5, db * 2.5).rgb;
      float part = floor(vColor.a * 7. + .5);
      float detail = part < .5 ? texel.g : part < 1.5 ? texel.r : part < 2.5 ? mix(.5, texel.g, .4) : texel.b;
      vec3 lit = vColor.rgb * vColor.rgb;
      float shine = pow(max(0., dot(reflect(normalize(vCabin), facing), vec3(0., .37, .93))), part == 1. ? 9. : 22.);
      float gloss = part < .5 ? .16 : part < 1.5 ? .5 : part < 2.5 ? .1 : 0.;
      diffuseColor.rgb *= lit * (detail * 2.) + shine * gloss * sqrt(lit) * detail;`
    )
  }
  return material
}

/** Luce del giorno dal parabrezza, un poco dai lati, il chiarore azzurro degli schermi: per il corpo del pilota, che ha i colori di chi siede. */
function light(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position, normal, color } = geometry.attributes
  const lamps: Array<{ at: THREE.Vector3; tint: THREE.Color; power: number; reach: number }> = [
    { at: new THREE.Vector3(0, 0.35, 1.5), tint: new THREE.Color('#e6ecef'), power: 4.6, reach: 1.1 },
    { at: new THREE.Vector3(1.3, 0.4, 0.5), tint: new THREE.Color('#dfe6ea'), power: 2, reach: 0.8 },
    { at: new THREE.Vector3(-1.3, 0.4, 0.5), tint: new THREE.Color('#dfe6ea'), power: 2, reach: 0.8 },
    { at: new THREE.Vector3(0, -0.3, 0.5), tint: new THREE.Color('#63cdf0'), power: 0.6, reach: 0.35 }
  ]
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  const ray = new THREE.Vector3()
  const baked = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i)
    n.fromBufferAttribute(normal, i)
    // In basso e dietro la luce non arriva quasi.
    const depth = THREE.MathUtils.clamp(0.55 + p.y * 0.35 + p.z * 0.25, 0.22, 1)
    const sum = [0.42 * depth, 0.44 * depth, 0.47 * depth]
    for (const { at, tint, power, reach } of lamps) {
      ray.subVectors(at, p)
      const distance = ray.length()
      const facing = Math.max(0, n.dot(ray.divideScalar(distance)))
      const amount = (facing * power * depth) / (1 + (distance / reach) ** 2)
      sum[0] += tint.r * amount
      sum[1] += tint.g * amount
      sum[2] += tint.b * amount
    }
    baked.set([Math.sqrt(color.getX(i) * sum[0]), Math.sqrt(color.getY(i) * sum[1]), Math.sqrt(color.getZ(i) * sum[2]), 4 / 7], i * 4)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(baked, 4))
  return geometry
}

const bodies = new Map<string, THREE.BufferGeometry>()
/**
 * Busto e gambe del pilota al posto di guida, visti dai suoi occhi: la figura seduta
 * ha l'origine proprio lì. Le braccia non ci sono: sono quelle delle cloche, che si muovono.
 */
export function getPilotBody(seated: THREE.BufferGeometry, pilot?: PilotProfile): THREE.BufferGeometry {
  const key = pilot?.id ?? '-'
  let body = bodies.get(key)
  if (!body) {
    body = light(paintFigure(seated, pilotPalette(pilot), true))
    bodies.set(key, body)
  }
  return body
}

const sticks = new Map<string, THREE.BufferGeometry>()
/** Cloche con la mano guantata e l'avambraccio: tuta, fasce e guanti (parti 4, 5 e 6) prendono i colori del pilota. */
export function getStick(model: (name: string) => THREE.BufferGeometry, kind: CabinLayout['cloche'], side: 'sx' | 'dx', pilot?: PilotProfile): THREE.BufferGeometry {
  const key = `${kind}|${side}|${pilot?.id ?? '-'}`
  let stick = sticks.get(key)
  if (!stick) {
    const source = model(`cloche-${kind}-${side}`)
    const { color } = source.attributes
    const palette = pilotPalette(pilot)
    const tints = [palette[1], palette[2], palette[6]].map((value) => new THREE.Color(value))
    const painted = new Float32Array(color.count * 4)
    for (let i = 0; i < color.count; i += 1) {
      const tint = tints[Math.round(color.getW(i) * 7) - 4]
      const [r, g, b] = tint ? [tint.r, tint.g, tint.b] : [1, 1, 1]
      painted.set([color.getX(i) * Math.sqrt(r), color.getY(i) * Math.sqrt(g), color.getZ(i) * Math.sqrt(b), color.getW(i)], i * 4)
    }
    stick = new THREE.BufferGeometry()
    stick.setAttribute('position', source.attributes.position)
    stick.setAttribute('color', new THREE.BufferAttribute(painted, 4))
    stick.setIndex(source.index)
    sticks.set(key, stick)
  }
  return stick
}
