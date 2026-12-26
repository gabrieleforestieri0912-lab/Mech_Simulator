import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, useRapier } from '@react-three/rapier'
import { useGLTF } from '@react-three/drei'
import kitUrl from '@/assets/models/arredi.glb?inline'
import tankUrl from '@/assets/models/hovertank.glb?inline'
import { WORLD_SCALE } from '@/lib/scale'
import industryUrl from '@/assets/models/industry.glb?inline'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { BLOCK_PITCH, CAR_MODELS, FACADE_TILE, MAP_HALF, projectFacadeUvs, targetSolids, type BlockGeometry, type CarSpot, type TankSpot } from '@/field/fieldMap'
import { destruction, useDestruction, type StructureChange } from '@/field/destruction'
import { field, fieldLayout, mapCentre, useFieldStore, type MapId } from '@/field/fieldState'
import { spawnDebris, spawnPuffs } from '@/field/effects'
import { wettable } from '@/lib/weather'
import { drawingHeld, useBootStore } from '@/store/useBootStore'
import type { BayId } from '@/types/mecha'
import type { Collider } from '@dimforge/rapier3d-compat'
import { movingSolids } from '@/field/fleet'
import { colliderSpec, fieldSolids, PropWindow, type FieldSolids, type SolidBox } from '@/field/solids'
import { PROP_GROUPS, RANGE_TARGET_GROUPS, WORLD_GROUPS } from '../mecha/collision'
import { hideSolids, mergeSolids } from '../staticGeometry'
import { useQualityStore, type QualityTier } from '@/store/useQualityStore'
import { useFacadeMaterial } from './facadeTextures'
import { useGroundMaterial } from './groundMaterial'
import { buildGroundGeometry } from './groundTextures'
import { wornMaterial } from '../surfaces'
import { Buildings } from './Buildings'
import { KIT_MATERIAL, kitGeometry, withModels, type Kit } from './kit'
import { carVariants, FAR, mergeCars, paintFor, placeHash, type CarPlacement } from './vehicles'

/* ============================================================================
 * Mappa del campo di prova, disegnata e solida
 * Quattro isolati vicini = due mesh (facciate con la texture delle finestre,
 * allestimento con i modelli di Blender): la scheda video scarta quelli fuori inquadratura, e
 * alla CPU costano un terzo di un disegno per isolato. Gli
 * edifici hanno collider a parallelepipedo; i bersagli sono corpi propri,
 * riconosciuti dai proiettili dall'etichetta `target`.
 * ========================================================================== */


interface BlockMeshes {
  /** Il gruppo di isolati in cui sta: tutti i suoi isolati condividono le due geometrie. */
  chunk: number
  facades: THREE.BufferGeometry
  props: THREE.BufferGeometry
  /** Primo solido di questo isolato in ognuna delle due. */
  facadeFrom: number
  propFrom: number
}

/** Lato di un gruppo: due isolati. Il perimetro, centrato sull'origine, fa gruppo a sé. */
const CHUNK = BLOCK_PITCH * 2
const chunkKey = (block: BlockGeometry, edge: boolean): string => (edge ? 'perimetro' : `${Math.floor((block.x + MAP_HALF) / CHUNK)},${Math.floor((block.z + MAP_HALF) / CHUNK)}`)

/** Gli indici degli isolati di ogni gruppo. */
function chunksOf(blocks: BlockGeometry[]): number[][] {
  const chunks = new Map<string, number[]>()
  blocks.forEach((block, index) => {
    const key = chunkKey(block, index === blocks.length - 1)
    chunks.set(key, [...(chunks.get(key) ?? []), index])
  })
  return [...chunks.values()]
}

const meshCache: Partial<Record<`${MapId}-${QualityTier}`, BlockMeshes[]>> = {}

function blockMeshes(map: MapId, kit: Kit, tier: QualityTier): BlockMeshes[] {
  const known = meshCache[`${map}-${tier}`]
  if (known) return known
  const { blocks } = fieldLayout()
  const meshes: BlockMeshes[] = []
  chunksOf(blocks).forEach((members, chunk) => {
    const facades = projectFacadeUvs(mergeSolids(members.flatMap((index) => blocks[index].facades)))
    const props = mergeSolids(withModels(kit, members.flatMap((index) => blocks[index].props), tier === 'low'))
    let facadeFrom = 0
    let propFrom = 0
    for (const index of members) {
      meshes[index] = { chunk, facades, props, facadeFrom, propFrom }
      facadeFrom += blocks[index].facades.length
      propFrom += blocks[index].props.length
    }
  })
  return (meshCache[`${map}-${tier}`] = meshes)
}

interface FieldMapProps {
  bayId: BayId
  visible: boolean
  /** In missione: collider di edifici e bersagli attivi. */
  solid: boolean
}

