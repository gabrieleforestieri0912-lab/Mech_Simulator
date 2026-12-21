import { loadSoup, render } from './preview.mjs'
const [file, name, ...views] = process.argv.slice(2)
const { tris } = await loadSoup(file)
for (const v of views) await render(tris, `out/look/${name}_big_${v}.png`, { view: v, size: 1000 })
