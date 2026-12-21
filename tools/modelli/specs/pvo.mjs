// «mech_pvo» (Downloads). Bipede scuro verde-oliva: busto-cabina a cupola, su ciascun fianco un modulo d'armi su un
// perno a disco (due canne lunghe in avanti; fuori, a +X un lanciarazzi a due tubi, a −X una cassa di munizioni con
// i nastri), sul tetto a +X un lanciamissili/ottica girevole. Gambe a zampa di rapace: piastra grande della coscia,
// ginocchio che sporge all'indietro, stinco che torna in avanti con il pistone, piede a tre artigli.
// Il modello guarda verso +X (canne e artigli): va girato.
//
// Semplificazione preventiva. Il modello (126.000 triangoli, 21 materiali, 63 texture 4096×4096 per 338 MB) è a spigoli
// vivi con le UV spezzate su quasi ogni faccia: ogni vertice è doppio o triplo, e il semplificatore di cut.mjs non
// scende sotto i ~31.000 triangoli qualunque sia `error`. Qui ogni primitiva si semplifica una volta sola sulle
// posizioni saldate; poi a ogni angolo dei triangoli rimasti si ridanno UV e normale dell'angolo originale nello stesso
// punto la cui faccia è più parallela al nuovo triangolo (la stessa faccia piana, quindi la stessa isola UV). Le texture
// di colore si riducono a 1024 px, le altre si tolgono. Il risultato va in out/pvo/pvo.src.glb e cut.mjs lo legge al
// posto dell'originale: con `budget` più alto dei triangoli non semplifica più.
//
// Le coordinate delle regole sono quelle normalizzate dopo lo spostamento (scafo a x = 0, anche a z = 0).
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const RAW = 'C:/Users/Utente/Downloads/mech_pvo.glb'
const PRE = fileURLToPath(new URL('../out/pvo/pvo.src.glb', import.meta.url))
const RATIO = 0.2
const PRE_ERROR = 0.01

async function presimplify() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(RAW)
  await MeshoptSimplifier.ready
  const root = doc.getRoot()
  const buf = root.listBuffers()[0] ?? doc.createBuffer()
  const made = []
  let before = 0, after = 0
  for (const node of root.listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION').getArray(), nor = prim.getAttribute('NORMAL').getArray()
      const uv = prim.getAttribute('TEXCOORD_0')?.getArray() ?? new Float32Array((pos.length / 3) * 2)
      const idx = prim.getIndices().getArray()
      const nv = pos.length / 3
      // posizioni nel mondo e saldatura per posizione esatta
      const W = new Float32Array(nv * 3), N = new Float32Array(nv * 3), pid = new Uint32Array(nv), key = new Map(), PP = []
      for (let i = 0; i < nv; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
        W[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; W[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; W[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
        const [a, b, c] = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]
        const n = [m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c], l = Math.hypot(...n) || 1
        N[i * 3] = n[0] / l; N[i * 3 + 1] = n[1] / l; N[i * 3 + 2] = n[2] / l
        const k = `${W[i * 3]},${W[i * 3 + 1]},${W[i * 3 + 2]}`
        let p = key.get(k)
        if (p === undefined) { p = PP.length / 3; key.set(k, p); PP.push(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]) }
        pid[i] = p
      }
      const faceN = (a, b, c, P) => {
        const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]]
        const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]]
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1
        return n.map((v) => v / l)
      }
      // angoli originali attorno a ogni punto: [vertice originale, normale della sua faccia]
      const nt = idx.length / 3, around = new Map(), welded = new Uint32Array(idx.length)
      for (let t = 0; t < nt; t++) {
        const f = faceN(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2], W)
        for (let k = 0; k < 3; k++) {
          const v = idx[t * 3 + k], p = pid[v]
          welded[t * 3 + k] = p
          if (!around.has(p)) around.set(p, [])
          around.get(p).push([v, f])
        }
      }
      const target = Math.min(nt, Math.max(12, Math.floor(nt * RATIO))) * 3
      const [simple] = MeshoptSimplifier.simplify(welded, Float32Array.from(PP), 3, target, PRE_ERROR, [])
      before += nt; after += simple.length / 3
      const out = new Map(), op = [], on = [], ou = [], oi = []
      for (let t = 0; t < simple.length / 3; t++) {
        const f = faceN(simple[t * 3], simple[t * 3 + 1], simple[t * 3 + 2], PP)
        for (let k = 0; k < 3; k++) {
          const p = simple[t * 3 + k]
          let best = -1, bestDot = -Infinity
          for (const [v, g] of around.get(p)) { const d = g[0] * f[0] + g[1] * f[1] + g[2] * f[2]; if (d > bestDot) { bestDot = d; best = v } }
          let o = out.get(best)
          if (o === undefined) {
            o = op.length / 3; out.set(best, o)
            op.push(PP[p * 3], PP[p * 3 + 1], PP[p * 3 + 2]); on.push(N[best * 3], N[best * 3 + 1], N[best * 3 + 2]); ou.push(uv[best * 2], uv[best * 2 + 1])
          }
          oi.push(o)
        }
      }
      const np = doc.createPrimitive().setMaterial(prim.getMaterial())
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(op)).setBuffer(buf))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(on)).setBuffer(buf))
        .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(Float32Array.from(ou)).setBuffer(buf))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(oi)).setBuffer(buf))
      made.push([node.getName() || mesh.getName(), np])
    }
  }
  // via la scena originale, dentro un nodo per primitiva con lo stesso nome (le regole guardano il nome)
  for (const node of root.listNodes()) node.dispose()
  for (const mesh of root.listMeshes()) { for (const p of mesh.listPrimitives()) if (!made.some(([, np]) => np === p)) p.dispose(); mesh.dispose() }
  for (const a of root.listAccessors()) if (!a.listParents().some((p) => p !== root)) a.dispose()
  const scene = root.listScenes()[0]
  for (const [name, np] of made) scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(np)))
  // texture: solo il colore, a 1024 px
  for (const mat of root.listMaterials()) {
    mat.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null)
    for (const ext of mat.listExtensions()) ext.dispose()
  }
  for (const tex of root.listTextures()) {
    if (!tex.listParents().some((p) => p !== root)) { tex.dispose(); continue }
    tex.setImage(new Uint8Array(await sharp(Buffer.from(tex.getImage())).resize(1024, 1024, { fit: 'inside' }).png().toBuffer())).setMimeType('image/png')
  }
  fs.mkdirSync(fileURLToPath(new URL('../out/pvo/', import.meta.url)), { recursive: true })
  await io.write(PRE, doc)
  console.log(`[pvo] semplificato prima del taglio: ${before} -> ${after} triangoli -> ${PRE}`)
}
// Si rifà solo se manca o se l'originale è più nuovo: cambiando presimplify(), RATIO o PRE_ERROR, cancellare pvo.src.glb.
if (!fs.existsSync(PRE) || fs.statSync(PRE).mtimeMs < fs.statSync(RAW).mtimeMs) await presimplify()

