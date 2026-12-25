import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { getBayLayout } from '@/data/bays'
import { spawnWash } from '@/field/effects'
import { CABLE_LENGTH, dropPose, field, useFieldStore, type EnemyState } from '@/field/fieldState'
import { EJECTION } from '@/field/ejection'
import { useHangarStore } from '@/store/useHangarStore'
import type { Vec3 } from '@/types/mecha'
// Dentro il pacchetto come dati: si carica anche dalla versione installata, senza richieste di file.
import helicopterUrl from '@/assets/models/helicopter.glb?inline'
import { hanging } from '@/field/delivery'
import { wornMaterial } from '../surfaces'
import { hazed } from './haze'

/* ============================================================================
 * Elicotteri da trasporto a due rotori in tandem
 * Il modello è del progetto (`tools/modelli/blender/veicoli.py`), rimpicciolito: un
 * mech lo portano in quattro, uno per golfare, e un quinto recupera il pilota
 * espulso. Le pale sono pezzi del modello che girano davvero attorno ai loro
 * mozzi, in versi opposti; un disco sfumato sopra dà l'impressione della
 * velocità. Il muso si abbassa quando la macchina accelera e si alza quando
 * frena; a bassa quota il flusso dei rotori spazza la polvere della piazzola.
 * ========================================================================== */

/** Lunghezza della fusoliera nella scena, unità: poco più dell'altezza di un mech. */
const FUSELAGE = 5.6
/** Misure del modello, metri: lunghezza, centro, mozzi e raggio delle pale. */
const MODEL = {
  length: 16.3,
  centre: [0, 1.9, 0] as Vec3,
  frontHub: [0, 4.35, 5.5] as Vec3,
  rearHub: [0, 5.4, -5.75] as Vec3,
  /** Quota del disco sfumato sopra ogni mozzo. */
  frontDisc: 4.7,
  rearDisc: 5.75,
  radius: 8.9
}
const SCALE = FUSELAGE / MODEL.length
/** Raggio del rotore nella scena. */
const ROTOR_RADIUS = MODEL.radius * SCALE
/** Il gancio sotto la pancia, rispetto al centro della fusoliera. */
const HOOK_DROP = (MODEL.centre[1] + 0.1) * SCALE
/** Giri delle pale, rad/s: abbastanza piano da vederle passare. */
const ROTOR_SPEED = 17
/** Secondi in cui gli elicotteri si allontanano dopo lo sgancio. */
const DEPARTURE_SECONDS = 34
/** Ripartenza: accelerazione e velocità di crociera, unità al secondo (circa 330 km/h). Lontani si perdono nella foschia (`haze.ts`). */
const LEAVE = { accel: 1.5, cruise: 28 }
/** Sotto questa quota il flusso solleva polvere. */
const WASH_HEIGHT = 34
/**
 * Formazione dello sgancio: quattro macchine ai vertici di un rettangolo sopra il mech,
 * abbastanza larghe da non toccarsi con le pale. [di lato, in avanti], unità.
 */
const FORMATION: Array<[number, number]> = [
  [-3.7, -5.5],
  [3.7, -5.5],
  [-3.7, 5.5],
  [3.7, 5.5]
]

useGLTF.preload(helicopterUrl)

const HULL_MATERIAL = hazed(wornMaterial(1, 0.1))
const CABLE_MATERIAL = hazed(new THREE.MeshStandardMaterial({ color: '#1a1b1c', roughness: 0.6, metalness: 0.5 }))
let discMaterial: THREE.MeshBasicMaterial | null = null
const getDiscMaterial = () => (discMaterial ??= hazed(new THREE.MeshBasicMaterial({ map: getBlur(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 })))

let blurTexture: THREE.CanvasTexture | null = null

/** Le pale in moto: tre ventagli sfumati, più densi verso la punta. */
function getBlur(): THREE.CanvasTexture {
  if (blurTexture) return blurTexture
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const image = ctx.createImageData(size, size)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5
        const dy = (y + 0.5) / size - 0.5
        const radius = Math.hypot(dx, dy) * 2
        if (radius > 1 || radius < 0.08) continue
        const sector = (((Math.atan2(dy, dx) / (Math.PI * 2)) * 3 + 3) % 1) ** 2.2
        const i = (y * size + x) * 4
        // Un cerchio chiaro in punta: le estremità delle pale sono verniciate.
        const tip = radius > 0.955 && radius < 0.985
        image.data[i] = tip ? 190 : 22
        image.data[i + 1] = tip ? 170 : 23
        image.data[i + 2] = tip ? 90 : 22
        image.data[i + 3] = (tip ? 70 : 26 + sector * 78) * Math.min(1, (1 - radius) * 30)
      }
    }
    ctx.putImageData(image, 0, 0)
  }
  blurTexture = new THREE.CanvasTexture(canvas)
  blurTexture.colorSpace = THREE.SRGBColorSpace
  return blurTexture
}

