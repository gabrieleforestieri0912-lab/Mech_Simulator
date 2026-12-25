import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import autoUrl from '@/assets/models/auto.glb?inline'
import cacciaUrl from '@/assets/models/caccia.glb?inline'
import carroUrl from '@/assets/models/carro.glb?inline'
import { sound } from '@/audio/engine'
import { addFire, spawnPuffs } from '@/field/effects'
import { field, useFieldStore } from '@/field/fieldState'
import { HINGE, OPENING } from '@/field/boarding'
import { fleet, muzzleOf, openingOf, pointOf, type Vehicle } from '@/field/fleet'
import { getGlowTexture } from '@/lib/textures'
import { WORLD_SCALE } from '@/lib/scale'
import { CAR } from '@/sim/vehicles'

/* ============================================================================
 * I mezzi, da vedere
 * Modelli del progetto (`tools/modelli/blender/guidabili.py`), in metri, divisi
 * nei pezzi che si muovono: ruote, sterzo, torre, cannone, maglie dei cingoli,
 * superfici di volo, carrello. Ogni pezzo è una mesh a istanze per tutti i mezzi
 * uguali; chi è fuori inquadratura non si disegna, un carro lontano è un pezzo
 * solo. Anche i carri dei reparti sono qui: lo stesso modello, da lontano.
 * ========================================================================== */

for (const url of [autoUrl, carroUrl, cacciaUrl]) useGLTF.preload(url)

/** Oltre questa distanza il carro si disegna in un pezzo solo, unità. */
const TANK_NEAR = 55
/** Le stesse misure di `TRACK` in `guidabili.py`: mezzeria dei cingoli, ruota motrice, tenditore e ruote portanti (z, y, raggio). */
const TRACK = { x: 1.42, drive: [-3.02, 0.78, 0.34], idle: [3.02, 0.8, 0.32], road: Array.from({ length: 7 }, (_, i) => [-2.18 + i * 0.735, 0.41, 0.35]), step: 0.165, thick: 0.05 }

/** Il giro del cingolo: punti (z, y) e lunghezze, come `path` in `guidabili.py`. */
function trackLoop(): { points: THREE.Vector2[]; lengths: number[]; total: number; links: number } {
  const arc = ([z, y, r]: number[], from: number, to: number) => Array.from({ length: 11 }, (_, i) => new THREE.Vector2(z + (r + TRACK.thick) * Math.cos(from + ((to - from) * i) / 10), y + (r + TRACK.thick) * Math.sin(from + ((to - from) * i) / 10)))
  const first = TRACK.road[0]
  const ground = first[1] - first[2] - TRACK.thick
  const points = [new THREE.Vector2(first[0], ground), new THREE.Vector2(TRACK.road[6][0], ground), ...arc(TRACK.idle, -Math.PI * 0.32, Math.PI / 2), ...arc(TRACK.drive, Math.PI / 2, Math.PI * 1.32)]
  const lengths = points.map((point, i) => point.distanceTo(points[(i + 1) % points.length]))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  return { points, lengths, total, links: Math.round(total / TRACK.step) }
}
const LOOP = trackLoop()

const TINT = { plain: new THREE.Color('#ffffff'), wreck: new THREE.Color('#1b1917'), ally: new THREE.Color('#ccd8e6'), enemy: new THREE.Color('#ecc7b4') }

/** Un pezzo ripetuto: a ogni fotogramma si azzera e si riempie con chi si vede. */
class Batch {
  readonly meshes: THREE.InstancedMesh[] = []
  private count = 0
  constructor(source: THREE.Object3D, capacity: number, options: { material?: THREE.Material; shadow?: boolean; tinted?: boolean } = {}) {
    source.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      const copy = new THREE.InstancedMesh(mesh.geometry, options.material ?? (mesh.material as THREE.Material), capacity)
      copy.castShadow = options.shadow ?? true
      copy.receiveShadow = !options.material
      copy.frustumCulled = false
      copy.setColorAt(0, TINT.plain)
      this.meshes.push(copy)
    })
  }
  begin(): void {
    this.count = 0
  }
  add(matrix: THREE.Matrix4, tint = TINT.plain): void {
    for (const mesh of this.meshes) {
      if (this.count >= mesh.instanceMatrix.count) return
      mesh.setMatrixAt(this.count, matrix)
      mesh.setColorAt(this.count, tint)
    }
    this.count += 1
  }
  end(): void {
    for (const mesh of this.meshes) {
      mesh.count = this.count
      mesh.visible = this.count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}

const glass = (color: string, opacity: number) => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.06, metalness: 0.4, envMapIntensity: 4, depthWrite: false })

