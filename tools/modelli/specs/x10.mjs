// «heavy combat mech robot X-10» (Downloads). Bipede pesante e squadrato, scuro; scudo grande «X-10» sul braccio +X,
// mitragliatrice rotante sull'avambraccio −X, antenna sul dorso, due fari sul petto. Il modello è un'unica mesh fusa:
// si taglia per triangolo con piani a quota passanti per le articolazioni. Guarda verso +X: va girato.
//
// Semplificazione preventiva. Il modello (939.000 triangoli, generato da Tripo, 13 blocchi da 65.535 vertici) ha
// quasi ogni vertice doppio: stesse posizione e UV, cambia solo la normale o il blocco. Il semplificatore di cut.mjs
// prende ogni doppione per una cucitura bloccata e si ferma a ~175.000 triangoli qualunque sia `error`. Qui lo si
// semplifica una volta sola dopo aver saldato i vertici uguali in posizione e UV (le vere cuciture UV restano, e
// meshopt le rispetta), fino a PRE_TRIS triangoli; le normali si ricalcolano dalle facce, con spigoli vivi oltre
// CREASE. Il risultato va in out/x10/x10.src.glb e cut.mjs lo legge al posto dell'originale: con `budget` pari a
// PRE_TRIS non semplifica più.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const RAW = 'C:/Users/Utente/Downloads/heavy_combat_mech_robot_x-10_3d_model.glb'
const PRE = fileURLToPath(new URL('../out/x10/x10.src.glb', import.meta.url))
const PRE_TRIS = 25000
const CREASE = Math.cos((40 * Math.PI) / 180)

async function presimplify() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(RAW)
  // saldatura per posizione e UV esatte
  const key = new Map(), posKey = new Map(), P = [], U = [], posOf = [], I = []
  let material = null
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      material ??= prim.getMaterial()
      const pos = prim.getAttribute('POSITION').getArray(), uv = prim.getAttribute('TEXCOORD_0').getArray()
      const local = new Uint32Array(pos.length / 3)
      for (let i = 0; i < local.length; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
        const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
        const pk = w.join(','), k = `${pk},${uv[i * 2]},${uv[i * 2 + 1]}`
        let v = key.get(k)
        if (v === undefined) {
          v = P.length / 3
          key.set(k, v)
          P.push(...w); U.push(uv[i * 2], uv[i * 2 + 1])
          let p = posKey.get(pk)
          if (p === undefined) posKey.set(pk, (p = posKey.size))
          posOf.push(p)
        }
        local[i] = v
      }
      for (const v of prim.getIndices().getArray()) I.push(local[v])
    }
  }
  await MeshoptSimplifier.ready
  const [simple] = MeshoptSimplifier.simplify(Uint32Array.from(I), Float32Array.from(P), 3, PRE_TRIS * 3, 0.05, [])
  // normali: per ogni angolo, somma delle facce attorno allo stesso punto che non formano uno spigolo vivo
  const nt = simple.length / 3, fn = new Float32Array(nt * 3), around = new Map()
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [simple[t * 3], simple[t * 3 + 1], simple[t * 3 + 2]]
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k])
    fn[t * 3] = e1[1] * e2[2] - e1[2] * e2[1]; fn[t * 3 + 1] = e1[2] * e2[0] - e1[0] * e2[2]; fn[t * 3 + 2] = e1[0] * e2[1] - e1[1] * e2[0]
    for (const v of [a, b, c]) { const p = posOf[v]; if (!around.has(p)) around.set(p, []); around.get(p).push(t) }
  }
  const unit = (t) => { const l = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1; return [fn[t * 3] / l, fn[t * 3 + 1] / l, fn[t * 3 + 2] / l] }
  const out = new Map(), op = [], on = [], ou = [], oi = []
  for (let t = 0; t < nt; t++) {
    const ft = unit(t)
    for (let k = 0; k < 3; k++) {
      const v = simple[t * 3 + k]
      const n = [0, 0, 0]
      for (const f of around.get(posOf[v])) {
        const g = unit(f)
        if (g[0] * ft[0] + g[1] * ft[1] + g[2] * ft[2] < CREASE) continue
        n[0] += fn[f * 3]; n[1] += fn[f * 3 + 1]; n[2] += fn[f * 3 + 2]
      }
      const l = Math.hypot(...n) || 1
      const nn = n.map((c) => c / l)
      const ok = `${v},${nn.map((c) => Math.round(c * 200)).join(',')}`
      let o = out.get(ok)
      if (o === undefined) { o = op.length / 3; out.set(ok, o); op.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); on.push(...nn); ou.push(U[v * 2], U[v * 2 + 1]) }
      oi.push(o)
    }
  }
  for (const node of doc.getRoot().listNodes()) node.dispose()
  for (const mesh of doc.getRoot().listMeshes()) { for (const p of mesh.listPrimitives()) p.dispose(); mesh.dispose() }
  for (const a of doc.getRoot().listAccessors()) a.dispose()
  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer()
  const prim = doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(op)).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(on)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(Float32Array.from(ou)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(oi)).setBuffer(buf))
  doc.getRoot().listScenes()[0].addChild(doc.createNode('x10').setMesh(doc.createMesh('x10').addPrimitive(prim)))
  fs.mkdirSync(fileURLToPath(new URL('../out/x10/', import.meta.url)), { recursive: true })
  await io.write(PRE, doc)
  console.log(`[x10] semplificato prima del taglio: ${oi.length / 3} triangoli, ${op.length / 3} vertici -> ${PRE}`)
}
// Si rifà solo se manca o se l'originale è più nuovo: cambiando presimplify() o PRE_TRIS, cancellare x10.src.glb.
if (!fs.existsSync(PRE) || fs.statSync(PRE).mtimeMs < fs.statSync(RAW).mtimeMs) await presimplify()

