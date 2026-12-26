import * as THREE from 'three'
import type { SkinRig } from '@/data/skins'
import { createLegSolution, solveLeg, type LegKinematics } from '@/sim/legKinematics'

/* ============================================================================
 * Modelli 3D portati da fuori
 * Il file di un'azienda (GLB, FBX, OBJ, STL) diventa triangoli in un solo
 * sistema: metri di progetto, Y in alto, fronte verso +Z. Un'arma si allinea
 * alla linea di tiro; un mech si taglia davvero, con dei piani, in scafo,
 * cosce, stinchi e piedi, e le articolazioni si misurano dal modello: poi lo
 * muove la stessa cinematica dei mech della casa.
 * ========================================================================== */

export const FORMATI = ['glb', 'gltf', 'fbx', 'obj', 'stl'] as const
/** Peso massimo del file. */
export const PESO_MASSIMO = 150 * 1024 * 1024
/** Oltre, un solo mech peserebbe sul quadro quanto un'intera squadra. */
export const TRIANGOLI_MASSIMI = 300_000
/** Altezza di progetto di un mech importato: quella dei modelli della casa. La classe Titan lo ingrandisce dopo. */
export const ALTEZZA_MECH = 5
/** Larghezza e lunghezza minime dell'appoggio a terra. */
const APPOGGIO_MINIMO = [1.51, 1.35] as const
/** Quanto un'arma sporge dietro il suo attacco. */
const CALCIO = 0.35

/** Come va girato il file: quale suo asse è l'alto, e di quanti gradi girarlo perché guardi avanti. */
export interface Orientamento {
  alto: 'y' | 'z'
  giro: 0 | 90 | 180 | 270
}

/** Dove si taglia un mech, in quote dell'altezza e della mezza larghezza. */
export interface Taglio {
  /** Falso: corpo unico (cingoli, ruote, zampe particolari), nessuna gamba che si piega. */
  cammina: boolean
  anche: number
  /** Oltre questa quota della mezza larghezza, sotto le anche, ci sono braccia e non gambe. */
  gambe: number
}

export interface MisureMech {
  rig: SkinRig
  hipHeight: number
  supportWidth: number
  supportDepth: number
  torso: [number, number, number]
}

/** Triangoli di un solo materiale: per vertice posizione, normale, UV e colore. */
export interface Zuppa {
  materiale: THREE.Material
  dati: Float32Array
}
const PASSO = 11

export function formatoDi(nome: string): (typeof FORMATI)[number] | null {
  const estensione = nome.toLowerCase().split('.').pop()
  return FORMATI.find((formato) => formato === estensione) ?? null
}

/** Legge il file con il lettore del suo formato: i lettori si caricano solo quando servono. */
export async function leggiFile3d(nome: string, dati: ArrayBuffer): Promise<THREE.Object3D> {
  // Le texture dentro il file si leggono in un secondo momento: si aspetta che ci siano tutte.
  const manager = new THREE.LoadingManager()
  let avviati = false
  const finito = new Promise<void>((fatto) => {
    manager.onStart = () => (avviati = true)
    manager.onLoad = fatto
  })
  if (!formatoDi(nome)) throw new Error(`Formato non riconosciuto: servono file ${FORMATI.join(', ').toUpperCase()}`)
  const oggetto = await analizza(nome, dati, manager).catch((errore: unknown) => {
    console.error('Modello 3D non leggibile', errore)
    throw new Error('Il file non si apre: è danneggiato, oppure le sue parti stanno in altri file. Esportalo in un solo file GLB')
  })
  if (avviati) await Promise.race([finito, new Promise((fatto) => setTimeout(fatto, 15_000))])
  return oggetto
}

async function analizza(nome: string, dati: ArrayBuffer, manager: THREE.LoadingManager): Promise<THREE.Object3D> {
  switch (formatoDi(nome)) {
    case 'glb':
    case 'gltf': {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')])
      return (await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(dati, '')).scene
    }
    case 'fbx':
      return new (await import('three/examples/jsm/loaders/FBXLoader.js')).FBXLoader(manager).parse(dati, '')
    case 'obj':
      return new (await import('three/examples/jsm/loaders/OBJLoader.js')).OBJLoader(manager).parse(new TextDecoder().decode(dati))
    case 'stl':
      return new THREE.Mesh(new (await import('three/examples/jsm/loaders/STLLoader.js')).STLLoader(manager).parse(dati), new THREE.MeshStandardMaterial())
    default:
      throw new Error('formato')
  }
}

