import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import { carBounds, carTemplate, carVariants, placeHash } from '@/components/3d/field/vehicles'
import { CAR_MODELS, MAP_HALF, MODEL_BOUNDS, RUBBLE_MIN_TOP, STREET_LINES, buildFieldLayout, type FieldLayout } from '@/field/fieldMap'
import { pickObjectives, type MapId } from '@/field/missions'
import {
  WALKER_HEIGHT,
  WALKER_RADIUS,
  WALK_LIMIT,
  PROP_KEEP,
  PropWindow,
  colliderSpec,
  fieldSolids,
  indexSolids,
  moveWalker,
  nearbySolids,
  signedDistance,
  type FieldSolids,
  type SolidBox
} from '@/field/solids'

/* Collisioni della mappa: pilota a piedi e mech non entrano negli oggetti. `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

/** Con `MAPPA=district` o `MAPPA=industrial` se ne prova una sola: così le due metà girano insieme. */
const EVERY: MapId[] = ['district', 'industrial']
const MAPS = EVERY.filter((map) => !process.env.MAPPA || process.env.MAPPA === map)
const layouts = Object.fromEntries(EVERY.map((map) => [map, buildFieldLayout(map)])) as Record<MapId, FieldLayout>

/* -------------------------------------------------------------------------- */
/* Modelli del pacco: le misure vere, dagli accessor dei file .glb              */
/* -------------------------------------------------------------------------- */

interface ModelBox {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  top: number
}

function glbBounds(file: string): Record<string, ModelBox> {
  const bytes = readFileSync(`src/assets/models/${file}.glb`)
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as {
    nodes: Array<{ name: string; mesh?: number }>
    meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
    accessors: Array<{ min: number[]; max: number[] }>
  }
  const out: Record<string, ModelBox> = {}
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue
    const box: ModelBox = {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
      top: 0
    }
    for (const primitive of json.meshes[node.mesh].primitives) {
      const accessor = json.accessors[primitive.attributes.POSITION]
      box.minX = Math.min(box.minX, accessor.min[0])
      box.maxX = Math.max(box.maxX, accessor.max[0])
      box.minZ = Math.min(box.minZ, accessor.min[2])
      box.maxZ = Math.max(box.maxZ, accessor.max[2])
      box.top = Math.max(box.top, accessor.max[1])
    }
    out[node.name] = box
  }
  return out
}

/** Le misure vere di una variante dell'auto disegnata in codice, lette dai suoi vertici (non da `carBounds`). */
function carBox(model: string, variant: number): ModelBox {
  const { position } = carTemplate(model, variant)
  const box: ModelBox = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, top: 0 }
  for (let i = 0; i < position.length; i += 3) {
    box.minX = Math.min(box.minX, position[i])
    box.maxX = Math.max(box.maxX, position[i])
    box.minZ = Math.min(box.minZ, position[i + 2])
    box.maxZ = Math.max(box.maxZ, position[i + 2])
    box.top = Math.max(box.top, position[i + 1])
  }
  return box
}
const industryBox = glbBounds('industry')
const tankBox = glbBounds('hovertank').hovertank

test('le misure usate dalle collisioni sono quelle dei modelli', () => {
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} contro ${b}`)
  // Le auto: l'ingombro dei solidi contiene ogni variante e la eccede di poco (le auto non sono perfettamente centrate sull'origine).
  for (const name of CAR_MODELS) {
    const bounds = carBounds(name)
    let widest = 0
    let longest = 0
    let tallest = 0
    for (let variant = 0; variant < carVariants(name); variant += 1) {
      const box = carBox(name, variant)
      assert.ok(
        Math.max(-box.minX, box.maxX) <= bounds.hw + 1e-6 && Math.max(-box.minZ, box.maxZ) <= bounds.hd + 1e-6 && box.top <= bounds.h + 1e-6,
        `${name}#${variant} esce dall'ingombro`
      )
      widest = Math.max(widest, box.maxX - box.minX)
      longest = Math.max(longest, box.maxZ - box.minZ)
      tallest = Math.max(tallest, box.top)
    }
    assert.ok(
      bounds.hw * 2 - widest < 0.1 && bounds.hd * 2 - longest < 0.2 && Math.abs(bounds.h - tallest) < 1e-6,
      `${name}: ingombro troppo largo (${bounds.hw * 2} x ${bounds.hd * 2} contro ${widest} x ${longest})`
    )
  }
  for (const [name, bounds] of [
    ['cement-works', industryBox['cement-works']],
    ['oil-tank', industryBox['oil-tank']],
    ['hovertank', tankBox]
  ] as const) {
    const known = MODEL_BOUNDS[name]
    near(known.hw, (bounds.maxX - bounds.minX) / 2, `${name} mezza larghezza`)
    near(known.hd, (bounds.maxZ - bounds.minZ) / 2, `${name} mezza lunghezza`)
    near(known.h, bounds.top, `${name} cima`)
  }
})

