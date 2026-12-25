import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getGlowTexture } from '@/lib/textures'
import palazziUrl from '@/assets/models/palazzi.glb?inline'
import { LINTEL, OPENING_FROM, OPENING_TO, SILL, WALL, onWall, openingsOf, wallsOf, type BuildingPlan, type Fitting, type Wall } from '@/field/buildingPlan'
import { destruction } from '@/field/destruction'
import { emplacements, GUN } from '@/field/emplacements'
import { FACADE_LIGHT, FACADE_TILE, facadeCells, getFacadeTextures, type Footprint } from '@/field/fieldMap'
import { field, fieldLayout, type MapId } from '@/field/fieldState'
import { WORLD_SCALE } from '@/lib/scale'
import { hideSolids } from '../staticGeometry'
import { wornMaterial } from '../surfaces'
import { buildingWalls } from './buildingWalls'

/* ============================================================================
 * I palazzi da vicino, e le armi appostate
 * Lontano un palazzo resta quello leggero di `FieldMap`: pannelli con le finestre
 * dipinte. Quando la camera si avvicina se ne costruisce uno per fotogramma con
 * i vani veri (`buildingWalls.ts`), gli infissi, i balconi, il portone, i
 * pluviali e gli impianti sul tetto (`palazzi.glb`), e i pannelli dipinti si
 * nascondono; quando ci si allontana si butta via. I moduli sono istanze, e ci
 * finiscono solo quelli sui muri rivolti alla camera e dentro l'inquadratura.
 * ========================================================================== */

useGLTF.preload(palazziUrl)

/** Entro questa distanza un palazzo è modellato, oltre la seconda torna dipinto; unità. */
const NEAR = 34
const FAR = 42
/** Entro qui l'infisso è un modello; oltre, un riquadro con la finestra dipinta in fondo al vano. */
const MODULES = 17
/** Entro qui si vedono gli impianti piccoli (condizionatori, pluviali) e i pezzi delle rimesse. */
const SMALL = 28
const GUNS_AT = 130
/** Dopo un cedimento si aspetta che i pezzi siano a terra prima di rifare i muri, secondi. */
const SETTLE = 3.6
const CAPACITY = 420
const PANES = 3000

const WINDOW_OF = { glass: 'vetro', broken: 'rotto', burnt: 'bruciato', boarded: 'assi', curtain: 'tenda' } as const
type Pane = keyof typeof WINDOW_OF
const SMALL_KINDS = new Set(['condizionatore', 'pluviale', 'parabola', 'sfiato', 'moncone'])
const CASTS = new Set(['balcone', 'balcone-pannelli', 'torrino', 'cisterna', 'lamiera', 'mitragliatrice-base', 'mitragliatrice', 'cannone-base', 'cannone'])

/** Un modulo al suo posto, con la matrice pronta. `pane`: il riquadro che lo sostituisce da lontano. */
interface Placed {
  kind: string
  pane?: Pane
  matrix: THREE.Matrix4
  x: number
  y: number
  z: number
  /** Verso cui guarda il muro; zero per ciò che sta sul tetto. */
  nx: number
  nz: number
}

interface Near {
  mesh: THREE.Mesh
  /** Zoccolo, cornicione e tetto, figli di `mesh`. */
  rough: THREE.Mesh
  placed: Placed[]
  mark: string
}

/** Dove stanno i solidi dipinti di un palazzo nelle geometrie del suo isolato. */
export interface PaintedSolids {
  facades: THREE.BufferGeometry
  props: THREE.BufferGeometry
  facadeFrom: number
  propFrom: number
}

const unit = 1 / WORLD_SCALE
const up = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
const size = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const right = new THREE.Vector3(1, 0, 0)
const matrix = new THREE.Matrix4()

