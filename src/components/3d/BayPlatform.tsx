import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import type { BayId } from '@/types/mecha'
import { bakedMaterial, useHangarModel } from './hangarModel'
import { bayTurn, bayYaw, blocksView, setBayTurn } from './turntable'

/** La corona della baia selezionata è più viva: strisce e luci di bordo sono le stesse. */
const RIM_IDLE = new THREE.Color(0.8, 0.8, 0.8)
const RIM_ACTIVE = new THREE.Color(1.7, 1.6, 1.4)

interface BayPlatformProps {
  bayId: BayId
  active: boolean
  /** Senza ponteggi: nella sala del mech la macchina si guarda da ogni lato. */
  bare?: boolean
}

/**
 * Piattaforma girevole di una baia: un disco d'acciaio a settori imbullonati,
 * con le strisce di pericolo sul bordo, e due ponteggi fatti per le persone: è
 * accanto a loro che si capisce quanto è alto il mech. I modelli stanno in
 * `hangar.glb`, uno per classe.
 */
export function BayPlatform({ bayId, active, bare = false }: BayPlatformProps) {
  const layout = getBayLayout(bayId)
  const { shape, materials, metalMap } = useHangarModel()
  const rim = useMemo(() => bakedMaterial({ map: metalMap }), [metalMap])
  rim.color.copy(active ? RIM_ACTIVE : RIM_IDLE)
  const group = useRef<THREE.Group>(null)
  const towers = useRef<THREE.Mesh>(null)
  useFrame(({ camera }, delta) => {
    if (towers.current) towers.current.visible = !bare && !blocksView(bayId, camera)
    // Lasciata la baia, la piattaforma torna da sola al suo posto.
    if (!active && bayTurn(bayId) !== 0) setBayTurn(bayId, Math.abs(bayTurn(bayId)) < 1e-3 ? 0 : bayTurn(bayId) * Math.exp(-delta * 1.5))
    if (group.current) group.current.rotation.y = bayYaw(bayId)
  })

  return (
    <group ref={group} position={[layout.position[0], 0, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      <mesh geometry={shape(`piano-${layout.mechClass}`)} material={materials.deck} receiveShadow />
      <mesh geometry={shape(`bordo-${layout.mechClass}`)} material={rim} />
      <mesh ref={towers} geometry={shape(`ponteggi-${layout.mechClass}`)} material={materials.metal} castShadow renderOrder={1} />
    </group>
  )
}
