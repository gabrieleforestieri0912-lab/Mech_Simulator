import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'

/** Loads a glb and returns flat triangle soup in world space, with per-triangle colour and node id. */
export async function loadSoup(file, { sampleTextures = true } = {}) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(file)
  const scene = doc.getRoot().listScenes()[0]
  const texCache = new Map()
  async function tex(t) {
    if (!t) return null
    if (texCache.has(t)) return texCache.get(t)
    const img = t.getImage()
    const { data, info } = await sharp(Buffer.from(img)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const v = { data, w: info.width, h: info.height }
    texCache.set(t, v)
    return v
  }
  const tris = [] // {p:[9], c:[r,g,b], node, prim}
  let nodeIndex = 0
  const jobs = []
  scene.traverse((n) => { if (n.getMesh()) jobs.push(n) })
  for (const n of jobs) {
    const wm = n.getWorldMatrix()
    const mesh = n.getMesh()
    let pi = 0
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')
      const uv = prim.getAttribute('TEXCOORD_0')
      const col = prim.getAttribute('COLOR_0')
      const idx = prim.getIndices()
      const mat = prim.getMaterial()
      const factor = mat ? mat.getBaseColorFactor() : [0.7, 0.7, 0.7, 1]
      const bt = mat && sampleTextures ? await tex(mat.getBaseColorTexture()) : null
      const count = idx ? idx.getCount() : pos.getCount()
      const el = [0, 0, 0]
      const P = (i) => {
        pos.getElement(i, el)
        const x = el[0], y = el[1], z = el[2]
        return [wm[0] * x + wm[4] * y + wm[8] * z + wm[12], wm[1] * x + wm[5] * y + wm[9] * z + wm[13], wm[2] * x + wm[6] * y + wm[10] * z + wm[14]]
      }
      const U = (i) => { const u = [0, 0]; uv.getElement(i, u); return u }
      for (let t = 0; t < count; t += 3) {
        const i0 = idx ? idx.getScalar(t) : t, i1 = idx ? idx.getScalar(t + 1) : t + 1, i2 = idx ? idx.getScalar(t + 2) : t + 2
        const a = P(i0), b = P(i1), c = P(i2)
        let color = [factor[0], factor[1], factor[2]]
        if (bt && uv) {
          const ua = U(i0), ub = U(i1), uc = U(i2)
          const u = (ua[0] + ub[0] + uc[0]) / 3, v = (ua[1] + ub[1] + uc[1]) / 3
          const fx = ((u % 1) + 1) % 1, fy = ((v % 1) + 1) % 1
          const px = Math.min(bt.w - 1, Math.floor(fx * bt.w)), py = Math.min(bt.h - 1, Math.floor(fy * bt.h))
          const o = (py * bt.w + px) * 4
          color = [bt.data[o] / 255 * factor[0], bt.data[o + 1] / 255 * factor[1], bt.data[o + 2] / 255 * factor[2]]
        }
        tris.push({ p: [...a, ...b, ...c], c: color, node: nodeIndex, prim: pi })
      }
      pi++
    }
    nodeIndex++
  }
  return { tris, nodes: nodeIndex }
}

export function bounds(tris) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const t of tris) for (let k = 0; k < 9; k += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], t.p[k + a]); mx[a] = Math.max(mx[a], t.p[k + a]) }
  return { mn, mx }
}