interface Machine {
  root: THREE.Group
  front: THREE.Object3D
  rear: THREE.Object3D
}

/** Una copia del modello pronta a volare: centrata sulla fusoliera, alla scala della scena. I rotori hanno l'origine nel mozzo. */
function buildHelicopter(source: THREE.Object3D): Machine {
  const root = new THREE.Group()
  root.scale.setScalar(SCALE)
  const model = source.clone(true)
  model.position.set(-MODEL.centre[0], -MODEL.centre[1], -MODEL.centre[2])
  root.add(model)
  const rotor = (name: string, hub: Vec3): THREE.Object3D => {
    const node = model.getObjectByName(name)
    if (!node) throw new Error(`Manca il nodo ${name} nell'elicottero`)
    node.position.set(...hub)
    return node
  }
  root.traverse((object) => {
    object.castShadow = true
    if (object instanceof THREE.Mesh) object.material = HULL_MATERIAL
  })
  return { root, front: rotor('rotor-front', MODEL.frontHub), rear: rotor('rotor-rear', MODEL.rearHub) }
}

/** Un elicottero: il modello, i due rotori che girano e i dischi sfumati. */
function HelicopterModel({ phase = 0 }: { phase?: number }) {
  const { scene } = useGLTF(helicopterUrl)
  const machine = useMemo(() => buildHelicopter(scene), [scene])
  const discs = useRef<Array<THREE.Mesh | null>>([])
  useEffect(() => {
    machine.front.rotation.y = phase
    machine.rear.rotation.y = phase + Math.PI / 3
  }, [machine, phase])
  useFrame((_, delta) => {
    const step = ROTOR_SPEED * Math.min(delta, 0.05)
    // Rotori in tandem: girano in versi opposti, così la macchina non ruota su se stessa.
    machine.front.rotation.y += step
    machine.rear.rotation.y -= step
    // Il ventaglio gira piano: è l'impressione che lascia la pala, non la pala.
    discs.current.forEach((disc, index) => {
      if (disc) disc.rotation.z += 3.1 * delta * (index === 0 ? 1 : -1)
    })
  })
  const disc = (index: number, hub: Vec3, height: number) => (
    <mesh
      ref={(node) => (discs.current[index] = node)}
      position={[(hub[0] - MODEL.centre[0]) * SCALE, (height - MODEL.centre[1]) * SCALE, (hub[2] - MODEL.centre[2]) * SCALE]}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={7}
      material={getDiscMaterial()}
    >
      <circleGeometry args={[ROTOR_RADIUS, 40]} />
    </mesh>
  )
  return (
    <>
      <primitive object={machine.root} />
      {disc(0, MODEL.frontHub, MODEL.frontDisc)}
      {disc(1, MODEL.rearHub, MODEL.rearDisc)}
    </>
  )
}

/** Assetto di una macchina in volo: beccheggio e rollio vengono dall'accelerazione che ha davvero. */
interface Attitude {
  last: THREE.Vector3
  velocity: THREE.Vector3
  before: THREE.Vector3
  pitch: number
  roll: number
  fresh: number
}

function createAttitude(): Attitude {
  return { last: new THREE.Vector3(), velocity: new THREE.Vector3(), before: new THREE.Vector3(), pitch: 0, roll: 0, fresh: 0 }
}

