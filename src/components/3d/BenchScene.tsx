import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { getPart } from '@/data/partsCatalog'
import { BOARD_HALF, NETS, isOpen, pending, type BenchTool, type Board, type Piece, type PieceKind } from '@/lib/bench'
import { sparkBus } from '@/lib/events'
import { partAt } from '@/lib/repair'
import { getWornPaint } from '@/lib/surfaces'
import { useBenchStore } from '@/store/useBenchStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'
import { PartSubject } from '../thumbs/ThumbnailStudio'
import { box, cylinder, mergeSolids, rod, type Solid } from './staticGeometry'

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

/** Il pezzo com'è fatto: corpo, serigrafia e reofori, col centro sulla scheda e l'altezza verso z. */
function pieceSolids(kind: PieceKind, id: string): Solid[] {
  if (kind === 'screw') return [cylinder(0.1, 0.09, [0, 0, 0.72], '#b9bec4', 20, [Math.PI / 2, 0, 0]), box([0.15, 0.03, 0.03], [0, 0, 0.765], '#3a3d41'), box([0.03, 0.15, 0.03], [0, 0, 0.765], '#3a3d41')]
  if (kind === 'fuse') return [cylinder(0.075, 0.34, [0, 0, 0.14], '#d8c89a', 18, [0, 0, Math.PI / 2]), cylinder(0.085, 0.09, [-0.2, 0, 0.14], '#c5cad0', 18, [0, 0, Math.PI / 2]), cylinder(0.085, 0.09, [0.2, 0, 0.14], '#c5cad0', 18, [0, 0, Math.PI / 2])]
  if (kind === 'capacitor') return [cylinder(0.17, 0.4, [0, 0, 0.23], '#27476b', 28, [Math.PI / 2, 0, 0]), cylinder(0.155, 0.02, [0, 0, 0.44], '#c3c8cd', 28, [Math.PI / 2, 0, 0]), box([0.24, 0.02, 0.005], [0, 0, 0.452], '#6a7076'), box([0.02, 0.24, 0.005], [0, 0, 0.452], '#6a7076'), box([0.07, 0.02, 0.3], [0, -0.165, 0.24], '#d5dbe1')]
  if (kind === 'chip') {
    const big = id === 'U1'
    const [w, h] = big ? [0.62, 0.62] : [0.52, 0.4]
    const legs = [-1, 1].flatMap((side) => Array.from({ length: 6 }, (_, k) => box([0.035, 0.1, 0.05], [(k - 2.5) * (w / 6.4), side * (h / 2 + 0.04), 0.05], '#cdd2d7')))
    return [box([w, h, 0.12], [0, 0, 0.11], '#1d2023'), box([w * 0.7, h * 0.5, 0.012], [0, 0, 0.175], '#33383d'), cylinder(0.025, 0.012, [-w / 2 + 0.07, h / 2 - 0.07, 0.176], '#8f979e', 12, [Math.PI / 2, 0, 0]), ...legs]
  }
  if (kind === 'cable') return [box([0.26, 0.34, 0.2], [0, 0, 0.18], '#ded6c4'), box([0.2, 0.06, 0.05], [0, 0.14, 0.3], '#c8bfa9'), ...['#b3352c', '#d8a52a', '#2f62a8', '#e2e4e6'].map((color, k) => rod([0, -0.105 + k * 0.07, 0.26], [0, -0.14 + k * 0.09, 0.58], 0.024, color))]
  // La pista: solo il tratto da ricucire, un ponte di stagno sulla fessura.
  return [box([0.3, 0.05, 0.02], [0, 0, 0.02], '#d9a35a')]
}

