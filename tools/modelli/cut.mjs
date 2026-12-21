/**
 * Taglia un modello 3D intero nei pezzi rigidi del rig di Mech Simulator.
 *
 *   node cut.mjs specs/<id>.mjs prep     misure del modello normalizzato e viste colorate per nodo
 *   node cut.mjs specs/<id>.mjs cut      applica le regole, scrive il .glb e il rapporto
 *
 * La spec (vedi specs/ e README.md) dice come orientare il modello, dove stanno le articolazioni
 * e quali triangoli appartengono a quale pezzo. Ogni pezzo esce con l'origine nella sua
 * articolazione (cosce e stinchi raddrizzati lungo -Y), pronto per `SkinPiece`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { loadSoup, render } from './preview.mjs'

const [specFile, mode = 'cut'] = process.argv.slice(2)
const spec = (await import(pathToFileURL(path.resolve(specFile)).href)).default
const OUT_DIR = path.resolve('out', spec.id)
fs.mkdirSync(OUT_DIR, { recursive: true })
const SIDED = new Set(['thigh', 'shin', 'foot', 'arm', 'gun', 'pod'])
/** Con quattro zampe le gambe non hanno lato: hanno un numero, nell'ordine del rig (0 davanti-sinistra, 1 davanti-destra, 2 dietro-sinistra, 3 dietro-destra). */
const QUAD_PIECES = new Set(['thigh', 'shin', 'foot'])
const fix = (v) => +v.toFixed(3)

/* ------------------------------------------------------------------ lettura */

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const src = await io.read(spec.src)
const materials = src.getRoot().listMaterials()
const matIndex = new Map(materials.map((m, i) => [m, i]))

const pos = []
const nor = []
const uvs = []
const idx = []
const triMat = []
const triNode = []
const nodeNames = []
let vbase = 0
const rotY = spec.rotY ?? 0
const cr = Math.cos(rotY), sr = Math.sin(rotY)
let nodeCount = 0
for (const node of src.getRoot().listScenes()[0].listChildren().flatMap(function walk(n) { return [n, ...n.listChildren().flatMap(walk)] })) {
  const mesh = node.getMesh()
  if (!mesh) continue
  const name = node.getName() || mesh.getName()
  const id = nodeCount++
  nodeNames.push(name)
  if (spec.drop?.(name, id)) continue
  const m = node.getWorldMatrix()
  for (const prim of mesh.listPrimitives()) {
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices()
    const count = P.getCount()
    const e = [0, 0, 0]
    for (let i = 0; i < count; i++) {
      P.getElement(i, e)
      let x = m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12]
      let y = m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13]
      let z = m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14]
      pos.push(x * cr + z * sr, y, -x * sr + z * cr)
      if (N) {
        N.getElement(i, e)
        const nx = m[0] * e[0] + m[4] * e[1] + m[8] * e[2], ny = m[1] * e[0] + m[5] * e[1] + m[9] * e[2], nz = m[2] * e[0] + m[6] * e[1] + m[10] * e[2]
        const l = Math.hypot(nx, ny, nz) || 1
        nor.push((nx / l) * cr + (nz / l) * sr, ny / l, -(nx / l) * sr + (nz / l) * cr)
      } else nor.push(0, 1, 0)
      if (T) { T.getElement(i, e); uvs.push(e[0], e[1]) } else uvs.push(0, 0)
    }
    const n = I ? I.getCount() : count
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) idx.push(vbase + (I ? I.getScalar(t + k) : t + k))
      triMat.push(matIndex.get(prim.getMaterial()) ?? -1)
      triNode.push(id)
    }
    vbase += count
  }
}
let P = Float32Array.from(pos), Nn = Float32Array.from(nor), UV = Float32Array.from(uvs)
const I = Uint32Array.from(idx)
const nt = I.length / 3

/* ------------------------------------------------------------ normalizzazione */