export function FieldMap({ bayId, visible, solid }: FieldMapProps) {
  const pad = useFieldStore((state) => state.pad)
  const centre = mapCentre(bayId, pad)
  const mapId = useFieldStore((state) => state.map)
  const map = fieldLayout()
  // Auto, chioschi, tralicci, casse e cisterne: solidi per il mech come i palazzi, da un elenco solo con quello del pilota.
  const propSolids = useMemo(() => fieldSolids(fieldLayout()), [mapId])
  // Gli edifici crollati non hanno più collider: ci si passa sopra.
  const down = useDestruction((state) => state.down)
  const ground = useMemo(() => buildGroundGeometry(MAP_HALF * 2 + 80), [])
  const groundMaterial = useGroundMaterial(mapId)
  // Tre fotogrammi visibili all'avvio caricano i buffer dietro la copertina, appena si torna a disegnare.
  const carsIn = useBootStore((state) => state.mounted > 4)
  const [warm, setWarm] = useState(true)
  const drawn = useRef(0)
  useFrame(() => {
    if (!warm || drawingHeld(useBootStore.getState().stage)) return
    drawn.current += 1
    if (drawn.current > 3) setWarm(false)
  })
  useEffect(
    () => () => {
      ground.dispose()
    },
    [ground]
  )

  return (
    <group position={[centre.x, 0, centre.z]} visible={visible || warm}>
      <mesh geometry={ground} material={groundMaterial} position={[0, 0.002, 0]} receiveShadow renderOrder={3} />
      <Suspense fallback={null}>
        <Town mapId={mapId} visible={visible || warm} centre={centre} />
        {carsIn && <AbandonedCars mapId={mapId} visible={visible || warm} centre={centre} />}
        <ParkedTanks tanks={map.tanks} />
        <Industry sites={map.industry} />
      </Suspense>
      {solid && (
        <RigidBody type="fixed" colliders={false}>
          {map.footprints.map((print, index) => down.has(index) ? null : (
            <CuboidCollider
              key={index}
              args={[print.w / 2, print.h / 2, print.d / 2]}
              position={[print.x, print.h / 2, print.z]}
              rotation={[0, print.yaw, 0]}
              collisionGroups={WORLD_GROUPS}
              friction={0.6}
            />
          ))}
        </RigidBody>
      )}
      {solid && <PropColliders centre={centre} solids={propSolids} />}
      {solid && <VehicleColliders />}
      {solid && (
        <Suspense fallback={null}>
          <Targets />
          <Objectives />
        </Suspense>
      )}
    </group>
  )
}

useGLTF.preload(kitUrl)
const useKit = (): Kit => useGLTF(kitUrl).nodes

/** Palazzi e arredi, con i crolli e i dettagli da vicino. */
function Town({ mapId, visible, centre }: { mapId: MapId; visible: boolean; centre: { x: number; z: number } }) {
  const kit = useKit()
  // Il livello di qualità vale dall'entrata in campo: cambiare geometrie a missione in corso rialzerebbe i palazzi crollati.
  const meshes = useMemo(() => blockMeshes(mapId, kit, useQualityStore.getState().tier), [mapId, kit, visible])
  const facade = useFacadeMaterial(mapId)
  return (
    <>
      {meshes.filter((block, index) => meshes.findIndex((other) => other.chunk === block.chunk) === index).map((block) => (
        <group key={`${mapId}-${block.chunk}`}>
          <mesh geometry={block.facades} material={facade} castShadow receiveShadow renderOrder={2} />
          <mesh geometry={block.props} material={KIT_MATERIAL} castShadow receiveShadow renderOrder={1} />
        </group>
      ))}
      <Demolition meshes={meshes} />
      <Buildings mapId={mapId} painted={meshes} visible={visible} centre={centre} />
    </>
  )
}

/**
 * I collider di ciò che non è un palazzo (auto, chioschi, tralicci, casse, cisterne): un corpo fisso solo,
 * con le forme create a mano e **solo quelle vicine al mech del giocatore** (`PropWindow`). Migliaia sempre
 * presenti costavano a ogni passo fisico più di tutto il resto della scena; qui sono un centinaio, e si
 * aggiornano quando il mech cambia zona. Stanno nel gruppo che ferma il mech e non i colpi né la camera.
 */
