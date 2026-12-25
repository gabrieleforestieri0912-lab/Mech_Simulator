import * as THREE from 'three'
import { FACADE_TILE } from '@/field/fieldMap'
import { LINTEL, OPENING_FROM, OPENING_TO, SILL, WALL, openingsOf, wallsOf, type BuildingPlan, type Wall } from '@/field/buildingPlan'

/* ============================================================================
 * I muri di un palazzo visto da vicino
 * Gli stessi pannelli della versione lontana, con la stessa texture nello stesso
 * punto, ma con i vani delle finestre bucati davvero: spallette, facciata interna,
 * solai a ogni piano e due tramezzi, così dentro si vedono stanze e non il cielo.
 * ========================================================================== */

const EPS = 0.01
/** Quanta luce resta dentro le stanze. */
const INSIDE = 0.2
/** Guaina e ghiaia del tetto. */
const ROOFING = '#4b4843'
/** Il cemento liscio della texture, per tutto ciò che non è facciata. */
const PLAIN: [number, number] = [0.03, 0.985]
type P3 = [number, number, number]

class Mesher {
  readonly position: number[] = []
  readonly normal: number[] = []
  readonly uv: number[] = []
  readonly color: number[] = []
  readonly index: number[] = []
  private readonly tone = new THREE.Color()

  /** Quadrilatero a, b, c, d (in giro) con la normale data; `facade` prende la texture dal posto. */
  quad(points: [P3, P3, P3, P3], n: P3, color: string, shade = 1, facade = false): void {
    const base = this.position.length / 3
    this.tone.set(color).multiplyScalar(shade)
    for (const p of points) {
      this.position.push(...p)
      this.normal.push(...n)
      this.color.push(this.tone.r, this.tone.g, this.tone.b)
      if (facade) this.uv.push((Math.abs(n[0]) > 0.5 ? p[2] : p[0]) / FACADE_TILE[0], p[1] / FACADE_TILE[1])
      else this.uv.push(...PLAIN)
    }
    // Il giro che dà la normale chiesta, qualunque sia l'ordine dei punti.
    const [a, b, c] = points
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const facing = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]
    if (facing >= 0) this.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else this.index.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3))
    geometry.setIndex(this.index)
    geometry.computeBoundingSphere()
    return geometry
  }
}

