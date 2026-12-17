import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { dropPose, field } from '@/field/fieldState'
import { PLATFORM_TOP, bayLocalToWorld, getBayLayout } from '@/data/bays'
import { getPart } from '@/data/partsCatalog'
import type { LegPose } from '@/sim/legKinematics'
import { slotAnchor, type MechRig } from '@/sim/rig'
import type { BayState, Vec3 } from '@/types/mecha'
import { SparkBurst } from '../FX'
import { MechaModel } from '../MechaModel'
import { StaticBatch } from '../StaticBatch'
import { bayYaw, blocksView } from '../turntable'

interface EquipFx {
  id: number
  position: Vec3
}

let fxSequence = 0

interface StaticMechaProps {
  bay: BayState
  rig: MechRig
  pose: LegPose
  active: boolean
  /** In collaudo al suo posto c'è il modello simulato. */
  hidden?: boolean
  /** Appeso sotto l'elicottero durante lo sgancio. */
  hoist?: boolean
}

/**
 * Mecha fermo in hangar: nessun corpo rigido, nessun costo di simulazione, e
 * il modello fuso in poche mesh. Poggia già all'altezza di marcia calcolata
 * dalle sospensioni, quindi il passaggio al collaudo non produce scatti.
 */
export function StaticMecha({ bay, rig, pose, active, hidden = false, hoist = false }: StaticMechaProps) {
  const layout = getBayLayout(bay.id)
  const rideHeight = PLATFORM_TOP - (rig.suspension?.staticSag ?? 0)
  const [fx, setFx] = useState<EquipFx[]>([])
  const lastTick = useRef(bay.lastEquip?.tick ?? 0)

  const removeFx = useCallback((id: number) => {
    setFx((current) => current.filter((entry) => entry.id !== id))
  }, [])

  // Il modello si rifonde solo quando cambia qualcosa che si vede.
  const signature = useMemo(() => JSON.stringify(bay.loadout), [bay.loadout])

  // Scintille nel punto in cui è stato agganciato un modulo.
  useEffect(() => {
    const equip = bay.lastEquip
    if (!equip || !active || equip.tick === lastTick.current) return
    lastTick.current = equip.tick
    if (!getPart(equip.partId)) return
    const [x, y, z] = slotAnchor(rig, equip.slot)
    fxSequence += 1
    setFx((current) => [
      ...current,
      { id: fxSequence, position: bayLocalToWorld(bay.id, [x, y + rideHeight, z]) }
    ])
  }, [bay.lastEquip, bay.id, active, rig, rideHeight])

  const root = useRef<THREE.Group>(null)
  const offset = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock, camera }) => {
    const group = root.current
    if (!group) return
    if (!hoist) {
      group.visible = !hidden && !blocksView(bay.id, camera)
      group.position.set(layout.position[0], rideHeight, layout.position[2])
      group.rotation.set(0, bayYaw(bay.id), 0)
      return
    }
    // Visto da dentro si nasconde tutto: al suo posto c'è l'abitacolo.
    group.visible = !field.cabin.active
    dropPose(field.drop.progress, layout.yaw, offset)
    group.position.set(layout.position[0] + offset.x, rideHeight + offset.y, layout.position[2] + offset.z)
    // Appeso a due cavi il carico oscilla piano, di più finché è in volo.
    const sway = offset.y > 0.5 ? 0.04 : 0
    group.rotation.set(Math.sin(clock.elapsedTime * 0.9) * sway, layout.yaw + Math.sin(clock.elapsedTime * 0.4) * sway, Math.sin(clock.elapsedTime * 1.3) * sway * 0.6)
  })

  return (
    <>
      <group ref={root} position={[layout.position[0], rideHeight, layout.position[2]]} rotation={[0, layout.yaw, 0]} visible={!hidden}>
        <StaticBatch signature={signature}>
          <MechaModel loadout={bay.loadout} bayId={bay.id} rig={rig} pose={pose} />
        </StaticBatch>
      </group>
      {fx.map((entry) => (
        <EquipBurst key={entry.id} fx={entry} onDone={removeFx} />
      ))}
    </>
  )
}

function EquipBurst({ fx, onDone }: { fx: EquipFx; onDone: (id: number) => void }) {
  const done = useCallback(() => onDone(fx.id), [fx.id, onDone])
  return <SparkBurst position={fx.position} scale={1.1} count={22} onDone={done} />
}
