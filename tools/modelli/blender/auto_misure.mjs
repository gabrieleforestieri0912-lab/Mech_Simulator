// riscrive la tabella CARS di vehicles.ts dalle misure del file
import fs from 'fs'
const b=fs.readFileSync('src/assets/models/arredi.glb');const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));const o={}
for(const x of j.nodes){const m=x.name.match(/^(car-\w+)-(\d+)$/);if(!m)continue;const e=o[m[1]]??={hw:0,hd:0,h:0,variants:0};e.variants++
for(const p of j.meshes[x.mesh].primitives){const a=j.accessors[p.attributes.POSITION];const up=v=>Math.ceil(v/3.3*1e4)/1e4;e.hw=Math.max(e.hw,up(-a.min[0]),up(a.max[0]));e.hd=Math.max(e.hd,up(-a.min[2]),up(a.max[2]));e.h=Math.max(e.h,up(a.max[1]))}}
const rows=Object.entries(o).map(([k,e])=>`  '${k}': { hw: ${e.hw}, hd: ${e.hd}, h: ${e.h}, variants: ${e.variants} }`).join(',\r\n')
const p='src/components/3d/field/vehicles.ts';let s=fs.readFileSync(p,'utf8');s=s.replace(/(const CARS[^\n]*\n)[\s\S]*?(\r?\n\}\r?\n)/,(_,a,z)=>a+rows+z);fs.writeFileSync(p,s);console.log(rows)