/** Il materiale del file nella luce del simulatore. I tagli lasciano i pezzi aperti: si vedono anche da dentro. */
function materialeDi(sorgente: THREE.Material | undefined, colori: boolean): THREE.MeshStandardMaterial {
  const da = (sorgente ?? {}) as Partial<THREE.MeshStandardMaterial>
  const mappa = (texture: THREE.Texture | null | undefined) => (texture?.image ? texture : null)
  const map = mappa(da.map)
  const fisico = da.isMeshStandardMaterial === true
  // Un grigio qualsiasi dei formati senza materiali (STL, OBJ) diventa metallo verniciato.
  return new THREE.MeshStandardMaterial({
    name: da.name ?? '',
    color: da.color ?? new THREE.Color('#8d949b'),
    map,
    normalMap: mappa(da.normalMap),
    roughnessMap: mappa(da.roughnessMap),
    metalnessMap: mappa(da.metalnessMap),
    emissiveMap: mappa(da.emissiveMap),
    emissive: fisico && da.emissive ? da.emissive : new THREE.Color(0),
    metalness: fisico ? (da.metalness ?? 0.4) : 0.45,
    roughness: fisico ? (da.roughness ?? 0.6) : 0.55,
    transparent: da.transparent ?? false,
    opacity: da.opacity ?? 1,
    alphaTest: da.alphaTest ?? 0,
    vertexColors: colori,
    side: THREE.DoubleSide
  })
}

/** Tutti i triangoli del modello, nella posa in cui sta nel file, uno per materiale. */
export function zuppeDi(oggetto: THREE.Object3D, orientamento: Orientamento): Zuppa[] {
  const giro = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(orientamento.giro))
  if (orientamento.alto === 'z') giro.multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
  oggetto.updateMatrixWorld(true)

  const maglie: THREE.Mesh[] = []
  let triangoli = 0
  oggetto.traverse((figlio) => {
    const mesh = figlio as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry.getAttribute('position')) return
    maglie.push(mesh)
    triangoli += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3
  })
  if (triangoli < 1) throw new Error('Nel file non ci sono superfici 3D')
  if (triangoli > TRIANGOLI_MASSIMI) {
    throw new Error(`Il modello ha ${Math.round(triangoli).toLocaleString('it-IT')} triangoli: al massimo ${TRIANGOLI_MASSIMI.toLocaleString('it-IT')}. Esportane una versione più leggera`)
  }

  const perMateriale = new Map<string, { materiale: THREE.Material; blocchi: Float32Array[] }>()
  const punto = new THREE.Vector3()
  const normale = new THREE.Vector3()
  for (const mesh of maglie) {
    const { geometry } = mesh
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
    const uv = geometry.getAttribute('uv')
    const colore = geometry.getAttribute('color')
    const normali = geometry.getAttribute('normal')
    const indice = geometry.index
    const totale = indice?.count ?? geometry.getAttribute('position').count
    const matrice = giro.clone().multiply(mesh.matrixWorld)
    const perNormali = new THREE.Matrix3().getNormalMatrix(matrice)
    const materiali = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const gruppi = Array.isArray(mesh.material) && geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: totale, materialIndex: 0 }]
    for (const gruppo of gruppi) {
      const fine = Math.min(totale, gruppo.start + gruppo.count)
      const quanti = Math.floor((fine - gruppo.start) / 3) * 3
      if (quanti <= 0) continue
      const dati = new Float32Array(quanti * PASSO)
      for (let k = 0; k < quanti; k += 1) {
        const i = indice ? indice.getX(gruppo.start + k) : gruppo.start + k
        // Con le ossa o le forme miste dà il vertice nella posa del file.
        mesh.getVertexPosition(i, punto).applyMatrix4(matrice)
        normale.fromBufferAttribute(normali, i).applyMatrix3(perNormali).normalize()
        dati.set([punto.x, punto.y, punto.z, normale.x, normale.y, normale.z, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, colore ? colore.getX(i) : 1, colore ? colore.getY(i) : 1, colore ? colore.getZ(i) : 1], k * PASSO)
      }
      const sorgente = materiali[gruppo.materialIndex ?? 0] ?? materiali[0]
      const chiave = `${sorgente?.uuid}|${Boolean(colore)}`
      const voce = perMateriale.get(chiave) ?? { materiale: materialeDi(sorgente, Boolean(colore)), blocchi: [] }
      voce.blocchi.push(dati)
      perMateriale.set(chiave, voce)
    }
  }
  return [...perMateriale.values()].map(({ materiale, blocchi }) => ({ materiale, dati: unisci(blocchi) }))
}

