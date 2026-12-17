import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { createLegPose } from '@/sim/legKinematics'
import type { MechRig } from '@/sim/rig'
import type { BayState } from '@/types/mecha'
import { MechaModel } from '../MechaModel'
import { SegmentBatching } from '../StaticBatch'

/** Il mech passa il peso da una gamba all'altra ogni tanti secondi. */
const SHIFT_PERIOD = 11
/** Quanto cede la gamba carica, unità di progetto. */
const SHIFT_DEPTH = 0.03
/** Respiro delle sospensioni in pressione. */
const BREATH = 0.006
/** Punto di collimazione delle armi davanti al mech, metri. */
const AIM_DISTANCE = 45

/** Va e viene fra −1 e 1 con una sosta agli estremi: i servocomandi puntano, si fermano, ripartono. */
function dwell(time: number, period: number): number {
  return Math.max(-1, Math.min(1, Math.sin((time * Math.PI * 2) / period) * 1.6))
}

interface IdleMechaProps {
  bay: BayState
  rig: MechRig
  /** Fuso e a schermo: chi lo monta può nascondere il modello fermo. */
  onReady: () => void
}

/**
 * Il mech della baia aperta, acceso. Le sospensioni respirano, il peso passa da
 * una gamba all'altra con i martinetti che lavorano, le armi fanno la prova di
 * brandeggio e l'antenna gira. Nessuna fisica: è la stessa posa che in missione
 * scrive il motore, scritta qui a mano.
 */
export function IdleMecha({ bay, rig, onReady }: IdleMechaProps) {
  const layout = getBayLayout(bay.id)
  const root = useRef<THREE.Group>(null)
  const sag = rig.suspension?.staticSag ?? 0
  const pose = useMemo(() => createLegPose(rig.legs.length, sag / rig.scale), [rig, sag])
  const aim = useMemo(() => new THREE.Vector3(), [])
  const signature = useMemo(() => JSON.stringify(bay.loadout), [bay.loadout])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + bay.id * 3.7
    const shift = dwell(t, SHIFT_PERIOD) * SHIFT_DEPTH
    const breath = Math.sin(t * 1.9) * BREATH
    for (const leg of rig.legs) pose.compression[leg.index] = sag / rig.scale + breath + leg.side * shift * 0.5
    // Scafo e bacino scendono insieme dalla parte carica.
    const halfStance = Math.max(0.2, Math.abs(rig.design.legs[0]?.hip[0] ?? 0.5))
    root.current?.position.set(layout.position[0], PLATFORM_TOP - sag - breath * rig.scale, layout.position[2])
    root.current?.rotation.set(0, layout.yaw, -(shift * 0.5) / halfStance)
    pose.up[0] = Math.sin(-(shift * 0.5) / halfStance)
    pose.sway[0] = shift * 0.6

    const sweep = dwell(t * 0.9, 17) * 0.3 + layout.yaw
    aim.set(layout.position[0] + Math.sin(sweep) * AIM_DISTANCE, 3 + dwell(t, 13) * 4 + 4, layout.position[2] + Math.cos(sweep) * AIM_DISTANCE)
  })

  return (
    <group ref={root} position={[layout.position[0], PLATFORM_TOP - sag, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      <SegmentBatching signature={signature} onReady={onReady}>
        <MechaModel loadout={bay.loadout} bayId={bay.id} rig={rig} pose={pose} aimAt={aim} />
      </SegmentBatching>
    </group>
  )
}
