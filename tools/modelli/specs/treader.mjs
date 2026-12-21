// «jake_parker_concept_mech_model» (Downloads). Piccolo bipede color sabbia con parti nere: testa squadrata a becco
// con un grande oblò a lente sul fianco +X e un'antenna con luce rossa; spalle a cilindro, da ognuna scende un perno
// verticale che regge l'arma: a +X un cannone a canna singola con caricatore a tamburo, a −X una mitragliatrice a tre
// canne. Gambe a tre segmenti col ginocchio all'indietro: coscia a cassone sull'ingranaggio dell'anca, stinco a
// modulo cingolato (i cingoli neri girano attorno al modulo) e in fondo la scarpa a staffa sul perno della caviglia.
// Il modello è in posa: gamba −X a mezzo passo (si rifà specchiando la +X) e le due armi girate di ~45° verso
// l'esterno e verso il basso. `pose` sa girare solo attorno a X, quindi le armi si raddrizzano qui sotto, prima del
// taglio: si legge il modello, si gira ogni arma attorno al suo perno finché la canna guarda +Z in piano, e si scrive
// la copia in out/treader/src.glb, che è la sorgente vera del taglio.
import fs from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const ORIGINAL = 'C:/Users/Utente/Downloads/jake_parker_concept_mech_model.glb'
const SRC = path.resolve('out', 'treader', 'src.glb')
const ROT_Y = -Math.PI / 2
const HEIGHT = 5

/** Coordinate normalizzate come in cut.mjs (rotY, piedi a y = 0, alto HEIGHT, centro del riquadro a x = z = 0), senza shift. */
const isGun = (c) => Math.abs(c.cx) > 1.7 && c.max[1] < 3.0 && c.max[1] > 1.6 && c.min[1] > 0.9
/** Perni delle armi (fondo del perno verticale sotto la spalla), in coordinate normalizzate senza shift. */
const GUN_PIVOT = { p: [1.625, 2.38, -0.545], n: [-1.525, 2.33, -0.435] }