function PropColliders({ centre, solids }: { centre: { x: number; z: number }; solids: FieldSolids }) {
  const { world, rapier } = useRapier()
  const live = useRef<{ body: ReturnType<typeof world.createRigidBody>; shapes: Map<SolidBox, Collider>; window: PropWindow } | null>(null)
  useEffect(() => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(centre.x, 0, centre.z))
    live.current = { body, shapes: new Map(), window: new PropWindow(solids) }
    return () => {
      live.current = null
      try {
        world.removeRigidBody(body)
      } catch {
        // Il mondo fisico è già stato smontato: porta via anche questo corpo.
      }
    }
  }, [world, rapier, centre.x, centre.z, solids])
  useFrame(() => {
    const state = live.current
    if (!state) return
    const { add, remove } = state.window.step(field.player.position.x - centre.x, field.player.position.z - centre.z, state.shapes)
    for (const item of remove) {
      const shape = state.shapes.get(item)
      if (shape) world.removeCollider(shape, false)
      state.shapes.delete(item)
    }
    for (const item of add) {
      const spec = colliderSpec(item)
      const desc = spec.shape === 'cuboid' ? rapier.ColliderDesc.cuboid(...spec.half) : rapier.ColliderDesc.cylinder(spec.half[1], spec.half[0])
      desc.setTranslation(...spec.centre).setRotation({ x: 0, y: Math.sin(spec.yaw / 2), z: 0, w: Math.cos(spec.yaw / 2) }).setFriction(0.6).setCollisionGroups(PROP_GROUPS)
      state.shapes.set(item, world.createCollider(desc, state.body))
    }
  })
  return null
}

/**
 * Mezzi e carri dei reparti per il mech del pilota: un corpo cinematico ciascuno, nello stesso gruppo delle auto
 * ferme. Senza, un mech ci camminerebbe attraverso.
 */
function VehicleColliders() {
  const { world, rapier } = useRapier()
  const bodies = useRef(new Map<object, ReturnType<typeof world.createRigidBody>>())
  useEffect(() => {
    const live = bodies.current
    return () => {
      try {
        for (const body of live.values()) world.removeRigidBody(body)
      } catch {
        // Il mondo fisico è già stato smontato: porta via anche questi corpi.
      }
      live.clear()
    }
  }, [world])
  useFrame(() => {
    const live = bodies.current
    const seen = new Set<object>()
    for (const { solid, vehicle, unit } of movingSolids()) {
      const owner = (vehicle ?? unit) as object
      const x = solid.x + field.centre.x
      const z = solid.z + field.centre.z
      if (Math.hypot(x - field.player.position.x, z - field.player.position.z) > 30) continue
      seen.add(owner)
      const turn = { x: 0, y: Math.sin(solid.yaw / 2), z: 0, w: Math.cos(solid.yaw / 2) }
      let body = live.get(owner)
      if (!body) {
        body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0, z).setRotation(turn))
        world.createCollider(rapier.ColliderDesc.cuboid(solid.w / 2, solid.top / 2, solid.d / 2).setTranslation(0, solid.top / 2, 0).setFriction(0.6).setCollisionGroups(PROP_GROUPS), body)
        live.set(owner, body)
      } else {
        body.setNextKinematicTranslation({ x, y: 0, z })
        body.setNextKinematicRotation(turn)
      }
    }
    for (const [owner, body] of live) {
      if (seen.has(owner)) continue
      world.removeRigidBody(body)
      live.delete(owner)
    }
  })
  return null
}

useGLTF.preload(industryUrl)

/** Gli impianti sono cemento e lamiera stinti: più scuri delle auto, che hanno vernice. */
const INDUSTRY_MATERIAL = wettable(new THREE.MeshLambertMaterial({ vertexColors: true, color: '#a49c92' }))

/**
 * Impianti abbandonati nelle piazze: il cementificio e i serbatoi del carburante. Solidi, non si demoliscono.
 */
function Industry({ sites }: { sites: Array<{ model: string; x: number; z: number; yaw: number }> }) {
  const { nodes } = useGLTF(industryUrl)
  return (
    <>
      {sites.map((site, index) => (
        <mesh key={index} geometry={(nodes[site.model] as THREE.Mesh).geometry} material={INDUSTRY_MATERIAL} position={[site.x, 0, site.z]} rotation={[0, site.yaw, 0]} castShadow receiveShadow />
      ))}
    </>
  )
}
useGLTF.preload(tankUrl)

const VEHICLE_MATERIAL = wettable(wornMaterial(WORLD_SCALE, 0.9))
const farCars: Partial<Record<MapId, FarCars[]>> = {}
/** Un'auto bruciata tiene appena un'ombra del suo colore. */
const BURNT_TONE = 0.22
/** Entro questa distanza dalla camera un isolato ha le auto intere; oltre la seconda le perde. Unità. */
const CARS_NEAR = 16
const CARS_FAR = 24

const placement = (car: CarSpot, far: boolean): CarPlacement => {
  const model = CAR_MODELS[car.model]
  return {
    model,
    variant: far ? FAR : Math.floor(placeHash(car.x, car.z, 3) * carVariants(model)),
    x: car.x,
    z: car.z,
    yaw: car.yaw,
    paint: paintFor(car.x, car.z),
    tone: car.burnt ? BURNT_TONE : 1
  }
}