const up = new THREE.Vector3(0, 1, 0)
const right = new THREE.Vector3(1, 0, 0)
const one = new THREE.Vector3(1, 1, 1)
const scale = new THREE.Vector3().setScalar(1 / WORLD_SCALE)
const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
/** La cassa (con il molleggio) e il telaio che tocca terra (senza). */
const hull = new THREE.Matrix4()
const frame = new THREE.Matrix4()
const turret = new THREE.Matrix4()
const local = new THREE.Matrix4()
const out = new THREE.Matrix4()
const spin = new THREE.Matrix4()
const MIRROR = new THREE.Matrix4().makeRotationY(Math.PI)
const view = { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), sphere: new THREE.Sphere(new THREE.Vector3(), 1) }

/** `base` per un pezzo fermo in (x, y, z) girato attorno a un asse. */
function piece(base: THREE.Matrix4, x: number, y: number, z: number, axis: THREE.Vector3, angle: number): THREE.Matrix4 {
  return out.multiplyMatrices(base, local.compose(at.set(x, y, z), turn.setFromAxisAngle(axis, angle), one))
}

/** Un pezzo che gira su una cerniera, disegnato negli assi di `base`. */
function hinged(base: THREE.Matrix4, [x, y, z]: readonly [number, number, number], axis: THREE.Vector3, angle: number): THREE.Matrix4 {
  return piece(base, x, y, z, axis, angle).multiply(spin.makeTranslation(-x, -y, -z))
}

export function Fleet() {
  const phase = useFieldStore((state) => state.phase)
  const roster = useFieldStore((state) => state.roster)
  if (phase === 'idle') return null
  return (
    <Suspense fallback={null}>
      <Vehicles key={roster} />
    </Suspense>
  )
}