/** Aggiorna l'assetto dal moto del nodo e lo applica: il rotore tira dove la macchina accelera. */
function fly(node: THREE.Object3D, attitude: Attitude, yaw: number, delta: number, time: number, seed: number): void {
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  attitude.velocity.subVectors(node.position, attitude.last).divideScalar(delta)
  attitude.last.copy(node.position)
  attitude.fresh += 1
  if (attitude.fresh > 2 && attitude.velocity.lengthSq() < 10_000) {
    const ax = (attitude.velocity.x - attitude.before.x) / delta
    const az = (attitude.velocity.z - attitude.before.z) / delta
    const forward = THREE.MathUtils.clamp(ax * sin + az * cos, -9, 9)
    const side = THREE.MathUtils.clamp(ax * cos - az * sin, -9, 9)
    const cruise = attitude.velocity.x * sin + attitude.velocity.z * cos
    const ease = 1 - Math.exp(-delta * 1.7)
    attitude.pitch += (THREE.MathUtils.clamp(forward * 0.032 + cruise * 0.0022, -0.28, 0.3) - attitude.pitch) * ease
    attitude.roll += (THREE.MathUtils.clamp(-side * 0.05, -0.3, 0.3) - attitude.roll) * ease
  }
  attitude.before.copy(attitude.velocity)
  node.rotation.set(attitude.pitch + Math.sin(time * 0.9 + seed) * 0.01, yaw, attitude.roll + Math.sin(time * 0.61 + seed * 2) * 0.014, 'YXZ')
}

/** Un cavo teso fra due punti del mondo, aggiornato a ogni fotogramma. */
function Cable({ cable }: { cable: { from: THREE.Vector3; to: THREE.Vector3 } }) {
  const ref = useRef<THREE.Mesh>(null)
  const scratch = useMemo(() => ({ up: new THREE.Vector3(0, 1, 0), direction: new THREE.Vector3() }), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const { up, direction } = scratch
    direction.subVectors(cable.to, cable.from)
    const length = direction.length()
    mesh.position.copy(cable.from).addScaledVector(direction, 0.5)
    mesh.scale.set(1, Math.max(0.01, length), 1)
    mesh.quaternion.setFromUnitVectors(up, direction.normalize())
  })
  return (
    <mesh ref={ref} material={CABLE_MATERIAL}>
      <cylinderGeometry args={[0.035, 0.035, 1, 6]} />
    </mesh>
  )
}

/**
 * La ripartenza, `t` secondi dopo lo sgancio: alleggeriti di colpo salgono, poi abbassano il muso, prendono
 * velocità e se ne vanno aprendo la formazione. Scrive in `pose` lo spostamento dal punto di sgancio.
 */
function leave(t: number, yaw: number, pose: THREE.Vector3): { climb: number; spread: number } {
  const run = Math.max(0, t - 1.2)
  const ramp = LEAVE.cruise / (2 * LEAVE.accel)
  const along = run < ramp ? LEAVE.accel * run * run : LEAVE.accel * ramp * ramp + LEAVE.cruise * (run - ramp)
  pose.set(Math.sin(yaw) * along, run * 2.4, Math.cos(yaw) * along)
  return { climb: 3.2 * (1 - Math.exp(-t * 1.6)), spread: 1 + Math.min(run, 12) * 0.35 }
}

/** Il convoglio dei mech ostili più vicino alla camera, per il rumore dei rotori. */
let nearestCarrier: Vec3 | null = null

/**
 * Elicotteri dello sgancio: quattro, in formazione sopra il mech, un cavo ciascuno a un
 * golfare del ponte. Seguono la traiettoria del carico (`dropPose`): arrivano, si fermano
 * sulla piazzola, lo calano e, a cavi sganciati, riprendono quota e se ne vanno aprendosi.
 */