async function straightenGuns() {
  fs.mkdirSync(path.dirname(SRC), { recursive: true })
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(ORIGINAL)
  const cr = Math.cos(ROT_Y), sr = Math.sin(ROT_Y)
  const prims = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const P = prim.getAttribute('POSITION'), I = prim.getIndices()
      const n = P.getCount(), w = new Float64Array(n * 3), e = [0, 0, 0]
      for (let i = 0; i < n; i++) {
        P.getElement(i, e)
        const x = m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12], y = m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13], z = m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14]
        w[i * 3] = x * cr + z * sr; w[i * 3 + 1] = y; w[i * 3 + 2] = -x * sr + z * cr
      }
      prims.push({ prim, m, w, idx: I ? Array.from(I.getArray()) : [...Array(n).keys()] })
    }
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const q of prims) for (const v of q.idx) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], q.w[v * 3 + a]); mx[a] = Math.max(mx[a], q.w[v * 3 + a]) }
  const sc = HEIGHT / (mx[1] - mn[1]), o = [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2]
  const norm = (q, v) => [0, 1, 2].map((a) => (q.w[v * 3 + a] - o[a]) * sc)
  // componenti connesse, saldando i vertici coincidenti come in cut.mjs
  const keyOf = (p) => p.map((c) => Math.round(c / (HEIGHT * 1e-5))).join(',')
  const verts = [] // [primIndex, vertex]
  const vid = prims.map((q) => new Int32Array(q.w.length / 3).fill(-1))
  const parent = []
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  const weld = new Map()
  prims.forEach((q, qi) => {
    for (let v = 0; v < vid[qi].length; v++) {
      const k = keyOf(norm(q, v))
      let id = weld.get(k)
      if (id === undefined) { id = parent.length; parent.push(id); weld.set(k, id) }
      vid[qi][v] = id
      verts.push([qi, v])
    }
    for (let t = 0; t < q.idx.length; t += 3) {
      const a = find(vid[qi][q.idx[t]])
      for (let k = 1; k < 3; k++) { const b = find(vid[qi][q.idx[t + k]]); if (a !== b) parent[b] = a }
    }
  })
  const comps = new Map()
  prims.forEach((q, qi) => {
    for (const v of q.idx) {
      const c = find(vid[qi][v])
      let k = comps.get(c)
      if (!k) comps.set(c, (k = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], verts: new Set() }))
      const p = norm(q, v)
      for (let a = 0; a < 3; a++) { k.min[a] = Math.min(k.min[a], p[a]); k.max[a] = Math.max(k.max[a], p[a]) }
      k.verts.add(qi * 1e7 + v)
    }
  })
  const boxes = []
  for (const side of ['p', 'n']) {
    const s = side === 'p' ? 1 : -1
    const gun = [...comps.values()].filter((c) => { c.cx = (c.min[0] + c.max[0]) / 2; return isGun(c) && Math.sign(c.cx) === s })
    // asse della canna: la direzione principale dei vertici del pezzo più lungo davanti al perno
    const barrel = gun.reduce((a, c) => (c.max[2] - c.min[2] > a.max[2] - a.min[2] ? c : a))
    const pts = [...barrel.verts].map((k) => norm(prims[Math.floor(k / 1e7)], k % 1e7))
    const mean = [0, 1, 2].map((a) => pts.reduce((t, p) => t + p[a], 0) / pts.length)
    let d = [s, -0.5, 1]
    for (let it = 0; it < 50; it++) {
      const nd = [0, 0, 0]
      for (const p of pts) { const q = [p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]]; const dot = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; for (let a = 0; a < 3; a++) nd[a] += q[a] * dot }
      const l = Math.hypot(...nd); d = nd.map((v) => v / l)
    }
    if (d[2] < 0) d = d.map((v) => -v)
    const yaw = Math.atan2(d[0], d[2]), pitch = Math.atan2(-d[1], Math.hypot(d[0], d[2]))
    console.log(`[treader] arma ${side}: canna girata di ${(yaw * 180 / Math.PI).toFixed(1)}° verso l'esterno e ${(pitch * 180 / Math.PI).toFixed(1)}° in giù: la raddrizzo`)
    // R = Rx(-pitch) · Ry(-yaw): prima la si gira in pianta, poi la si alza
    const cy = Math.cos(-yaw), sy = Math.sin(-yaw), cp = Math.cos(-pitch), sp = Math.sin(-pitch)
    const rot = (v) => { const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy, y1 = v[1]; return [x1, y1 * cp - z1 * sp, y1 * sp + z1 * cp] }
    const pv = GUN_PIVOT[side]
    const touched = new Map()
    for (const c of gun) {
      const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
      for (const k of c.verts) {
        const qi = Math.floor(k / 1e7)
        if (!touched.has(qi)) touched.set(qi, new Set())
        touched.get(qi).add(k % 1e7)
        const p = norm(prims[qi], k % 1e7), r = rot([p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]])
        for (let a = 0; a < 3; a++) { b.min[a] = Math.min(b.min[a], r[a] + pv[a]); b.max[a] = Math.max(b.max[a], r[a] + pv[a]) }
      }
      boxes.push(b)
    }
    for (const [qi, set] of touched) {
      const q = prims[qi]
      const P = q.prim.getAttribute('POSITION'), N = q.prim.getAttribute('NORMAL'), Tn = q.prim.getAttribute('TANGENT')
      const pos = P.getArray().slice(), nor = N?.getArray().slice(), tan = Tn?.getArray().slice()
      // inversa della matrice del nodo (rotazione + scala uniforme + traslazione)
      const m = q.m, s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
      const toLocal = (wv, withT) => { const r = withT ? [wv[0] - m[12], wv[1] - m[13], wv[2] - m[14]] : wv; return [(m[0] * r[0] + m[1] * r[1] + m[2] * r[2]) / s2, (m[4] * r[0] + m[5] * r[1] + m[6] * r[2]) / s2, (m[8] * r[0] + m[9] * r[1] + m[10] * r[2]) / s2] }
      const toWorldDir = (l) => [m[0] * l[0] + m[4] * l[1] + m[8] * l[2], m[1] * l[0] + m[5] * l[1] + m[9] * l[2], m[2] * l[0] + m[6] * l[1] + m[10] * l[2]]
      const unY = (v) => [v[0] * cr - v[2] * sr, v[1], v[0] * sr + v[2] * cr] // inversa di rotY
      const reY = (v) => [v[0] * cr + v[2] * sr, v[1], -v[0] * sr + v[2] * cr]
      for (const v of set) {
        const p = norm(q, v)
        const r = rot([p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]])
        const np = [r[0] + pv[0], r[1] + pv[1], r[2] + pv[2]]
        const wr = unY([np[0] / sc + o[0], np[1] / sc + o[1], np[2] / sc + o[2]])
        const l = toLocal(wr, true)
        pos[v * 3] = l[0]; pos[v * 3 + 1] = l[1]; pos[v * 3 + 2] = l[2]
        for (const [arr, stride] of [[nor, 3], [tan, 4]]) {
          if (!arr) continue
          const dir = toLocal(unY(rot(reY(toWorldDir([arr[v * stride], arr[v * stride + 1], arr[v * stride + 2]])))), false)
          const len = Math.hypot(...dir) || 1
          arr[v * stride] = dir[0] / len; arr[v * stride + 1] = dir[1] / len; arr[v * stride + 2] = dir[2] / len
        }
      }
      P.setArray(pos); if (N) N.setArray(nor); if (Tn) Tn.setArray(tan)
    }
  }
  await io.write(SRC, doc)
  return { origin: o, boxes }
}
/** `origin`: il centro del riquadro dell'originale (unità del modello); `boxes`: i riquadri delle armi raddrizzate. */
const straight = await straightenGuns()