function place(fitting: Fitting, pane?: Pane): Placed {
  const [sx, sy, sz] = fitting.scale ?? [1, 1, 1]
  const roof = fitting.kind === 'lamiera' || ['torrino', 'cisterna', 'antenna', 'parabola', 'sfiato', 'moncone'].includes(fitting.kind)
  const { kind, x, y, z, yaw } = fitting
  return {
    kind,
    pane,
    x,
    y,
    z,
    nx: roof ? 0 : Math.sin(yaw),
    nz: roof ? 0 : Math.cos(yaw),
    matrix: new THREE.Matrix4().compose(at.set(x, y, z), turn.setFromAxisAngle(up, yaw), size.set(sx * unit, sy * unit, sz * unit))
  }
}

const mod4 = (n: number) => ((Math.floor(n) % 4) + 4) % 4

/** Tutto ciò che si aggiunge ai muri di un palazzo: gli infissi nei vani e gli allestimenti della pianta. */
function furnish(plan: BuildingPlan, index: number): Placed[] {
  const spots = fieldLayout().emplacements.filter((spot) => spot.footprint === index)
  const placed = plan.fittings.filter((f) => !spots.some((spot) => spot.place === 'roof' && Math.abs(f.y - spot.y) < 1.5 && Math.hypot(f.x - spot.x, f.z - spot.z) < 1.3)).map((f) => place(f))
  for (const wall of wallsOf(plan)) {
    for (const { cell, row } of openingsOf(plan, wall)) {
      if (spots.some(({ opening }) => opening && opening.alongX === wall.alongX && opening.side === wall.side && opening.cell === cell && opening.row === row)) continue
      const { kind, balcony } = facadeCells[mod4(row) * 4 + mod4(cell)]
      const spot = { ...onWall(wall, cell + 0.5), y: row + SILL, yaw: wall.yaw }
      placed.push(place({ kind: WINDOW_OF[kind], ...spot }, kind))
      if (balcony && row > 0 && !plan.fittings.some((f) => f.kind.startsWith('balcone') && Math.abs(f.y - spot.y) < 0.1 && Math.hypot(f.x - spot.x, f.z - spot.z) < 1)) placed.push(place({ kind: 'balcone', ...spot }))
    }
  }
  return placed
}

/** La pianta di un palazzo che ha ceduto: i muri all'altezza a cui si sono spezzati, letta dai loro vertici. */
function brokenPlan(plan: BuildingPlan, painted: PaintedSolids, print: Footprint): BuildingPlan {
  const starts = painted.facades.userData.solidStarts as Int32Array
  const array = painted.facades.attributes.position.array
  const first = painted.facadeFrom + print.parts!.facades![0]
  const panels = plan.panels.map((panel, k) => {
    if (plan.walls === 1) k = 0
    let top = 0
    for (let v = starts[first + k]; v < starts[first + k + 1]; v += 1) top = Math.max(top, array[v * 3 + 1])
    let low = top
    for (let v = starts[first + k]; v < starts[first + k + 1]; v += 1) if (array[v * 3 + 1] > top * 0.6) low = Math.min(low, array[v * 3 + 1])
    return { ...panel, h: Math.min(panel.h, low) }
  })
  const cut: BuildingPlan = { ...plan, panels, lowest: Math.min(plan.lowest, ...panels.map((panel) => panel.h)) }
  const walls = wallsOf(cut)
  const heightAt = (f: Fitting) => {
    let best: { gap: number; h: number } = { gap: Infinity, h: 0 }
    for (const wall of walls) {
      const gap = Math.abs((wall.alongX ? f.z : f.x) - wall.face)
      const along = wall.alongX ? f.x : f.z
      const panel = wall.panels.find((p) => along >= p.from - 0.1 && along <= p.to + 0.1)
      if (panel && gap < best.gap) best = { gap, h: panel.h }
    }
    return best.h
  }
  const teeth = (wall: Wall): Fitting[] =>
    wall.panels
      .filter((panel) => panel.h < plan.full - 0.05)
      .flatMap((panel) => {
        const count = Math.max(1, Math.round(panel.to - panel.from))
        const step = (panel.to - panel.from) / count
        return Array.from({ length: count }, (_, k): Fitting => ({ kind: 'moncone', ...onWall(wall, panel.from + (k + 0.5) * step), y: panel.h, yaw: wall.yaw, scale: [step, 0.7 + ((k * 7) % 5) * 0.15, 1] }))
      })
  return { ...cut, fittings: [...plan.fittings.filter((f) => f.kind !== 'moncone' && f.y + 0.75 < heightAt(f)), ...walls.flatMap(teeth)] }
}