export function Helicopter() {
  const phase = useFieldStore((state) => state.phase)
  const activeBay = useHangarStore((state) => state.activeBay)
  const groups = useRef<Array<THREE.Group | null>>([])
  const cablesGroup = useRef<THREE.Group>(null)
  const cables = useMemo(() => FORMATION.map(() => ({ from: new THREE.Vector3(), to: new THREE.Vector3() })), [])
  const attitudes = useMemo(() => FORMATION.map(createAttitude), [])
  const flight = useMemo(() => ({ pose: new THREE.Vector3(), centre: new THREE.Vector3(), releasedAt: -1, wash: 0 }), [])

  useEffect(() => () => sound.setRotor(null), [])

  useFrame((_, rawDelta) => {
    if (rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.1)
    const layout = getBayLayout(activeBay)
    const rig = field.playerRig
    const mechHeight = rig?.height ?? 6
    const { pose, centre } = flight
    const sin = Math.sin(layout.yaw)
    const cos = Math.cos(layout.yaw)
    const time = field.time
    let spread = 1
    let climb = 0
    if (phase === 'drop') {
      flight.releasedAt = -1
      dropPose(field.drop.progress, layout.yaw, pose)
    } else {
      if (flight.releasedAt < 0) flight.releasedAt = time
      const t = time - flight.releasedAt
      const gone = leave(t, layout.yaw, pose)
      climb = gone.climb
      spread = gone.spread
    }
    centre.set(layout.position[0] + pose.x, pose.y + mechHeight + CABLE_LENGTH + HOOK_DROP + climb, layout.position[2] + pose.z)

    const away = flight.releasedAt >= 0 ? time - flight.releasedAt : 0
    const flying = phase === 'drop' || away < DEPARTURE_SECONDS
    if (cablesGroup.current) cablesGroup.current.visible = flying
    // Durante un'espulsione il rumore dei rotori è quello dell'elicottero di recupero.
    if (flying || !field.eject.active) sound.setRotor(flying && (phase === 'drop' || away < 12) ? (centre.toArray() as Vec3) : nearestCarrier)

    // I golfari sul ponte del mech appeso, oscillazioni comprese (`field.drop.hoist`).
    const lugX = (rig?.hull.width ?? 2) * 0.36
    const lugZ = (rig?.hull.depth ?? 1.2) * 0.3
    const lugY = rig?.hull.deckY ?? mechHeight - 0.9
    FORMATION.forEach(([aside, ahead], index) => {
      const node = groups.current[index]
      if (!node) return
      node.visible = flying
      if (!flying) return
      // In volo stazionario nessuna macchina è mai ferma, e ognuna si muove per conto suo.
      const drift = phase === 'drop' ? 0.12 : 0.05
      const x = aside * spread
      const z = ahead * spread
      node.position.set(
        centre.x + x * cos + z * sin + Math.sin(time * 0.7 + index * 1.9) * drift,
        centre.y + Math.sin(time * 1.1 + index * 2.3) * drift * 0.7,
        centre.z - x * sin + z * cos + Math.cos(time * 0.53 + index * 1.3) * drift
      )
      fly(node, attitudes[index], layout.yaw, delta, time, index)

      const cable = cables[index]
      cable.from.set(node.position.x, node.position.y - HOOK_DROP, node.position.z)
      if (phase === 'drop') {
        cable.to.set(Math.sign(aside) * lugX, lugY, Math.sign(ahead) * lugZ).applyMatrix4(field.drop.hoist)
      } else {
        // Sganciato, il cavo pende e resta indietro mentre la macchina accelera.
        const trail = Math.min(0.9, away * 0.12)
        const swing = Math.sin(time * 2.3 + index) * 0.25
        cable.to.set(cable.from.x - sin * trail * CABLE_LENGTH + swing, cable.from.y - CABLE_LENGTH * 0.8 * (1 - trail * 0.3), cable.from.z - cos * trail * CABLE_LENGTH + swing)
      }
    })

    // Flusso dei rotori: più sono bassi, più polvere scappa dalla piazzola.
    flight.wash -= delta
    if (flying && centre.y < WASH_HEIGHT && flight.wash <= 0) {
      flight.wash = 0.045
      spawnWash(centre, 1 - centre.y / WASH_HEIGHT)
    }
    // Priorità −1: prima dei cavi, che in questo fotogramma devono trovare gli estremi già aggiornati.
  }, -1)

  if (phase === 'idle') return null
  return (
    <>
      {FORMATION.map((_, index) => (
        <group key={index} ref={(node) => (groups.current[index] = node)} name={index === 0 ? 'helicopter' : `helicopter-${index}`}>
          <HelicopterModel phase={index * 0.7} />
        </group>
      ))}
      <group ref={cablesGroup}>
        {cables.map((cable, index) => (
          <Cable key={index} cable={cable} />
        ))}
      </group>
    </>
  )
}

/** Un convoglio: le macchine attorno a un mech ostile, e quando e dove l'hanno lasciato. */
interface Convoy {
  enemy: EnemyState
  attitudes: Attitude[]
  /** Istante dello sgancio; −1 finché il mech è appeso, `null` se nessuno l'ha portato qui. */
  releasedAt: number | null
  from: THREE.Vector3
  yaw: number
  wash: number
}

/**
 * Elicotteri che portano i mech ostili: per ognuno la formazione del pilota, ridotta a due macchine se i mech sono
 * tanti. Tutti uguali, quindi mesh a istanze: una chiamata di disegno per pezzo, quanti che siano.
 */
export function Carriers() {
  const phase = useFieldStore((state) => state.phase)
  const roster = useFieldStore((state) => state.roster)
  if (phase === 'idle' || field.enemies.length === 0) return null
  return <Convoys key={`${roster}-${field.enemies.length}`} />
}

