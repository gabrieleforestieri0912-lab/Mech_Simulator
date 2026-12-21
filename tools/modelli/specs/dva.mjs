// «dva_mech» (Downloads). Bipede accovacciato color sabbia: busto a guscio con grande parabrezza verde, due gondole
// alate ai lati del guscio, due punte bianche e due propulsori arancio sul dorso; sotto il guscio due bracci corti
// che reggono ciascuno un cannone a tre canne con anello azzurro. Gambe digitigrade a tre segmenti (coscia in avanti,
// stinco all'indietro fino al tallone, metatarso in avanti fino alla ruota del piede), piede a due punte nere.
// Il file guarda verso +X: va girato. Simmetrico, fatto di 551 componenti staccate: si taglia per componente.
//
// Semplificazione preventiva. Il modello ha 1.270.000 triangoli in 167 blocchi e dieci materiali a tinta unita (niente
// texture); i vertici sono doppi sugli spigoli (stessa posizione, normale diversa) e il semplificatore di cut.mjs,
// che tiene ferme le cuciture, non scende sotto ~86.000 triangoli qualunque sia `error`. Qui, per ogni materiale, si
// saldano i vertici con la stessa posizione e si semplifica fino alla sua parte di PRE_TRIS; le normali si
// ricalcolano dalle facce, con spigoli vivi oltre CREASE. Il risultato va in out/dva/dva.src.glb, un nodo per
// materiale, e cut.mjs lo legge al posto dell'originale: con `budget` pari a PRE_TRIS non semplifica più.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const RAW = 'C:/Users/Utente/Downloads/dva_mech.glb'
const PRE = fileURLToPath(new URL('../out/dva/dva.src.glb', import.meta.url))
const PRE_TRIS = 27000
const PRE_ERROR = 0.02
const CREASE = Math.cos((40 * Math.PI) / 180)

async function presimplify() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(RAW)
  const groups = new Map() // materiale -> { key, P, I }
  let total = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial()
      if (!groups.has(mat)) groups.set(mat, { key: new Map(), P: [], I: [] })
      const g = groups.get(mat)
      const pos = prim.getAttribute('POSITION').getArray()
      const local = new Uint32Array(pos.length / 3)
      for (let i = 0; i < local.length; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
        const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
        const k = w.join(',')
        let v = g.key.get(k)
        if (v === undefined) { v = g.P.length / 3; g.key.set(k, v); g.P.push(...w) }
        local[i] = v
      }
      const idx = prim.getIndices().getArray()
      for (const v of idx) g.I.push(local[v])
      total += idx.length / 3
    }
  }
  await MeshoptSimplifier.ready
  for (const node of doc.getRoot().listNodes()) node.dispose()
  for (const mesh of doc.getRoot().listMeshes()) { for (const p of mesh.listPrimitives()) p.dispose(); mesh.dispose() }
  for (const a of doc.getRoot().listAccessors()) a.dispose()
  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer()
  const scene = doc.getRoot().listScenes()[0]
  let out = 0
  for (const [material, { P, I }] of groups) {
    const target = Math.max(60, Math.round((PRE_TRIS * I.length) / 3 / total))
    const [simple] = MeshoptSimplifier.simplify(Uint32Array.from(I), Float32Array.from(P), 3, target * 3, PRE_ERROR, [])
    // normali: per ogni angolo, somma delle facce attorno allo stesso vertice che non formano uno spigolo vivo
    const nt = simple.length / 3, fn = new Float32Array(nt * 3), around = new Map()
    for (let t = 0; t < nt; t++) {
      const [a, b, c] = [simple[t * 3], simple[t * 3 + 1], simple[t * 3 + 2]]
      const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k])
      fn[t * 3] = e1[1] * e2[2] - e1[2] * e2[1]; fn[t * 3 + 1] = e1[2] * e2[0] - e1[0] * e2[2]; fn[t * 3 + 2] = e1[0] * e2[1] - e1[1] * e2[0]
      for (const v of [a, b, c]) { if (!around.has(v)) around.set(v, []); around.get(v).push(t) }
    }
    const unit = (t) => { const l = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1; return [fn[t * 3] / l, fn[t * 3 + 1] / l, fn[t * 3 + 2] / l] }
    const seen = new Map(), op = [], on = [], oi = []
    for (let t = 0; t < nt; t++) {
      const ft = unit(t)
      for (let k = 0; k < 3; k++) {
        const v = simple[t * 3 + k]
        const n = [0, 0, 0]
        for (const f of around.get(v)) {
          const g = unit(f)
          if (g[0] * ft[0] + g[1] * ft[1] + g[2] * ft[2] < CREASE) continue
          n[0] += fn[f * 3]; n[1] += fn[f * 3 + 1]; n[2] += fn[f * 3 + 2]
        }
        const l = Math.hypot(...n) || 1
        const nn = n.map((c) => c / l)
        const ok = `${v},${nn.map((c) => Math.round(c * 200)).join(',')}`
        let o = seen.get(ok)
        if (o === undefined) { o = op.length / 3; seen.set(ok, o); op.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); on.push(...nn) }
        oi.push(o)
      }
    }
    out += nt
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(op)).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(on)).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(oi)).setBuffer(buf))
    const name = material?.getName() ?? 'dva'
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
  }
  fs.mkdirSync(fileURLToPath(new URL('../out/dva/', import.meta.url)), { recursive: true })
  await io.write(PRE, doc)
  console.log(`[dva] semplificato prima del taglio: ${out} triangoli -> ${PRE}`)
}
// Si rifà solo se manca o se l'originale è più nuovo: cambiando presimplify() o PRE_TRIS, cancellare dva.src.glb.
if (!fs.existsSync(PRE) || fs.statSync(PRE).mtimeMs < fs.statSync(RAW).mtimeMs) await presimplify()