/* -------------------------------------------------------------------------- */
/* Gli oggetti che si vedono, descritti a parte dai solidi                      */
/* -------------------------------------------------------------------------- */

/** Un oggetto disegnato nella mappa: rettangolo ruotato in pianta e quote. Serve a misurare, non a fermare. */
interface Visible {
  label: string
  box: SolidBox
}

const visibleBox = (label: string, x: number, z: number, w: number, d: number, yaw: number, top: number): Visible => ({
  label,
  box: {
    source: 'footprint',
    x,
    z,
    w,
    d,
    yaw,
    bottom: 0,
    top,
    round: false,
    mech: true
  }
})

/** L'impronta in pianta di una geometria già messa in scena, con la sua quota di base e di cima. */
function bounds(solid: { geometry: THREE.BufferGeometry; position: [number, number, number]; rotation?: [number, number, number] }): {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
} {
  const geometry = solid.geometry.clone()
  const [rx, ry, rz] = solid.rotation ?? [0, 0, 0]
  geometry.applyMatrix4(
    new THREE.Matrix4().compose(new THREE.Vector3(...solid.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1))
  )
  geometry.computeBoundingBox()
  const box = geometry.boundingBox as THREE.Box3
  geometry.dispose()
  return {
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z
  }
}

/**
 * Tutto ciò che la mappa disegna e che un pilota non scavalca: i solidi di ogni isolato più
 * auto, carri e impianti coi contorni veri dei loro modelli. Le macerie sotto la cima minima, i
 * cordoli, i segni a terra e ciò che sta in alto, sopra la testa, restano fuori.
 */
function visibleObjects(layout: FieldLayout): Visible[] {
  const objects: Visible[] = []
  let small = 0
  for (const block of layout.blocks) {
    for (const solid of [...block.facades, ...block.props]) {
      const b = bounds(solid)
      const w = b.maxX - b.minX
      const d = b.maxZ - b.minZ
      if (b.maxY < RUBBLE_MIN_TOP || b.minY > WALKER_HEIGHT || Math.min(w, d) < 0.15) continue
      // Sacchi di sabbia e nervature dei container sono migliaia e tutti uguali: uno su cinque.
      if (Math.max(w, d) < 0.45 || Math.max(w, d) > 5 * Math.min(w, d)) {
        small += 1
        if (small % 5 > 0) continue
      }
      objects.push(visibleBox(solid.geometry.type, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, w, d, 0, b.maxY))
    }
    for (const car of block.cars) {
      const model = CAR_MODELS[car.model]
      const box = carBox(model, Math.floor(placeHash(car.x, car.z, 3) * carVariants(model)))
      const cx = (box.minX + box.maxX) / 2
      const cz = (box.minZ + box.maxZ) / 2
      // Il centro del modello ruota con l'auto (rotazione attorno a Y).
      const x = car.x + cx * Math.cos(car.yaw) + cz * Math.sin(car.yaw)
      const z = car.z - cx * Math.sin(car.yaw) + cz * Math.cos(car.yaw)
      objects.push(visibleBox('auto', x, z, box.maxX - box.minX, box.maxZ - box.minZ, car.yaw, box.top))
    }
  }
  for (const tank of layout.tanks) {
    objects.push(visibleBox('carro', tank.x, tank.z, tankBox.maxX - tankBox.minX, tankBox.maxZ - tankBox.minZ, tank.yaw, tankBox.top))
  }
  for (const site of layout.industry) {
    const box = industryBox[site.model]
    objects.push(visibleBox(site.model, site.x, site.z, box.maxX - box.minX, box.maxZ - box.minZ, site.yaw, box.top))
  }
  return objects
}

/* -------------------------------------------------------------------------- */
/* Il pilota a piedi cammina verso ogni oggetto da quattro lati                 */
/* -------------------------------------------------------------------------- */

