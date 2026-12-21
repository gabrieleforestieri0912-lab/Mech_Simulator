import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FigurePalette } from '../figures'
import type { PilotJoints } from './pilotRig'

/* ============================================================================
 * Il corredo del pilota, disegnato in codice
 * Il modello del pilota (`pilot.glb`) ha tuta, imbracatura e casco con la visiera. Qui
 * gli si aggiunge ciò che lo fa sembrare un pilota di mech e non un operaio: cornice e
 * arcata della visiera, cresta e antenna sul casco, respiratore con i due filtri, giunture
 * cucite lungo spalle, fianchi e gambe, ginocchiere, gomitiere, spallacci e schinieri,
 * cintura con tasche, polsini ai guanti, puntali agli stivali, zaino con la borraccia, strisce
 * di riconoscimento su braccia e gambe. Sono parallelepipedi e cilindri messi dove le misure
 * del modello dicono che sta il corpo: nessun file, nessuna immagine, nessuna licenza. Si
 * fondono alla figura e prendono le ossa dalla posizione (`skinWeights`), quindi seguono il
 * passo, il salto e la ricarica come il resto. Tutto in metri, nel sistema della figura.
 * ========================================================================== */

const tint = new THREE.Color()

/** Un solido del corredo: geometria, posizione, rotazione e colore. */
interface Piece {
  geometry: THREE.BufferGeometry
  color: THREE.ColorRepresentation
}

const box = (size: [number, number, number], at: [number, number, number], color: THREE.ColorRepresentation, turn: [number, number, number] = [0, 0, 0]): Piece => {
  const geometry = new THREE.BoxGeometry(...size)
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
  return { geometry, color }
}

const tube = (radius: number, length: number, at: [number, number, number], color: THREE.ColorRepresentation, turn: [number, number, number] = [0, 0, 0], segments = 8): Piece => {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments)
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
  return { geometry, color }
}

/** Il colore più scuro (`k` < 1) o più chiaro (`k` > 1) di quello dato. */
const shade = (color: string, k: number): string => `#${tint.set(color).multiplyScalar(k).getHexString()}`
const mix = (a: string, b: string, t: number): string => `#${tint.set(a).lerp(new THREE.Color(b), t).getHexString()}`

/** Lo spazio che il corpo occupa a una certa quota: da lì si decide dove poggiano le giunture. */
interface Band {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  centreX: number
  centreZ: number
}

function bodyBand(source: THREE.BufferGeometry, y0: number, y1: number, accept: (x: number, a: number) => boolean): Band {
  const position = source.attributes.position as THREE.BufferAttribute
  const arm = source.attributes._arm as THREE.BufferAttribute
  const part = source.attributes._part as THREE.BufferAttribute
  const band: Band = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, centreX: 0, centreZ: 0 }
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i)
    // Suola e casco restano fuori: qui si cerca il corpo in tuta.
    if (y < y0 || y > y1 || (part.getX(i) !== 1 && part.getX(i) !== 2)) continue
    const x = position.getX(i)
    if (!accept(x, arm.getX(i))) continue
    band.minX = Math.min(band.minX, x)
    band.maxX = Math.max(band.maxX, x)
    band.minZ = Math.min(band.minZ, position.getZ(i))
    band.maxZ = Math.max(band.maxZ, position.getZ(i))
  }
  if (!Number.isFinite(band.minX)) return { minX: -0.1, maxX: 0.1, minZ: -0.08, maxZ: 0.08, centreX: 0, centreZ: 0 }
  band.centreX = (band.minX + band.maxX) / 2
  band.centreZ = (band.minZ + band.maxZ) / 2
  return band
}

/** Il corpo senza le braccia, a una quota. */
const torsoAt = (source: THREE.BufferGeometry, y: number, half = 0.025): Band => bodyBand(source, y - half, y + half, (_x, a) => a < 0.3)
/** Una gamba sola (`side` +1 la sinistra del pilota), a una quota. */
const legAt = (source: THREE.BufferGeometry, side: number, y: number, half = 0.03): Band => bodyBand(source, y - half, y + half, (x, a) => a < 0.3 && Math.sign(x - 0.01) === side)