const SZ = 0.93 // le anche (il disco dietro la cima della coscia) stanno a z = -0,93 nel modello centrato
const ax = (t) => Math.abs(t.comp.cx)
const cy = (t) => t.comp.cy
const cz = (t) => t.comp.cz - SZ // z nel modello centrato, prima dello spostamento
const legBand = (t) => ax(t) > 0.45 && ax(t) < 1.35 && cz(t) < 0.5
export default {
  supportMargin: 0.35,
  // in piedi le anche restano all'altezza del modello (2,12): la gamba accovacciata è il suo carattere
  stand: 0.9,
  id: 'dva',
  src: PRE,
  rotY: -Math.PI / 2,
  height: 5,
  shiftX: 0,
  shiftZ: SZ,
  budget: PRE_TRIS,
  maxTexture: 1024,
  rules: [
    // gamba. Coscia: disco e carter dell'anca, coscia fino sopra il ginocchio
    { piece: 'thigh', sideBy: 'comp', when: (t) => legBand(t) && cy(t) >= 1.6 && cy(t) < 2.3 && cz(t) < 0.05 },
    // stinco: ginocchio con la ginocchiera, stinco fino al tallone e metatarso fino alla ruota (pezzo rigido piegato)
    { piece: 'shin', sideBy: 'comp', when: (t) => legBand(t) && cy(t) >= 0.25 && cy(t) < 1.6 },
    // piede: ruota, punte davanti e sperone dietro
    { piece: 'foot', sideBy: 'comp', when: (t) => legBand(t) && (cy(t) < 0.25 || (cy(t) < 0.46 && cz(t) > -0.3)) },
    // braccio: disco della spalla sotto il guscio e colonna fino alla forcella del cannone
    { piece: 'arm', sideBy: 'comp', when: (t) => ax(t) > 0.55 && ax(t) < 1.1 && cy(t) >= 2.88 && cy(t) < 3.8 && cz(t) > -0.2 && cz(t) < 0.45 },
    // cannone a tre canne: forcella, perni laterali, anello azzurro, corpo e canne
    { piece: 'gun', sideBy: 'comp', when: (t) => ax(t) > 0.53 && ax(t) < 1.12 && cy(t) >= 1.9 && cy(t) < 2.88 && cz(t) > 0.05 },
    // gondola alata ai lati del guscio, con la sua aletta e l'ugello giallo dietro
    { piece: 'pod', sideBy: 'comp', when: (t) => ax(t) > 1.2 && cy(t) > 3.2 }
  ],
  leg: { hipX: 0.82, hip: [2.12, 0], knee: [1.47, 0.57], ankle: [0.23, 0.56] },
  shoulder: [0.8, 3.6, 1.01],
  gun: [0.8, 2.88, 1.03],
  pod: [1.15, 3.7, 0.33]
}