const SIDES: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
]
const out = { x: 0, z: 0 }

/** Quanto il centro del pilota entra nell'oggetto cammindando verso il suo centro da `side`; `null` se da quel lato non si parte (già dentro un altro solido). */
function walkAt(solids: FieldSolids, visible: Visible, side: [number, number]): number | null {
  const { box } = visible
  const start = Math.hypot(box.w, box.d) / 2 + 2.5
  let x = box.x + side[0] * start
  let z = box.z + side[1] * start
  if (Math.abs(x) > WALK_LIMIT || Math.abs(z) > WALK_LIMIT) return null
  if (nearbySolids(solids, x, z, WALKER_RADIUS + 3).some((solid) => signedDistance(solid, x, z) < WALKER_RADIUS + 0.4)) return null
  for (let step = 0; step < 260; step += 1) {
    const dx = box.x - x
    const dz = box.z - z
    const length = Math.hypot(dx, dz)
    if (length < 0.02) break
    moveWalker(solids, x, z, (dx / length) * 0.1, (dz / length) * 0.1, 0, out)
    if (Math.hypot(out.x - x, out.z - z) < 1e-5 && step > 60) break
    x = out.x
    z = out.z
  }
  return Math.max(0, -signedDistance(box, x, z))
}

/** Gli oggetti in cui il pilota entra più del 5% del loro ingombro. */
function crossed(solids: FieldSolids, objects: Visible[], enough = Infinity): Array<{ label: string; at: string; depth: number }> {
  const bad: Array<{ label: string; at: string; depth: number }> = []
  for (const visible of objects) {
    if (bad.length > enough) break
    const room = Math.max(visible.box.w, visible.box.d) * 0.05
    for (const side of SIDES) {
      const depth = walkAt(solids, visible, side)
      if (depth !== null && depth > room)
        bad.push({
          label: visible.label,
          at: `${visible.box.x.toFixed(1)},${visible.box.z.toFixed(1)}`,
          depth
        })
    }
  }
  return bad
}

