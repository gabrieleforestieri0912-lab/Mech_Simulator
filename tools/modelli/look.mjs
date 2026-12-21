import { loadSoup, bounds, render } from './preview.mjs'
import sharp from 'sharp'
import fs from 'node:fs'
const [file, name] = process.argv.slice(2)
fs.mkdirSync('out/look', { recursive: true })
const { tris } = await loadSoup(file)
const b = bounds(tris)
console.log(name, 'tris', tris.length, 'min', b.mn.map((v) => +v.toFixed(2)), 'max', b.mx.map((v) => +v.toFixed(2)))
const views = ['front', 'side', 'top', 'three']
for (const v of views) await render(tris, `out/look/${name}_${v}.png`, { view: v, size: 700 })
await sharp({ create: { width: 1400, height: 1400, channels: 3, background: '#000' } }).composite(views.map((n, i) => ({ input: `out/look/${name}_${n}.png`, left: (i % 2) * 700, top: Math.floor(i / 2) * 700 }))).png().toFile(`out/look/${name}_sheet.png`)