/** Il segno che resta sotto quando il pezzo non c'è: zoccolo, piazzole. */
function socketSolids(piece: Piece): Solid[] {
  const { kind, x, y } = piece
  if (kind === 'screw') return [cylinder(0.12, 0.05, [x, y, 0.02], '#7b8188', 20, [Math.PI / 2, 0, 0])]
  if (kind === 'fuse') return [-0.2, 0.2].flatMap((dx) => [box([0.08, 0.22, 0.05], [x + dx, y, 0.03], '#8d949b'), box([0.08, 0.025, 0.14], [x + dx, y + 0.09, 0.09], '#aab0b6'), box([0.08, 0.025, 0.14], [x + dx, y - 0.09, 0.09], '#aab0b6')])
  if (kind === 'capacitor') return [cylinder(0.2, 0.02, [x, y, 0.01], '#0f2e22', 28, [Math.PI / 2, 0, 0]), box([0.06, 0.06, 0.03], [x - 0.07, y, 0.015], '#c98f4a'), box([0.06, 0.06, 0.03], [x + 0.07, y, 0.015], '#c98f4a')]
  if (kind === 'cable') return [box([0.34, 0.42, 0.1], [x, y, 0.05], '#2b2e31')]
  return []
}

/** Le gocce di stagno: ci sono solo quando il pezzo è saldato. */
function solderSolids(kind: PieceKind, id: string): Solid[] {
  if (kind === 'capacitor') return [-1, 1].map((side) => ({ geometry: new THREE.SphereGeometry(0.05, 12, 8), position: [side * 0.19, 0, 0.02] as Vec3, color: '#e6eaee' }))
  if (kind !== 'chip') return []
  const [w, h] = id === 'U1' ? [0.62, 0.62] : [0.52, 0.4]
  return [-1, 1].flatMap((side) => Array.from({ length: 6 }, (_, k) => ({ geometry: new THREE.SphereGeometry(0.03, 8, 6), position: [(k - 2.5) * (w / 6.4), side * (h / 2 + 0.09), 0.02] as Vec3, color: '#e6eaee' })))
}

/** Gli attrezzi, con la punta nell'origine e il manico verso l'alto. */
function toolSolids(tool: BenchTool): Solid[] {
  if (tool === 'driver') return [cylinder(0.035, 0.8, [0, 0.4, 0], '#c3c8cd', 12), cylinder(0.11, 0.62, [0, 1.1, 0], '#8e2f26', 10), cylinder(0.12, 0.08, [0, 1.42, 0], '#26282b', 10)]
  if (tool === 'tester') return [cylinder(0.02, 0.24, [0, 0.12, 0], '#e2e6ea', 10), cylinder(0.055, 0.8, [0, 0.62, 0], '#b3352c', 14), cylinder(0.08, 0.05, [0, 0.3, 0], '#8f2a23', 14), rod([0, 1.02, 0], [0.5, 1.9, -0.3], 0.028, '#b3352c')]
  if (tool === 'pliers')
    return [-1, 1].flatMap((side) => [box([0.05, 0.4, 0.08], [side * 0.05, 0.2, 0], '#9ba1a7', [0, 0, side * 0.12]), rod([-side * 0.02, 0.42, 0], [side * 0.24, 1.35, 0], 0.055, '#a47f2c', 12)]).concat(cylinder(0.09, 0.12, [0, 0.42, 0], '#6a7076', 16, [Math.PI / 2, 0, 0]))
  return [{ geometry: new THREE.ConeGeometry(0.035, 0.2, 14).rotateX(Math.PI), position: [0, 0.1, 0], color: '#d98a3d' }, cylinder(0.045, 0.5, [0, 0.45, 0], '#b9bec4', 14), cylinder(0.1, 0.7, [0, 1.05, 0], '#2f62a8', 14), rod([0, 1.4, 0], [0.4, 2.1, -0.4], 0.035, '#26282b')]
}

