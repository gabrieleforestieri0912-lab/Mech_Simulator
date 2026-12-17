import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { getWornHazardTexture } from '@/lib/surfaces'
import type { BayId } from '@/types/mecha'
import { box, cylinder, mergeSolids, type Solid } from './staticGeometry'
import { bayTurn, bayYaw, setBayTurn } from './turntable'

const DECK = '#2c3034'
const BODY = '#40464b'
const SEAM = '#1c1f22'
/** Le strisce della baia selezionata sono appena più vive: la vernice è la stessa. */
const RIM_IDLE = '#8a8a86'
const RIM_ACTIVE = '#ffffff'
const RIM_SEGMENTS = 96
/** Lunghezza di una coppia di strisce sul bordo, metri. */
const STRIPE_LENGTH = 1.1
/** Larghezza della corona verniciata sul bordo. */
const RIM_WIDTH = 0.5
const DECK_THICKNESS = 0.03

function buildPlatform(radius: number): Solid[] {
  const body = PLATFORM_TOP - DECK_THICKNESS
  const deck = radius - RIM_WIDTH
  const solids: Solid[] = [
    cylinder(radius, body, [0, body / 2, 0], BODY, 56),
    cylinder(deck, DECK_THICKNESS, [0, body + DECK_THICKNESS / 2, 0], DECK, 56)
  ]
  // Giunti radiali delle lastre del piano.
  for (let i = 0; i < 4; i += 1) {
    solids.push(box([0.05, 0.004, deck * 2 - 0.2], [0, PLATFORM_TOP + 0.002, 0], SEAM, [0, (i * Math.PI) / 4, 0]))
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
}

/**
 * Piattaforma girevole di una baia: un disco d'acciaio basso, senza altro.
 * La corona sul bordo ha le strisce di pericolo, consumate dal passaggio.
 */
export function BayPlatform({ bayId, active }: BayPlatformProps) {
  const layout = getBayLayout(bayId)
  const radius = layout.platformRadius
  const geometry = useMemo(() => mergeSolids(buildPlatform(radius)), [radius])
  const rim = useMemo(() => rimGeometry(radius - RIM_WIDTH + 0.08, radius - 0.08), [radius])
  const rimY = PLATFORM_TOP - DECK_THICKNESS + 0.002
  const group = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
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
    </group>
  )
}