const bb = { mn: [Infinity, Infinity, Infinity], mx: [-Infinity, -Infinity, -Infinity] }
for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < bb.mn[a]) bb.mn[a] = v; if (v > bb.mx[a]) bb.mx[a] = v }
const floorY = spec.floorY ?? bb.mn[1]
const topY = spec.topY ?? bb.mx[1]
const scale = spec.height / (topY - floorY)
const ox = spec.alignX ?? (bb.mn[0] + bb.mx[0]) / 2
const oz = spec.alignZ ?? (bb.mn[2] + bb.mx[2]) / 2
for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - ox) * scale + (spec.shiftX ?? 0); P[i + 1] = (P[i + 1] - floorY) * scale; P[i + 2] = (P[i + 2] - oz) * scale + (spec.shiftZ ?? 0) }
// `pose`: rotazioni attorno a un asse parallelo a X di parti del modello in posa (busto inclinato, armi alzate), in
// ordine, prima del taglio: { when(t) (t: x y z ax nodeName del triangolo, già normalizzati), pivot: [y, z], rotX }
for (const r of spec.pose ?? []) {
  const c = Math.cos(r.rotX), s = Math.sin(r.rotX), hit = new Uint8Array(P.length / 3)
  for (let t = 0; t < nt; t++) {
    const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]
    const x = (P[v[0] * 3] + P[v[1] * 3] + P[v[2] * 3]) / 3
    if (r.when({ x, ax: Math.abs(x), y: (P[v[0] * 3 + 1] + P[v[1] * 3 + 1] + P[v[2] * 3 + 1]) / 3, z: (P[v[0] * 3 + 2] + P[v[1] * 3 + 2] + P[v[2] * 3 + 2]) / 3, nodeName: nodeNames[triNode[t]] })) for (const k of v) hit[k] = 1
  }
  for (let v = 0; v < hit.length; v++) {
    if (!hit[v]) continue
    const y = P[v * 3 + 1] - r.pivot[0], z = P[v * 3 + 2] - r.pivot[1], ny = Nn[v * 3 + 1], nz = Nn[v * 3 + 2]
    P[v * 3 + 1] = r.pivot[0] + y * c - z * s; P[v * 3 + 2] = r.pivot[1] + y * s + z * c
    Nn[v * 3 + 1] = ny * c - nz * s; Nn[v * 3 + 2] = ny * s + nz * c
  }
}

console.log(`[${spec.id}] ${nt} triangoli, scala ${scale.toPrecision(4)}; origine X ${ox.toFixed(3)} Z ${oz.toFixed(3)} (unità del modello)`)

/* ------------------------------------------------------------------ componenti */

const grid = spec.height * 1e-5
const weld = new Map()
const vid = new Int32Array(P.length / 3)
for (let v = 0; v < vid.length; v++) {
  const key = `${Math.round(P[v * 3] / grid)},${Math.round(P[v * 3 + 1] / grid)},${Math.round(P[v * 3 + 2] / grid)}`
  let w = weld.get(key)
  if (w === undefined) { w = weld.size; weld.set(key, w) }
  vid[v] = w
}
const parent = new Int32Array(nt).map((_, i) => i)
const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
const firstTri = new Int32Array(weld.size).fill(-1)
for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
  const w = vid[I[t * 3 + k]]
  if (firstTri[w] < 0) firstTri[w] = t
  else { const a = find(firstTri[w]), b = find(t); if (a !== b) parent[a] = b }
}
const comps = new Map()
const triComp = new Int32Array(nt)
const cx3 = new Float32Array(nt), cy3 = new Float32Array(nt), cz3 = new Float32Array(nt)
for (let t = 0; t < nt; t++) {
  const c = find(t)
  triComp[t] = c
  let comp = comps.get(c)
  if (!comp) comps.set(c, (comp = { id: c, n: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], nodes: new Set() }))
  comp.n++
  comp.nodes.add(triNode[t])
  let sx = 0, sy = 0, sz = 0
  for (let k = 0; k < 3; k++) {
    const v = I[t * 3 + k]
    for (let a = 0; a < 3; a++) { const val = P[v * 3 + a]; if (val < comp.min[a]) comp.min[a] = val; if (val > comp.max[a]) comp.max[a] = val }
    sx += P[v * 3]; sy += P[v * 3 + 1]; sz += P[v * 3 + 2]
  }
  cx3[t] = sx / 3; cy3[t] = sy / 3; cz3[t] = sz / 3
}
for (const comp of comps.values()) {
  comp.cx = (comp.min[0] + comp.max[0]) / 2; comp.cy = (comp.min[1] + comp.max[1]) / 2; comp.cz = (comp.min[2] + comp.max[2]) / 2
  comp.nodes = [...comp.nodes]
}
console.log(`${comps.size} componenti connesse`)