/** Banco, vaschetta, tappetino, strumento e cavalletto: tutto fermo, una geometria sola. */
function benchSolids(): Solid[] {
  const steel = '#4a4f54'
  const dark = '#2c2f33'
  const legs = [-1, 1].flatMap((x) => [-1, 1].map((z) => box([0.18, TABLE_Y, 0.18], [x * 3.7, TABLE_Y / 2, -1.3 + z * 2.6], dark)))
  const rails = [box([7.4, 0.12, 0.12], [0, 0.5, 1.3], dark), box([7.4, 0.12, 0.12], [0, 0.5, -3.9], dark)]
  // Il leggio che tiene inclinata la centralina.
  const lectern = [box([3.6, 0.12, 0.12], [0, TABLE_Y + 0.3, 0.75], dark), box([0.14, 1.75, 0.14], [-1.7, TABLE_Y + 0.8, -0.65], steel), box([0.14, 1.75, 0.14], [1.7, TABLE_Y + 0.8, -0.65], steel)]
  const meter = [
    box([0.95, 0.34, 1.35], [3, TABLE_Y + 0.2, 0.35], '#5f6467'), box([0.75, 0.04, 0.42], [3, TABLE_Y + 0.385, 0], '#9db39a'),
    cylinder(0.2, 0.08, [3, TABLE_Y + 0.4, 0.55], '#1d2023', 24), box([0.04, 0.03, 0.18], [3, TABLE_Y + 0.45, 0.5], '#e2e6ea'),
    cylinder(0.05, 0.05, [2.8, TABLE_Y + 0.39, 0.88], '#b3352c', 12), cylinder(0.05, 0.05, [3.2, TABLE_Y + 0.39, 0.88], '#1d2023', 12)
  ]
  const tray = [box([1.2, 0.05, 0.9], [-3, TABLE_Y + 0.06, 0.55], '#3b4046'), box([1.2, 0.2, 0.05], [-3, TABLE_Y + 0.14, 1], steel), box([1.2, 0.2, 0.05], [-3, TABLE_Y + 0.14, 0.1], steel), box([0.05, 0.2, 0.9], [-3.6, TABLE_Y + 0.14, 0.55], steel), box([0.05, 0.2, 0.9], [-2.4, TABLE_Y + 0.14, 0.55], steel)]
  // Ricambi nella vaschetta.
  const spares = [cylinder(0.12, 0.3, [-3.3, TABLE_Y + 0.23, 0.4], '#27476b', 20), cylinder(0.12, 0.3, [-3.02, TABLE_Y + 0.2, 0.7], '#27476b', 20, [0, 0.5, Math.PI / 2]), box([0.36, 0.09, 0.28], [-2.7, TABLE_Y + 0.13, 0.4], '#1d2023', [0, 0.4, 0]), cylinder(0.06, 0.3, [-3.2, TABLE_Y + 0.14, 0.82], '#d8c89a', 14, [0, 0.9, Math.PI / 2])]
  const stand = [box([3.2, 0.14, 1.8], [0, TABLE_Y + 0.12, -3], dark), cylinder(0.42, STAND_HEIGHT - 0.2, [0, TABLE_Y + STAND_HEIGHT / 2 + 0.1, -3], steel, 32), cylinder(0.8, 0.12, [0, TABLE_Y + STAND_HEIGHT, -3], dark, 36)]
  return [box([8, 0.16, 5.8], [0, TABLE_Y - 0.08, -1.3], steel), box([6.6, 0.03, 2.3], [0, TABLE_Y + 0.015, 0.4], '#22302d'), ...legs, ...rails, ...lectern, ...meter, ...tray, ...spares, ...stand]
}