function Convoys() {
  const { scene } = useGLTF(helicopterUrl)
  const fleet = useMemo(() => {
    const formation = field.enemies.length > 3 ? FORMATION.filter((_, index) => index % 3 === 0) : FORMATION
    const machine = buildHelicopter(scene)
    const disc = new THREE.CircleGeometry(ROTOR_RADIUS / SCALE, 40)
    for (const [hub, height] of [[MODEL.frontHub, MODEL.frontDisc], [MODEL.rearHub, MODEL.rearDisc]] as const) {
      const mesh = new THREE.Mesh(disc, getDiscMaterial())
      mesh.position.set(hub[0] - MODEL.centre[0], height - MODEL.centre[1], hub[2] - MODEL.centre[2])
      mesh.rotation.x = -Math.PI / 2
      mesh.renderOrder = 7
      machine.root.add(mesh)
    }
    const count = field.enemies.length * formation.length
    const parts: Array<{ source: THREE.Mesh; copies: THREE.InstancedMesh }> = []
    machine.root.traverse((object) => {
      const source = object as THREE.Mesh
      if (source.isMesh) parts.push({ source, copies: new THREE.InstancedMesh(source.geometry, source.material, count) })
    })
    const cables = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), CABLE_MATERIAL, count)
    for (const mesh of [...parts.map(({ copies }) => copies), cables]) mesh.frustumCulled = false
    for (const { source, copies } of parts) copies.renderOrder = source.renderOrder
    const convoys = field.enemies.map((enemy): Convoy => ({ enemy, attitudes: formation.map(createAttitude), releasedAt: enemy.position.y > 0 ? -1 : null, from: enemy.position.clone(), yaw: enemy.heading, wash: 0 }))
    return { formation, machine, disc, parts, cables, convoys }
  }, [scene])
  const scratch = useMemo(() => ({ node: new THREE.Object3D(), pose: new THREE.Vector3(), centre: new THREE.Vector3(), out: new THREE.Matrix4(), from: new THREE.Vector3(), to: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), turn: new THREE.Quaternion(), size: new THREE.Vector3() }), [])

  useEffect(
    () => () => {
      nearestCarrier = null
      fleet.disc.dispose()
      fleet.cables.geometry.dispose()
      for (const mesh of [...fleet.parts.map(({ copies }) => copies), fleet.cables]) mesh.dispose()
    },
    [fleet]
  )

  // Priorità −2: prima di `Helicopter`, che legge il convoglio più vicino per il rumore.
  useFrame(({ camera }, rawDelta) => {
    if (rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.1)
    const { formation, machine, parts, cables, convoys } = fleet
    const { node, pose, centre, out, from, to, up, turn, size } = scratch
    const time = field.time
    machine.front.rotation.y = time * ROTOR_SPEED
    machine.rear.rotation.y = Math.PI / 3 - time * ROTOR_SPEED
    machine.root.updateMatrixWorld(true)
    let shown = 0
    let closest = 150
    nearestCarrier = null
    for (const convoy of convoys) {
      const { enemy, attitudes } = convoy
      if (convoy.releasedAt === null) continue
      const hung = enemy.alive && (hanging(enemy) || enemy.position.y > 0.02)
      if (hung) {
        convoy.from.copy(enemy.position)
        convoy.yaw = enemy.heading
      } else if (convoy.releasedAt < 0) convoy.releasedAt = time
      const away = hung ? 0 : time - convoy.releasedAt
      if (away > DEPARTURE_SECONDS) continue
      const rig = field.enemyRigs.get(enemy.id)
      const gone = hung ? { climb: 0, spread: 1 } : leave(away, convoy.yaw, pose)
      if (hung) pose.set(0, 0, 0)
      centre.copy(convoy.from).add(pose)
      centre.y += (rig?.height ?? 6) + CABLE_LENGTH + HOOK_DROP + gone.climb
      const near = centre.distanceTo(camera.position)
      if (near < closest) {
        closest = near
        nearestCarrier = centre.toArray() as Vec3
      }
      const sin = Math.sin(convoy.yaw)
      const cos = Math.cos(convoy.yaw)
      formation.forEach(([aside, ahead], index) => {
        const x = aside * gone.spread
        const z = ahead * gone.spread
        const seed = enemy.id * 1.7 + index
        node.position.set(centre.x + x * cos + z * sin + Math.sin(time * 0.7 + seed * 1.9) * 0.12, centre.y + Math.sin(time * 1.1 + seed * 2.3) * 0.08, centre.z - x * sin + z * cos + Math.cos(time * 0.53 + seed * 1.3) * 0.12)
        fly(node, attitudes[index], convoy.yaw, delta, time, seed)
        node.updateMatrix()
        for (const { source, copies } of parts) copies.setMatrixAt(shown, out.multiplyMatrices(node.matrix, source.matrixWorld))
        from.set(node.position.x, node.position.y - HOOK_DROP, node.position.z)
        if (hung) {
          const lugX = Math.sign(aside) * (rig?.hull.width ?? 2) * 0.36
          const lugZ = Math.sign(ahead) * (rig?.hull.depth ?? 1.2) * 0.3
          to.set(enemy.position.x + lugX * cos + lugZ * sin, enemy.position.y + (rig?.hull.deckY ?? 5), enemy.position.z - lugX * sin + lugZ * cos)
        } else {
          const trail = Math.min(0.9, away * 0.12)
          to.set(from.x - sin * trail * CABLE_LENGTH, from.y - CABLE_LENGTH * 0.8 * (1 - trail * 0.3), from.z - cos * trail * CABLE_LENGTH)
        }
        pose.subVectors(to, from)
        const length = Math.max(0.01, pose.length())
        cables.setMatrixAt(shown, out.compose(from.addScaledVector(pose, 0.5), turn.setFromUnitVectors(up, pose.divideScalar(length)), size.set(1, length, 1)))
        shown += 1
      })
      convoy.wash -= delta
      if (centre.y < WASH_HEIGHT && near < 150 && convoy.wash <= 0) {
        convoy.wash = 0.07
        spawnWash(centre, 1 - centre.y / WASH_HEIGHT)
      }
    }
    for (const mesh of [...parts.map(({ copies }) => copies), cables]) {
      mesh.count = shown
      mesh.visible = shown > 0
      mesh.instanceMatrix.needsUpdate = true
    }
  }, -2)

  return (
    <group name="carriers">
      {fleet.parts.map(({ copies }, index) => (
        <primitive key={index} object={copies} />
      ))}
      <primitive object={fleet.cables} />
    </group>
  )
}

