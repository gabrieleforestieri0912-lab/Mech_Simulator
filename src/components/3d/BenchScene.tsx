import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import benchUrl from '@/assets/models/banco.glb?inline'
import { getBayLayout } from '@/data/bays'
import { getPart } from '@/data/partsCatalog'
import { BOARD_HALF, NETS, isOpen, pending, type Piece } from '@/lib/bench'
import { sparkBus } from '@/lib/events'
import { partAt } from '@/lib/repair'
import { useBenchStore } from '@/store/useBenchStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { PartSubject } from '../thumbs/ThumbnailStudio'
import { useHangarModel } from './hangarModel'

/* ============================================================================
 * Banco di riparazione in 3D
 * Il mech lascia il posto al banco: davanti la centralina del modulo, aperta e
 * inclinata verso chi lavora, dietro il pezzo vero sul cavalletto, collegato
 * con un cavo. L'attrezzo scelto segue il puntatore e fa il suo gesto; a
 * corrente data gli impulsi corrono sulle piste e il pezzo si muove.
 * Le regole stanno in `lib/bench.ts`.
 * ========================================================================== */

/** Centro della scheda sopra il pavimento, e quanto è inclinata verso chi lavora. */
export const BENCH_CENTER: Vec3 = [0, 3.1, 0]
const TILT = -Math.PI / 2 + 0.62
const TABLE_Y = 1.9
/** Altezza del cavalletto: il pezzo deve spuntare sopra la scheda. */
const STAND_HEIGHT = 1.35
/** Oltre questi pixel il puntatore stava girando la camera, non cliccando. */
const DRAG_PIXELS = 6

const [HALF_W, HALF_H] = BOARD_HALF
const SCORCHED = '#241c17'

/** Il modello del banco, da `tools/modelli/blender/banco.py`: i pezzi col centro sulla scheda e l'altezza verso z, gli attrezzi con la punta nell'origine. */
function useShape(): (name: string) => THREE.BufferGeometry | undefined {
  const { nodes } = useGLTF(benchUrl)
  return (name) => (nodes[name] as THREE.Mesh | undefined)?.geometry
}
useGLTF.preload(benchUrl)

const shapeOf = ({ kind, id }: Piece): string => (kind === 'chip' && id === 'U1' ? 'chip-grande' : kind)

const ease = (from: number, to: number, delta: number, speed = 9): number => THREE.MathUtils.lerp(from, to, 1 - Math.exp(-delta * speed))

