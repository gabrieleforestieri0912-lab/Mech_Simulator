import * as THREE from 'three'
import { paintFigure, type FigurePalette } from '../figures'
import { STICK_BASE, light } from './cabinGeometry'

/* ============================================================================
 * Le braccia del pilota sulle cloche
 * Avambraccio, polso e guanto vengono dal modello del pilota (`pilotPoses.ts`):
 * si prendono dalla posa in piedi, dove il braccio pende lungo il fianco, e si
 * girano finché la mano sta sull'impugnatura e il gomito torna verso il sedile.
 * La geometria è nel sistema della cloche, quindi la segue quando si muove.
 * ========================================================================== */

/** Sopra il gomito il braccio non si vede dagli occhi del pilota, nella posa in piedi. */
const ELBOW_Y = 1.1
/** Parte del corpo «guanti» nel modello del pilota. */
const GLOVE_PART = 6
/** Dove sta il palmo sull'impugnatura, e da dove torna il gomito, nel sistema della cloche (lato +1). */
const GRIP: [number, number, number] = [0.034, 0.17, -0.01]
const ELBOW: [number, number, number] = [-0.02, -0.08, -0.5]

const cache = new Map<string, THREE.BufferGeometry>()

/**
 * Avambraccio e guanto del pilota per la cloche di `side` (+1 la sua sinistra, che nel
 * modello è il lato +X), con i colori di chi siede in cabina.
 */
export function getPilotForearm(standing: THREE.BufferGeometry, side: 1 | -1, palette: FigurePalette): THREE.BufferGeometry {
  const key = `${palette.join()}:${side}`
  const ready = cache.get(key)
  if (ready) return ready

  const painted = paintFigure(standing, palette).toNonIndexed()
  // Le parti si leggono dal modello: la geometria dipinta ha solo posizione, normale e colore.
  const source = standing.index ? standing.toNonIndexed() : standing
  const arm = source.attributes._arm as THREE.BufferAttribute
  const part = source.attributes._part as THREE.BufferAttribute
  const position = painted.attributes.position as THREE.BufferAttribute
  const kept: number[] = []
  for (let i = 0; i < position.count; i += 3) {
    let inside = true
    for (let k = i; k < i + 3; k += 1) {
      if (arm.getX(k) < 0.6 || position.getY(k) > ELBOW_Y || Math.sign(position.getX(k)) !== side) inside = false
    }
    if (inside) kept.push(i, i + 1, i + 2)
  }

  // Asse dell'avambraccio: la direzione in cui i suoi punti si allungano di più, rivolta verso la mano.
  // Nella posa in piedi le due braccia pendono in modo diverso e al gomito ci sono pochi punti:
  // l'asse principale di tutto il pezzo è più stabile di due punti presi alle estremità.
  const hand = new THREE.Vector3()
  const centre = new THREE.Vector3()
  let hands = 0
  const p = new THREE.Vector3()
  for (const i of kept) {
    p.fromBufferAttribute(position, i)
    centre.add(p)
    if (part.getX(i) === GLOVE_PART) {
      hand.add(p)
      hands += 1
    }
  }
  centre.divideScalar(Math.max(1, kept.length))
  hand.divideScalar(Math.max(1, hands))
  const axis = principalAxis(kept, position, centre)
  if (axis.dot(p.copy(hand).sub(centre)) < 0) axis.negate()
  const elbow = hand.clone().addScaledVector(axis, -1)

  // Si gira il braccio dalla sua direzione (gomito → mano) a quella della cloche, con la mano sul palmo.
  const grip = new THREE.Vector3(side * GRIP[0], GRIP[1], GRIP[2])
  const target = new THREE.Vector3(side * ELBOW[0], ELBOW[1], ELBOW[2])
  const turn = new THREE.Quaternion().setFromUnitVectors(hand.clone().sub(elbow).normalize(), grip.clone().sub(target).normalize())
  const matrix = new THREE.Matrix4().makeTranslation(grip.x, grip.y, grip.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(turn)).multiply(new THREE.Matrix4().makeTranslation(-hand.x, -hand.y, -hand.z))

  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'color'] as const) {
    const attribute = painted.attributes[name] as THREE.BufferAttribute
    const data = new Float32Array(kept.length * attribute.itemSize)
    kept.forEach((index, at) => {
      for (let c = 0; c < attribute.itemSize; c += 1) data[at * attribute.itemSize + c] = attribute.array[index * attribute.itemSize + c]
    })
    geometry.setAttribute(name, new THREE.BufferAttribute(data, attribute.itemSize))
  }
  geometry.applyMatrix4(matrix)
  const lit = light(geometry, [side * STICK_BASE[0], STICK_BASE[1], STICK_BASE[2]])
  cache.set(key, lit)
  return lit
}

/** Direzione di massima estensione di un gruppo di punti (componente principale), per iterazione. */
function principalAxis(indices: number[], position: THREE.BufferAttribute, centre: THREE.Vector3): THREE.Vector3 {
  const c = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  const p = new THREE.Vector3()
  for (const i of indices) {
    p.fromBufferAttribute(position, i).sub(centre)
    const v = [p.x, p.y, p.z]
    for (let r = 0; r < 3; r += 1) for (let k = 0; k < 3; k += 1) c[r * 3 + k] += v[r] * v[k]
  }
  const axis = new THREE.Vector3(0, -1, 0)
  for (let step = 0; step < 24; step += 1) {
    const x = c[0] * axis.x + c[1] * axis.y + c[2] * axis.z
    const y = c[3] * axis.x + c[4] * axis.y + c[5] * axis.z
    const z = c[6] * axis.x + c[7] * axis.y + c[8] * axis.z
    axis.set(x, y, z).normalize()
  }
  return axis
}