class Pool {
  readonly mesh: THREE.InstancedMesh
  count = 0
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly capacity: number, shadow: boolean) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = shadow
    this.mesh.receiveShadow = true
    // Una copia grande zero: alla prima passata il materiale si compila anche senza palazzi vicini.
    this.mesh.setMatrixAt(0, matrix.makeScale(0, 0, 0))
    this.mesh.count = 1
  }
  add(m: THREE.Matrix4): void {
    if (this.count < this.capacity) this.mesh.setMatrixAt(this.count++, m)
  }
  end(): void {
    this.mesh.count = this.count
    this.mesh.visible = this.count > 0
    this.mesh.instanceMatrix.clearUpdateRanges()
    this.mesh.instanceMatrix.addUpdateRange(0, this.count * 16)
    this.mesh.instanceMatrix.needsUpdate = true
    this.count = 0
  }
}

/** Il riquadro di una finestra dipinta, in fondo al vano: un pezzo della texture delle facciate. */
function paneGeometry(kind: Pane): THREE.BufferGeometry {
  const cell = Math.max(0, facadeCells.findIndex((entry) => entry.kind === kind && !entry.balcony))
  const [row, col] = [Math.floor(cell / 4), cell % 4]
  const geometry = new THREE.PlaneGeometry(0.5, LINTEL - SILL).translate(0, (LINTEL - SILL) / 2, -0.09).scale(WORLD_SCALE, WORLD_SCALE, WORLD_SCALE)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (col + OPENING_FROM + uv.getX(i) * (OPENING_TO - OPENING_FROM)) / FACADE_TILE[0], (row + SILL + uv.getY(i) * (LINTEL - SILL)) / FACADE_TILE[1])
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(0.62), 3))
  return geometry
}

/** Tre piani incrociati con l'alone: la vampa si vede da ogni lato senza girarla verso la camera. */
const FLASH_GEOMETRY = mergeGeometries([new THREE.PlaneGeometry(2, 2), new THREE.PlaneGeometry(2, 2).rotateX(Math.PI / 2), new THREE.PlaneGeometry(2, 2).rotateY(Math.PI / 2)])!
const FLASH_MATERIAL = new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: '#ffc870', transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })

export function Buildings({ mapId, painted, visible, centre }: { mapId: MapId; painted: PaintedSolids[]; visible: boolean; centre: { x: number; z: number } }) {
  const { nodes } = useGLTF(palazziUrl)
  const scene = useMemo(() => {
    const facade = getFacadeTextures()
    const walls = new THREE.MeshLambertMaterial({ vertexColors: true, color: FACADE_LIGHT, map: facade.map, bumpMap: facade.bump, bumpScale: 0.5 })
    const worn = wornMaterial(1, 0.7)
    const rough = wornMaterial(WORLD_SCALE, 0.1)
    const group = new THREE.Group()
    const pools = new Map<string, Pool>()
    const add = (name: string, pool: Pool) => {
      pools.set(name, pool)
      group.add(pool.mesh)
    }
    for (const [name, node] of Object.entries(nodes)) {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh) add(name, new Pool(mesh.geometry, worn, /^(mitra|cannone)/.test(name) ? 48 : CAPACITY, CASTS.has(name)))
    }
    for (const kind of Object.keys(WINDOW_OF) as Pane[]) add(kind, new Pool(paneGeometry(kind), walls, PANES, false))
    add('flash', new Pool(FLASH_GEOMETRY, FLASH_MATERIAL, 48, false))
    const { footprints, huts } = fieldLayout()
    return {
      group,
      pools,
      walls,
      worn,
      rough,
      huts: huts.map((hut) => ({ ...hut, placed: hut.fittings.map((f) => place(f)) })),
      planned: footprints.flatMap((print, index) => (print.plan ? [{ index, print, plan: print.plan }] : [])),
      near: new Map<number, Near>(),
      /** Quando un palazzo appena cambiato si può rifare, tempo della scena. */
      wait: new Map<number, number>(),
      eye: new THREE.Vector3(Infinity, 0, 0),
      look: new THREE.Vector3(),
      dirty: true
    }
    // La pianta dipende dalla mappa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, mapId])

  const drop = (index: number) => {
    const entry = scene.near.get(index)
    if (!entry) return
    scene.group.remove(entry.mesh)
    entry.mesh.geometry.dispose()
    entry.rough.geometry.dispose()
    scene.near.delete(index)
    cover(index, false)
    scene.dirty = true
  }
  const cover = (index: number, hidden: boolean) => {
    const print = fieldLayout().footprints[index]
    const { plan, parts } = print
    if (!plan || !parts) return
    const solids = painted[parts.block]
    if (parts.facades) hideSolids(solids.facades, solids.facadeFrom + parts.facades[0], solids.facadeFrom + parts.facades[0] + (plan.walls ?? plan.panels.length), hidden)
    if (parts.props) hideSolids(solids.props, solids.propFrom + parts.props[0], solids.propFrom + parts.props[0] + plan.dress, hidden)
  }

  useEffect(
    () => () => {
      for (const index of [...scene.near.keys()]) drop(index)
      for (const [name, pool] of scene.pools) {
        pool.mesh.dispose()
        if (name in WINDOW_OF) pool.mesh.geometry.dispose()
      }
      scene.walls.dispose()
      scene.worn.dispose()
      scene.rough.dispose()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene]
  )

  useFrame(({ camera, clock }) => {
    if (!visible) return
    const { elements } = camera.matrixWorld
    const [ex, ey, ez] = [elements[12] - centre.x, elements[13], elements[14] - centre.z]
    const [fx, fy, fz] = [-elements[8], -elements[9], -elements[10]]
    const now = clock.elapsedTime
    const gap = (print: { x: number; z: number; w: number; d: number; h: number }) => Math.hypot(Math.max(0, Math.abs(ex - print.x) - print.w / 2), Math.max(0, Math.abs(ez - print.z) - print.d / 2), Math.max(0, ey - print.h))

    /* ---- Quali palazzi: via i lontani e i cambiati, poi al più uno nuovo a fotogramma ---- */
    let next: (typeof scene.planned)[number] | null = null
    let nearest = NEAR
    for (const entry of scene.planned) {
      const { index, print } = entry
      const state = destruction.structures[index]
      const mark = `${state?.stage ?? 0}${state?.down ?? false}`
      const near = scene.near.get(index)
      const distance = gap(print)
      if (near && near.mark !== mark) {
        drop(index)
        scene.wait.set(index, now + (state?.stage ? SETTLE : 0.1))
        continue
      }
      if (near) {
        if (distance > FAR) drop(index)
        continue
      }
      if (distance >= nearest || state?.down) continue
      // Uno che ha ceduto mentre era lontano può avere pezzi ancora per aria.
      if (state?.stage && !scene.wait.has(index)) scene.wait.set(index, now + SETTLE)
      if (now < (scene.wait.get(index) ?? 0)) continue
      next = entry
      nearest = distance
    }
    if (next) {
      const { index, print } = next
      const state = destruction.structures[index]
      const plan = state?.stage ? brokenPlan(next.plan, painted[print.parts!.block], print) : next.plan
      const { walls, rough: trims } = buildingWalls(plan, plan.walls === undefined)
      const mesh = new THREE.Mesh(walls, scene.walls)
      const rough = new THREE.Mesh(trims, scene.rough)
      rough.receiveShadow = true
      mesh.add(rough)
      mesh.castShadow = true
      mesh.receiveShadow = true
      scene.group.add(mesh)
      cover(index, true)
      scene.near.set(index, { mesh, rough, placed: furnish(plan, index), mark: `${state?.stage ?? 0}${state?.down ?? false}` })
      scene.wait.delete(index)
      scene.dirty = true
    }

    /* ---- Armi: girano a ogni fotogramma ---- */
    const guns = { mg: ['mitragliatrice-base', 'mitragliatrice'], cannon: ['cannone-base', 'cannone'] } as const
    const flash = scene.pools.get('flash')!
    for (const gun of emplacements.list) {
      const { spot } = gun
      const [dx, dy, dz] = [spot.x - ex, spot.y - ey, spot.z - ez]
      const distance = Math.hypot(dx, dy, dz)
      if (destruction.structures[spot.footprint]?.down || distance > GUNS_AT || (distance > 6 && dx * fx + dy * fy + dz * fz < 0)) continue
      const [base, arm] = guns[spot.kind].map((name) => scene.pools.get(name)!)
      const { pivot, barrel } = GUN[spot.kind]
      // Il treppiede del modello porta il perno a 1,05 m: alla finestra sta su un rialzo.
      const lift = spot.kind === 'mg' ? (pivot * WORLD_SCALE) / 1.05 : 1
      // I sacchetti del nido restano dentro, dietro il parapetto.
      const inside = spot.kind === 'mg' ? 0.12 : 0
      base.add(matrix.compose(at.set(spot.x - Math.sin(spot.yaw) * inside, spot.y, spot.z - Math.cos(spot.yaw) * inside), turn.setFromAxisAngle(up, spot.yaw), size.set(unit, unit * lift, unit)))
      turn.setFromAxisAngle(up, gun.yaw).multiply(lean.setFromAxisAngle(right, gun.alive ? -gun.pitch : 0.45))
      arm.add(matrix.compose(at.set(spot.x, spot.y + pivot, spot.z), turn, size.setScalar(unit)))
      if (gun.alive && field.time - gun.shotAt < 0.06) {
        at.set(0, 0, barrel).applyQuaternion(turn)
        flash.add(matrix.compose(at.set(at.x + spot.x, at.y + spot.y + pivot, at.z + spot.z), turn, spot.kind === 'mg' ? size.set(0.16, 0.16, 0.32) : size.set(0.36, 0.36, 0.8)))
      }
    }
    for (const name of [...guns.mg, ...guns.cannon, 'flash']) scene.pools.get(name)!.end()

    /* ---- Moduli: si rifanno solo quando la camera si è spostata o girata abbastanza ---- */
    if (!scene.dirty && Math.hypot(ex - scene.eye.x, ey - scene.eye.y, ez - scene.eye.z) < 1.5 && scene.look.x * fx + scene.look.y * fy + scene.look.z * fz > 0.995) return
    scene.dirty = false
    scene.eye.set(ex, ey, ez)
    scene.look.set(fx, fy, fz)
    const lens = camera as THREE.PerspectiveCamera
    const half = Math.tan(((lens.fov ?? 60) * Math.PI) / 360)
    // Il cono che contiene l'inquadratura, con il margine di quanto ci si può girare prima di rifarli.
    const cone = Math.cos(Math.min(Math.PI * 0.9, Math.atan(half * Math.hypot(1, lens.aspect ?? 1.8)) + 0.16))
    const show = (items: Placed[]) => {
      for (const item of items) {
        const [dx, dy, dz] = [item.x - ex, item.y - ey, item.z - ez]
        const distance = Math.hypot(dx, dy, dz)
        // Di spalle si vede solo da dentro il vano: due unità di margine per i balconi visti di taglio.
        if ((item.nx || item.nz) && dx * item.nx + dz * item.nz > (item.pane ? 0 : 1)) continue
        if (distance > 4 && dx * fx + dy * fy + dz * fz < distance * cone) continue
        if (item.pane && distance > MODULES) scene.pools.get(item.pane)!.add(item.matrix)
        else if (!SMALL_KINDS.has(item.kind) || distance < SMALL) scene.pools.get(item.kind)?.add(item.matrix)
      }
    }
    for (const { placed } of scene.near.values()) show(placed)
    for (const hut of scene.huts) if (Math.hypot(hut.x - ex, hut.z - ez) < SMALL && !(hut.index !== undefined && destruction.structures[hut.index]?.down)) show(hut.placed)
    for (const [name, pool] of scene.pools) if (!/^(mitra|cannone|flash)/.test(name)) pool.end()
  })

  return <primitive object={scene.group} />
}