function BoardPiece({ piece, hovered, onHover }: { piece: Piece; hovered: boolean; onHover: (id: string | null) => void }) {
  const { id, kind, state, known } = piece
  const body = useRef<THREE.Group>(null)
  const smoke = useRef<THREE.Group>(null)
  const shape = useShape()
  const solder = shape(`stagno-${shapeOf(piece)}`)
  const burnt = state === 'faulty' && known
  // Un cavo staccato penzola di lato, una pista rotta non ha il ponte di stagno.
  const away = state === 'empty' || (kind === 'trace' && state === 'faulty' && known)
  const loose = kind === 'cable' && state === 'faulty'
  const live = useRef({ lift: away ? 1 : 0 })
  const nextSpark = useRef(1 + Math.random() * 3)

  useFrame(({ clock }, delta) => {
    const group = body.current
    if (!group) return
    live.current.lift = ease(live.current.lift, away ? 1 : 0, delta, 7)
    const { lift } = live.current
    group.visible = lift < 0.97
    group.position.set(ease(group.position.x, loose ? Math.sign(piece.x) * 0.22 : 0, delta), ease(group.position.y, loose ? -0.16 : 0, delta), lift * (kind === 'trace' ? 0 : 1.5))
    group.rotation.z = kind === 'screw' ? lift * 14 : ease(group.rotation.z, loose ? 0.5 : 0, delta)
    group.scale.setScalar(1 - Math.max(0, lift - 0.6) * 2.4)
    if (!burnt || kind === 'cable') return
    smoke.current?.children.forEach((puff, index) => {
      const age = (clock.elapsedTime * 0.45 + index / 3) % 1
      puff.position.set(Math.sin(index * 3 + age * 3) * 0.08, age * 0.55, 0.35 + age * 0.75)
      puff.scale.setScalar(0.05 + age * 0.13)
      ;((puff as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - age)
    })
    nextSpark.current -= delta
    if (nextSpark.current > 0) return
    nextSpark.current = 2.5 + Math.random() * 5
    const at = group.getWorldPosition(new THREE.Vector3())
    sparkBus.emit({ position: at.toArray() as Vec3, color: '#ffe3a8', size: 0.12 })
  })

  const click = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation()
    if (event.delta <= DRAG_PIXELS) useBenchStore.getState().use(id)
  }
  const reach = kind === 'chip' ? 0.38 : kind === 'cable' ? 0.28 : 0.24
  return (
    <group position={[piece.x, piece.y, 0]}>
      <group ref={body}>
        <mesh geometry={shape(shapeOf(piece))}>
          <meshLambertMaterial vertexColors color={burnt && kind !== 'cable' ? SCORCHED : '#ffffff'} />
        </mesh>
        {solder ? (
          <mesh geometry={solder} visible={state !== 'placed'}>
            <meshStandardMaterial vertexColors roughness={0.25} metalness={0.7} />
          </mesh>
        ) : null}
      </group>
      {kind === 'trace' && away ? (
        <mesh position={[0, 0, 0.012]}>
          <planeGeometry args={[0.22, 0.13]} />
          <meshBasicMaterial color="#120d0a" />
        </mesh>
      ) : null}
      {burnt && kind !== 'cable' ? (
        <group ref={smoke}>
          {[0, 1, 2].map((index) => (
            <mesh key={index} raycast={() => null}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial color="#8c8f92" transparent opacity={0} depthWrite={false} />
            </mesh>
          ))}
        </group>
      ) : null}
      {/* Anello sotto il puntatore: bianco, verde se misurato e sano, rosso se guasto. */}
      {(hovered && !(kind === 'screw' && state === 'empty')) || (known && kind !== 'screw' && state !== 'sound') ? (
        <mesh position={[0, 0, kind === 'screw' ? 0.7 : 0.03]} raycast={() => null}>
          <ringGeometry args={[reach + 0.02, reach + 0.055, 40]} />
          <meshBasicMaterial color={!known ? '#ffffff' : state === 'sound' ? '#7fd6a2' : state === 'faulty' ? '#ff6b5e' : '#e3a81c'} transparent opacity={hovered ? 1 : 0.65} />
        </mesh>
      ) : null}
      {/* Presa larga per il puntatore: i pezzi sono piccoli. */}
      <mesh
        position={[0, 0, kind === 'screw' ? 0.72 : 0.18]}
        rotation={[Math.PI / 2, 0, 0]}
        visible={kind !== 'screw' || state === 'sound'}
        onClick={click}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(id)
        }}
        onPointerOut={() => onHover(null)}
      >
        <cylinderGeometry args={[reach, reach, 0.5, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}

/** Il coperchio della centralina: tolte le viti si solleva e finisce di lato, dietro il leggio. */
function Cover({ open }: { open: boolean }) {
  const group = useRef<THREE.Group>(null)
  const shape = useShape()
  const amount = useRef(open ? 1 : 0)
  useFrame((_, delta) => {
    if (!group.current) return
    amount.current = ease(amount.current, open ? 1 : 0, delta, 3.2)
    const a = amount.current
    group.current.position.set(-a * 5.2, a * 0.4, Math.sin(a * Math.PI) * 1.4 - a * 0.5)
    group.current.rotation.z = a * 0.35
    group.current.visible = a < 0.98
  })
  return (
    <group ref={group}>
      <mesh geometry={shape('coperchio')}>
        <meshLambertMaterial vertexColors />
      </mesh>
    </group>
  )
}

/** L'attrezzo in mano: plana sul pezzo sotto il puntatore e, quando lavora, affonda e gira. */
function HeldTool({ target, pieces }: { target: string | null; pieces: Piece[] }) {
  const tool = useBenchStore((state) => state.tool)
  const act = useBenchStore((state) => state.act)
  const shape = useShape()
  const group = useRef<THREE.Group>(null)
  const jab = useRef(0)
  const done = useRef(act?.n ?? 0)

  useFrame(({ clock }, delta) => {
    const held = group.current
    if (!held) return
    if (act && act.n !== done.current) {
      done.current = act.n
      if (act.effect !== 'short' && act.effect !== 'power') jab.current = 1
      const piece = pieces.find((entry) => entry.id === act.at)
      if (piece && (act.effect === 'short' || act.effect === 'solder')) {
        const at = held.parent!.localToWorld(new THREE.Vector3(piece.x, piece.y, 0.2))
        const strong = act.effect === 'short'
        for (let k = 0; k < (strong ? 3 : 2); k += 1) sparkBus.emit({ position: at.toArray() as Vec3, color: strong ? '#d8f1ff' : '#ffc27a', size: strong ? 0.5 : 0.16 })
      }
    }
    jab.current = Math.max(0, jab.current - delta * 1.9)
    const piece = pieces.find((entry) => entry.id === target)
    // Senza nulla sotto, l'attrezzo riposa in basso a destra della scheda.
    const [x, y, z] = piece ? [piece.x, piece.y, piece.kind === 'screw' ? 1.02 : 0.68] : [2.6, -0.9, 0.7]
    const work = Math.sin(jab.current * Math.PI)
    held.position.set(ease(held.position.x, x, delta, 14), ease(held.position.y, y, delta, 14), ease(held.position.z, z - work * 0.24, delta, 18) + (piece ? 0 : Math.sin(clock.elapsedTime * 1.6) * 0.004))
    held.children[0].rotation.y = tool === 'driver' ? work * 9 : tool === 'pliers' ? Math.sin(jab.current * 18) * work * 0.25 : 0
  })

  return (
    <group ref={group} position={[2.6, -0.9, 0.7]} rotation={[1.05, 0, -0.45]}>
      <mesh geometry={shape(tool)} castShadow raycast={() => null}>
        <meshLambertMaterial vertexColors />
      </mesh>
    </group>
  )
}

/** Impulsi di corrente che corrono lungo le piste, a scheda accesa. */
function Pulses() {
  const beads = useRef<THREE.Group>(null)
  const paths = useMemo(() => NETS.map((net) => {
    const path = new THREE.CurvePath<THREE.Vector3>()
    for (let k = 1; k < net.length; k += 1) path.add(new THREE.LineCurve3(new THREE.Vector3(net[k - 1][0], net[k - 1][1], 0.05), new THREE.Vector3(net[k][0], net[k][1], 0.05)))
    return path
  }), [])
  const each = 5
  useFrame(({ clock }) => {
    beads.current?.children.forEach((bead, index) => {
      paths[index % paths.length].getPoint((clock.elapsedTime * 0.38 + Math.floor(index / paths.length) / each) % 1, bead.position)
    })
  })
  return (
    <group ref={beads}>
      {Array.from({ length: paths.length * each }, (_, index) => (
        <mesh key={index} raycast={() => null}>
          <sphereGeometry args={[0.055, 10, 8]} />
          <meshBasicMaterial color="#aef0ff" toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

/** Il pezzo vero sul cavalletto. Qualunque sia, si porta alla stessa grandezza; a corrente data prova i suoi servi. */
function RealPart({ partId, powered }: { partId: string; powered: boolean }) {
  const part = getPart(partId)
  const fitted = useRef<THREE.Group>(null)
  const turn = useRef<THREE.Group>(null)
  const frames = useRef(0)
  const energy = useRef(0)
  useFrame(({ clock }, delta) => {
    const root = fitted.current
    if (!root || !turn.current) return
    energy.current = ease(energy.current, powered ? 1 : 0, delta, 1.5)
    turn.current.rotation.y = -0.6 + Math.sin(clock.elapsedTime * 0.9) * 0.55 * energy.current
    turn.current.position.y = Math.sin(clock.elapsedTime * 34) * 0.006 * energy.current
    frames.current += 1
    if (frames.current > 6 || frames.current % 2) return
    // Le prime volte il modello può non esserci ancora tutto: si rimisura.
    root.scale.setScalar(1)
    root.position.set(0, 0, 0)
    root.updateWorldMatrix(true, true)
    const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
    const bounds = new THREE.Box3()
    const one = new THREE.Box3()
    root.traverseVisible((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      if (mesh.geometry.boundingBox) bounds.union(one.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse))
    })
    if (bounds.isEmpty()) {
      frames.current = 0
      return
    }
    const size = bounds.getSize(new THREE.Vector3())
    const centre = bounds.getCenter(new THREE.Vector3())
    const k = Math.min(2.7 / size.y, 3.6 / Math.max(size.x, size.z))
    root.scale.setScalar(k)
    root.position.set(-centre.x * k, -bounds.min.y * k, -centre.z * k)
  })
  if (!part) return null
  return (
    <group position={[0, TABLE_Y + STAND_HEIGHT + 0.06, -3]}>
      <group ref={turn} rotation={[0, -0.6, 0]}>
        <group ref={fitted}>
          <Suspense fallback={null}>
            <PartSubject part={part} />
          </Suspense>
        </group>
      </group>
    </group>
  )
}

export function BenchScene({ bayId }: { bayId: BayId }) {
  const layout = getBayLayout(bayId)
  const board = useBenchStore((state) => state.board)
  const key = useBenchStore((state) => state.key)
  const loadout = useHangarStore((state) => state.bays[bayId - 1].loadout)
  const partId = key ? partAt(loadout, key) : null
  const [target, setTarget] = useState<string | null>(null)
  const shape = useShape()
  const hangar = useHangarModel()
  useEffect(() => () => void (document.body.style.cursor = ''), [])

  const hover = (id: string | null): void => {
    setTarget(id)
    document.body.style.cursor = id ? 'pointer' : ''
  }
  if (!board) return null
  const lamp = board.powered ? '#7fd6a2' : isOpen(board) && pending(board).length === 0 ? '#e3a81c' : '#ff6b5e'
  return (
    <group position={[layout.position[0], 0, layout.position[2]]}>
      <mesh geometry={hangar.shape('sala')} material={hangar.materials.room} position={[0, 0.002, 0]} receiveShadow />
      <mesh geometry={shape('banco')} castShadow receiveShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      {partId ? <RealPart key={partId} partId={partId} powered={board.powered} /> : null}

      <group position={BENCH_CENTER} rotation={[TILT, 0, 0]}>
        <mesh geometry={shape('vassoio')} castShadow receiveShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
        <mesh position={[0, 0, 0.002]} receiveShadow>
          <planeGeometry args={[HALF_W * 2, HALF_H * 2]} />
          <meshLambertMaterial map={hangar.materials.board} />
        </mesh>
        {board.pieces.map((piece) => (
          <mesh key={piece.id} geometry={shape(`posto-${piece.kind}`)} position={[piece.x, piece.y, 0]} visible={piece.kind !== 'trace'} raycast={() => null}>
            <meshLambertMaterial vertexColors />
          </mesh>
        ))}
        {board.pieces.filter((piece) => piece.kind === 'screw' || isOpen(board)).map((piece) => (
          <BoardPiece key={piece.id} piece={piece} hovered={target === piece.id && !board.powered} onHover={hover} />
        ))}
        {/* Spia della centralina: rossa guasta, ambra pronta alla prova, verde in funzione. */}
        <mesh position={[1.02, 1.2, 0.06]}>
          <sphereGeometry args={[0.07, 14, 10]} />
          <meshBasicMaterial color={lamp} toneMapped={false} />
        </mesh>
        <Cover open={isOpen(board)} />
        {board.powered ? <Pulses /> : <HeldTool target={target} pieces={board.pieces} />}
      </group>
    </group>
  )
}
