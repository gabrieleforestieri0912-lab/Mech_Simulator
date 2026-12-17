import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { FACADE_LIGHT, GROUND_TILE, getCityGround, getFacadeTextures, MAP_HALF, projectFacadeUvs, targetSolids } from '@/field/fieldMap'
import { destruction, useDestruction, type StructureChange } from '@/field/destruction'
import { field, fieldLayout, useFieldStore, type MapId } from '@/field/fieldState'
import { getWeatheringTexture } from '@/lib/surfaces'
import type { BayId } from '@/types/mecha'
import { RANGE_TARGET_GROUPS, WORLD_GROUPS } from '../mecha/collision'
import { mergeSolids } from '../staticGeometry'

/* ============================================================================
 * Mappa del campo di prova, disegnata e solida
 * Un isolato = due mesh (facciate con la texture delle finestre, allestimento
 * a colori): la scheda video scarta gli isolati fuori inquadratura. Gli
 * edifici hanno collider a parallelepipedo; i bersagli sono corpi propri,
 * riconosciuti dai proiettili dall'etichetta `target`.
 * ========================================================================== */


interface BlockMeshes {
  facades: THREE.BufferGeometry
  props: THREE.BufferGeometry
}

const meshCache: Partial<Record<MapId, BlockMeshes[]>> = {}

function blockMeshes(map: MapId): BlockMeshes[] {
  return (meshCache[map] ??= fieldLayout().blocks.map((block) => ({
    facades: projectFacadeUvs(mergeSolids(block.facades)),
    props: mergeSolids(block.props)
  })))
}

let targetGeometry: THREE.BufferGeometry | null = null
function getTargetGeometry(): THREE.BufferGeometry {
  targetGeometry ??= mergeSolids(targetSolids())
  return targetGeometry
}


interface FieldMapProps {
  bayId: BayId
  visible: boolean
  /** In missione: collider di edifici e bersagli attivi. */
  solid: boolean
}

export function FieldMap({ bayId, visible, solid }: FieldMapProps) {
  const layout = getBayLayout(bayId)
  const mapId = useFieldStore((state) => state.map)
  const map = fieldLayout()
  const meshes = useMemo(() => blockMeshes(mapId), [mapId])
  // Gli edifici crollati non hanno più collider: ci si passa sopra.
  const down = useDestruction((state) => state.down)
  const facade = getFacadeTextures()
  const weathering = getWeatheringTexture()
  const ground = useMemo(() => {
    const texture = getCityGround().clone()
    texture.repeat.set((MAP_HALF * 2 + 80) / GROUND_TILE, (MAP_HALF * 2 + 80) / GROUND_TILE)
    texture.needsUpdate = true
    return texture
  }, [])
  const [warm, setWarm] = useState(true)

  useEffect(() => {
    // Tre fotogrammi visibili all'avvio caricano buffer e shader dietro la schermata iniziale.
    let frames = 0
    let handle = requestAnimationFrame(function tick() {
      frames += 1
      if (frames < 3) handle = requestAnimationFrame(tick)
      else setWarm(false)
    })
    return () => cancelAnimationFrame(handle)
  }, [])
  useEffect(() => () => ground.dispose(), [ground])

  return (
    <group position={[layout.position[0], 0, layout.position[2]]} visible={visible || warm}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow renderOrder={3}>
        <planeGeometry args={[MAP_HALF * 2 + 80, MAP_HALF * 2 + 80]} />
        <meshLambertMaterial map={ground} color="#b5b1a6" />
      </mesh>
      {meshes.map((block, index) => (
        <group key={`${mapId}-${index}`}>
          <mesh geometry={block.facades} castShadow receiveShadow renderOrder={2}>
            <meshLambertMaterial vertexColors color={FACADE_LIGHT} map={facade.map} bumpMap={facade.bump} bumpScale={0.5} />
          </mesh>
          <mesh geometry={block.props} castShadow receiveShadow renderOrder={1}>
            <meshLambertMaterial vertexColors map={weathering} />
          </mesh>
        </group>
      ))}

      <Demolition meshes={meshes} />
      {solid && (
        <RigidBody type="fixed" colliders={false}>
          {map.footprints.map((print, index) => down.has(index) ? null : (
            <CuboidCollider
              key={index}
              args={[print.w / 2, print.h / 2, print.d / 2]}
              position={[print.x, print.h / 2, print.z]}
              collisionGroups={WORLD_GROUPS}
              friction={0.6}
            />
          ))}
        </RigidBody>
      )}
      {solid && <Targets />}
      {solid && <Objectives />}
    </group>
  )
}

