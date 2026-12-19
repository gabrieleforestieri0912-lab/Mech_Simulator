import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import type * as THREE from 'three'
import pilotUrl from '@/assets/models/pilot.glb?inline'

/* ============================================================================
 * Il pilota
 * «Mech Pilot UN.» di gueriero (CC BY 4.0, vedi `assets/models/CREDITS.md`):
 * tuta di volo, imbracatura e casco con la visiera. È nello stesso formato
 * delle figure dell'hangar (parte del corpo e braccio per vertice), quindi si
 * colora con `pilotPalette` e perde testa e braccia in prima persona come loro.
 * Due pose: in piedi accanto al mech, e seduto con l'origine negli occhi.
 * ========================================================================== */

export type PilotPose = 'fermo' | 'seduto'

export function usePilotPoses(): Record<PilotPose, THREE.BufferGeometry> {
  const { nodes } = useGLTF(pilotUrl)
  return useMemo(
    () => ({
      fermo: (nodes.fermo as THREE.Mesh).geometry,
      seduto: (nodes.seduto as THREE.Mesh).geometry
    }),
    [nodes]
  )
}

useGLTF.preload(pilotUrl)
