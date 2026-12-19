import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { getPilot } from '@/data/crew'
import { pilotOfBay, useCrewStore } from '@/store/useCrewStore'
import type { BayId } from '@/types/mecha'
import { FIGURE_SCALE, PILOT_PALETTE, paintFigure, type FigurePalette } from './figures'
import { usePilotPoses } from './pilotPoses'
import { bayYaw } from './turntable'

/* ============================================================================
 * Sala del mech
 * Aperta la scheda di un mech l'hangar si spegne: restano la sua piattaforma,
 * un pavimento scuro che si perde nel buio e il suo pilota in piedi lì accanto,
 * che dà la misura della macchina.
 * ========================================================================== */

const FLOOR = '#16181a'

export function Showroom({ bayId }: { bayId: BayId }) {
  const layout = getBayLayout(bayId)
  const poses = usePilotPoses()
  useCrewStore((state) => state.assignments)
  const pilot = getPilot(pilotOfBay(bayId))
  const turn = useRef<THREE.Group>(null)
  const figure = useMemo(() => {
    const palette = [...PILOT_PALETTE] as FigurePalette
    if (pilot) palette[5] = pilot.helmet
    return paintFigure(poses.fermo, palette)
  }, [poses, pilot])
  const rings = useMemo(() => {
    // Cerchi concentrici verniciati a terra: danno il piano anche dove non arriva la luce.
    const shapes = [1.35, 1.9, 2.7].map((k) => new THREE.RingGeometry(layout.platformRadius * k, layout.platformRadius * k + 0.05, 96))
    return shapes
  }, [layout.platformRadius])

  useFrame(() => {
    if (turn.current) turn.current.rotation.y = bayYaw(bayId)
  })

  return (
    <group position={[layout.position[0], 0, layout.position[2]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <circleGeometry args={[layout.platformRadius * 9, 72]} />
        <meshLambertMaterial color={FLOOR} />
      </mesh>
      {rings.map((geometry, index) => (
        <mesh key={index} geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
          <meshBasicMaterial color="#2b2f33" />
        </mesh>
      ))}
      <group ref={turn} rotation={[0, layout.yaw, 0]}>
        <mesh geometry={figure} position={[-layout.platformRadius * 0.52, PLATFORM_TOP, layout.platformRadius * 0.62]} rotation={[0, 0.5, 0]} scale={FIGURE_SCALE} castShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
      </group>
    </group>
  )
}
