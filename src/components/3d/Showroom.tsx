import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { getPilot } from '@/data/crew'
import { pilotOfBay, useCrewStore } from '@/store/useCrewStore'
import type { BayId } from '@/types/mecha'
import { FIGURE_SCALE, pilotFigure } from './figures'
import { useHangarModel } from './hangarModel'
import { usePilotPoses } from './pilotPoses'
import { bayYaw } from './turntable'

/* ============================================================================
 * Sala del mech
 * Aperta la scheda di un mech l'hangar si spegne: restano la sua piattaforma,
 * un pavimento scuro che si perde nel buio e il suo pilota in piedi lì accanto,
 * che dà la misura della macchina.
 * ========================================================================== */

/** Raggio della piattaforma per cui è modellata `sala` in `hangar.glb`. */
const ROOM_RADIUS = 4.6

export function Showroom({ bayId }: { bayId: BayId }) {
  const layout = getBayLayout(bayId)
  const poses = usePilotPoses()
  useCrewStore((state) => state.assignments)
  const pilot = getPilot(pilotOfBay(bayId))
  const turn = useRef<THREE.Group>(null)
  const figure = useMemo(() => pilotFigure(poses.fermo, pilot), [poses, pilot])
  const { shape, materials } = useHangarModel()
  const scale = layout.platformRadius / ROOM_RADIUS

  useFrame(() => {
    if (turn.current) turn.current.rotation.y = bayYaw(bayId)
  })

  return (
    <group position={[layout.position[0], 0, layout.position[2]]}>
      <mesh geometry={shape('sala')} material={materials.room} position={[0, 0.002, 0]} scale={[scale, 1, scale]} receiveShadow />
      <group ref={turn} rotation={[0, layout.yaw, 0]}>
        <mesh name="pilot-figure" geometry={figure} position={[-layout.platformRadius * 0.52, PLATFORM_TOP, layout.platformRadius * 0.62]} rotation={[0, 0.5, 0]} scale={FIGURE_SCALE} castShadow>
          <meshLambertMaterial vertexColors />
        </mesh>
      </group>
    </group>
  )
}
