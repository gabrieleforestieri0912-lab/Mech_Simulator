// «zbrush_4r4_how_to_draw_mech_using_insert_mesh» (Downloads): il colosso a quattro zampe di Moon dong hwa, ad alta
// definizione. Corpo centrale con due torrette sul dorso (due canne lunghe per lato, verso +Z dopo rotY) e quattro
// zampe ad arco: escono dal corpo quasi in orizzontale, piegano in basso all'esterno e finiscono in artigli.
// Una scultura fatta di migliaia di pezzi inseriti: si taglia per triangolo (o per centro dei pezzetti piccoli).
//
// Semplificazione preventiva. Il modello (532.000 triangoli, nessuna texture, materiale grigio unico) è fatto di
// ~12.000 pezzetti chiusi già poveri di triangoli (piastre, bulloni, tubi), con i vertici divisi per normale e UV: il
// semplificatore di cut.mjs non ha niente da far collassare e si ferma oltre i 300.000 triangoli. Qui, una volta
// sola, si saldano i vertici per posizione (le UV non servono: non c'è texture), si semplifica con `Prune`, che
// toglie i pezzetti più piccoli dell'errore ammesso, fino a PRE_TRIS triangoli, e si rifanno le normali dalle facce
// con spigoli vivi oltre CREASE. Il risultato va in out/ragno3/ e cut.mjs lo legge al posto dell'originale.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const RAW = 'C:/Users/Utente/Downloads/zbrush_4r4_how_to_draw_mech_using_insert_mesh.1.glb'
const PRE_TRIS = 28000
const PRE_ERROR = 0.02
const PRE_DROP = 0.01
const PRE = fileURLToPath(new URL(`../out/ragno3/ragno3.src-${PRE_TRIS}-${PRE_ERROR}-${PRE_DROP}.glb`, import.meta.url))
const CREASE = Math.cos((35 * Math.PI) / 180)

async function presimplify() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(RAW)
  const key = new Map(), P = [], I = []
  let material = null
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      material ??= prim.getMaterial()
      const pos = prim.getAttribute('POSITION').getArray()
      const local = new Uint32Array(pos.length / 3)
      for (let i = 0; i < local.length; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
        const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
        const k = w.join(',')
        let v = key.get(k)
        if (v === undefined) { v = P.length / 3; key.set(k, v); P.push(...w) }
        local[i] = v
      }
      const idx = prim.getIndices().getArray()
      for (let t = 0; t < idx.length; t += 3) {
        const a = local[idx[t]], b = local[idx[t + 1]], c = local[idx[t + 2]]
        if (a !== b && b !== c && a !== c) I.push(a, b, c)
      }
    }
  }
  // via i pezzetti con la diagonale sotto PRE_DROP dell'altezza: il semplificatore li ridurrebbe a schegge
  const parent = new Int32Array(P.length / 3).map((_, i) => i)
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  for (let t = 0; t < I.length; t += 3) for (const v of [I[t + 1], I[t + 2]]) { const a = find(I[t]), b = find(v); if (a !== b) parent[a] = b }
  const box = new Map()
  let ymn = Infinity, ymx = -Infinity
  for (let v = 0; v < P.length / 3; v++) {
    const r = find(v), y = P[v * 3 + 1]
    ymn = Math.min(ymn, y); ymx = Math.max(ymx, y)
    let b = box.get(r)
    if (!b) box.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]))
    for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], P[v * 3 + a]); b[a + 3] = Math.max(b[a + 3], P[v * 3 + a]) }
  }
  const minDiag = PRE_DROP * (ymx - ymn)
  const kept = []
  for (let t = 0; t < I.length; t += 3) { const b = box.get(find(I[t])); if (Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= minDiag) kept.push(I[t], I[t + 1], I[t + 2]) }
  await MeshoptSimplifier.ready
  MeshoptSimplifier.useExperimentalFeatures = true
  const [simple, err] = MeshoptSimplifier.simplify(Uint32Array.from(kept), Float32Array.from(P), 3, PRE_TRIS * 3, PRE_ERROR, ['Prune'])
  console.log(`[ragno3] pezzetti sotto ${minDiag.toFixed(4)}: tolti ${(I.length - kept.length) / 3} triangoli`)
  // normali: per ogni angolo, somma delle facce attorno allo stesso vertice che non formano uno spigolo vivo
  const nt = simple.length / 3, fn = new Float32Array(nt * 3), around = new Map()
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [simple[t * 3], simple[t * 3 + 1], simple[t * 3 + 2]]
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k])
    fn[t * 3] = e1[1] * e2[2] - e1[2] * e2[1]; fn[t * 3 + 1] = e1[2] * e2[0] - e1[0] * e2[2]; fn[t * 3 + 2] = e1[0] * e2[1] - e1[1] * e2[0]
    for (const v of [a, b, c]) { if (!around.has(v)) around.set(v, []); around.get(v).push(t) }
  }
  const unit = (t) => { const l = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1; return [fn[t * 3] / l, fn[t * 3 + 1] / l, fn[t * 3 + 2] / l] }
  const out = new Map(), op = [], on = [], oi = []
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
      let o = out.get(ok)
      if (o === undefined) { o = op.length / 3; out.set(ok, o); op.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); on.push(...nn) }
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
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(oi)).setBuffer(buf))
  doc.getRoot().listScenes()[0].addChild(doc.createNode('ragno3').setMesh(doc.createMesh('ragno3').addPrimitive(prim)))
  fs.mkdirSync(fileURLToPath(new URL('../out/ragno3/', import.meta.url)), { recursive: true })
  await io.write(PRE, doc)
  console.log(`[ragno3] semplificato prima del taglio: ${I.length / 3} -> ${oi.length / 3} triangoli (errore ${err.toFixed(4)}), ${op.length / 3} vertici -> ${PRE}`)
}
// Si rifà solo se manca o se l'originale è più nuovo: cambiando presimplify(), cancellare il .src.glb.
if (!fs.existsSync(PRE) || fs.statSync(PRE).mtimeMs < fs.statSync(RAW).mtimeMs) await presimplify()