/** Orthographic software render. view: 'front' (looking -Z, +X right), 'side', 'back', 'top', 'three' */
export async function render(tris, out, { view = 'front', size = 800, byNode = false, filter = null, box = null, marks = [] } = {}) {
  const { mn, mx } = box ?? bounds(tris)
  const ctr = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]
  const r = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) * 0.58
  // camera basis
  const dirs = { front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], top: [0, 1, 0], three: [0.8, 0.5, 0.9] }
  const f = dirs[view]; const fl = Math.hypot(...f); const fw = f.map(v => v / fl) // towards camera
  let upv = view === 'top' ? [0, 0, -1] : [0, 1, 0]
  const right = [upv[1] * fw[2] - upv[2] * fw[1], upv[2] * fw[0] - upv[0] * fw[2], upv[0] * fw[1] - upv[1] * fw[0]]
  const rl = Math.hypot(...right); const R = right.map(v => v / rl)
  const U = [fw[1] * R[2] - fw[2] * R[1], fw[2] * R[0] - fw[0] * R[2], fw[0] * R[1] - fw[1] * R[0]]
  const buf = new Uint8Array(size * size * 3).fill(40)
  const depth = new Float32Array(size * size).fill(-Infinity)
  const sc = size / (2 * r)
  const light = [0.4, 0.8, 0.6]; const ll = Math.hypot(...light); const L = light.map(v => v / ll)
  const hue = (i) => { const h = (i * 0.61803) % 1; const k = (n) => (n + h * 6) % 6; const f2 = (n) => 0.75 - 0.5 * Math.max(Math.min(k(n), 4 - k(n), 1), 0); return [f2(5), f2(3), f2(1)] }
  for (const t of tris) {
    if (filter && !filter(t)) continue
    const s = []
    for (let k = 0; k < 9; k += 3) {
      const x = t.p[k] - ctr[0], y = t.p[k + 1] - ctr[1], z = t.p[k + 2] - ctr[2]
      s.push([size / 2 + (x * R[0] + y * R[1] + z * R[2]) * sc, size / 2 - (x * U[0] + y * U[1] + z * U[2]) * sc, x * fw[0] + y * fw[1] + z * fw[2]])
    }
    // normal for shading
    const e1 = [t.p[3] - t.p[0], t.p[4] - t.p[1], t.p[5] - t.p[2]], e2 = [t.p[6] - t.p[0], t.p[7] - t.p[1], t.p[8] - t.p[2]]
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const nl = Math.hypot(...n) || 1; n = n.map(v => v / nl)
    let lam = Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2])
    const shade = 0.35 + 0.65 * lam
    const base = byNode ? hue(t.node) : t.c
    const col = [base[0] * shade, base[1] * shade, base[2] * shade].map(v => Math.max(0, Math.min(255, Math.round(v * 255))))
    const minx = Math.max(0, Math.floor(Math.min(s[0][0], s[1][0], s[2][0]))), maxx = Math.min(size - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0])))
    const miny = Math.max(0, Math.floor(Math.min(s[0][1], s[1][1], s[2][1]))), maxy = Math.min(size - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])))
    const den = (s[1][1] - s[2][1]) * (s[0][0] - s[2][0]) + (s[2][0] - s[1][0]) * (s[0][1] - s[2][1])
    if (Math.abs(den) < 1e-9) continue
    for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
      const cx = px + 0.5, cy = py + 0.5
      const w0 = ((s[1][1] - s[2][1]) * (cx - s[2][0]) + (s[2][0] - s[1][0]) * (cy - s[2][1])) / den
      const w1 = ((s[2][1] - s[0][1]) * (cx - s[2][0]) + (s[0][0] - s[2][0]) * (cy - s[2][1])) / den
      const w2 = 1 - w0 - w1
      if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue
      const z = w0 * s[0][2] + w1 * s[1][2] + w2 * s[2][2]
      const i = py * size + px
      if (z > depth[i]) { depth[i] = z; buf[i * 3] = col[0]; buf[i * 3 + 1] = col[1]; buf[i * 3 + 2] = col[2] }
    }
  }
  for (const [i, m] of marks.entries()) {
    const x = m[0] - ctr[0], y = m[1] - ctr[1], z = m[2] - ctr[2]
    const sx = Math.round(size / 2 + (x * R[0] + y * R[1] + z * R[2]) * sc), sy = Math.round(size / 2 - (x * U[0] + y * U[1] + z * U[2]) * sc)
    const col = [[255,0,0],[255,255,0],[0,255,255],[255,0,255],[0,255,0],[255,128,0]][i % 6]
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const px = sx + dx, py = sy + dy; if (px < 0 || py < 0 || px >= size || py >= size) continue; const o = (py * size + px) * 3; buf[o] = col[0]; buf[o + 1] = col[1]; buf[o + 2] = col[2] }
  }
  await sharp(Buffer.from(buf), { raw: { width: size, height: size, channels: 3 } }).png().toFile(out)
}