/** Bounding box di una parte del modello (casco, visiera, guanti, stivali). */
function partBox(source: THREE.BufferGeometry, id: number, side = 0): THREE.Box3 {
  const position = source.attributes.position as THREE.BufferAttribute
  const part = source.attributes._part as THREE.BufferAttribute
  const box3 = new THREE.Box3()
  const p = new THREE.Vector3()
  for (let i = 0; i < position.count; i += 1) {
    if (part.getX(i) !== id) continue
    p.fromBufferAttribute(position, i)
    if (side !== 0 && Math.sign(p.x - 0.01) !== side) continue
    box3.expandByPoint(p)
  }
  return box3.isEmpty() ? new THREE.Box3(new THREE.Vector3(-0.05, 0, -0.05), new THREE.Vector3(0.05, 0.1, 0.05)) : box3
}

/**
 * Le geometrie del corredo, già fuse in una sola con il colore per vertice. Con `indexed` falso
 * il risultato non ha indici, per fondersi a figure che non ne hanno.
 */
export function buildPilotGear(palette: FigurePalette, source: THREE.BufferGeometry, joints: PilotJoints, indexed: boolean): THREE.BufferGeometry {
  const suit = palette[1]
  const band = palette[2]
  const seam = shade(suit, 0.42)
  const pad = mix(shade(suit, 0.45), '#1c1e20', 0.5)
  const olive = mix(suit, '#4a5340', 0.65)
  const strap = '#1d1f20'
  const metal = '#2b2e30'
  const stripe = mix(band, '#ffffff', 0.18)
  const pieces: Piece[] = []
  const add = (...made: Piece[]) => pieces.push(...made)

  /* ---------------------------------- Casco ---------------------------------- */
  const helmet = partBox(source, 5)
  const visor = partBox(source, 7)
  const head = new THREE.Vector3()
  helmet.getCenter(head)
  const visorC = new THREE.Vector3()
  visor.getCenter(visorC)
  const visorW = visor.max.x - visor.min.x
  const visorH = visor.max.y - visor.min.y
  const front = visor.max.z
  // Cornice della visiera: quattro listelli scuri, e un'arcata che sporge sopra come la tesa di un casco da volo.
  add(
    box([visorW + 0.03, 0.012, 0.02], [visorC.x, visor.max.y + 0.006, front], strap),
    box([visorW + 0.03, 0.012, 0.02], [visorC.x, visor.min.y - 0.006, front], strap),
    box([0.012, visorH + 0.02, 0.02], [visor.min.x - 0.006, visorC.y, front], strap),
    box([0.012, visorH + 0.02, 0.02], [visor.max.x + 0.006, visorC.y, front], strap),
    box([visorW + 0.05, 0.02, 0.055], [visorC.x, visor.max.y + 0.025, front - 0.02], shade(palette[5], 0.7), [-0.12, 0, 0])
  )
  // Cresta lungo la calotta e antenna della radio dalla parte destra.
  add(box([0.02, 0.022, helmet.max.z - helmet.min.z - 0.05], [head.x, helmet.max.y + 0.006, head.z], band))
  add(tube(0.006, 0.12, [helmet.min.x - 0.012, helmet.max.y - 0.02, head.z - 0.04], metal, [0.08, 0, 0.1]), box([0.03, 0.04, 0.035], [helmet.min.x - 0.012, head.y - 0.02, head.z], metal))
  // Respiratore sotto la visiera: camera, e due filtri cilindrici ai lati, collegati da un tubo.
  const mouth = visor.min.y - 0.05
  add(
    box([0.075, 0.06, 0.05], [visorC.x, mouth, front - 0.005], metal),
    tube(0.026, 0.04, [visorC.x - 0.055, mouth - 0.005, front - 0.02], shade(metal, 1.6), [Math.PI / 2, 0, 0], 10),
    tube(0.026, 0.04, [visorC.x + 0.055, mouth - 0.005, front - 0.02], shade(metal, 1.6), [Math.PI / 2, 0, 0], 10),
    tube(0.008, 0.16, [visorC.x, mouth - 0.045, front - 0.05], strap, [0, 0, Math.PI / 2])
  )

  /* ------------------------------ Giunture cucite ------------------------------ */
  // Cuciture: spalla (sopra, da collo a braccio), fianchi e lati esterni delle gambe, a pezzi che seguono la forma del corpo.
  for (let y = 0.98; y < 1.4; y += 0.07) {
    const t = torsoAt(source, y + 0.035, 0.035)
    for (const side of [-1, 1]) add(box([0.008, 0.075, 0.03], [side > 0 ? t.maxX + 0.002 : t.minX - 0.002, y + 0.035, t.centreZ], seam))
  }
  for (const side of [-1, 1]) {
    for (let y = 0.2; y < 0.9; y += 0.1) {
      const leg = legAt(source, side, y + 0.05, 0.05)
      add(box([0.008, 0.1, 0.03], [side > 0 ? leg.maxX + 0.002 : leg.minX - 0.002, y + 0.05, leg.centreZ], seam))
    }
    const shoulder = joints.shoulder[side > 0 ? 0 : 1]
    // La cucitura del giromanica: un anello sottile attorno al braccio, alla spalla.
    add(box([0.1, 0.01, 0.13], [shoulder.x + side * 0.035, shoulder.y - 0.045, shoulder.z], seam))
  }
  // Cucitura centrale sulla schiena, dal collo alla cintura.
  const back = torsoAt(source, 1.2)
  add(box([0.008, 0.45, 0.01], [back.centreX, 1.17, back.minZ - 0.003], seam))

  /* ------------------------------- Protezioni ------------------------------- */
  for (const k of [0, 1] as const) {
    const side = k === 0 ? 1 : -1
    // Ginocchiere: piastra rigida sul davanti e due fascette sopra e sotto.
    const knee = joints.knee[k]
    const kneeBand = legAt(source, side, knee.y, 0.03)
    add(
      box([0.115, 0.14, 0.05], [knee.x, knee.y + 0.02, kneeBand.maxZ + 0.022], pad),
      box([0.125, 0.018, 0.075], [knee.x, knee.y + 0.1, kneeBand.maxZ + 0.01], strap),
      box([0.125, 0.018, 0.075], [knee.x, knee.y - 0.06, kneeBand.maxZ + 0.01], strap)
    )
    // Schinieri: lamina sul davanti dello stinco.
    const shinY = (knee.y + joints.ankle[k].y) / 2 - 0.02
    const shin = legAt(source, side, shinY, 0.04)
    add(box([0.09, 0.2, 0.025], [knee.x, shinY, shin.maxZ + 0.012], shade(pad, 1.15)))
    // Gomitiere: una calotta sul gomito, dietro, e una fascia che la tiene.
    const elbow = joints.elbow[k]
    add(box([0.085, 0.1, 0.075], [elbow.x + side * 0.015, elbow.y, elbow.z - 0.045], pad), box([0.1, 0.016, 0.1], [elbow.x, elbow.y + 0.055, elbow.z], strap))
    // Spallacci: un guscio sopra la spalla, con la striscia del reparto.
    const shoulder = joints.shoulder[k]
    add(box([0.13, 0.05, 0.16], [shoulder.x + side * 0.03, shoulder.y + 0.045, shoulder.z], pad, [0, 0, -side * 0.18]), box([0.12, 0.012, 0.045], [shoulder.x + side * 0.03, shoulder.y + 0.075, shoulder.z], band, [0, 0, -side * 0.18]))
    // Polsini: una fascia al polso, sopra il guanto, e i nodi sul dorso della mano.
    const wrist = joints.wrist[k]
    add(box([0.085, 0.032, 0.085], [wrist.x, wrist.y + 0.045, wrist.z], band))
    // Fascia sopra lo stivale e puntale d'acciaio.
    const ankle = joints.ankle[k]
    const boot = partBox(source, 0, side)
    add(box([0.115, 0.03, 0.17], [ankle.x, ankle.y + 0.06, ankle.z + 0.03], band), box([0.11, 0.05, 0.075], [(boot.min.x + boot.max.x) / 2, 0.035, boot.max.z - 0.03], metal))
  }

  /* ----------------------------- Cintura e zaino ----------------------------- */
  const waist = torsoAt(source, 0.97, 0.04)
  const wx = waist.maxX - waist.minX
  const wz = waist.maxZ - waist.minZ
  add(box([wx + 0.025, 0.055, wz + 0.025], [waist.centreX, 0.975, waist.centreZ], strap))
  add(box([0.05, 0.05, 0.02], [waist.centreX, 0.975, waist.maxZ + 0.02], shade(band, 1.2)))
  for (const side of [-1, 1]) {
    // Tasche ai fianchi e alle spalle: caricatori e kit.
    add(box([0.07, 0.1, 0.06], [waist.centreX + side * (wx / 2 + 0.01), 0.9, waist.centreZ + 0.045], olive))
    add(box([0.07, 0.09, 0.05], [waist.centreX + side * (wx / 2 - 0.05), 0.92, waist.minZ - 0.025], olive))
  }
  // Zaino: scocca, cappuccio con la fibbia, borraccia a lato e le due bretelle sulle spalle.
  const chest = torsoAt(source, 1.22, 0.06)
  const packZ = chest.minZ - 0.075
  add(
    box([0.32, 0.4, 0.13], [chest.centreX, 1.2, packZ], olive),
    box([0.3, 0.07, 0.15], [chest.centreX, 1.43, packZ], shade(olive, 0.8)),
    box([0.2, 0.05, 0.02], [chest.centreX, 1.2, packZ - 0.07], shade(olive, 0.65)),
    tube(0.035, 0.26, [chest.centreX + 0.2, 1.15, packZ], metal, [0, 0, 0], 10),
    box([0.04, 0.012, 0.012], [chest.centreX, 1.34, packZ - 0.07], band)
  )
  for (const side of [-1, 1]) add(box([0.045, 0.3, 0.012], [chest.centreX + side * 0.08, 1.22, chest.minZ - 0.004], strap))

  /* ------------------------ Strisce di riconoscimento ------------------------ */
  // Bande catarifrangenti attorno alle cosce, ai polpacci e alle braccia, e una al petto.
  for (const k of [0, 1] as const) {
    const side = k === 0 ? 1 : -1
    for (const y of [0.74, 0.34]) {
      const leg = legAt(source, side, y, 0.03)
      add(box([leg.maxX - leg.minX + 0.016, 0.035, leg.maxZ - leg.minZ + 0.016], [(leg.minX + leg.maxX) / 2, y, (leg.minZ + leg.maxZ) / 2], stripe))
    }
    const shoulder = joints.shoulder[k]
    const elbow = joints.elbow[k]
    const upper = new THREE.Vector3().lerpVectors(shoulder, elbow, 0.45)
    add(box([0.1, 0.035, 0.1], [upper.x, upper.y, upper.z], stripe))
  }
  const breast = torsoAt(source, 1.32, 0.03)
  add(box([breast.maxX - breast.minX + 0.012, 0.025, 0.012], [breast.centreX, 1.32, breast.maxZ + 0.006], stripe))
  add(box([0.07, 0.04, 0.012], [breast.minX + 0.07, 1.25, breast.maxZ + 0.007], shade(band, 1.2)))

  const parts = pieces.map((piece) => {
    const geometry = piece.geometry
    geometry.deleteAttribute('uv')
    const count = geometry.attributes.position.count
    const colors = new Float32Array(count * 3)
    tint.set(piece.color)
    for (let i = 0; i < count; i += 1) tint.toArray(colors, i * 3)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geometry
  })
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (const part of parts) part.dispose()
  return indexed ? merged : merged.toNonIndexed()
}