/** Bandiera arancio sul tetto degli edifici da demolire; cade con l'edificio. */
function Objectives() {
  const down = useDestruction((state) => state.down)
  return (
    <>
      {field.objectives.filter((index) => !down.has(index)).map((index) => {
        const print = fieldLayout().footprints[index]
        return (
          <group key={index} position={[print.x, print.h, print.z]}>
            <mesh position={[0, 4, 0]}>
              <cylinderGeometry args={[0.12, 0.12, 8, 8]} />
              <meshLambertMaterial color="#3b3f42" />
            </mesh>
            <mesh position={[1.9, 6.6, 0]}>
              <boxGeometry args={[3.6, 2.4, 0.06]} />
              <meshLambertMaterial color="#e2661a" emissive="#7a2f08" />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

/** Bersagli del poligono: piastre su cavalletto, alcune su rotaia. Abbattute si coricano. */
function Targets() {
  const geometry = getTargetGeometry()
  const groups = useRef<Array<THREE.Group | null>>([])
  const bodies = useRef<Array<{ setNextKinematicTranslation: (v: { x: number; y: number; z: number }) => void } | null>>([])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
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
      group.rotation.x += (tilt - group.rotation.x) * 0.12
    })
  })

  return (
    <>
      {field.targets.map((target, index) => (
        <group key={target.id}>
          <group ref={(node) => (groups.current[index] = node)} position={[target.base.x - field.centre.x, 0, target.base.z - field.centre.z]}>
            <mesh geometry={geometry} castShadow receiveShadow>
              <meshLambertMaterial vertexColors />
            </mesh>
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

/** Durata del crollo di un palazzo, secondi. */
const COLLAPSE_SECONDS = 2.4

interface Falling {
  geometry: THREE.BufferGeometry
  start: number
  count: number
  base: Float32Array
  cx: number
  cz: number
  at: number
}

/** Vertici di un edificio dentro le geometrie fuse del suo isolato. */
function rangesOf(meshes: BlockMeshes[], index: number): Array<{ geometry: THREE.BufferGeometry; start: number; count: number }> {
  const print = fieldLayout().footprints[index]
  const parts = print?.parts
  if (!parts) return []
  const block = meshes[parts.block]
  const ranges: Array<{ geometry: THREE.BufferGeometry; start: number; count: number }> = []
  for (const [geometry, span] of [
    [block.facades, parts.facades],
    [block.props, parts.props]
  ] as const) {
    if (!span) continue
    const starts = geometry.userData.solidStarts as Int32Array | undefined
    if (!starts) continue
    ranges.push({ geometry, start: starts[span[0]], count: starts[span[1]] - starts[span[0]] })
  }
  return ranges
}

/**
 * Applica alle geometrie degli isolati i cedimenti e i crolli chiesti da
 * `destruction`. Un cedimento schiaccia di colpo i piani sopra la quota di
 * taglio; un crollo fa scendere tutto il palazzo in poco più di due secondi,
 * allargandolo un poco, fino a un cumulo basso. Le posizioni originali si
 * tengono da parte e tornano a ogni nuova missione.
 */
function Demolition({ meshes }: { meshes: BlockMeshes[] }) {
  const originals = useRef(new Map<THREE.BufferGeometry, Float32Array>())
  const falling = useRef<Falling[]>([])

  useFrame(() => {
    if (destruction.restore) {
      destruction.restore = false
      falling.current = []
      for (const [geometry, original] of originals.current) {
        const position = geometry.attributes.position as THREE.BufferAttribute
        ;(position.array as Float32Array).set(original)
        position.needsUpdate = true
      }
    }
    if (destruction.changes.length > 0) {
      const changes = destruction.changes.splice(0)
      for (const change of changes) apply(change)
    }
    if (falling.current.length === 0) return
    falling.current = falling.current.filter((entry) => {
      const t = Math.min(1, (field.time - entry.at) / COLLAPSE_SECONDS)
      const e = t * t
      const position = entry.geometry.attributes.position as THREE.BufferAttribute
      const array = position.array as Float32Array
      for (let i = 0; i < entry.count; i += 1) {
        const k = (entry.start + i) * 3
        const bx = entry.base[i * 3]
        const by = entry.base[i * 3 + 1]
        const bz = entry.base[i * 3 + 2]
        array[k] = bx + (bx - entry.cx) * 0.18 * e
        array[k + 1] = 0.05 + by * (1 - e * 0.9)
        array[k + 2] = bz + (bz - entry.cz) * 0.18 * e
      }
      position.addUpdateRange(entry.start * 3, entry.count * 3)
      position.needsUpdate = true
      return t < 1
    })
  })

  const remember = (geometry: THREE.BufferGeometry) => {
    if (!originals.current.has(geometry)) originals.current.set(geometry, (geometry.attributes.position.array as Float32Array).slice())
  }

  const apply = (change: StructureChange) => {
    const print = fieldLayout().footprints[change.index]
    for (const { geometry, start, count } of rangesOf(meshes, change.index)) {
      remember(geometry)
      const position = geometry.attributes.position as THREE.BufferAttribute
      const array = position.array as Float32Array
      if (change.kind === 'crumble') {
        // I piani sopra il taglio si accartocciano sul solaio rimasto.
        for (let i = 0; i < count; i += 1) {
          const k = (start + i) * 3 + 1
          if (array[k] > change.cut) array[k] = change.cut + (array[k] - change.cut) * 0.06 + Math.random() * 0.3
        }
        position.addUpdateRange(start * 3, count * 3)
        position.needsUpdate = true
      } else if (print?.kind === 'prop') {
        // Un'auto o un container schiacciati: un terzo dell'altezza.
        for (let i = 0; i < count; i += 1) array[(start + i) * 3 + 1] *= 0.35
        position.addUpdateRange(start * 3, count * 3)
        position.needsUpdate = true
      } else {
        falling.current.push({ geometry, start, count, base: array.slice(start * 3, (start + count) * 3), cx: print?.x ?? 0, cz: print?.z ?? 0, at: change.at })
      }
    }
  }

  return null
}