// Faccia interna dello scudo (vista dall'alto): positivo verso la gamba, negativo verso lo scudo.
const shieldSide = (t) => -0.845 * (t.x - 1.11) - 0.535 * (t.z - 0.316)

export default {
  stand: 0.72,
  id: 'x10',
  src: PRE,
  rotY: -Math.PI / 2,
  height: 5,
  shiftX: 0.24,
  shiftZ: 0.3,
  budget: PRE_TRIS,
  maxTexture: 1024,
  rules: [
    // gambe: coscia sotto il carter dell'anca, stinco con il ginocchio tondo, piede sotto la caviglia
    { piece: 'thigh', when: (t) => t.y >= 1.88 && t.y < 2.64 && t.ax > (t.y > 2.3 ? 0.4 : 0.3) },
    { piece: 'shin', when: (t) => t.y >= 0.45 && t.y < 1.88 && t.ax > 0.3 },
    { piece: 'foot', when: (t) => t.y < 0.45 && t.ax > 0.25 },
    // braccia: spalla e braccio fuori dal busto
    { piece: 'arm', when: (t) => t.ax > 0.79 && t.y >= 2.64 },
    // lo scudo (lato +X) scende sotto il bacino, accanto al ginocchio (davanti al ginocchio, sotto 1.95, non arriva)
    { piece: 'arm', when: (t) => t.x > 1.0 && t.y > 1.72 && shieldSide(t) < 0.015 && !(t.y < 1.95 && t.z > 0.38) },
    // avambraccio −X con la mitragliatrice rotante: punta da solo dal gomito
    {
      piece: 'gun',
      when: (t) =>
        (t.x < -0.79 && t.y >= 2.64 && t.y < 3.1) ||
        (t.x < -0.88 && t.y >= 2.47 && t.y < 2.64) ||
        (t.x < -0.88 && t.y >= 2.2 && t.y < 2.47 && (t.z > 0.45 || t.x < -0.98))
    }
  ],
  leg: { hipX: 0.72, hip: [2.85, 0], knee: [1.5, 0.3], ankle: [0.43, -0.05] },
  shoulder: [0.95, 3.55, -0.2],
  gun: [1.08, 3.12, -0.05],
  // Il modello non ha lanciatori dorsali: perno sul dorso, sopra le prese d'aria dietro le spalle.
  pod: [0.5, 4.1, -0.6]
}