const nb = { mn: [Infinity, Infinity, Infinity], mx: [-Infinity, -Infinity, -Infinity] }
for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < nb.mn[a]) nb.mn[a] = v; if (v > nb.mx[a]) nb.mx[a] = v }
console.log('misure normalizzate: min', nb.mn.map(fix), 'max', nb.mx.map(fix))

const soupOf = (pieceOf) => {
  const out = []
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3
    out.push({ p: [P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]], c: [0.6, 0.6, 0.6], node: pieceOf(t) })
  }
  return out
}
const BOX = { mn: [-spec.height * 0.55, 0, -spec.height * 0.55], mx: [spec.height * 0.55, spec.height, spec.height * 0.55] }
const markPoints = () => {
  if (spec.quad) return spec.quad.legs.flatMap((l) => [l.hip, l.knee, l.ankle])
  const l = spec.leg
  const out = []
  if (l) out.push([l.hipX, l.hip[0], l.hip[1]], [l.hipX, l.knee[0], l.knee[1]], [l.hipX, l.ankle[0], l.ankle[1]])
  if (spec.shoulder) out.push(spec.shoulder)
  if (spec.gun) out.push(spec.gun)
  if (spec.pod) out.push(spec.pod)
  return out.flatMap((m) => [m, [-m[0], m[1], m[2]]])
}
const views = async (soup, tag) => {
  for (const v of ['front', 'side', 'top', 'three']) await render(soup, path.join(OUT_DIR, `${tag}_${v}.png`), { view: v, size: 700, byNode: true, box: BOX, marks: markPoints() })
  const { default: sharpMod } = await import('sharp')
  await sharpMod({ create: { width: 1400, height: 1400, channels: 3, background: '#000' } })
    .composite(['front', 'side', 'top', 'three'].map((n, i) => ({ input: path.join(OUT_DIR, `${tag}_${n}.png`), left: (i % 2) * 700, top: Math.floor(i / 2) * 700 })))
    .png().toFile(path.join(OUT_DIR, `${tag}_sheet.png`))
}

if (mode === 'prep') {
  await views(soupOf((t) => triNode[t]), 'nodes')
  await views(soupOf((t) => triComp[t]), 'comps')
  const list = [...comps.values()].sort((a, b) => b.n - a.n).slice(0, 60)
  fs.writeFileSync(path.join(OUT_DIR, 'components.txt'), list.map((c) => `comp ${c.id} tris ${c.n} nodes ${c.nodes.map((n) => nodeNames[n]).join('|')} min ${c.min.map(fix)} max ${c.max.map(fix)}`).join('\n'))
  console.log('scritte le viste per nodo e per componente in', OUT_DIR)
  process.exit(0)
}

/* --------------------------------------------------------------------- regole */

