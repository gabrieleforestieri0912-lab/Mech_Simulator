import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { getWornHazardTexture } from '@/lib/surfaces'
import type { BayId, MechClass } from '@/types/mecha'
import { box, cylinder, mergeSolids, rod, type Solid } from './staticGeometry'
import { bayTurn, bayYaw, blocksView, setBayTurn } from './turntable'

const DECK = '#2c3034'
const BODY = '#40464b'
const SEAM = '#1c1f22'
/** Le strisce della baia selezionata sono appena più vive: la vernice è la stessa. */
const RIM_IDLE = '#8a8a86'
const RIM_ACTIVE = '#ffffff'
const RIM_SEGMENTS = 96
/** Lunghezza di una coppia di strisce sul bordo, metri. */
const STRIPE_LENGTH = 0.36
/** Larghezza della corona verniciata sul bordo. */
const RIM_WIDTH = 0.22
const DECK_THICKNESS = 0.03

/** Piani di un ponteggio: uno ogni due metri e mezzo, da stare in piedi. */
export const GANTRY_DECKS = 5

/** Dove stanno i due ponteggi di servizio, nel sistema della baia. */
export function gantryLayout(mechClass: MechClass): { x: number; z: number; half: number; height: number } {
  const k = mechClass === 'titan' ? 1.55 : 1
  return { x: 3.2 * k, z: -1.5 * k, half: 0.5, height: 3.7 * k }
}

const RAIL = 0.34
const SCAFFOLD = '#8a7230'

/**
 * Due ponteggi accanto al mech, alti fino alle spalle: tubi gialli, piani di
 * grigliato con il parapetto, la scala a pioli e due passerelle verso lo scafo.
 * Sono fatti per le persone, ed è accanto a loro che si capisce quanto è alto il mech.
 */
function buildGantries(mechClass: MechClass): { frame: Solid[]; lights: Solid[] } {
  const { x, z, half, height } = gantryLayout(mechClass)
  const frame: Solid[] = []
  const lights: Solid[] = []
  const decks = Math.round((GANTRY_DECKS * height) / 3.7)
  const step = height / decks
  for (const side of [-1, 1]) {
    const cx = side * x
    for (const dx of [-half, half]) for (const dz of [-half, half]) frame.push(box([0.05, height + RAIL, 0.05], [cx + dx, PLATFORM_TOP + (height + RAIL) / 2, z + dz], SCAFFOLD))
    for (let k = 1; k <= decks; k += 1) {
      const y = PLATFORM_TOP + k * step
      const below = y - step
      frame.push(box([half * 2 + 0.1, 0.03, half * 2 + 0.1], [cx, y, z], '#4a5055'))
      // Parapetto sui quattro lati e controventi in diagonale sul retro.
      for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]]) {
        frame.push(rod([cx + ax * half, y + RAIL, z + az * half], [cx + bx * half, y + RAIL, z + bz * half], 0.014, SCAFFOLD, 4))
      }
      frame.push(rod([cx - half, below, z - half], [cx + half, y, z - half], 0.014, SCAFFOLD, 4))
      // Scala a pioli sul fianco esterno.
      for (let rung = 1; rung < 7; rung += 1) frame.push(box([0.02, 0.012, 0.16], [cx + side * (half + 0.03), below + (rung * step) / 7, z], '#3a3f44'))
      lights.push(box([0.05, 0.03, 0.03], [cx, y - 0.05, z + half + 0.02], k === decks ? '#ff6a3a' : '#ffe6b4'))
    }
    frame.push(box([0.02, height, 0.02], [cx + side * (half + 0.03), PLATFORM_TOP + height / 2, z - 0.08], '#3a3f44'), box([0.02, height, 0.02], [cx + side * (half + 0.03), PLATFORM_TOP + height / 2, z + 0.08], '#3a3f44'))
    // Passerella verso il mech, a due altezze, con il parapetto.
    for (const level of [Math.round(decks * 0.5), decks - 1]) {
      const reach = x * 0.3
      const y = PLATFORM_TOP + level * step
      const mid = cx - side * (half + reach / 2)
      frame.push(box([reach, 0.03, 0.3], [mid, y, z + half * 0.5], '#4a5055'))
      for (const dz of [-0.15, 0.15]) frame.push(rod([cx - side * half, y + RAIL, z + half * 0.5 + dz], [cx - side * (half + reach), y + RAIL, z + half * 0.5 + dz], 0.012, SCAFFOLD, 4))
      lights.push(box([0.03, 0.03, 0.03], [cx - side * (half + reach), y + RAIL + 0.03, z + half * 0.5], '#ffe6b4'))
    }
  }
  return { frame, lights }
}