function unisci(blocchi: Float32Array[]): Float32Array {
  if (blocchi.length === 1) return blocchi[0]
  const tutto = new Float32Array(blocchi.reduce((somma, blocco) => somma + blocco.length, 0))
  let a = 0
  for (const blocco of blocchi) {
    tutto.set(blocco, a)
    a += blocco.length
  }
  return tutto
}

function perVertice(zuppe: Zuppa[], fai: (dati: Float32Array, i: number) => void): void {
  for (const { dati } of zuppe) for (let i = 0; i < dati.length; i += PASSO) fai(dati, i)
}

export function ingombro(zuppe: Zuppa[]): THREE.Box3 {
  const box = new THREE.Box3()
  const punto = new THREE.Vector3()
  perVertice(zuppe, (dati, i) => box.expandByPoint(punto.fromArray(dati, i)))
  return box
}

function sposta(zuppe: Zuppa[], scala: number, x: number, y: number, z: number): void {
  perVertice(zuppe, (dati, i) => {
    dati[i] = dati[i] * scala + x
    dati[i + 1] = dati[i + 1] * scala + y
    dati[i + 2] = dati[i + 2] * scala + z
  })
}

/** Divide i triangoli con un piano: ciò che sta sotto `quota` lungo l'asse e ciò che sta sopra. Un triangolo a cavallo si taglia. */
export function dividi(zuppe: Zuppa[], asse: 0 | 1, quota: number): [Zuppa[], Zuppa[]] {
  const sotto: Zuppa[] = []
  const sopra: Zuppa[] = []
  for (const { materiale, dati } of zuppe) {
    const parti: [number[], number[]] = [[], []]
    for (let t = 0; t < dati.length; t += PASSO * 3) {
      const lati = [0, 1, 2].map((k) => dati[t + k * PASSO + asse] - quota)
      for (const [quale, segno] of [[0, -1], [1, 1]] as const) {
        // Poligono del triangolo dalla parte voluta (Sutherland-Hodgman su un solo piano): tre o quattro vertici.
        const poligono: number[][] = []
        for (let k = 0; k < 3; k += 1) {
          const qui = lati[k] * segno
          const dopo = lati[(k + 1) % 3] * segno
          const a = t + k * PASSO
          const b = t + ((k + 1) % 3) * PASSO
          // Un triangolo che giace sul piano va una volta sola, dalla parte di sopra.
          const dentro = quale === 1 ? qui >= 0 : qui > 0
          const dentroDopo = quale === 1 ? dopo >= 0 : dopo > 0
          if (dentro) poligono.push(Array.from(dati.subarray(a, a + PASSO)))
          if (dentro !== dentroDopo && qui !== dopo) {
            const f = qui / (qui - dopo)
            poligono.push(Array.from({ length: PASSO }, (_, c) => dati[a + c] + (dati[b + c] - dati[a + c]) * f))
          }
        }
        for (let k = 1; k + 1 < poligono.length; k += 1) for (const vertice of [poligono[0], poligono[k], poligono[k + 1]]) for (const valore of vertice) parti[quale].push(valore)
      }
    }
    if (parti[0].length > 0) sotto.push({ materiale, dati: new Float32Array(parti[0]) })
    if (parti[1].length > 0) sopra.push({ materiale, dati: new Float32Array(parti[1]) })
  }
  return [sotto, sopra]
}

/** Le mesh di un pezzo, una per materiale, con l'origine nella sua articolazione e la rotazione di riposo tolta. */
function pezzo(nome: string, zuppe: Zuppa[], origine: [number, number, number] = [0, 0, 0], angolo = 0): THREE.Group {
  const gruppo = new THREE.Group()
  gruppo.name = nome
  // A riposo il rig gira il pezzo di `-angolo` attorno a X: qui si gira al contrario.
  const c = Math.cos(angolo)
  const s = Math.sin(angolo)
  for (const { materiale, dati } of zuppe) {
    const n = dati.length / PASSO
    const posizioni = new Float32Array(n * 3)
    const normali = new Float32Array(n * 3)
    const uv = new Float32Array(n * 2)
    const colori = new Float32Array(n * 3)
    for (let k = 0; k < n; k += 1) {
      const i = k * PASSO
      const y = dati[i + 1] - origine[1]
      const z = dati[i + 2] - origine[2]
      posizioni.set([dati[i] - origine[0], y * c - z * s, y * s + z * c], k * 3)
      normali.set([dati[i + 3], dati[i + 4] * c - dati[i + 5] * s, dati[i + 4] * s + dati[i + 5] * c], k * 3)
      uv.set([dati[i + 6], dati[i + 7]], k * 2)
      colori.set([dati[i + 8], dati[i + 9], dati[i + 10]], k * 3)
    }
    const geometria = new THREE.BufferGeometry()
    geometria.setAttribute('position', new THREE.BufferAttribute(posizioni, 3))
    geometria.setAttribute('normal', new THREE.BufferAttribute(normali, 3))
    geometria.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    if (materiale.vertexColors) geometria.setAttribute('color', new THREE.BufferAttribute(colori, 3))
    gruppo.add(new THREE.Mesh(geometria, materiale))
  }
  return gruppo
}