for (const map of MAPS) {
  const layout = layouts[map]
  const objects = visibleObjects(layout)
  test(`${map}: il pilota a piedi non entra in nessuno dei ${objects.length} oggetti solidi, da quattro lati`, () => {
    const bad = crossed(fieldSolids(layout), objects)
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} attraversamenti`)
  })
  test(`${map}: la prova si accorge degli oggetti senza collisione (solo impronte dei palazzi)`, () => {
    const footprintsOnly = indexSolids(fieldSolids(layout).list.filter((solid) => solid.source === 'footprint'))
    assert.ok(crossed(footprintsOnly, objects, 100).length > 100)
  })
}

test('i palazzi crollati non fermano più nessuno', () => {
  const layout = layouts.district
  const index = layout.footprints.findIndex((print) => print.kind === 'building' && Math.abs(print.x) < 100 && Math.abs(print.z) < 100)
  const print = layout.footprints[index]
  const solids = fieldSolids(layout)
  const x = print.x - print.w / 2 - 3
  moveWalker(solids, x, print.z, print.w + 8, 0, 0, out, WALKER_RADIUS)
  assert.ok(out.x < print.x - print.w / 2, 'in piedi il palazzo ferma')
  moveWalker(solids, x, print.z, print.w + 8, 0, 0, out, WALKER_RADIUS, new Set([index]))
  assert.ok(out.x > print.x, 'crollato, ci si passa')
})

test('si scivola lungo il muro, non ci si incolla; e fuori dalla mappa non si esce', () => {
  const walls = indexSolids([
    {
      source: 'footprint',
      x: 0,
      z: 0,
      w: 10,
      d: 10,
      yaw: 0,
      bottom: 0,
      top: 6,
      round: false,
      mech: true
    }
  ])
  // Contro una parete in diagonale: lo spostamento lungo il muro resta.
  moveWalker(walls, -5.3, -3, 1, 1, 0, out)
  assert.ok(out.z > -2.3, `scivola in avanti (z=${out.z})`)
  assert.ok(out.x <= -5 - WALKER_RADIUS + 1e-6, `non entra (x=${out.x})`)
  // Un corpo che parte dentro un solido ne esce dal lato più vicino.
  moveWalker(walls, 4.8, 0, 0, 0, 0, out)
  assert.ok(signedDistance(walls.list[0], out.x, out.z) >= WALKER_RADIUS - 1e-6)
  const open = indexSolids([])
  moveWalker(open, WALK_LIMIT - 0.1, 0, 5, 0, 0, out)
  assert.equal(out.x, WALK_LIMIT)
  moveWalker(open, 0, -WALK_LIMIT + 0.1, 0, -5, 0, out)
  assert.equal(out.z, -WALK_LIMIT)
})

/* -------------------------------------------------------------------------- */
/* Un mech di prova (fisica vera) cammina verso ogni solido da quattro lati     */
/* -------------------------------------------------------------------------- */

/*
 * Gruppi di collisione come in src/components/3d/mecha/collision.ts, che non si importa qui perché
 * tira dentro React: se i livelli cambiano nel sorgente questa prova li rilegge da lì.
 */
const source = readFileSync('src/components/3d/mecha/collision.ts', 'utf8')
const layer = Object.fromEntries([...(source.match(/const Layer = \{([^}]*)\}/)?.[1] ?? '').matchAll(/(\w+): (\d+)/g)].map((entry) => [entry[1], Number(entry[2])])) as Record<
  string,
  number
>
const bit = (name: string) => 1 << layer[name]
const groups = (member: string, filter: string[]) => ((bit(member) << 16) | filter.reduce((sum, name) => sum | bit(name), 0)) >>> 0
test('i gruppi di collisione: i solidi della mappa fermano il mech e non i colpi né la camera', () => {
  assert.match(source, /PROP_GROUPS = interactionGroups\(Layer\.prop, \[Layer\.mech\]\)/)
  assert.match(source, /MECH_GROUPS = interactionGroups\(Layer\.mech, \[[^\]]*Layer\.prop[^\]]*\]\)/)
  assert.match(source, /SUSPENSION_QUERY = interactionGroups\(Layer\.suspension, \[Layer\.world, Layer\.target\]\)/)
  assert.match(source, /CAMERA_QUERY = interactionGroups\(Layer\.projectile, \[Layer\.world\]\)/)
})
const MECH = groups('mech', ['world', 'target', 'fence', 'projectile', 'mate', 'prop'])
const PROP = groups('prop', ['mech'])
const WORLD = groups('world', Object.keys(layer))

/** Mech di prova: un telaio di due unità e mezza per lato, alto cinque, ben più massiccio di un pilota. */
const PROXY = { half: 1.25, high: 5, speed: 4 }

/** Quanto il telaio entra nel solido, in unità: il suo angolo più dentro, misurato dalla pianta del corpo. */
function proxyDepth(solid: SolidBox, x: number, z: number): number {
  let deepest = 0
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0]
  ]) {
    deepest = Math.max(deepest, -signedDistance(solid, x + sx * PROXY.half, z + sz * PROXY.half))
  }
  return deepest
}

function proxyWalks(solid: SolidBox): number[] {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  const spec = colliderSpec(solid)
  const desc = spec.shape === 'cuboid' ? RAPIER.ColliderDesc.cuboid(...spec.half) : RAPIER.ColliderDesc.cylinder(spec.half[1], spec.half[0])
  world.createCollider(
    desc
      .setTranslation(...spec.centre)
      .setRotation({
        x: 0,
        y: Math.sin(spec.yaw / 2),
        z: 0,
        w: Math.cos(spec.yaw / 2)
      })
      .setFriction(0.6)
      .setCollisionGroups(solid.source === 'footprint' ? WORLD : PROP)
  )
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().lockRotations().setCanSleep(false))
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(PROXY.half, PROXY.high / 2, PROXY.half)
      .setTranslation(0, PROXY.high / 2, 0)
      .setDensity(40)
      .setFriction(0.4)
      .setCollisionGroups(MECH),
    body
  )
  const reach = Math.hypot(solid.w, solid.d) / 2 + PROXY.half + 2
  return SIDES.map(([sx, sz]) => {
    // Parte dal lato `side`, a due unità dal bordo, e cammina verso il centro del solido.
    body.setTranslation({ x: solid.x + sx * reach, y: 0.02, z: solid.z + sz * reach }, true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    for (let step = 0; step < 100; step += 1) {
      body.setLinvel({ x: -sx * PROXY.speed, y: body.linvel().y, z: -sz * PROXY.speed }, true)
      world.step()
    }
    const at = body.translation()
    return proxyDepth(solid, at.x, at.z)
  })
}

async function mechTests(): Promise<void> {
  await RAPIER.init()
  for (const map of MAPS) {
    const solids = fieldSolids(layouts[map]).list.filter((solid) => solid.mech)
    // I palazzi uno su due, e per ogni altro genere (rimesse e container, auto, chioschi, casse...) un campione sparso: tutto sarebbe una prova di minuti.
    const sourceOf = (solid: SolidBox) => (solid.source === 'footprint' && solid.w * solid.d > 40 ? 'palazzo' : solid.source)
    const perKind = new Map<string, number>()
    const sample = solids.filter((solid) => {
      const source = sourceOf(solid)
      const seen = perKind.get(source) ?? 0
      perKind.set(source, seen + 1)
      return source === 'palazzo' ? seen % 2 === 0 : seen % Math.ceil(solids.filter((other) => sourceOf(other) === source).length / 50) === 0
    })
    test(`${map}: un mech di prova non entra in ${sample.length} dei ${solids.length} solidi che lo fermano (tutti i generi), da quattro lati`, () => {
      let checked = 0
      const bad: Array<{ source: string; at: string; depth: number }> = []
      sample.forEach((solid) => {
        checked += 1
        const room = Math.max(Math.max(solid.w, solid.d) * 0.05, 0.03)
        proxyWalks(solid).forEach((depth) => {
          if (depth > room)
            bad.push({
              source: solid.source,
              at: `${solid.x.toFixed(1)},${solid.z.toFixed(1)}`,
              depth
            })
        })
      })
      assert.ok(checked > 150)
      assert.deepEqual(bad.slice(0, 5), [], `${bad.length} attraversamenti su ${checked} solidi`)
    })
    test(`${map}: con i collider solo vicini al mech (PropWindow) non si entra in nulla nemmeno attraversando le celle, e ne restano pochi`, () => {
      const layout = layouts[map]
      const index = fieldSolids(layout)
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
      world.timestep = 1 / 60
      world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
      // I palazzi sono sempre nel mondo, come nell'app; i solidi minori vengono e vanno con la finestra.
      for (const solid of index.list) {
        if (solid.source !== 'footprint') continue
        const spec = colliderSpec(solid)
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(...spec.half)
            .setTranslation(...spec.centre)
            .setRotation({ x: 0, y: Math.sin(spec.yaw / 2), z: 0, w: Math.cos(spec.yaw / 2) })
            .setCollisionGroups(WORLD)
        )
      }
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().lockRotations().setCanSleep(false))
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(PROXY.half, PROXY.high / 2, PROXY.half)
          .setTranslation(0, PROXY.high / 2, 0)
          .setDensity(40)
          .setFriction(0.4)
          .setCollisionGroups(MECH),
        body
      )
      const propBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
      const shapes = new Map<SolidBox, RAPIER.Collider>()
      const windowOf = new PropWindow(index)
      const props = index.list.filter((solid) => solid.mech && solid.source !== 'footprint')
      let most = 0
      let worst = 0
      let culprit = ''
      let crossed = 0
      for (let walk = 0; walk < 90; walk += 1) {
        // Da un punto a caso verso un oggetto a caso, a passo di mech (10 unità al secondo): attraversa una decina di celle.
        const target = props[(walk * 97) % props.length]
        const angle = (walk * 2.399) % (Math.PI * 2)
        const start = { x: target.x - Math.sin(angle) * 95, z: target.z - Math.cos(angle) * 95 }
        if (Math.abs(start.x) > WALK_LIMIT || Math.abs(start.z) > WALK_LIMIT) continue
        // Non si parte dentro un solido.
        if (nearbySolids(index, start.x, start.z, PROXY.half + 6).some((solid) => solid.mech && signedDistance(solid, start.x, start.z) < PROXY.half * 1.5 + 0.5)) continue
        body.setTranslation({ x: start.x, y: 0.02, z: start.z }, true)
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        let lastZone = ''
        for (let step = 0; step < 560; step += 1) {
          const at = body.translation()
          const zone = `${Math.floor(at.x / 10)},${Math.floor(at.z / 10)}`
          if (zone !== lastZone) crossed += 1
          lastZone = zone
          const { add, remove } = windowOf.step(at.x, at.z, shapes)
          for (const item of remove) {
            world.removeCollider(shapes.get(item) as RAPIER.Collider, false)
            shapes.delete(item)
          }
          for (const item of add) {
            const spec = colliderSpec(item)
            const desc = spec.shape === 'cuboid' ? RAPIER.ColliderDesc.cuboid(...spec.half) : RAPIER.ColliderDesc.cylinder(spec.half[1], spec.half[0])
            shapes.set(
              item,
              world.createCollider(
                desc
                  .setTranslation(...spec.centre)
                  .setRotation({ x: 0, y: Math.sin(spec.yaw / 2), z: 0, w: Math.cos(spec.yaw / 2) })
                  .setCollisionGroups(PROP),
                propBody
              )
            )
          }
          most = Math.max(most, shapes.size)
          const heading = Math.atan2(target.x - at.x, target.z - at.z)
          body.setLinvel({ x: Math.sin(heading) * 10, y: body.linvel().y, z: Math.cos(heading) * 10 }, true)
          world.step()
          if (step % 6 === 0) {
            const now = body.translation()
            for (const solid of nearbySolids(index, now.x, now.z, PROXY.half + 4)) {
              if (!solid.mech) continue
              const over = proxyDepth(solid, now.x, now.z) - Math.max(Math.max(solid.w, solid.d) * 0.05, 0.05)
              if (over > worst) {
                worst = over
                culprit = `${solid.source} ${solid.x.toFixed(1)},${solid.z.toFixed(1)} walk ${walk} step ${step}`
              }
            }
          }
        }
      }
      assert.ok(crossed > 100, `${crossed} celle attraversate`)
      assert.ok(most < 400, `${most} collider alla volta`)
      assert.ok(worst <= 0.03, `entra in un solido per ${worst.toFixed(2)} oltre il 5% (${culprit})`)
      assert.ok(PROP_KEEP > 0)
    })
  }
}

/* -------------------------------------------------------------------------- */
/* Le strade e i punti di partenza restano percorribili                         */
/* -------------------------------------------------------------------------- */

/** Griglia di libertà: una cella è libera se un corpo di `radius` centrato lì non tocca nessun solido (di quelli che lo fermano). */
function freeGrid(solids: FieldSolids, radius: number, cell: number, mechOnly: boolean): { size: number; free: Uint8Array } {
  const size = Math.round((MAP_HALF * 2) / cell)
  const free = new Uint8Array(size * size).fill(1)
  const at = (c: number) => -MAP_HALF + (c + 0.5) * cell
  for (let c = 0; c < size; c += 1) {
    if (Math.abs(at(c)) > WALK_LIMIT - radius + 1e-6) for (let r = 0; r < size; r += 1) ((free[r * size + c] = 0), (free[c * size + r] = 0))
  }
  for (const solid of solids.list) {
    if (mechOnly && !solid.mech) continue
    const reach = (solid.round ? solid.w / 2 : Math.hypot(solid.w, solid.d) / 2) + radius
    const c0 = Math.max(0, Math.floor((solid.x - reach + MAP_HALF) / cell))
    const c1 = Math.min(size - 1, Math.floor((solid.x + reach + MAP_HALF) / cell))
    const r0 = Math.max(0, Math.floor((solid.z - reach + MAP_HALF) / cell))
    const r1 = Math.min(size - 1, Math.floor((solid.z + reach + MAP_HALF) / cell))
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (free[r * size + c] && signedDistance(solid, at(c), at(r)) < radius) free[r * size + c] = 0
      }
    }
  }
  return { size, free }
}

/** Le celle raggiunte da (`x`, `z`) camminando su celle libere (incluso il primo passo da una cella occupata, per i punti di partenza che toccano un solido). */
function flood(grid: { size: number; free: Uint8Array }, cell: number, x: number, z: number): Uint8Array {
  const { size, free } = grid
  const reached = new Uint8Array(size * size)
  const start = Math.floor((z + MAP_HALF) / cell) * size + Math.floor((x + MAP_HALF) / cell)
  assert.ok(free[start], `il punto di partenza ${x},${z} è libero`)
  const queue = [start]
  reached[start] = 1
  while (queue.length > 0) {
    const current = queue.pop() as number
    const c = current % size
    const r = (current - c) / size
    for (const [dc, dr] of SIDES) {
      const nc = c + dc
      const nr = r + dr
      if (nc < 0 || nr < 0 || nc >= size || nr >= size) continue
      const next = nr * size + nc
      if (free[next] && !reached[next]) {
        reached[next] = 1
        queue.push(next)
      }
    }
  }
  return reached
}

const cellOf = (size: number, cell: number, x: number, z: number): number => Math.floor((z + MAP_HALF) / cell) * size + Math.floor((x + MAP_HALF) / cell)

for (const map of MAPS) {
  const layout = layouts[map]
  const solids = fieldSolids(layout)
  test(`${map}: dalla piazzola si raggiungono, a piedi e col mech, partenze, incroci, bersagli e palazzi da abbattere`, () => {
    for (const [who, radius, cell, mechOnly] of [
      ['pilota', WALKER_RADIUS, 0.5, false],
      ['mech leggero', 1.3, 1, true]
    ] as const) {
      const grid = freeGrid(solids, radius, cell, mechOnly)
      const reached = flood(grid, cell, 0, 0)
      // Il punto esatto può cadere sotto un'auto: conta di arrivare entro `slack` unità, cioè a un tiro di schioppo, in una delle otto direzioni.
      const reach = (x: number, z: number, slack = 0) =>
        [
          [0, 0],
          ...[1, -1, 0]
            .flatMap((i) => [1, -1, 0].map((j) => [i, j]))
            .filter(([i, j]) => i !== 0 || j !== 0)
            .flatMap(([i, j]) => [slack * 0.5, slack].map((r) => [i * r, j * r]))
        ].some(([ox, oz]) => reached[cellOf(grid.size, cell, x + ox, z + oz)] === 1)
      for (const [x, z] of layout.spawns) assert.ok(reach(x, z, 4), `${who}: partenza dei nemici ${x},${z}`)
      for (const [x, z] of layout.nodes) assert.ok(reach(x, z, 5), `${who}: incrocio ${x},${z}`)
      for (const target of layout.targets) assert.ok(reach(target.x, target.z, 4), `${who}: bersaglio ${target.id} a ${target.x},${target.z}`)
      // Ogni palazzo che l'incursione può scegliere si avvicina da almeno un lato, a meno di sette unità dal bordo.
      const candidates = layout.footprints.filter((print) => print.kind === 'building' && Math.hypot(print.x, print.z) > 60 && Math.hypot(print.x, print.z) < 180)
      for (const print of candidates) {
        const ring = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j])).filter(([i, j]) => i !== 0 || j !== 0)
        const found = ring.some(([i, j]) =>
          [print.w / 2 + 3, print.w / 2 + 6].some((gap) =>
            reach(print.x + i * (i ? gap : 0) + (i ? 0 : (j * print.w) / 4), print.z + j * (j ? print.d / 2 + (gap - print.w / 2) : 0))
          )
        )
        assert.ok(found || ring.some(([i, j]) => reach(print.x + i * (print.w / 2 + 5), print.z + j * (print.d / 2 + 5))), `${who}: palazzo ${print.x},${print.z}`)
      }
    }
  })
  test(`${map}: le strade restano aperte (almeno l'80% del tratto fra due incroci è libero per il mech)`, () => {
    const grid = freeGrid(solids, 1.3, 1, true)
    let total = 0
    let open = 0
    for (const line of STREET_LINES) {
      for (let t = -200; t <= 200; t += 1) {
        for (const [x, z] of [
          [line, t],
          [t, line]
        ]) {
          total += 1
          if (grid.free[cellOf(grid.size, 1, x, z)]) open += 1
        }
      }
    }
    assert.ok(open / total > 0.8, `libero il ${Math.round((open / total) * 100)}%`)
  })
  test(`${map}: le missioni scelgono sempre edifici raggiungibili`, () => {
    const grid = freeGrid(solids, 1.3, 1, true)
    const reached = flood(grid, 1, 0, 0)
    for (let seed = 1; seed <= 20; seed += 1) {
      let state = seed * 7919
      const random = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296
      for (const index of pickObjectives(layout, random)) {
        const print = layout.footprints[index]
        const around = [-1, 1].flatMap((side) => [
          [print.x + side * (print.w / 2 + 4), print.z],
          [print.x, print.z + side * (print.d / 2 + 4)]
        ])
        assert.ok(
          around.some(([x, z]) => reached[cellOf(grid.size, 1, x, z)] === 1),
          `obiettivo ${index} (${print.x},${print.z}) non raggiungibile col mech`
        )
      }
    }
  })
}

mechTests().catch((error) => {
  console.error(error)
  process.exit(1)
})