const pieceOfTri = new Array(nt).fill('hull')
const sideOfTri = new Int8Array(nt)
const legOfTri = new Int8Array(nt).fill(-1)
for (const rule of spec.rules) {
  for (let t = 0; t < nt; t++) {
    const comp = comps.get(triComp[t])
    const x = cx3[t]
    const ctx = { x, y: cy3[t], z: cz3[t], ax: Math.abs(x), node: triNode[t], nodeName: nodeNames[triNode[t]], mat: triMat[t], comp }
    if (!rule.when(ctx)) continue
    pieceOfTri[t] = rule.piece
    if (spec.quad && QUAD_PIECES.has(rule.piece)) legOfTri[t] = typeof rule.leg === 'function' ? rule.leg(ctx) : rule.leg
    else if (SIDED.has(rule.piece)) sideOfTri[t] = (rule.sideBy === 'comp' ? comp.cx : x) >= 0 ? 1 : -1
  }
}
const pieceName = (t) => (spec.quad && QUAD_PIECES.has(pieceOfTri[t]) ? `${pieceOfTri[t]}-q${legOfTri[t]}` : SIDED.has(pieceOfTri[t]) ? `${pieceOfTri[t]}-${sideOfTri[t] > 0 ? 'p' : 'n'}` : pieceOfTri[t])
const names = [...new Set(Array.from({ length: nt }, (_, t) => pieceName(t)))].sort()
const count = {}
for (let t = 0; t < nt; t++) count[pieceName(t)] = (count[pieceName(t)] ?? 0) + 1
console.log('pezzi:', Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '))
await views(soupOf((t) => names.indexOf(pieceName(t))), 'pieces')

/* ------------------------------------------------------- sistemi di riferimento */

const { shoulder, gun, pod } = spec
const leg = spec.leg ?? { hipX: 0, hip: [0, 0], knee: [0, 0], ankle: [0, 0] }
const hipX = leg.hipX
const angleOf = (a, b) => Math.atan2(b[1] - a[1], -(b[0] - a[0])) // [y,z]: dalla verticale in giù verso +Z
const thetaThigh = angleOf(leg.hip, leg.knee)
const thetaShin = angleOf(leg.knee, leg.ankle)
/** Una gamba a quattro zampe: il suo piano gira attorno a Y di `yaw` verso il piede, come nel rig. */
const quadLegs = (spec.quad?.legs ?? []).map((l) => {
  const yaw = Math.atan2(l.ankle[0] - l.hip[0], l.ankle[2] - l.hip[2])
  const local = (p) => {
    const x = p[0] - l.hip[0], z = p[2] - l.hip[2]
    return [x * Math.cos(yaw) - z * Math.sin(yaw), p[1] - l.hip[1], x * Math.sin(yaw) + z * Math.cos(yaw)]
  }
  const k = local(l.knee), a = local(l.ankle)
  return { ...l, yaw, thetaThigh: angleOf([0, 0], [k[1], k[2]]), thetaShin: angleOf([k[1], k[2]], [a[1], a[2]]), knee2: [k[1], k[2]], ankle2: [a[1], a[2]] }
})
/** La caviglia sta al centro del piede (in x): le gambe del modello possono essere divaricate rispetto alle anche. */
const ankleX = (() => {
  let mn = Infinity, mx = -Infinity
  for (let t = 0; t < nt; t++) {
    if (pieceName(t) !== 'foot-p') continue
    for (let k = 0; k < 3; k++) { const x = P[I[t * 3 + k] * 3]; if (x < mn) mn = x; if (x > mx) mx = x }
  }
  return Number.isFinite(mn) ? (mn + mx) / 2 : hipX
})()
const frames = {
  ...Object.fromEntries(quadLegs.flatMap((l, i) => [
    [`thigh-q${i}`, { o: () => l.hip, theta: l.thetaThigh, yaw: l.yaw }],
    [`shin-q${i}`, { o: () => l.knee, theta: l.thetaShin, yaw: l.yaw }],
    [`foot-q${i}`, { o: () => l.ankle, theta: 0, yaw: l.yaw }]
  ])),
  thigh: { o: (s) => [s * hipX, leg.hip[0], leg.hip[1]], theta: thetaThigh },
  shin: { o: (s) => [s * hipX, leg.knee[0], leg.knee[1]], theta: thetaShin },
  foot: { o: (s) => [s * ankleX, leg.ankle[0], leg.ankle[1]], theta: 0 },
  arm: { o: (s) => [s * shoulder[0], shoulder[1], shoulder[2]], theta: 0 },
  gun: gun && { o: (s) => [s * gun[0], gun[1], gun[2]], theta: 0 },
  pod: pod && { o: (s) => [s * pod[0], pod[1], pod[2]], theta: 0 },
  hull: { o: () => [0, 0, 0], theta: 0 }
}

/* ------------------------------------------------------------- costruzione pezzi */

await MeshoptSimplifier.ready
MeshoptSimplifier.useExperimentalFeatures = true
const pieces = {}
const mirrored = spec.sym === 'mirror'
function localize(base, side, vert) {
  const f = frames[base]
  const [ox2, oy, oz2] = f.o(side)
  const yc = Math.cos(f.yaw ?? 0), ys = Math.sin(f.yaw ?? 0)
  const c = Math.cos(f.theta), s = Math.sin(f.theta)
  const dx = P[vert * 3] - ox2, dz = P[vert * 3 + 2] - oz2
  const x = dx * yc - dz * ys, z0 = dx * ys + dz * yc, y = P[vert * 3 + 1] - oy
  const nx0 = Nn[vert * 3], nz0 = Nn[vert * 3 + 2]
  const nx = nx0 * yc - nz0 * ys, nz1 = nx0 * ys + nz0 * yc, ny = Nn[vert * 3 + 1]
  return { p: [x, y * c - z0 * s, y * s + z0 * c], n: [nx, ny * c - nz1 * s, ny * s + nz1 * c] }
}
const budget = spec.budget ?? 30000
const ratio = Math.min(1, budget / nt)
for (const name of names) {
  const m = /^(\w+)-([pn])$/.exec(name)
  const base = frames[name] ? name : m ? m[1] : name
  const side = m ? (m[2] === 'p' ? 1 : -1) : 1
  if (!frames[base]) { console.warn(`pezzo ${name} senza articolazione: lo salto`); continue }
  const byMat = new Map()
  for (let t = 0; t < nt; t++) {
    if (pieceName(t) !== name) continue
    let g = byMat.get(triMat[t])
    if (!g) byMat.set(triMat[t], (g = { index: [], map: new Map(), p: [], n: [], uv: [] }))
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k]
      let o = g.map.get(v)
      if (o === undefined) {
        o = g.p.length / 3
        g.map.set(v, o)
        const l = localize(base, side, v)
        g.p.push(...l.p); g.n.push(...l.n); g.uv.push(UV[v * 2], UV[v * 2 + 1])
      }
      g.index.push(o)
    }
  }
  pieces[name] = { base, side, groups: [...byMat.entries()].map(([mat, g]) => ({ mat, ...g })) }
}