export type Pezzi = Record<string, THREE.Object3D>

/** L'arma sulla linea di tiro: lunga quanto la canna che imita, con la volata sull'asse. */
export function preparaArma(oggetto: THREE.Object3D, orientamento: Orientamento, canna: number): Pezzi {
  const zuppe = zuppeDi(oggetto, orientamento)
  const box = ingombro(zuppe)
  const lunga = box.max.z - box.min.z
  if (lunga < 1e-6) throw new Error('Il modello è piatto lungo la linea di tiro: giralo')
  const scala = (canna + CALCIO) / lunga
  // La volata è dove arriva la punta: il centro degli ultimi centesimi del modello.
  const punta = new THREE.Box3()
  const punto = new THREE.Vector3()
  perVertice(zuppe, (dati, i) => {
    if (dati[i + 2] >= box.max.z - lunga * 0.03) punta.expandByPoint(punto.fromArray(dati, i))
  })
  const asse = punta.getCenter(new THREE.Vector3())
  sposta(zuppe, scala, -asse.x * scala, -asse.y * scala, canna - box.max.z * scala)
  return { arma: pezzo('arma', zuppe) }
}

/** Il mech tagliato nei pezzi del rig, con le misure delle sue articolazioni. `vita`: quanto lo scafo sta sopra le anche. */
export function preparaMech(oggetto: THREE.Object3D, orientamento: Orientamento, taglio: Taglio, vita: number): { pezzi: Pezzi; misure: MisureMech } {
  const zuppe = zuppeDi(oggetto, orientamento)
  let box = ingombro(zuppe)
  const alto = box.max.y - box.min.y
  if (alto < 1e-6) throw new Error("Il modello non ha altezza: cambia l'asse verticale")
  const scala = ALTEZZA_MECH / alto
  sposta(zuppe, scala, (-(box.min.x + box.max.x) / 2) * scala, -box.min.y * scala, (-(box.min.z + box.max.z) / 2) * scala)

  const h = ALTEZZA_MECH * taglio.anche
  const caviglia = h * 0.18
  const ginocchio = caviglia + (h - caviglia) * 0.5
  const mezza = (box.max.x - box.min.x) * scala * 0.5
  let scafo = zuppe
  const lati: Record<'p' | 'n', { coscia: Zuppa[]; stinco: Zuppa[]; piede: Zuppa[] }> = { p: { coscia: [], stinco: [], piede: [] }, n: { coscia: [], stinco: [], piede: [] } }
  if (taglio.cammina) {
    const [basso, sopra] = dividi(zuppe, 1, h)
    const [bracciaN, resto] = dividi(basso, 0, -mezza * taglio.gambe - 1e-4)
    const [gambe, bracciaP] = dividi(resto, 0, mezza * taglio.gambe + 1e-4)
    scafo = [...sopra, ...bracciaN, ...bracciaP]
    const [n, p] = dividi(gambe, 0, 0)
    for (const [lato, gamba] of [['n', n], ['p', p]] as const) {
      const [sotto, coscia] = dividi(gamba, 1, ginocchio)
      const [piede, stinco] = dividi(sotto, 1, caviglia)
      lati[lato] = { coscia, stinco, piede }
    }
    if ([lati.p, lati.n].some(({ coscia, stinco, piede }) => [coscia, stinco, piede].some((parte) => parte.length === 0)) || scafo.length === 0) {
      throw new Error('Non trovo due gambe: sposta le anche, gira il modello, oppure scegli «Corpo unico»')
    }
    // Il perno delle anche sta sopra il centro delle cosce: tutto il modello si sposta di conseguenza.
    const cosce = ingombro([...lati.p.coscia, ...lati.n.coscia])
    const z = (cosce.min.z + cosce.max.z) / 2
    for (const parte of [scafo, ...Object.values(lati).flatMap(({ coscia, stinco, piede }) => [coscia, stinco, piede])]) sposta(parte, 1, 0, 0, -z)
  }

  box = ingombro(scafo)
  const bottomY = h + vita
  const cima = box.max.y
  // La schiena all'altezza degli attacchi dorsali: lì il modello può essere più basso della testa.
  let ponte = bottomY
  perVertice(scafo, (dati, i) => {
    if (Math.abs(Math.abs(dati[i]) - mezza * 0.45) < mezza * 0.15) ponte = Math.max(ponte, dati[i + 1])
  })

  const piedi = taglio.cammina ? ingombro([...lati.p.piede, ...lati.n.piede]) : ingombro(zuppe)
  const destro = taglio.cammina ? ingombro([...lati.p.coscia, ...lati.p.stinco]) : null
  const hipX = destro ? (destro.min.x + destro.max.x) / 2 : mezza * 0.5
  const ankleZ = taglio.cammina ? (piedi.min.z + piedi.max.z) / 2 - (piedi.max.z - piedi.min.z) * 0.12 : 0
  // Gambe appena più lunghe della loro corsa: a riposo il ginocchio è già un poco piegato, in marcia non va mai a fondo.
  const mezzaGamba = (Math.hypot(h - caviglia, ankleZ) / 2) * 1.015
  const kinematics: LegKinematics = { thigh: mezzaGamba, shin: mezzaGamba, meta: 0.001, metaPitch: 1, ankleHeight: caviglia }
  // Un piede sottile non reggerebbe la macchina: l'appoggio non scende sotto quello delle gambe di serie più strette.
  const lungo = Math.max(APPOGGIO_MINIMO[1], piedi.max.z - piedi.min.z)
  const centro = (piedi.min.z + piedi.max.z) / 2
  const spalla = Math.min(cima, bottomY + (cima - bottomY) * 0.6)

  const misure: MisureMech = {
    rig: {
      bottomY,
      legs: { hipX, kinematics, ankleZ, toeZ: centro + lungo / 2, heelZ: centro - lungo / 2 },
      shoulder: [mezza * 0.85, spalla, 0],
      gun: [mezza * 0.15 + 0.3, -0.1, 0.25],
      pod: [mezza * 0.45, ponte + 0.12, (box.min.z + box.max.z) / 2 - 0.2]
    },
    hipHeight: h,
    supportWidth: Math.max(APPOGGIO_MINIMO[0], Math.abs(piedi.min.x) * 2, Math.abs(piedi.max.x) * 2),
    supportDepth: lungo,
    torso: [box.max.x - box.min.x, Math.max(0.6, cima - bottomY), box.max.z - box.min.z]
  }

  const pezzi: Pezzi = { hull: pezzo('hull', scafo) }
  if (taglio.cammina) {
    const posa = solveLeg(kinematics, caviglia - h, ankleZ, createLegSolution())
    for (const lato of ['p', 'n'] as const) {
      const x = lato === 'p' ? hipX : -hipX
      const { coscia, stinco, piede } = lati[lato]
      pezzi[`thigh-${lato}`] = pezzo(`thigh-${lato}`, coscia, [x, h, 0], posa.thighAngle)
      pezzi[`shin-${lato}`] = pezzo(`shin-${lato}`, stinco, [x, h + posa.kneeY, posa.kneeZ], posa.shinAngle)
      pezzi[`foot-${lato}`] = pezzo(`foot-${lato}`, piede, [x, caviglia, ankleZ])
    }
  }
  return { pezzi, misure }
}

/** I pezzi rimessi al loro posto, a gambe ferme: per l'anteprima e per la prova del taglio. */
export function rimonta(pezzi: Pezzi, { rig, hipHeight }: MisureMech): THREE.Group {
  const tutto = new THREE.Group()
  const { kinematics, ankleZ, hipX } = rig.legs
  const posa = solveLeg(kinematics, kinematics.ankleHeight - hipHeight, ankleZ, createLegSolution())
  for (const [nome, sorgente] of Object.entries(pezzi)) {
    const copia = sorgente.clone()
    const [parte, lato] = nome.split('-')
    const x = lato === 'n' ? -hipX : hipX
    if (parte === 'thigh') copia.position.set(x, hipHeight, 0)
    if (parte === 'shin') copia.position.set(x, hipHeight + posa.kneeY, posa.kneeZ)
    if (parte === 'foot') copia.position.set(x, kinematics.ankleHeight, ankleZ)
    if (parte === 'thigh') copia.rotation.x = -posa.thighAngle
    if (parte === 'shin') copia.rotation.x = -posa.shinAngle
    tutto.add(copia)
  }
  return tutto
}