// Gamba: quella +X, specchiata. Le articolazioni sono in coordinate senza shift; poi shift Z = 0.5 porta l'anca a z = 0.
const SHIFT_X = -0.061, SHIFT_Z = 0.5
/** Il componente di `t` riportato alle coordinate senza shift, in cui sono scritte le soglie. */
const raw = (c) => ({ ...c, cx: c.cx - SHIFT_X, cz: c.cz - SHIFT_Z, min: [c.min[0] - SHIFT_X, c.min[1], c.min[2] - SHIFT_Z], max: [c.max[0] - SHIFT_X, c.max[1], c.max[2] - SHIFT_Z] })
// Sotto y = 1,6 c'è solo gamba (anche i tasselli del cingolo che passano sotto l'anca, a |x| < 0,41). Più su, sotto
// la spalla −X ci sono pezzetti del perno dell'arma alla stessa quota del tappo del pistone della coscia: il tappo
// sta più indietro (z < −0,5).
const leg = (c) => !gunNow(c) && (c.max[1] < 1.6 || (Math.abs(c.cx) > 0.41 && c.max[1] < 2.62 && (Math.abs(c.cx) < 1.45 || c.max[1] < 2.15 || c.cz < -0.5)))
const arm = (c) => Math.abs(c.cx) > 1.15 && c.min[1] > 2.05 && !gunNow(c)
const R = (f) => (t) => f(raw(t.comp))
/** Un componente delle armi già raddrizzate: lo stesso riquadro di uno di quelli girati (a meno di 1e-3). */
const gunNow = (c) => straight.boxes.some((b) => [0, 1, 2].every((a) => Math.abs(b.min[a] - c.min[a]) < 1e-3 && Math.abs(b.max[a] - c.max[a]) < 1e-3))

export default {
  supportMargin: 0.35,
  id: 'treader',
  src: SRC,
  rotY: ROT_Y,
  // il riquadro della copia raddrizzata è diverso: si tiene l'origine dell'originale
  alignX: straight.origin[0],
  alignZ: straight.origin[2],
  height: HEIGHT,
  shiftX: SHIFT_X,
  shiftZ: SHIFT_Z,
  stand: 0.85,
  sym: 'mirror',
  mirrorOnly: ['thigh', 'shin', 'foot'],
  rules: [
    { piece: 'arm', sideBy: 'comp', when: R(arm) },
    { piece: 'gun', sideBy: 'comp', when: R(gunNow) },
    // stinco: il modulo cingolato coi cingoli e le bielle che scendono dalla coscia
    { piece: 'shin', sideBy: 'comp', when: R(leg) },
    // coscia: cassone, ingranaggio dell'anca, pistone col tappo e le bielle attaccate sotto al cassone
    { piece: 'thigh', sideBy: 'comp', when: R((c) => leg(c) && ((c.cy > 1.15 && c.cz > -1.0) || c.cy > 1.55)) },
    // scarpa a staffa col suo perno (larghi in x, a differenza dei tasselli del cingolo)
    { piece: 'foot', sideBy: 'comp', when: R((c) => leg(c) && c.max[1] < 0.5 && c.max[0] - c.min[0] > 0.55) }
  ],
  leg: { hipX: 0.7, hip: [2.025, 0], knee: [1.5, -0.35], ankle: [0.32, 0.11] },
  shoulder: [1.264, 3.33, 0.27],
  gun: [1.575, 2.355, 0.01],
  pod: [0.55, 3.9, -0.45]
}
