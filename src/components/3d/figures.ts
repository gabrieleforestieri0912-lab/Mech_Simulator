import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PilotProfile } from '@/data/crew'
import { WORLD_SCALE } from '@/lib/scale'
import figureUrl from '@/assets/models/figure.glb?inline'

/* ============================================================================
 * Persone
 * Un solo modello, quello dell'operaio con tuta, casco e guanti, in otto pose:
 * il file porta per ogni vertice il numero della parte (scarponi, tuta, bande,
 * pelle, casco...) e qui lo si traduce in colore, così la stessa figura fa
 * l'operaio in arancione, il caposquadra in rosso e il pilota in tuta di volo.
 * Il modello è in metri: `FIGURE_SCALE` lo porta alla scala della scena.
 * ========================================================================== */

export type FigurePose = 'fermo' | 'indica' | 'lavora' | 'inalto' | 'chino' | 'passoA' | 'passoB' | 'seduto'

/** Colori per parte, nell'ordine del file: scarponi, tuta, bande, pelle, sottocasco, casco con le cuffie, guanti, occhi. */
export type FigurePalette = [string, string, string, string, string, string, string, string]

export const FIGURE_SCALE = 1 / WORLD_SCALE

const SKIN = ['#c99a7a', '#8a5a3c', '#e0b89a', '#a9744f']

function palette(suit: string, band: string, helmet: string, skin: number, gloves = '#3a3b3c'): FigurePalette {
  return ['#1b1b1d', suit, band, SKIN[skin % SKIN.length], '#222426', helmet, gloves, '#16181a']
}

/** Squadre dell'hangar: ad alta visibilità, meccanici, elettricisti, capisquadra. */
export const WORKER_PALETTES: FigurePalette[] = [
  palette('#8a4a26', '#a9a89c', '#b39433', 0),
  palette('#2b3a4e', '#9b9c94', '#b4b2a8', 1),
  palette('#4c5155', '#9c8440', '#8a4a26', 2),
  palette('#7f7c36', '#a5a498', '#33537c', 3, '#6b5433'),
  palette('#5f2c26', '#a7a69b', '#b4b2a8', 0),
  palette('#3c4a37', '#9c8440', '#b39433', 1, '#6b5433')
]

/** Tuta di volo grafite con le bande sabbia, casco opaco e visiera scura. */
export const PILOT_PALETTE: FigurePalette = ['#141415', '#3b4238', '#6e5b3a', '#c99a7a', '#1c1e20', '#6f6d5c', '#18191a', '#0d1a22']

const ANDROID_FRAME = '#2b2f33'

const HEAD_PARTS = new Set([3, 4, 5, 7])

/** Le pose del modello, come le ha lette il caricatore. */
export function useFigures(): Record<FigurePose, THREE.BufferGeometry> {
  const { scene } = useGLTF(figureUrl)
  return useMemo(() => {
    const poses = {} as Record<FigurePose, THREE.BufferGeometry>
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh) poses[mesh.name as FigurePose] = mesh.geometry
    })
    return poses
  }, [scene])
}

useGLTF.preload(figureUrl)

const tint = new THREE.Color()

/**
 * Una figura colorata. `firstPerson` toglie testa, casco e braccia: serve al pilota
 * visto dai suoi stessi occhi, che del proprio corpo vede busto e gambe; le braccia
 * gliele dà la cabina, perché si muovono con le cloche.
 */
export function paintFigure(source: THREE.BufferGeometry, colors: FigurePalette, firstPerson = false): THREE.BufferGeometry {
  const part = source.attributes._part as THREE.BufferAttribute
  const count = source.attributes.position.count
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', source.attributes.position.clone())
  geometry.setAttribute('normal', source.attributes.normal.clone())
  const color = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) tint.set(colors[part.getX(i)] ?? colors[1]).toArray(color, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  const index = source.index
  if (index && firstPerson) {
    const arm = source.attributes._arm as THREE.BufferAttribute
    const hidden = (vertex: number) => HEAD_PARTS.has(part.getX(vertex)) || arm.getX(vertex) > 0.6
    const kept: number[] = []
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      if (!hidden(a) && !hidden(b) && !hidden(c)) kept.push(a, b, c)
    }
    geometry.setIndex(kept)
  } else if (index) {
    geometry.setIndex(index.clone())
  }
  return geometry
}

/** Vernice da campo: il colore del pilota si riconosce ancora, ma spento e scuro. */
const matte = (color: string) => `#${new THREE.Color(color).lerp(new THREE.Color('#2b2e25'), 0.88).getHexString()}`

/** I colori di un pilota: la tuta della casa con il suo casco, oppure quelli che porta di suo. */
export function pilotPalette(pilot: PilotProfile | undefined): FigurePalette {
  if (!pilot) return PILOT_PALETTE
  const colors = [...PILOT_PALETTE] as FigurePalette
  colors[3] = SKIN[pilot.skin % SKIN.length]
  colors[5] = matte(pilot.helmet)
  if (pilot.suit) colors[1] = pilot.suit
  if (pilot.band) colors[2] = matte(pilot.band)
  if (pilot.visor) colors[7] = pilot.visor
  if (pilot.kit === 'androide') {
    // Niente pelle né guanti: dove finisce il guscio si vede il telaio scuro.
    colors[3] = ANDROID_FRAME
    colors[4] = ANDROID_FRAME
    colors[6] = ANDROID_FRAME
  }
  return colors
}