/** La scheda disegnata: vetronite verde, piste, piazzole e serigrafia coi nomi dei pezzi. */
function boardTexture(board: Board): THREE.CanvasTexture {
  const scale = 360
  const canvas = document.createElement('canvas')
  canvas.width = HALF_W * 2 * scale
  canvas.height = HALF_H * 2 * scale
  const g = canvas.getContext('2d')!
  const at = (x: number, y: number): [number, number] => [(x + HALF_W) * scale, (HALF_H - y) * scale]
  g.fillStyle = '#0f3a2b'
  g.fillRect(0, 0, canvas.width, canvas.height)
  // Piste di segnale, fini e fitte: fanno la trama della scheda.
  g.strokeStyle = 'rgba(70, 140, 104, 0.55)'
  g.lineWidth = 5
  for (let k = 0; k < 46; k += 1) {
    const x = ((k * 97) % 430) / 100 - 2.15
    const y = ((k * 61) % 266) / 100 - 1.33
    const run = 0.25 + ((k * 37) % 60) / 100
    g.beginPath()
    g.moveTo(...at(x, y))
    g.lineTo(...at(x + run, y))
    g.lineTo(...at(x + run + 0.14, y + (k % 2 ? 0.14 : -0.14)))
    g.stroke()
    g.fillStyle = '#c98f4a'
    g.beginPath()
    g.arc(...at(x, y), 9, 0, Math.PI * 2)
    g.fill()
  }
  g.lineJoin = 'round'
  for (const [width, color] of [[34, '#0a261b'], [22, '#c98f4a']] as const) {
    g.strokeStyle = color
    g.lineWidth = width
    for (const net of NETS) {
      g.beginPath()
      net.forEach(([x, y], index) => (index ? g.lineTo(...at(x, y)) : g.moveTo(...at(x, y))))
      g.stroke()
    }
  }
  g.fillStyle = 'rgba(232, 238, 232, 0.92)'
  g.font = '600 46px "IBM Plex Mono", monospace'
  g.textAlign = 'center'
  for (const { id, kind, x, y } of board.pieces) {
    if (kind === 'screw') continue
    const drop = kind === 'chip' ? (id === 'U1' ? 0.52 : 0.42) : kind === 'trace' ? 0.14 : 0.33
    g.fillText(id, ...at(x, y - drop))
  }
  g.strokeStyle = 'rgba(232, 238, 232, 0.5)'
  g.lineWidth = 6
  g.strokeRect(24, 24, canvas.width - 48, canvas.height - 48)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function useMerged(build: () => Solid[], key: string): THREE.BufferGeometry {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(() => mergeSolids(build()), [key])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

const ease = (from: number, to: number, delta: number, speed = 9): number => THREE.MathUtils.lerp(from, to, 1 - Math.exp(-delta * speed))

function BoardPiece({ piece, hovered, onHover }: { piece: Piece; hovered: boolean; onHover: (id: string | null) => void }) {
  const { id, kind, state, known } = piece
  const body = useRef<THREE.Group>(null)
  const smoke = useRef<THREE.Group>(null)
  const geometry = useMerged(() => pieceSolids(kind, id), id)
  const solder = useMerged(() => (solderSolids(kind, id).length ? solderSolids(kind, id) : [box([0.001, 0.001, 0.001], [0, 0, 0], '#000000')]), `${id}-s`)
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
        <mesh geometry={geometry}>
          <meshLambertMaterial vertexColors color={burnt && kind !== 'cable' ? SCORCHED : '#ffffff'} />
        </mesh>
        <mesh geometry={solder} visible={state !== 'placed'}>
          <meshStandardMaterial vertexColors roughness={0.25} metalness={0.7} />
        </mesh>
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
  const geometry = useMerged(() => [
    box([HALF_W * 2 + 0.16, HALF_H * 2 + 0.16, 0.05], [0, 0, 0.64], '#5d6150'),
    ...[-1, 1].map((side) => box([0.05, HALF_H * 2 + 0.16, 0.6], [side * (HALF_W + 0.07), 0, 0.34], '#4b4f41')),
    ...[-1, 1].map((side) => box([HALF_W * 2 + 0.16, 0.05, 0.6], [0, side * (HALF_H + 0.07), 0.34], '#4b4f41')),
    // Feritoie, nervature e striscia di pericolo.
    ...Array.from({ length: 11 }, (_, k) => box([0.08, 1.1, 0.02], [-1.25 + k * 0.25, 0.2, 0.665], '#1d1a12')),
    ...[-1, 1].map((side) => box([0.08, HALF_H * 1.5, 0.05], [side * 1.6, 0.1, 0.68], '#4b4f41')),
    box([2.8, 0.26, 0.012], [0, -0.92, 0.668], '#a98a2c'),
    ...Array.from({ length: 12 }, (_, k) => box([0.1, 0.26, 0.014], [-1.21 + k * 0.22, -0.92, 0.67], '#1d1a12', [0, 0, -0.5]))
  ], 'cover')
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
      <mesh geometry={geometry}>
        <meshLambertMaterial vertexColors map={getWornPaint().map} />
      </mesh>
    </group>
  )
}

/** L'attrezzo in mano: plana sul pezzo sotto il puntatore e, quando lavora, affonda e gira. */
function HeldTool({ target, pieces }: { target: string | null; pieces: Piece[] }) {
  const tool = useBenchStore((state) => state.tool)
  const act = useBenchStore((state) => state.act)
  const geometry = useMerged(() => toolSolids(tool), tool)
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
      <mesh geometry={geometry} castShadow raycast={() => null}>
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
  const table = useMerged(benchSolids, 'bench')
  const first = useRef(board)
  const sockets = useMerged(() => [box([HALF_W * 2 + 0.3, HALF_H * 2 + 0.3, 0.14], [0, 0, -0.12], '#3a3f44'), box([HALF_W * 2, HALF_H * 2, 0.05], [0, 0, -0.026], '#0d2e22'), ...(first.current?.pieces.flatMap(socketSolids) ?? [])], 'sockets')
  const print = useMemo(() => (first.current ? boardTexture(first.current) : null), [])
  useEffect(() => () => print?.dispose(), [print])
  useEffect(() => () => void (document.body.style.cursor = ''), [])

  const hover = (id: string | null): void => {
    setTarget(id)
    document.body.style.cursor = id ? 'pointer' : ''
  }
  if (!board) return null
  const lamp = board.powered ? '#7fd6a2' : isOpen(board) && pending(board).length === 0 ? '#e3a81c' : '#ff6b5e'
  return (
    <group position={[layout.position[0], 0, layout.position[2]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <circleGeometry args={[30, 64]} />
        <meshLambertMaterial color="#1b1e21" />
      </mesh>
      <mesh geometry={table} castShadow receiveShadow>
        <meshLambertMaterial vertexColors map={getWornPaint().map} />
      </mesh>
      {/* Il cavo dalla centralina al pezzo. */}
      <mesh castShadow>
        <tubeGeometry args={[new THREE.CatmullRomCurve3([new THREE.Vector3(2.1, 3.2, -0.2), new THREE.Vector3(2.7, 2.5, -1), new THREE.Vector3(2.3, 2.02, -2.2), new THREE.Vector3(0.4, 2.6, -2.8)]), 30, 0.07, 10]} />
        <meshStandardMaterial color="#1d2023" roughness={0.8} />
      </mesh>
      {partId ? <RealPart key={partId} partId={partId} powered={board.powered} /> : null}

      <group position={BENCH_CENTER} rotation={[TILT, 0, 0]}>
        <mesh geometry={sockets} castShadow receiveShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
        <mesh position={[0, 0, 0.002]} receiveShadow>
          <planeGeometry args={[HALF_W * 2, HALF_H * 2]} />
          <meshLambertMaterial map={print} />
        </mesh>
        {board.pieces.filter((piece) => piece.kind === 'screw' || isOpen(board)).map((piece) => (
          <BoardPiece key={piece.id} piece={piece} hovered={target === piece.id && !board.powered} onHover={hover} />
        ))}
        {/* Spia della centralina: rossa guasta, ambra pronta alla prova, verde in funzione. */}
        <mesh position={[1.6, 1.2, 0.06]}>
          <sphereGeometry args={[0.07, 14, 10]} />
          <meshBasicMaterial color={lamp} toneMapped={false} />
        </mesh>
        <Cover open={isOpen(board)} />
        {board.powered ? <Pulses /> : <HeldTool target={target} pieces={board.pieces} />}
      </group>
    </group>
  )
}