function buildPlatform(radius: number): Solid[] {
  const body = PLATFORM_TOP - DECK_THICKNESS
  const deck = radius - RIM_WIDTH
  const solids: Solid[] = [
    cylinder(radius, body, [0, body / 2, 0], BODY, 56),
    cylinder(deck, DECK_THICKNESS, [0, body + DECK_THICKNESS / 2, 0], DECK, 56)
  ]
  // Giunti radiali delle lastre del piano.
  for (let i = 0; i < 4; i += 1) {
    solids.push(box([0.02, 0.004, deck * 2 - 0.2], [0, PLATFORM_TOP + 0.002, 0], SEAM, [0, (i * Math.PI) / 4, 0]))
  }
  return solids
}

/**
 * Corona con le UV avvolte lungo la circonferenza: le strisce di pericolo
 * corrono attorno al bordo invece di attraversarlo in diagonale.
 */
function rimGeometry(inner: number, outer: number): THREE.BufferGeometry {
  const geometry = new THREE.RingGeometry(inner, outer, RIM_SEGMENTS, 1)
  const uv = geometry.attributes.uv
  const repeats = Math.round((2 * Math.PI * outer) / STRIPE_LENGTH)
  // RingGeometry ordina i vertici per anello, ciascuno con RIM_SEGMENTS + 1 punti.
  for (let k = 0; k < uv.count; k += 1) {
    const i = k % (RIM_SEGMENTS + 1)
    const j = Math.floor(k / (RIM_SEGMENTS + 1))
    uv.setXY(k, (i / RIM_SEGMENTS) * repeats, j)
  }
  uv.needsUpdate = true
  return geometry
}

interface BayPlatformProps {
  bayId: BayId
  active: boolean
  /** Senza ponteggi: nella sala del mech la macchina si guarda da ogni lato. */
  bare?: boolean
}

/**
 * Piattaforma girevole di una baia: un disco d'acciaio basso, senza altro.
 * La corona sul bordo ha le strisce di pericolo, consumate dal passaggio.
 */
export function BayPlatform({ bayId, active, bare = false }: BayPlatformProps) {
  const layout = getBayLayout(bayId)
  const radius = layout.platformRadius
  const geometry = useMemo(() => mergeSolids(buildPlatform(radius)), [radius])
  const rim = useMemo(() => rimGeometry(radius - RIM_WIDTH + 0.08, radius - 0.08), [radius])
  const gantry = useMemo(() => {
    const { frame, lights } = buildGantries(layout.mechClass)
    return { frame: mergeSolids(frame), lights: mergeSolids(lights) }
  }, [layout.mechClass])
  const rimY = PLATFORM_TOP - DECK_THICKNESS + 0.002
  const group = useRef<THREE.Group>(null)
  const towers = useRef<THREE.Group>(null)
  useFrame(({ camera }, delta) => {
    if (towers.current) towers.current.visible = !bare && !blocksView(bayId, camera)
    // Lasciata la baia, la piattaforma torna da sola al suo posto.
    if (!active && bayTurn(bayId) !== 0) setBayTurn(bayId, Math.abs(bayTurn(bayId)) < 1e-3 ? 0 : bayTurn(bayId) * Math.exp(-delta * 1.5))
    if (group.current) group.current.rotation.y = bayYaw(bayId)
  })

  return (
    <group ref={group} position={[layout.position[0], 0, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      <mesh geometry={geometry} receiveShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh geometry={rim} position={[0, rimY, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <meshLambertMaterial map={getWornHazardTexture()} color={active ? RIM_ACTIVE : RIM_IDLE} />
      </mesh>
      <group ref={towers}>
        <mesh geometry={gantry.frame} castShadow receiveShadow renderOrder={1}>
          <meshLambertMaterial vertexColors />
        </mesh>
        <mesh geometry={gantry.lights} renderOrder={1}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