const SZ = 0.16
const FR = { hip: [0.62, 2.5, 0.62], knee: [2.0, 1.95, 2.0], ankle: [2.38, 0.75, 2.2] } // davanti-destra (+x, +z)
const BR = { hip: [0.62, 2.5, -0.62], knee: [1.95, 1.95, -2.0], ankle: [2.38, 0.75, -2.2] } // dietro-destra (+x, −z)
const mirror = (l, sx) => ({ hip: [l.hip[0] * sx, l.hip[1], l.hip[2]], knee: [l.knee[0] * sx, l.knee[1], l.knee[2]], ankle: [l.ankle[0] * sx, l.ankle[1], l.ankle[2]] })
const LEGS = [mirror(FR, -1), FR, mirror(BR, -1), BR]
const quadrant = (x, z) => (z > 0 ? (x < 0 ? 0 : 1) : x < 0 ? 2 : 3)
/** Punto che decide il pezzo: il centro dei pezzetti piccoli (bulloni, piastre) così non si spezzano, altrimenti il triangolo. */
const pt = (t) => {
  const c = t.comp
  const small = c.max[0] - c.min[0] < 0.35 && c.max[1] - c.min[1] < 0.35 && c.max[2] - c.min[2] < 0.35
  return small ? { x: c.cx, y: c.cy, z: c.cz } : { x: t.x, y: t.y, z: t.z }
}
/** Distanza lungo la gamba (nel piano orizzontale) dall'anca verso il piede. */
const along = (p, l) => {
  const dx = l.ankle[0] - l.hip[0], dz = l.ankle[2] - l.hip[2], len = Math.hypot(dx, dz)
  return ((p.x - l.hip[0]) * dx + (p.z - l.hip[2]) * dz) / len
}
const legOf = (t) => { const p = pt(t); return quadrant(p.x, p.z) }
const isLeg = (p) => p.y < 3.3 && Math.hypot(p.x, p.z) > 0.95
const KNEE_AT = (l) => along({ x: l.knee[0], z: l.knee[2] }, l) - 0.15
export default {
  baseColor: [0.07, 0.072, 0.08],
  metallic: 0.55,
  roughness: 0.55,
  id: 'ragno3',
  src: PRE,
  rotY: Math.PI,
  height: 5,
  shiftZ: SZ,
  budget: PRE_TRIS, // già semplificato: cut.mjs non semplifica più
  rules: [
    { piece: 'thigh', leg: legOf, when: (t) => isLeg(pt(t)) },
    { piece: 'shin', leg: legOf, when: (t) => { const p = pt(t), l = LEGS[quadrant(p.x, p.z)]; return isLeg(p) && along(p, l) > KNEE_AT(l) } },
    { piece: 'foot', leg: legOf, when: (t) => { const p = pt(t); return isLeg(p) && p.y < 0.75 && Math.hypot(p.x, p.z) > 1.8 } },
    // le due torrette con le loro canne; dietro il nucleo centrale (z < −1.1) anche i caricatori più vicini al centro
    { piece: 'pod', when: (t) => { const p = pt(t); return p.y > 3.35 && (Math.abs(p.x) > 0.55 || (Math.abs(p.x) > 0.1 && p.z < -1.1)) } }
  ],
  quad: { hipY: 2.5, legs: LEGS },
  shoulder: [1.0, 3.6, 0],
  gun: [1.0, 3.6, 0.3],
  pod: [1.0, 3.8, -0.4]
}
