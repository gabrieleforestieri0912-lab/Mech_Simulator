import { useEffect, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { MECH_CLASS_SCALE, PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId } from '@/types/mecha'
import { blocksView } from './turntable'

/* ============================================================================
 * Mech cliccabili
 * In hangar si sceglie un mech anche facendoci clic sopra: un volume invisibile
 * grande quanto lui riceve il puntatore, lo evidenzia con un anello a terra e,
 * al clic, apre la sua baia con i pannelli per modificarlo. Un trascinamento
 * della camera non conta come clic.
 * ========================================================================== */

/** Ingombro di un mech standard alla scala di progetto: larghezza, altezza, profondità. */
const BODY: [number, number, number] = [4.4, 5.6, 3.4]
/** Oltre questi pixel di spostamento fra pressione e rilascio è un trascinamento della camera. */
const DRAG_PIXELS = 6

export function BayPicker({ bayId }: { bayId: BayId }) {
  const layout = getBayLayout(bayId)
  const scale = MECH_CLASS_SCALE[layout.mechClass]
  const [hovered, setHovered] = useState(false)
  const ring = useRef<THREE.Mesh>(null)
  const active = useHangarStore((state) => state.activeBay === bayId && state.cameraMode === 'bay')
  // Una baia vuota (mech rottamato o ancora sul campo) non ha nulla da cliccare.
  const empty = useCompanyStore((state) => {
    const status = state.wear[bayId]?.status
    return status === 'empty' || status === 'recovering'
  })

  // Uscendo dalla scena (parte una missione) il puntatore torna quello normale.
  useEffect(
    () => () => {
      document.body.style.cursor = ''
    },
    []
  )

  useFrame(({ camera, clock }) => {
    const mesh = ring.current
    if (!mesh) return
    // Un mech nascosto perché copre la baia aperta non si evidenzia.
    mesh.visible = hovered && !active && !blocksView(bayId, camera)
    if (mesh.visible) (mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(clock.elapsedTime * 5) * 0.2
  })

  if (empty) return null

  const over = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (active) return
    setHovered(true)
    document.body.style.cursor = 'pointer'
  }
  const out = () => {
    setHovered(false)
    document.body.style.cursor = ''
  }
  const click = (event: ThreeEvent<MouseEvent>) => {
    // Il mech più vicino alla camera prende il clic, non quelli dietro.
    event.stopPropagation()
    if (event.delta > DRAG_PIXELS || active) return
    out()
    useHangarStore.getState().setActiveBay(bayId)
  }

  return (
    <group position={[layout.position[0], PLATFORM_TOP, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      <mesh position={[0, (BODY[1] * scale) / 2, 0]} onPointerOver={over} onPointerOut={out} onClick={click}>
        <boxGeometry args={[BODY[0] * scale, BODY[1] * scale, BODY[2] * scale]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} visible={false}>
        <ringGeometry args={[layout.platformRadius * 0.9, layout.platformRadius * 0.97, 64]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}