/** Lo specchio di un pezzo del lato +X, quando il modello è simmetrico. */
if (mirrored) {
  for (const name of Object.keys(pieces)) {
    if (!name.endsWith('-p') || (spec.mirrorOnly && !spec.mirrorOnly.includes(pieces[name].base))) continue
    const twin = name.replace(/-p$/, '-n')
    const from = pieces[name]
    pieces[twin] = {
      base: from.base, side: -1,
      groups: from.groups.map((g) => {
        const p = [...g.p], n = [...g.n], index = []
        for (let i = 0; i < p.length; i += 3) { p[i] = -p[i]; n[i] = -n[i] }
        for (let i = 0; i < g.index.length; i += 3) index.push(g.index[i], g.index[i + 2], g.index[i + 1])
        return { ...g, p, n, index }
      })
    }
  }
}

function simplify(group) {
  const tris = group.index.length / 3
  const target = Math.max(Math.min(tris, 120), Math.floor(tris * ratio))
  if (target >= tris) return group
  const verts = group.p.length / 3
  const attrs = new Float32Array(verts * 5)
  for (let v = 0; v < verts; v++) { attrs[v * 5] = group.uv[v * 2]; attrs[v * 5 + 1] = group.uv[v * 2 + 1]; attrs[v * 5 + 2] = group.n[v * 3]; attrs[v * 5 + 3] = group.n[v * 3 + 1]; attrs[v * 5 + 4] = group.n[v * 3 + 2] }
  const [simple] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(group.index), Float32Array.from(group.p), 3, attrs, 5, [1.2, 1.2, 0.5, 0.5, 0.5], null, target * 3, spec.error ?? 0.02, [])
  const remap = new Map()
  const out = { ...group, index: [], p: [], n: [], uv: [] }
  for (const v of simple) {
    let o = remap.get(v)
    if (o === undefined) { o = out.p.length / 3; remap.set(v, o); out.p.push(group.p[v * 3], group.p[v * 3 + 1], group.p[v * 3 + 2]); out.n.push(group.n[v * 3], group.n[v * 3 + 1], group.n[v * 3 + 2]); out.uv.push(group.uv[v * 2], group.uv[v * 2 + 1]) }
    out.index.push(o)
  }
  return out
}
for (const piece of Object.values(pieces)) piece.groups = piece.groups.map(simplify)

/* ---------------------------------------------------------------------- scrittura */