/**
 * Elicottero di recupero del pilota espulso: la stessa macchina dello sgancio.
 * Arriva da lontano, si ferma sopra il paracadute, cala il verricello e porta
 * via il pilota. La traiettoria è in `field.eject` (vedi `field/ejection.ts`).
 */
export function RescueHelicopter() {
  const phase = useFieldStore((state) => state.phase)
  const group = useRef<THREE.Group>(null)
  const winch = useRef<THREE.Group>(null)
  const cable = useMemo(() => ({ from: new THREE.Vector3(), to: new THREE.Vector3() }), [])
  const attitude = useMemo(createAttitude, [])

  useEffect(() => () => sound.setRotor(null), [])

  useFrame((_, rawDelta) => {
    const node = group.current
    if (!node || rawDelta <= 0) return
    const delta = Math.min(rawDelta, 0.1)
    const eject = field.eject
    const t = field.time - eject.at
    const shown = eject.active && t > EJECTION.heliAppears
    node.visible = shown
    if (winch.current) winch.current.visible = shown && t > EJECTION.heliArrives
    if (!shown) {
      attitude.fresh = 0
      return
    }
    const time = field.time
    node.position.set(eject.heli.x + Math.sin(time * 0.7) * 0.12, eject.heli.y + Math.sin(time * 1.1) * 0.08, eject.heli.z + Math.cos(time * 0.53) * 0.12)
    sound.setRotor(node.position.toArray() as Vec3)
    fly(node, attitude, eject.heliYaw, delta, time, 0)

    // Verricello: dalla pancia dell'elicottero al pilota; prima dell'aggancio scende verso di lui.
    cable.from.set(node.position.x, node.position.y - HOOK_DROP, node.position.z)
    const reach = THREE.MathUtils.smoothstep(t, EJECTION.heliArrives, EJECTION.winchStarts)
    cable.to.set(eject.pilot.x, eject.pilot.y + 0.75, eject.pilot.z).lerp(cable.from, 1 - reach)
    // Priorità −1: prima dei cavi, che in questo fotogramma devono trovare gli estremi già aggiornati.
  }, -1)

  if (phase !== 'ejecting' && phase !== 'over') return null
  return (
    <>
      <group ref={group} name="rescue-helicopter" visible={false}>
        <HelicopterModel />
      </group>
      <group ref={winch} visible={false}>
        <Cable cable={cable} />
      </group>
    </>
  )
}