function Vehicles() {
  const auto = useGLTF(autoUrl).nodes
  const carro = useGLTF(carroUrl).nodes
  const caccia = useGLTF(cacciaUrl).nodes
  const { group, parts, flames, flash } = useMemo(() => {
    const cars = Math.max(1, fleet.list.filter((v) => v.kind === 'car').length)
    const tanks = Math.max(1, fleet.list.filter((v) => v.kind === 'tank').length)
    const units = Math.max(1, field.units.filter((unit) => unit.kind === 'tank').length)
    const parts = {
      car: new Batch(auto.auto, cars), carGlass: new Batch(auto['auto-vetri'], cars, { material: glass('#26302e', 0.34), shadow: false }), carWheel: new Batch(auto['auto-ruota'], cars * 4),
      carSteering: new Batch(auto['auto-volante'], cars, { shadow: false }), carGun: new Batch(auto['auto-arma'], cars), carDoor: new Batch(auto['auto-porta'], cars), carDoorGlass: new Batch(auto['auto-porta-vetro'], cars, { material: glass('#26302e', 0.34), shadow: false }),
      tank: new Batch(carro.carro, tanks), tankTurret: new Batch(carro.torre, tanks), tankGun: new Batch(carro.cannone, tanks), tankLid: new Batch(carro['carro-portello'], tanks), tankWheel: new Batch(carro['carro-ruota'], tanks * 14),
      tankSprocket: new Batch(carro['carro-motrice'], tanks * 4), tankLink: new Batch(carro['carro-maglia'], tanks * LOOP.links * 2, { shadow: false }), tankFar: new Batch(carro['carro-lontano'], tanks + units),
      jet: new Batch(caccia.caccia, 1), jetGlass: new Batch(caccia.tettuccio, 1, { material: glass('#3a3a2c', 0.22), shadow: false }), jetGear: new Batch(caccia['caccia-carrello'], 1), jetLadder: new Batch(caccia['caccia-scaletta'], 1),
      jetFlapP: new Batch(caccia['caccia-alettone-p'], 1), jetFlapN: new Batch(caccia['caccia-alettone-n'], 1), jetTailP: new Batch(caccia['caccia-piano-p'], 1), jetTailN: new Batch(caccia['caccia-piano-n'], 1)
    }
    const group = new THREE.Group()
    for (const batch of Object.values(parts)) group.add(...batch.meshes)
    // Postbruciatori: un cuore quasi bianco dentro una fiamma lunga.
    const flames = new THREE.Group()
    for (const x of [-1.35, 1.35]) {
      for (const [radius, length, color, opacity] of [[0.42, 5.2, '#ff8a3a', 0.4], [0.27, 2.6, '#cfe0ff', 0.75]] as const) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, length, 18, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -length / 2), new THREE.MeshBasicMaterial({ color, opacity, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
        cone.position.set(x, -0.86, -9.2)
        flames.add(cone)
      }
    }
    flames.matrixAutoUpdate = false
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ffd28a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    group.add(flames, flash)
    return { group, parts, flames, flash }
  }, [auto, carro, caccia])
  const burning = useRef(new Set<number>())
  const heard = useRef(false)

  useEffect(
    () => () => {
      for (const batch of Object.values(parts)) for (const mesh of batch.meshes) mesh.dispose()
      if (heard.current) sound.setJets(null)
    },
    [parts]
  )

  const drawCar = (v: Vehicle, tint: THREE.Color) => {
    const { body } = v
    parts.car.add(hull, tint)
    if (v.alive) parts.carGlass.add(hull)
    hinged(hull, HINGE.car, up, -openingOf(v) * OPENING.car)
    parts.carDoor.add(out, tint)
    if (v.alive) parts.carDoorGlass.add(out)
    // Il piantone è inclinato; il volante fa due giri e mezzo da un fondo all'altro.
    parts.carSteering.add(out.multiplyMatrices(piece(hull, 0.46, 1.29, 0.47, right, 0.42), spin.makeRotationZ(-(body.steer / CAR.lock) * 3.6)), tint)
    parts.carGun.add(out.multiplyMatrices(piece(hull, 0, 2.42, -0.35, up, body.turret), spin.makeRotationX(-body.elevation)), tint)
    for (const z of [CAR.front, -CAR.rear]) {
      for (const side of [1, -1]) {
        out.multiplyMatrices(piece(frame, side * 0.9, CAR.radius, z, up, z > 0 ? body.steer : 0), spin.makeRotationX(body.wheel))
        parts.carWheel.add(side < 0 ? out.multiply(MIRROR) : out, tint)
      }
    }
  }

  const drawTank = (v: Vehicle, tint: THREE.Color) => {
    const { body } = v
    parts.tank.add(hull, tint)
    parts.tankTurret.add(turret.copy(piece(hull, 0, 1.66, -0.1, up, body.turret)), tint)
    parts.tankLid.add(hinged(turret, HINGE.tank, right, -openingOf(v) * OPENING.tank), tint)
    // La culla rincula di mezzo metro e torna in batteria.
    const since = field.time - v.shotAt
    const back = since < 0.06 ? since / 0.06 : Math.max(0, 1 - (since - 0.06) / 0.7)
    parts.tankGun.add(out.multiplyMatrices(piece(turret, 0, 0.4, 1.65, right, -body.elevation), spin.makeTranslation(0, 0, -0.45 * back)), tint)
    for (const side of [1, -1] as const) {
      const travel = body.tracks[side > 0 ? 0 : 1]
      const wheel = (batch: Batch, [z, y, r]: number[]) => {
        piece(frame, side * TRACK.x, y, z, right, travel / r)
        batch.add(side < 0 ? out.multiply(MIRROR) : out, tint)
      }
      for (const road of TRACK.road) wheel(parts.tankWheel, road)
      wheel(parts.tankSprocket, TRACK.drive)
      wheel(parts.tankSprocket, TRACK.idle)
      let segment = 0
      let passed = 0
      const pitch = LOOP.total / LOOP.links
      // Le maglie a terra restano ferme nel mondo: nello scafo scorrono all'indietro.
      const shift = ((-travel % pitch) + pitch) % pitch
      for (let k = 0; k < LOOP.links; k += 1) {
        const s = shift + k * pitch
        while (segment < LOOP.lengths.length - 1 && s > passed + LOOP.lengths[segment]) {
          passed += LOOP.lengths[segment]
          segment += 1
        }
        const a = LOOP.points[segment]
        const b = LOOP.points[(segment + 1) % LOOP.points.length]
        const t = Math.min(1, (s - passed) / LOOP.lengths[segment])
        parts.tankLink.add(piece(frame, side * TRACK.x, a.y + (b.y - a.y) * t, a.x + (b.x - a.x) * t, right, -Math.atan2(b.y - a.y, b.x - a.x)), tint)
      }
    }
  }

  const drawJet = (v: Vehicle, tint: THREE.Color) => {
    const { body } = v
    const { surfaces } = body
    parts.jet.add(hull, tint)
    const open = openingOf(v)
    if (v !== fleet.ride || field.view !== 'cockpit') parts.jetGlass.add(hinged(hull, HINGE.jet, right, -open * OPENING.jet))
    // La scaletta si sfila dal bordo dell'abitacolo.
    if (open > 0.02) parts.jetLadder.add(out.multiplyMatrices(hull, spin.makeTranslation(0, 0.6 * (1 - Math.min(1, open * 1.6)), 0)).multiply(spin.makeScale(1, Math.min(1, open * 1.6), 1)), tint)
    if (body.gear > 0.02) {
      // Le gambe rientrano nella pancia: salgono e si accorciano.
      out.multiplyMatrices(hull, local.compose(at.set(0, (1 - body.gear) * 0.9 - 0.5 * (1 - body.gear), 0), turn.identity(), one))
      out.multiply(spin.makeScale(1, Math.max(0.05, body.gear), 1))
      parts.jetGear.add(out, tint)
    }
    // Rollio a destra: alettone sinistro giù, destro su. Beccheggio in su: bordo d'uscita dei piani in su.
    parts.jetFlapP.add(piece(hull, 0, 0, -5.08, right, -surfaces.roll * 0.35), tint)
    parts.jetFlapN.add(piece(hull, 0, 0, -5.08, right, surfaces.roll * 0.35), tint)
    parts.jetTailP.add(piece(hull, 0, -0.45, -7.9, right, surfaces.pitch * 0.3 - surfaces.roll * 0.1), tint)
    parts.jetTailN.add(piece(hull, 0, -0.45, -7.9, right, surfaces.pitch * 0.3 + surfaces.roll * 0.1), tint)
    const heat = THREE.MathUtils.smoothstep(body.throttle, 0.45, 1) * (v.alive ? 1 : 0)
    flames.visible = heat > 0.02
    if (flames.visible) flames.matrix.multiplyMatrices(hull, spin.makeTranslation(0, 0, 0))
    flames.children.forEach((cone, index) => cone.scale.set(0.8 + heat * 0.2, 0.8 + heat * 0.2, heat * (0.92 + Math.sin(field.time * 71 + index) * 0.08)))
  }

  useFrame(({ camera }) => {
    for (const batch of Object.values(parts)) batch.begin()
    flames.visible = false
    view.frustum.setFromProjectionMatrix(view.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    let flashing = false
    for (const v of fleet.list) {
      const { body } = v
      // Il margine tiene le ombre lunghe di chi è appena fuori inquadratura.
      view.sphere.center.copy(body.at).divideScalar(WORLD_SCALE)
      view.sphere.radius = v.kind === 'jet' ? 6 : 4.5
      if (!v.alive && !burning.current.has(v.id)) burning.current.add(v.id)
      if (v !== fleet.ride && !view.frustum.intersectsSphere(view.sphere)) continue
      lean.setFromAxisAngle(right, v.tilt)
      hull.compose(at.copy(view.sphere.center).setY(view.sphere.center.y + v.ground), turn.copy(body.attitude).multiply(lean), scale)
      const tint = v.alive ? TINT.plain : TINT.wreck
      if (v.kind === 'jet') {
        hull.multiply(spin.makeTranslation(0, 0, 1.2))
        drawJet(v, tint)
      } else {
        frame.compose(at, turn.setFromAxisAngle(up, body.heading).multiply(lean), scale)
        if (v.kind === 'car') drawCar(v, tint)
        else if (v !== fleet.ride && camera.position.distanceTo(view.sphere.center) > TANK_NEAR) parts.tankFar.add(hull, tint)
        else drawTank(v, tint)
      }
      if (field.time - v.shotAt < 0.055) {
        flashing = true
        muzzleOf(v, flash.position)
        flash.scale.setScalar(v.kind === 'tank' ? 3.4 : 0.55 + Math.random() * 0.3)
        flash.material.rotation = Math.random() * 6
      }
    }
    flash.visible = flashing
    // I carri dei reparti.
    for (const unit of field.units) {
      if (unit.kind !== 'tank') continue
      if (!unit.alive && !burning.current.has(-1 - unit.id)) {
        burning.current.add(-1 - unit.id)
        addFire(new THREE.Vector3(unit.position.x, 0.9, unit.position.z), 90, 1.2)
      }
      view.sphere.center.set(unit.position.x, 0.8, unit.position.z)
      view.sphere.radius = 4.5
      if (!view.frustum.intersectsSphere(view.sphere)) continue
      parts.tankFar.add(out.compose(at.set(unit.position.x, 0, unit.position.z), turn.setFromAxisAngle(up, unit.heading), scale), unit.alive ? TINT[unit.team] : TINT.wreck)
    }
    for (const batch of Object.values(parts)) batch.end()

    // Il tuono dei motori del caccia che si guida, e la scia di condensa quando si tira forte.
    const jet = fleet.ride?.kind === 'jet' ? fleet.ride : null
    if (jet) {
      heard.current = true
      pointOf(jet, [0, 0, -9], at)
      sound.setJets([at.x, at.y, at.z], jet.body.throttle * 2 - 1)
      if (Math.abs(jet.body.load) > 5) for (const x of [-7.3, 7.3]) spawnPuffs('smoke', pointOf(jet, [x, 0, -4.5], at), 1, { radius: 0.02, size: 0.25, rise: 0, life: 0.7, alpha: 0.35, shade: 1 })
    } else if (heard.current) {
      heard.current = false
      sound.setJets(null)
    }
  })

  return <primitive object={group} />
}