const standing = new Map<string, THREE.BufferGeometry>()

/**
 * Il pilota in piedi con i suoi colori, come si vede accanto al mech e a piedi sul campo.
 * La geometria resta quella del modello, vertice per vertice: chi la anima ci conta.
 */
export function pilotFigure(source: THREE.BufferGeometry, pilot: PilotProfile | undefined): THREE.BufferGeometry {
  const key = `${source.uuid}|${pilot?.id ?? '-'}`
  let figure = standing.get(key)
  if (!figure) {
    figure = paintFigure(source, pilotPalette(pilot))
    standing.set(key, figure)
  }
  return figure
}

export interface Placed {
  pose: FigurePose
  palette: number
  position: [number, number, number]
  yaw: number
  /** Statura rispetto alla media: fra 0,94 e 1,06. */
  build?: number
}

const matrix = new THREE.Matrix4()
const quaternion = new THREE.Quaternion()
const euler = new THREE.Euler()

/** Una posa a metà fra due, `t` da 0 a 1: le pose del file hanno gli stessi triangoli nello stesso ordine, i vertici no. */
export function blendPoses(a: THREE.BufferGeometry, b: THREE.BufferGeometry, t: number): THREE.BufferGeometry {
  const [from, to] = [a.index ? a.toNonIndexed() : a.clone(), b.index ? b.toNonIndexed() : b]
  for (const name of ['position', 'normal']) {
    const [p, q] = [from.attributes[name], to.attributes[name]]
    for (let i = 0; i < p.count; i += 1) p.setXYZ(i, THREE.MathUtils.lerp(p.getX(i), q.getX(i), t), THREE.MathUtils.lerp(p.getY(i), q.getY(i), t), THREE.MathUtils.lerp(p.getZ(i), q.getZ(i), t))
  }
  return from
}

/**
 * Semplifica una figura dipinta: i vertici dello stesso colore nella stessa cella diventano
 * uno solo, nella loro media, e i triangoli rimasti senza area spariscono.
 */
export function coarsen(geometry: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const { position, normal, color } = geometry.attributes
  const cells = new Map<string, number>()
  const sums: number[][] = []
  const slot = (i: number): number => {
    const key = [Math.round(position.getX(i) / cell), Math.round(position.getY(i) / cell), Math.round(position.getZ(i) / cell), color.getX(i).toFixed(3), color.getY(i).toFixed(3), color.getZ(i).toFixed(3)].join()
    let at = cells.get(key)
    if (at === undefined) {
      cells.set(key, (at = sums.length))
      sums.push([0, 0, 0, 0, 0, 0, 0, color.getX(i), color.getY(i), color.getZ(i)])
    }
    const sum = sums[at]
    ;[1, position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i)].forEach((value, k) => (sum[k] += value))
    return at
  }
  const map = Array.from({ length: position.count }, (_, i) => slot(i))
  const index: number[] = []
  const corners = geometry.index?.count ?? position.count
  for (let i = 0; i < corners; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => map[geometry.index ? geometry.index.getX(i + k) : i + k])
    if (a !== b && b !== c && a !== c) index.push(a, b, c)
  }
  const coarse = new THREE.BufferGeometry()
  coarse.setAttribute('position', new THREE.Float32BufferAttribute(sums.flatMap(([n, x, y, z]) => [x / n, y / n, z / n]), 3))
  coarse.setAttribute('normal', new THREE.Float32BufferAttribute(sums.flatMap(([, , , , x, y, z]) => new THREE.Vector3(x, y, z).normalize().toArray()), 3))
  coarse.setAttribute('color', new THREE.Float32BufferAttribute(sums.flatMap((sum) => sum.slice(7)), 3))
  coarse.setIndex(index)
  return coarse
}

/** Fonde in una geometria sola un gruppo di persone ferme: una draw call, quante che siano. `detail`: vedi `coarsen`. */
export function mergeFigures(poses: Record<FigurePose, THREE.BufferGeometry>, people: Placed[], detail = 0, palettes: FigurePalette[] = WORKER_PALETTES): THREE.BufferGeometry {
  /** Ogni figura si dipinge e si semplifica una volta sola. */
  const figures = new Map<string, THREE.BufferGeometry>()
  const parts = people.map((person) => {
    const key = `${person.pose}|${person.palette % palettes.length}`
    let figure = figures.get(key)
    if (!figure) {
      figure = paintFigure(poses[person.pose], palettes[person.palette % palettes.length])
      if (detail > 0) figure = coarsen(figure, detail)
      figures.set(key, figure)
    }
    const geometry = figure.clone()
    const size = FIGURE_SCALE * (person.build ?? 1)
    geometry.applyMatrix4(matrix.compose(new THREE.Vector3(...person.position), quaternion.setFromEuler(euler.set(0, person.yaw, 0)), new THREE.Vector3(size, size, size)))
    return geometry
  })
  return parts.length > 0 ? (mergeGeometries(parts, false) ?? new THREE.BufferGeometry()) : new THREE.BufferGeometry()
}