/** Le auto semplici di un gruppo di isolati, e quali sono di ogni isolato. */
interface FarCars {
  geometry: THREE.BufferGeometry
  blocks: Array<{ index: number; from: number; to: number }>
}

/**
 * Auto, furgoni e pick-up abbandonati, con i modelli di `vehicles.ts`. In memoria
 * stanno tutte solo nella versione semplice, una geometria per gruppo di isolati; quelle
 * intere (vetri, ruote, carico) si costruiscono per l'isolato a cui la
 * camera si avvicina, uno per fotogramma, e si buttano quando si allontana. Sono solidi: fermano il mech (collider
 * vicini a lui, `PropColliders`) e il pilota a piedi (`solids.ts`).
 */
function AbandonedCars({ mapId, visible, centre }: { mapId: MapId; visible: boolean; centre: { x: number; z: number } }) {
  const kit = useKit()
  const group = useRef<THREE.Group>(null)
  const far = useMemo(() => {
    const { blocks } = fieldLayout()
    return (farCars[mapId] ??= chunksOf(blocks).map((members) => {
      let from = 0
      const spans = members.map((index) => ({ index, from, to: (from += blocks[index].cars.length) }))
      const geometry = mergeCars(kit, members.flatMap((index) => blocks[index].cars.map((car) => placement(car, true))))
      return { geometry, blocks: spans }
    }))
  }, [mapId, kit])
  const near = useMemo(() => new Map<number, THREE.Mesh>(), [far])

  const swap = (chunk: FarCars, block: FarCars['blocks'][number], detailed: boolean) => {
    hideSolids(chunk.geometry, block.from, block.to, detailed)
    const old = near.get(block.index)
    if (old) {
      old.removeFromParent()
      old.geometry.dispose()
      near.delete(block.index)
    }
    if (!detailed) return
    const mesh = new THREE.Mesh(mergeCars(kit, fieldLayout().blocks[block.index].cars.map((car) => placement(car, false))), VEHICLE_MATERIAL)
    mesh.receiveShadow = true
    near.set(block.index, mesh)
    group.current?.add(mesh)
  }
  useEffect(
    () => () => {
      for (const chunk of far) for (const block of chunk.blocks) if (near.has(block.index)) swap(chunk, block, false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [far, near]
  )
  useFrame(({ camera }) => {
    if (!visible) return
    const { elements } = camera.matrixWorld
    const { blocks } = fieldLayout()
    let next: { chunk: FarCars; block: FarCars['blocks'][number] } | null = null
    let nearest = CARS_NEAR
    for (const chunk of far) {
      for (const block of chunk.blocks) {
        if (block.to === block.from) continue
        const { x, z } = blocks[block.index]
        const away = (value: number) => Math.max(0, Math.abs(value) - BLOCK_PITCH / 2)
        const distance = Math.hypot(away(elements[12] - centre.x - x), away(elements[14] - centre.z - z), elements[13])
        if (near.has(block.index)) {
          if (distance > CARS_FAR) swap(chunk, block, false)
        } else if (distance < nearest) {
          nearest = distance
          next = { chunk, block }
        }
      }
    }
    if (next) swap(next.chunk, next.block, true)
  })
  return (
    <group ref={group}>
      {far.map((chunk, index) => (
        // Niente ombra proiettata: sono centinaia di auto basse, e l'ombra raddoppierebbe il loro costo.
        <mesh key={`${mapId}-cars-${index}`} geometry={chunk.geometry} material={VEHICLE_MATERIAL} receiveShadow />
      ))}
    </group>
  )
}

/**
 * Carri armati a cuscino d'aria fermi nei depositi. Sono impronte solide della mappa senza pezzi da far crollare.
 */
function ParkedTanks({ tanks }: { tanks: TankSpot[] }) {
  const { nodes } = useGLTF(tankUrl)
  const geometry = (nodes.hovertank as THREE.Mesh).geometry
  return (
    <>
      {tanks.map((tank, index) => (
        <mesh key={index} geometry={geometry} material={VEHICLE_MATERIAL} position={[tank.x, 0.35, tank.z]} rotation={[0, tank.yaw, 0]} castShadow receiveShadow />
      ))}
    </>
  )
}

/** Il drappo si deve vedere da lontano anche in ombra. */
const FLAG_MATERIAL = wettable(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#4a1c05' }))

/** Bandiera arancio sul tetto degli edifici da demolire; cade con l'edificio. */
function Objectives() {
  const kit = useKit()
  const geometry = useMemo(() => kitGeometry(kit, 'bandiera', [1 / WORLD_SCALE, 1 / WORLD_SCALE, 1 / WORLD_SCALE], new THREE.Color('#ffffff')), [kit])
  // Chi non ospita riceve gli obiettivi dopo la partenza, con lo schieramento.
  useFieldStore((state) => state.roster)
  const down = useDestruction((state) => state.down)
  return (
    <>
      {field.objectives.filter((index) => !down.has(index)).map((index) => {
        const print = fieldLayout().footprints[index]
        return (
          <mesh key={index} geometry={geometry} material={FLAG_MATERIAL} position={[print.x, print.h, print.z]} />
        )
      })}
    </>
  )
}

/** Bersagli del poligono: piastre su cavalletto, alcune su rotaia. Abbattute si coricano. */
function Targets() {
  const kit = useKit()
  const geometry = useMemo(() => mergeSolids(withModels(kit, targetSolids())), [kit])
  const groups = useRef<Array<THREE.Group | null>>([])
  const bodies = useRef<Array<{ setNextKinematicTranslation: (v: { x: number; y: number; z: number }) => void } | null>>([])

  useFrame((_, delta) => {
    // L'orologio della missione, non quello della scena: in squadra le sagome stanno nello stesso punto per tutti.
    const t = field.time
    field.targets.forEach((target, index) => {
      const group = groups.current[index]
      if (target.rail && target.alive) {
        const offset = Math.sin(t * target.rail.speed) * target.rail.amplitude
        target.position.copy(target.base)
        if (target.rail.axis === 'x') target.position.x += offset
        else target.position.z += offset
        // I corpi cinematici si muovono in coordinate del mondo.
        bodies.current[index]?.setNextKinematicTranslation({ x: target.position.x, y: 0, z: target.position.z })
      }
      if (!group) return
      group.position.set(target.position.x - field.centre.x, 0, target.position.z - field.centre.z)
      const tilt = target.alive ? 0 : -1.4
      group.rotation.x += (tilt - group.rotation.x) * (1 - Math.exp(-delta * 7.7))
    })
  })

  return (
    <>
      {field.targets.map((target, index) => (
        <group key={target.id}>
          <group ref={(node) => (groups.current[index] = node)} position={[target.base.x - field.centre.x, 0, target.base.z - field.centre.z]}>
            <mesh geometry={geometry} material={KIT_MATERIAL} castShadow receiveShadow />
          </group>
          <RigidBody
            ref={(body) => (bodies.current[index] = body)}
            type="kinematicPosition"
            colliders={false}
            position={[target.base.x - field.centre.x, 0, target.base.z - field.centre.z]}
            userData={{ kind: 'target', id: target.id }}
          >
            <CuboidCollider args={[0.7, 0.7, 0.1]} position={[0, 2.4, 0]} collisionGroups={RANGE_TARGET_GROUPS} />
          </RigidBody>
        </group>
      ))}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Palazzi che cedono                                                         */
/* -------------------------------------------------------------------------- */

/** Gravità del crollo, unità/s²: quella del mondo. Un palazzo alto ci mette due o tre secondi a venire giù. */
const FALL_GRAVITY = 9.81
/** Secondi in cui il crollo attraversa il palazzo da un lato all'altro. */
const COLLAPSE_SWEEP = 0.9
/** Ogni quanto, mentre un palazzo crolla, si alza altra polvere dalla base. */
const DUST_EVERY = 0.14

/** Un pezzo rigido del palazzo (un pannello di muro, un solaio) che cade per conto suo. */
interface Piece {
  geometry: THREE.BufferGeometry
  start: number
  count: number
  base: Float32Array
  /** Perno della rotazione: il centro della base del pezzo. */
  px: number
  py: number
  pz: number
  /** Asse orizzontale attorno a cui si rovescia, e di quanto. */
  ax: number
  az: number
  tilt: number
  /** Di quanto scende prima di fermarsi nel cumulo, e di quanto scivola in fuori. */
  sink: number
  slideX: number
  slideZ: number
  /** Secondi di caduta, e ritardo rispetto all'inizio del crollo. */
  seconds: number
  delay: number
  at: number
  landed: boolean
}

/** Vertici in cima a un muro che scendono alla quota di rottura: i piani sopra sono caduti. */
interface Break {
  geometry: THREE.BufferGeometry
  /** Indici dei vertici, quota di partenza e d'arrivo. */
  index: Int32Array
  from: Float32Array
  to: Float32Array
  at: number
  seconds: number
  /** Solo le facciate hanno le finestre da tenere in scala. */
  facade: boolean
}

/** Vertici di ogni solido di un edificio dentro le geometrie fuse del suo gruppo di isolati. */
function solidsOf(meshes: BlockMeshes[], index: number): Array<{ geometry: THREE.BufferGeometry; start: number; count: number; facade: boolean }> {
  const print = fieldLayout().footprints[index]
  const parts = print?.parts
  if (!parts) return []
  const block = meshes[parts.block]
  const solids: Array<{ geometry: THREE.BufferGeometry; start: number; count: number; facade: boolean }> = []
  for (const [geometry, span, from] of [
    [block.facades, parts.facades, block.facadeFrom],
    [block.props, parts.props, block.propFrom]
  ] as const) {
    if (!span) continue
    const starts = geometry.userData.solidStarts as Int32Array | undefined
    if (!starts) continue
    for (let solid = from + span[0]; solid < from + span[1]; solid += 1) solids.push({ geometry, start: starts[solid], count: starts[solid + 1] - starts[solid], facade: geometry === block.facades })
  }
  return solids
}

/** Estremi di un solido nella geometria: serve a sapere dov'è la sua base e quanto è alto. */
function boundsOf(array: Float32Array, start: number, count: number): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (let i = 0; i < count; i += 1) {
    const k = (start + i) * 3
    b.minX = Math.min(b.minX, array[k])
    b.maxX = Math.max(b.maxX, array[k])
    b.minY = Math.min(b.minY, array[k + 1])
    b.maxY = Math.max(b.maxY, array[k + 1])
    b.minZ = Math.min(b.minZ, array[k + 2])
    b.maxZ = Math.max(b.maxZ, array[k + 2])
  }
  return b
}

/**
 * Applica alle geometrie degli isolati i cedimenti e i crolli chiesti da
 * `destruction`. Un palazzo è fatto di pannelli di muro e solai separati, e
 * crolla come tali: ogni pezzo cade rigido con la gravità, si rovescia verso
 * dentro o verso fuori e sprofonda nel cumulo lasciando un moncone storto; il
 * crollo attraversa il palazzo da un lato all'altro in meno di un secondo. Un
 * cedimento spezza i muri a una quota irregolare: la parte sopra cade, e la
 * facciata rimasta tiene le sue finestre della giusta misura. Le posizioni
 * originali si tengono da parte e tornano a ogni nuova missione.
 */
function Demolition({ meshes }: { meshes: BlockMeshes[] }) {
  const originals = useRef(new Map<THREE.BufferGeometry, { position: Float32Array; uv: Float32Array | null }>())
  const pieces = useRef<Piece[]>([])
  const breaks = useRef<Break[]>([])
  const dustAt = useRef(0)
  const scratch = useMemo(() => ({ point: new THREE.Vector3() }), [])

  useFrame(() => {
    if (destruction.restore) {
      destruction.restore = false
      pieces.current = []
      breaks.current = []
      for (const [geometry, original] of originals.current) {
        const position = geometry.attributes.position as THREE.BufferAttribute
        ;(position.array as Float32Array).set(original.position)
        position.needsUpdate = true
        const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined
        if (uv && original.uv) {
          ;(uv.array as Float32Array).set(original.uv)
          uv.needsUpdate = true
        }
      }
    }
    if (destruction.changes.length > 0) {
      const changes = destruction.changes.splice(0)
      for (const change of changes) apply(change)
    }

    /* ---- Muri spezzati: la cima scende alla quota di rottura ---- */
    if (breaks.current.length > 0) {
      breaks.current = breaks.current.filter((entry) => {
        const tau = Math.max(0, field.time - entry.at)
        const drop = 0.5 * FALL_GRAVITY * tau * tau
        const position = entry.geometry.attributes.position as THREE.BufferAttribute
        const uv = entry.geometry.attributes.uv as THREE.BufferAttribute
        const normal = entry.geometry.attributes.normal as THREE.BufferAttribute
        const array = position.array as Float32Array
        for (let i = 0; i < entry.index.length; i += 1) {
          const vertex = entry.index[i]
          const y = Math.max(entry.to[i], entry.from[i] - drop)
          array[vertex * 3 + 1] = y
          // Le finestre non si schiacciano: la facciata è tagliata, non compressa.
          if (entry.facade && Math.abs(normal.getY(vertex)) < 0.5) uv.setY(vertex, y / FACADE_TILE[1])
        }
        position.needsUpdate = true
        if (entry.facade) uv.needsUpdate = true
        return tau < entry.seconds
      })
    }

    /* ---- Pezzi che cadono ---- */
    if (pieces.current.length === 0) return
    // L'orologio riparte da zero a ogni missione.
    if (field.time < dustAt.current) dustAt.current = 0
    const dusty = field.time - dustAt.current > DUST_EVERY
    if (dusty) dustAt.current = field.time
    const touched = new Set<THREE.BufferGeometry>()
    pieces.current = pieces.current.filter((piece) => {
      const tau = field.time - piece.at - piece.delay
      if (tau <= 0) return true
      const t = Math.min(1, tau / piece.seconds)
      const drop = Math.min(piece.sink, 0.5 * FALL_GRAVITY * tau * tau)
      // Si rovescia mentre cade, sempre più in fretta, e scivola un poco di lato.
      const angle = piece.tilt * t * t
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const { ax, az } = piece
      const array = piece.geometry.attributes.position.array as Float32Array
      for (let i = 0; i < piece.count; i += 1) {
        const x = piece.base[i * 3] - piece.px
        const y = piece.base[i * 3 + 1] - piece.py
        const z = piece.base[i * 3 + 2] - piece.pz
        // Rotazione di Rodrigues attorno all'asse orizzontale (ax, 0, az).
        const dot = (x * ax + z * az) * (1 - cos)
        const k = (piece.start + i) * 3
        array[k] = piece.px + x * cos - az * y * sin + ax * dot + piece.slideX * t
        array[k + 1] = piece.py + y * cos + (az * x - ax * z) * sin - drop
        array[k + 2] = piece.pz + z * cos + ax * y * sin + az * dot + piece.slideZ * t
      }
      touched.add(piece.geometry)
      const done = t >= 1
      if ((done && !piece.landed) || (dusty && piece.sink > 2 && Math.random() < 0.25)) {
        // Polvere e schegge dove il pezzo tocca terra.
        scratch.point.set(field.centre.x + piece.px + piece.slideX * t, 0.6, field.centre.z + piece.pz + piece.slideZ * t)
        spawnPuffs('dust', scratch.point, 1, { radius: 1.6, size: 3.2 + Math.min(4, piece.sink * 0.12), rise: 0.9, life: 9, alpha: 0.3 })
        if (done && piece.sink > 1.5) spawnDebris(scratch.point, 3, 4.5, 0.45, { up: 0.7, spread: 1.6, life: 20, mix: 'building' })
      }
      if (done) piece.landed = true
      return !done
    })
    for (const geometry of touched) (geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
  })

  const remember = (geometry: THREE.BufferGeometry) => {
    if (originals.current.has(geometry)) return
    const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined
    originals.current.set(geometry, { position: (geometry.attributes.position.array as Float32Array).slice(), uv: uv ? (uv.array as Float32Array).slice() : null })
  }

  const apply = (change: StructureChange) => {
    const print = fieldLayout().footprints[change.index]
    if (!print) return
    const solids = solidsOf(meshes, change.index)
    for (const { geometry } of solids) remember(geometry)

    if (change.kind === 'collapse' && print.kind === 'prop') {
      // Una baracca o un container accartocciati: circa un terzo dell'altezza, storti. Dipende solo dal posto, così gli spigoli restano uniti.
      for (const { geometry, start, count } of solids) {
        const position = geometry.attributes.position as THREE.BufferAttribute
        const array = position.array as Float32Array
        for (let i = 0; i < count; i += 1) {
          const k = (start + i) * 3
          const [x, y, z] = [array[k], array[k + 1], array[k + 2]]
          array[k] = x + y * 0.16 * Math.sin(z * 2.7 + y * 3.1)
          array[k + 1] = y * (0.33 + 0.17 * Math.sin(x * 2.3 + z * 1.9))
          array[k + 2] = z + y * 0.16 * Math.sin(x * 3.3 + y * 2.3)
        }
        position.needsUpdate = true
      }
      return
    }

    if (change.kind === 'crumble') {
      // I muri si spezzano a una quota diversa per pannello; ciò che sta sopra viene giù.
      for (const { geometry, start, count, facade } of solids) {
        // Un cedimento precedente ancora in corso su questo pezzo si chiude dov'è.
        breaks.current = breaks.current.filter((entry) => entry.geometry !== geometry || entry.index[0] < start || entry.index[0] >= start + count)
        pieces.current = pieces.current.filter((piece) => piece.geometry !== geometry || piece.start !== start)
        const array = geometry.attributes.position.array as Float32Array
        const bounds = boundsOf(array, start, count)
        const cut = Math.max(0.6, change.cut + (Math.random() - 0.5) * Math.min(6, print.h * 0.18))
        if (bounds.maxY <= cut + 0.05) continue
        if (bounds.minY >= cut - 0.05) {
          // Un solaio o un pezzo che stava tutto sopra la rottura: cade intero sul piano rimasto.
          pieces.current.push(pieceFor(geometry, start, count, bounds, print, change.at, { sink: bounds.minY - cut + (bounds.maxY - bounds.minY) * 0.5, tilt: (Math.random() - 0.5) * 0.5, delay: Math.random() * 0.25 }))
          continue
        }
        const index: number[] = []
        const from: number[] = []
        const to: number[] = []
        for (let i = 0; i < count; i += 1) {
          const y = array[(start + i) * 3 + 1]
          if (y <= cut) continue
          index.push(start + i)
          from.push(y)
          // Bordo rotto: ogni spigolo si ferma a un'altezza sua.
          to.push(cut - Math.random() * Math.min(2.4, cut * 0.25))
        }
        const fall = Math.max(...from) - Math.min(...to)
        breaks.current.push({ geometry, index: Int32Array.from(index), from: Float32Array.from(from), to: Float32Array.from(to), at: change.at + Math.random() * 0.2, seconds: Math.sqrt((2 * fall) / FALL_GRAVITY) + 0.25, facade })
      }
      return
    }

    // Crollo: l'onda parte da un lato a caso e attraversa il palazzo.
    const heading = Math.random() * Math.PI * 2
    const ux = Math.cos(heading)
    const uz = Math.sin(heading)
    const reach = Math.max(1, (Math.abs(ux) * print.w + Math.abs(uz) * print.d) / 2)
    // Un cedimento ancora in corso si chiude dov'è: da qui i pezzi cadono interi.
    breaks.current = breaks.current.filter((entry) => !solids.some((solid) => solid.geometry === entry.geometry && entry.index[0] >= solid.start && entry.index[0] < solid.start + solid.count))
    pieces.current = pieces.current.filter((piece) => !solids.some((solid) => solid.geometry === piece.geometry && solid.start === piece.start))
    for (const { geometry, start, count } of solids) {
      const bounds = boundsOf(geometry.attributes.position.array as Float32Array, start, count)
      const cx = (bounds.minX + bounds.maxX) / 2
      const cz = (bounds.minZ + bounds.maxZ) / 2
      const across = ((cx - print.x) * ux + (cz - print.z) * uz) / reach
      pieces.current.push(pieceFor(geometry, start, count, bounds, print, change.at, { delay: (across * 0.5 + 0.5) * COLLAPSE_SWEEP + Math.random() * 0.18 }))
    }
  }

  return null
}

/**
 * Prepara la caduta di un solido. Senza indicazioni, sprofonda fino a lasciare un moncone
 * basso e si rovescia: i muri esterni per lo più verso l'interno, come in un crollo vero.
 */
function pieceFor(
  geometry: THREE.BufferGeometry,
  start: number,
  count: number,
  bounds: ReturnType<typeof boundsOf>,
  print: { x: number; z: number; w: number; d: number },
  at: number,
  options: { sink?: number; tilt?: number; delay?: number }
): Piece {
  const array = geometry.attributes.position.array as Float32Array
  const px = (bounds.minX + bounds.maxX) / 2
  const pz = (bounds.minZ + bounds.maxZ) / 2
  const height = bounds.maxY - bounds.minY
  // Direzione dal centro del palazzo al pezzo: l'asse del rovesciamento le sta di traverso.
  let rx = px - print.x
  let rz = pz - print.z
  const radial = Math.hypot(rx, rz)
  const twist = (Math.random() - 0.5) * 1.1
  if (radial < 0.3) {
    rx = Math.cos(twist * 6)
    rz = Math.sin(twist * 6)
  } else {
    const cos = Math.cos(twist)
    const sin = Math.sin(twist)
    ;[rx, rz] = [(rx * cos - rz * sin) / radial, (rx * sin + rz * cos) / radial]
  }
  // Tre pezzi su quattro cadono verso l'interno, gli altri si aprono sulla strada.
  const outward = Math.random() < 0.28 ? 1 : -1
  // Un solaio è largo e sottile: cade quasi piatto. Un muro è alto e si rovescia.
  const flat = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) > height * 2 && Math.min(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) > height
  const lean = flat ? 0.03 + Math.random() * 0.1 : 0.18 + Math.random() * 0.6
  const tilt = options.tilt !== undefined ? (flat ? Math.sign(options.tilt || 1) * lean : options.tilt) : outward * lean
  // Moncone che resta fuori dal cumulo: basso, e più alto per i palazzi alti.
  const stub = Math.min(height, 0.35 + Math.random() * Math.random() * (1 + height * 0.07))
  const sink = options.sink ?? Math.max(0, bounds.minY + height * Math.cos(tilt) - stub)
  const slide = (tilt > 0 ? 1 : -0.4) * Math.min(2.5, height * 0.05) * Math.random()
  return {
    geometry,
    start,
    count,
    base: array.slice(start * 3, (start + count) * 3),
    px,
    py: bounds.minY,
    pz,
    // Asse = verticale × direzione: con angolo positivo la cima va verso fuori.
    ax: rz,
    az: -rx,
    tilt,
    sink,
    slideX: rx * slide,
    slideZ: rz * slide,
    seconds: Math.max(0.5, Math.sqrt((2 * Math.max(0.2, sink)) / FALL_GRAVITY)),
    delay: options.delay ?? 0,
    at,
    landed: false
  }
}