const maxTex = spec.maxTexture ?? 1024
const texCache = new Map()
async function texture(doc, buf, t) {
  if (!t) return null
  if (texCache.has(t)) return texCache.get(t)
  const jpg = await sharp(Buffer.from(t.getImage())).resize(maxTex, maxTex, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#808080' }).jpeg({ quality: spec.jpegQuality ?? 82 }).toBuffer()
  const out = doc.createTexture(t.getName()).setImage(new Uint8Array(jpg)).setMimeType('image/jpeg')
  texCache.set(t, out)
  return out
}
async function build(withPose) {
  texCache.clear()
  const doc = new Document()
  const buf = doc.createBuffer()
  const scene = doc.createScene('mech')
  const outMat = new Map()
  let fallback = null
  const material = async (index) => {
    if (outMat.has(index)) return outMat.get(index)
    const s = materials[index]
    const m = doc.createMaterial(s?.getName() ?? 'm').setMetallicFactor(spec.metallic ?? 0.35).setRoughnessFactor(spec.roughness ?? 0.65).setDoubleSided(Boolean(s?.getDoubleSided()))
    if (s) {
      m.setBaseColorFactor(s.getBaseColorFactor())
      const tex = await texture(doc, buf, s.getBaseColorTexture())
      if (tex) m.setBaseColorTexture(tex)
      // Un modello senza texture (una scultura grigia) riceve il colore della spec.
      else if (spec.baseColor) m.setBaseColorFactor([...spec.baseColor, 1])
    }
    outMat.set(index, m)
    return m
  }
  for (const [name, piece] of Object.entries(pieces)) {
    const mesh = doc.createMesh(name)
    for (const g of piece.groups) {
      const prim = doc.createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(g.p)).setBuffer(buf))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(g.n)).setBuffer(buf))
        .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(Float32Array.from(g.uv)).setBuffer(buf))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.p.length / 3 > 65535 ? Uint32Array.from(g.index) : Uint16Array.from(g.index)).setBuffer(buf))
      if (g.mat >= 0) prim.setMaterial(await material(g.mat))
      else if (spec.baseColor) prim.setMaterial((fallback ??= doc.createMaterial('base').setBaseColorFactor([...spec.baseColor, 1]).setMetallicFactor(spec.metallic ?? 0.35).setRoughnessFactor(spec.roughness ?? 0.65)))
      mesh.addPrimitive(prim)
    }
    const node = doc.createNode(name).setMesh(mesh)
    if (withPose) {
      const f = frames[piece.base]
      const [tx, ty, tz] = f.o(piece.side)
      node.setTranslation([tx, ty, tz])
      const h = -f.theta / 2, y2 = (f.yaw ?? 0) / 2
      // Ry(yaw) · Rx(-θ): rimette il pezzo nella posa del modello
      node.setRotation([Math.cos(y2) * Math.sin(h), Math.sin(y2) * Math.cos(h), -Math.sin(y2) * Math.sin(h), Math.cos(y2) * Math.cos(h)])
    }
    scene.addChild(node)
  }
  return doc
}
const glbPath = path.join(OUT_DIR, `${spec.id}.glb`)
await io.write(glbPath, await build(false))
const posedPath = path.join(OUT_DIR, `${spec.id}.posed.glb`)
await io.write(posedPath, await build(true))
const soup = (await loadSoup(posedPath)).tris
for (const v of ['front', 'side', 'top', 'three']) await render(soup, path.join(OUT_DIR, `final_${v}.png`), { view: v, size: 700, box: BOX })
await sharp({ create: { width: 1400, height: 1400, channels: 3, background: '#000' } })
  .composite(['front', 'side', 'top', 'three'].map((n, i) => ({ input: path.join(OUT_DIR, `final_${n}.png`), left: (i % 2) * 700, top: Math.floor(i / 2) * 700 })))
  .png().toFile(path.join(OUT_DIR, 'final_sheet.png'))

/* ------------------------------------------------------------------- rapporto */