function buildWall(mesh: Mesher, rough: Mesher, wall: Wall, plan: BuildingPlan, trims: boolean): void {
  const { side, face, alongX, panels } = wall
  /** Un punto del muro: lungo, in alto, e in fuori dalla faccia esterna (negativo = nello spessore). */
  const at = (along: number, y: number, out = 0): P3 => (alongX ? [along, y, face + side * out] : [face + side * out, y, along])
  const outward: P3 = alongX ? [0, 0, side] : [side, 0, 0]
  const inward: P3 = alongX ? [0, 0, -side] : [-side, 0, 0]
  const way = (sign: number): P3 => (alongX ? [sign, 0, 0] : [0, 0, sign])

  const rows = new Map<number, number[]>()
  for (const { cell, row } of openingsOf(plan, wall)) rows.set(cell, [...(rows.get(cell) ?? []), row])

  panels.forEach((panel, k) => {
    const [from, to] = [panel.from - (k === 0 ? EPS : 0), panel.to + (k === panels.length - 1 ? EPS : 0)]
    // Tagli verticali del pannello: i bordi delle colonne di finestre.
    const cuts = [from]
    for (const cell of rows.keys()) for (const edge of [cell + OPENING_FROM, cell + OPENING_TO]) if (edge > from && edge < to) cuts.push(edge)
    cuts.push(to)
    cuts.sort((a, b) => a - b)
    for (let c = 1; c < cuts.length; c += 1) {
      const [a, b] = [cuts[c - 1], cuts[c]]
      const cell = Math.floor((a + b) / 2)
      const within = (a + b) / 2 - cell
      const holes = within > OPENING_FROM && within < OPENING_TO ? (rows.get(cell) ?? []) : []
      let y = 0
      for (const [bottom, top] of [...holes.sort((p, q) => p - q).map((row) => [row + SILL, row + LINTEL]), [panel.h, panel.h]]) {
        mesh.quad([at(a, y), at(b, y), at(b, bottom), at(a, bottom)], outward, panel.color, 1, true)
        mesh.quad([at(a, y, -WALL), at(b, y, -WALL), at(b, bottom, -WALL), at(a, bottom, -WALL)], inward, panel.color, INSIDE)
        y = top
      }
    }
    // Cima, e i fianchi dove il pannello accanto è più basso o il muro finisce.
    rough.quad([at(from, panel.h), at(to, panel.h), at(to, panel.h, -WALL), at(from, panel.h, -WALL)], [0, 1, 0], ROOFING, 1.2)
    const before = k === 0 ? 0 : panels[k - 1].h
    const after = k === panels.length - 1 ? 0 : panels[k + 1].h
    if (before < panel.h) mesh.quad([at(from, before), at(from, panel.h), at(from, panel.h, -WALL), at(from, before, -WALL)], way(-1), panel.color, 0.8)
    if (after < panel.h) mesh.quad([at(to, after), at(to, panel.h), at(to, panel.h, -WALL), at(to, after, -WALL)], way(1), panel.color, 0.8)
    if (trims) {
      // Zoccolo e, dove il muro è intero, cornicione.
      const trim = `#${new THREE.Color(plan.trim).multiplyScalar(0.5).getHexString()}`
      const ledge = (low: number, high: number, out: number) => {
        rough.quad([at(from, low, out), at(to, low, out), at(to, high, out), at(from, high, out)], outward, trim)
        rough.quad([at(from, high, -0.02), at(to, high, -0.02), at(to, high, out), at(from, high, out)], [0, 1, 0], trim)
        rough.quad([at(from, low, 0), at(to, low, 0), at(to, low, out), at(from, low, out)], [0, -1, 0], trim, 0.7)
        for (const [end, sign] of [[from, -1], [to, 1]] as const) rough.quad([at(end, low, 0), at(end, high, 0), at(end, high, out), at(end, low, out)], way(sign), trim)
      }
      ledge(0, 0.28, 0.05)
      if (panel.h > plan.full - 0.05) {
        ledge(panel.h - 0.14, panel.h + 0.02, 0.15)
        ledge(panel.h - 0.24, panel.h - 0.14, 0.08)
      }
    }
  })
  // Spallette, davanzali e architravi, nello spessore del muro.
  for (const [cell, list] of rows) {
    const [a, b] = [cell + OPENING_FROM, cell + OPENING_TO]
    const color = panels.find((panel) => panel.to > cell + 0.5)?.color ?? plan.tone
    for (const row of list) {
      const [low, high] = [row + SILL, row + LINTEL]
      mesh.quad([at(a, low), at(a, high), at(a, high, -WALL), at(a, low, -WALL)], way(1), color, 0.75)
      mesh.quad([at(b, low), at(b, high), at(b, high, -WALL), at(b, low, -WALL)], way(-1), color, 0.75)
      mesh.quad([at(a, low), at(b, low), at(b, low, -WALL), at(a, low, -WALL)], [0, 1, 0], color, 0.8)
      mesh.quad([at(a, high), at(b, high), at(b, high, -WALL), at(a, high, -WALL)], [0, -1, 0], color, 0.55)
    }
  }
}

/** `walls` ha la texture delle facciate; `rough`, zoccolo, cornicione e tetto, il materiale vissuto. */
export function buildingWalls(plan: BuildingPlan, trims = true): { walls: THREE.BufferGeometry; rough: THREE.BufferGeometry } {
  const mesh = new Mesher()
  const rough = new Mesher()
  for (const wall of wallsOf(plan)) buildWall(mesh, rough, wall, plan, trims)
  // Solai e tramezzi: bui, si intravedono dai vani.
  const [hw, hd] = [plan.w / 2 - 0.18, plan.d / 2 - 0.18]
  const { x, z, tone } = plan
  const top = plan.lowest - 0.3
  for (let y = 1; y < top; y += 1) {
    const slab = (level: number): [P3, P3, P3, P3] => [[x - hw, level, z - hd], [x + hw, level, z - hd], [x + hw, level, z + hd], [x - hw, level, z + hd]]
    mesh.quad(slab(y + 0.05), [0, 1, 0], tone, INSIDE)
    mesh.quad(slab(y - 0.05), [0, -1, 0], tone, INSIDE * 0.8)
  }
  for (const s of [-1, 1]) {
    // Il corridoio di spina: due muri paralleli lungo il lato lungo.
    const long = plan.w >= plan.d
    const off = s * 0.6
    if (long) mesh.quad([[x - hw, 0, z + off], [x + hw, 0, z + off], [x + hw, top, z + off], [x - hw, top, z + off]], [0, 0, s], tone, INSIDE * 0.9)
    else mesh.quad([[x + off, 0, z - hd], [x + off, 0, z + hd], [x + off, top, z + hd], [x + off, top, z - hd]], [s, 0, 0], tone, INSIDE * 0.9)
  }
  if (trims) rough.quad([[x - hw, plan.lowest + 0.012, z - hd], [x + hw, plan.lowest + 0.012, z - hd], [x + hw, plan.lowest + 0.012, z + hd], [x - hw, plan.lowest + 0.012, z + hd]], [0, 1, 0], ROOFING)
  return { walls: mesh.build(), rough: rough.build() }
}