const SX = 0.066 // il modello è più largo a −X: il centro dello scafo sta a x = -0,066
const SZ = 0.68 // l'asse delle anche (perni fra bacino e piastra della coscia) sta a z = -0,68
const legs = (t) => t.nodeName.startsWith('Zadnica')
const body = (t) => t.nodeName.startsWith('Korpus')
/** Distanza dall'asse x = 0 del bordo interno ed esterno di un componente. */
const inner = (c) => (c.cx >= 0 ? c.min[0] : -c.max[0])
const outer = (c) => (c.cx >= 0 ? c.max[0] : -c.min[0])
const leg = (t) => legs(t) && inner(t.comp) > 0.5 && t.comp.max[1] < 3.3

export default {
  supportMargin: 0.35,
  id: 'pvo',
  src: PRE,
  rotY: -Math.PI / 2,
  height: 5,
  shiftX: SX,
  shiftZ: SZ,
  stand: 0.8,
  budget: 200000,
  maxTexture: 1024,
  rules: [
    // gamba: piastra della coscia e asta fino al ginocchio; sotto, stinco e pistone; il piede con gli artigli
    { piece: 'thigh', sideBy: 'comp', when: (t) => leg(t) && t.comp.min[1] > 1.45 },
    { piece: 'shin', sideBy: 'comp', when: (t) => leg(t) && t.comp.min[1] <= 1.45 },
    { piece: 'foot', sideBy: 'comp', when: (t) => legs(t) && t.comp.max[1] < 0.62 && outer(t.comp) > 0.3 },
    // modulo d'armi sul fianco: canne, lanciarazzi o cassa, carter
    { piece: 'gun', sideBy: 'comp', when: (t) => body(t) && inner(t.comp) > 0.9 && t.comp.cy > 3.4 && t.comp.cy < 4.45 },
    // perno a disco fra busto e modulo
    { piece: 'arm', sideBy: 'comp', when: (t) => body(t) && inner(t.comp) > 0.8 && outer(t.comp) < 0.98 && t.comp.cy > 3.8 && t.comp.cy < 4.35 },
    // lanciamissili/ottica sul tetto, solo a +X
    // (il lanciamissili sul tetto esiste solo a +X: resta nello scafo, e le armi dorsali sono quelle disegnate in codice)
    //     { piece: 'pod', sideBy: 'comp', when: (t) => body(t) && t.comp.cx > 0 && inner(t.comp) > 0.45 && t.comp.min[1] > 4.6 }
  ],
  leg: { hipX: 0.85, hip: [2.71, 0], knee: [1.95, -0.4], ankle: [0.46, 0.15] },
  shoulder: [0.83, 4.07, -0.05],
  gun: [0.93, 4.07, -0.05],
  pod: [0.63, 4.66, -0.22]
}