const extent = (name, f) => {
  const piece = pieces[name]
  if (!piece) return null
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const g of piece.groups) for (let i = 0; i < g.p.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], g.p[i + a]); mx[a] = Math.max(mx[a], g.p[i + a]) }
  return { mn: mn.map(fix), mx: mx.map(fix) }
}
/** Quota media dei vertici vicini alla punta (z massima) di un pezzo: dove sta la canna. */
const tipY = (name) => {
  const e = extent(name)
  let sum = 0, n = 0
  for (const g of pieces[name].groups) for (let i = 0; i < g.p.length; i += 3) if (g.p[i + 2] > e.mx[2] - 0.08) { sum += g.p[i + 1]; n++ }
  return fix(n ? sum / n : 0)
}
const lengthOf = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** Quattro zampe: misure di ogni gamba nel suo piano e quota d'anca che le lascia tutte un po' piegate. */
let quadSkin = null
let quadSuggest = null
if (spec.quad) {
  const stand = spec.stand ?? 0.85
  const legs = quadLegs.map((l) => {
    const thigh = Math.hypot(l.knee2[0], l.knee2[1])
    const shin = Math.hypot(l.ankle2[0] - l.knee2[0], l.ankle2[1] - l.knee2[1])
    const along = Math.hypot(l.ankle[0] - l.hip[0], l.ankle[2] - l.hip[2])
    const lineZ = l.ankle2[1] * (l.knee2[0] / l.ankle2[0])
    return { thigh, shin, along, ankleHeight: l.ankle[1], bend: l.knee2[1] < lineZ ? -1 : 1, hip: [l.hip[0], l.hip[2]], foot: [l.ankle[0], l.ankle[2]] }
  })
  const hipHeight = Math.min(...legs.map((l) => l.ankleHeight + Math.sqrt(Math.max(0, (stand * (l.thigh + l.shin)) ** 2 - l.along ** 2))))
  const hipY = spec.quad.hipY ?? quadLegs.reduce((a, l) => a + l.hip[1], 0) / quadLegs.length
  const feet = quadLegs.map((_, i) => extent(`foot-q${i}`)).filter(Boolean)
  quadSkin = {
    legs: legs.map((l) => ({ hip: l.hip.map(fix), foot: l.foot.map(fix), kinematics: { thigh: fix(l.thigh), shin: fix(l.shin), meta: 0.001, metaPitch: 1, ankleHeight: fix(l.ankleHeight), ...(l.bend < 0 ? { bend: -1 } : {}) } })),
    foot: feet.length ? { length: fix(Math.max(...feet.map((f) => f.mx[2] - f.mn[2]))), width: fix(Math.max(...feet.map((f) => f.mx[0] - f.mn[0]))), toe: fix(Math.max(...feet.map((f) => f.mx[2]))), heel: fix(-Math.min(...feet.map((f) => f.mn[2]))) } : null
  }
  const xs = legs.map((l) => l.foot[0]), zs = legs.map((l) => l.foot[1])
  quadSuggest = {
    hipHeight: fix(hipHeight),
    hipY: fix(hipY),
    supportWidth: fix(Math.max(...xs) - Math.min(...xs)),
    supportDepth: fix(Math.max(...zs) - Math.min(...zs)),
    margins: legs.map((l) => fix(1 - Math.hypot(l.along, hipHeight - l.ankleHeight) / (l.thigh + l.shin)))
  }
}
const thigh = lengthOf(leg.hip, leg.knee), shin = lengthOf(leg.knee, leg.ankle)
const reach = Math.hypot(leg.hip[0] - leg.ankle[0], leg.ankle[1] - leg.hip[1])
const lineZ = leg.hip[1] + ((leg.ankle[1] - leg.hip[1]) * (leg.hip[0] - leg.knee[0])) / (leg.hip[0] - leg.ankle[0])
const footExt = extent('foot-p')
/**
 * Il piede sta sotto le anche: la massa dello scafo è centrata sulle anche (z = 0), e se l'appoggio
 * stesse tutto davanti o dietro il mech si rovescerebbe. La caviglia a riposo si sposta di quanto
 * serve (`footCenter`, di solito appena davanti alle anche); la gamba piegherà un po' di più o di meno.
 */
const ankleZ0 = leg.ankle[1] - leg.hip[1]
const footMid = footExt ? (footExt.mx[2] + footExt.mn[2]) / 2 : 0
const ankleZ = spec.quad ? 0 : fix(footExt ? ankleZ0 - (ankleZ0 + footMid - (spec.footCenter ?? 0.1)) : ankleZ0)
const along = Math.abs(ankleZ)
const report = {
  id: spec.id,
  triangles: Object.values(pieces).reduce((s, p) => s + p.groups.reduce((q, g) => q + g.index.length / 3, 0), 0),
  glbBytes: fs.statSync(glbPath).size,
  height: fix(nb.mx[1]),
  hull: { size: [fix(nb.mx[0] - nb.mn[0]), fix(nb.mx[1] - nb.mn[1]), fix(nb.mx[2] - nb.mn[2])], extent: extent('hull') },
  ankleX: fix(ankleX),
  skin: {
    bottomY: fix((spec.quad ? quadSuggest.hipY : leg.hip[0]) + 0.2),
    ...(spec.quad ? { quad: quadSkin.legs, quadFoot: quadSkin.foot } : {}),
    legs: spec.quad ? { hipX: Math.abs(quadSkin.legs[0].hip[0]), kinematics: quadSkin.legs[0].kinematics, ankleZ: 0, toeZ: quadSkin.foot?.toe ?? 0, heelZ: -(quadSkin.foot?.heel ?? 0) } : {
      hipX,
      kinematics: { thigh: fix(thigh), shin: fix(shin), meta: 0.001, metaPitch: 1, ankleHeight: fix(leg.ankle[0] - 0), ...(leg.knee[1] < lineZ ? { bend: -1 } : {}) },
      ankleZ,
      toeZ: footExt ? fix(ankleZ + footExt.mx[2] + (spec.supportMargin ?? 0)) : null,
      heelZ: footExt ? fix(ankleZ + footExt.mn[2] - (spec.supportMargin ?? 0)) : null
    },
    shoulder: shoulder.map(fix),
    gun: gun.map((v, i) => fix(v - shoulder[i])),
    ...(pieces['gun-p'] || pieces['gun-n'] ? { gunMuzzle: Math.max(extent('gun-p')?.mx[2] ?? 0, extent('gun-n')?.mx[2] ?? 0) } : {}),
    pod: pod.map(fix),
    ...(pieces['pod-p'] || pieces['pod-n'] ? (() => { const n = pieces['pod-p'] ? 'pod-p' : 'pod-n'; return { podMuzzle: [0, tipY(n), extent(n).mx[2]] } })() : {})
  },
  suggested: spec.quad ? { ...quadSuggest, silhouetteTorso: [fix(extent('hull').mx[0] - extent('hull').mn[0]), fix(nb.mx[1] - (quadSuggest.hipY + 0.2)), fix(extent('hull').mx[2] - extent('hull').mn[2])] } : {
    hipHeight: fix(leg.ankle[0] + Math.sqrt(Math.max(0, ((spec.stand ?? 0.85) * (thigh + shin)) ** 2 - along ** 2))),
    silhouetteTorso: [fix((extent('hull').mx[0] - extent('hull').mn[0])), fix(nb.mx[1] - (leg.hip[0] + 0.2)), fix(extent('hull').mx[2] - extent('hull').mn[2])],
    supportWidth: fix(2 * ankleX),
    supportDepth: footExt ? fix(footExt.mx[2] - footExt.mn[2]) : null
  },
  legPlane: spec.quad ? { margins: quadSuggest.margins } : { thighAngle: fix(thetaThigh), shinAngle: fix(thetaShin), hipToAnkle: fix(reach), maxReach: fix(thigh + shin), margin: fix(1 - reach / (thigh + shin)) },
  pieces: Object.fromEntries(Object.entries(pieces).map(([k, p]) => [k, { tris: p.groups.reduce((q, g) => q + g.index.length / 3, 0), extent: extent(k) }]))
}
fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ...report, pieces: undefined }, null, 1))
if (process.argv[4] === 'install') {
  const root = path.resolve('..', '..')
  fs.copyFileSync(glbPath, path.join(root, 'src', 'assets', 'models', `${spec.id}.glb`))
  const rigsFile = path.join(root, 'src', 'data', 'skinRigs.json')
  const rigs = JSON.parse(fs.readFileSync(rigsFile, 'utf8'))
  rigs[spec.id] = report.skin
  fs.writeFileSync(rigsFile, JSON.stringify(rigs, null, 2) + '\n')
  console.log('installato in src/assets/models e src/data/skinRigs.json')
}
console.log('pezzi:', Object.entries(report.pieces).map(([k, p]) => `${k} ${p.tris}`).join(', '))
