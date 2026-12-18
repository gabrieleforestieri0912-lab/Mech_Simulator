import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CABLE_LENGTH, dropPose, field } from '@/field/fieldState'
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

/** Gravità del pendolo del carico appeso, e il suo smorzamento in aria (1/s). */
const HOIST_GRAVITY = 9.81
const HOIST_DAMPING = 0.55
/**
 * L'elicottero dello sgancio arriva e frena molto più bruscamente di una macchina vera:
 * il carico sente solo questa quota della sua accelerazione, entro questo limite, e non
 * si inclina mai oltre `HOIST_LIMIT` radianti.
 */
const HOIST_RESPONSE = 0.02
const HOIST_ACCEL = 130
const HOIST_LIMIT = 0.3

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
  /** Pendolo del carico appeso: dove stava il gancio, la sua velocità, e l'oscillazione avanti e di lato. */
  const swing = useMemo(() => ({ x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, fresh: 0, fore: 0, foreRate: 0, side: 0, sideRate: 0, bounce: 0, bounceRate: 0, up: new THREE.Vector3(), euler: new THREE.Euler(0, 0, 0, 'YXZ') }), [])
  useFrame(({ clock, camera }, rawDelta) => {
    const group = root.current
    if (!group) return
    if (!hoist) {
      swing.fresh = 0
      group.visible = !hidden && !blocksView(bay.id, camera)
      group.position.set(layout.position[0], rideHeight, layout.position[2])
      group.rotation.set(0, bayYaw(bay.id), 0)
      return
    }
    // Visto da dentro si nasconde tutto: al suo posto c'è l'abitacolo.
    group.visible = !field.cabin.active
    dropPose(field.drop.progress, layout.yaw, offset)
    // Il tempo vero del fotogramma, anche se è lungo: serve a misurare come si muove il gancio.
    const delta = Math.min(Math.max(rawDelta, 1e-3), 0.3)
    const hookX = layout.position[0] + offset.x
    const hookZ = layout.position[2] + offset.z
    const sin = Math.sin(layout.yaw)
    const cos = Math.cos(layout.yaw)
    /*
     * Il mech è un pendolo appeso al gancio dell'elicottero: quando la macchina frena
     * il carico va avanti, quando riparte resta indietro, e poi oscilla smorzandosi.
     * Lunghezza del pendolo: dai cavi al baricentro dello scafo.
     */
    const length = CABLE_LENGTH + Math.max(1, rig.height - rig.hull.centerY)
    const airborne = offset.y > 0.3
    if (swing.fresh > 1) {
      const vx = (hookX - swing.x) / delta
      const vz = (hookZ - swing.z) / delta
      const vy = (offset.y - swing.y) / delta
      const ax = THREE.MathUtils.clamp((vx - swing.vx) / delta, -HOIST_ACCEL, HOIST_ACCEL)
      const az = THREE.MathUtils.clamp((vz - swing.vz) / delta, -HOIST_ACCEL, HOIST_ACCEL)
      const ay = THREE.MathUtils.clamp((vy - swing.vy) / delta, -10, 10)
      swing.vx = vx
      swing.vz = vz
      swing.vy = vy
      // A terra i piedi fermano l'oscillazione.
      const damping = airborne ? HOIST_DAMPING : 9
      const stiffness = HOIST_GRAVITY / length
      const pushFore = ((ax * sin + az * cos) * HOIST_RESPONSE) / length
      const pushSide = ((ax * cos - az * sin) * HOIST_RESPONSE) / length
      // A passi brevi: il pendolo resta stabile anche con pochi fotogrammi al secondo.
      const steps = Math.max(1, Math.ceil(delta / (1 / 60)))
      const dt = delta / steps
      for (let k = 0; k < steps; k += 1) {
        swing.foreRate += (-stiffness * swing.fore - damping * swing.foreRate - pushFore) * dt
        swing.sideRate += (-stiffness * swing.side - damping * swing.sideRate - pushSide) * dt
        swing.fore = THREE.MathUtils.clamp(swing.fore + swing.foreRate * dt, -HOIST_LIMIT, HOIST_LIMIT)
        swing.side = THREE.MathUtils.clamp(swing.side + swing.sideRate * dt, -HOIST_LIMIT, HOIST_LIMIT)
        // I cavi sono elastici: il carico rimbalza appena quando la discesa cambia passo.
        swing.bounceRate += (-28 * swing.bounce - 3.2 * swing.bounceRate - ay * 0.6) * dt
        swing.bounce += swing.bounceRate * dt
      }
    } else {
      swing.vx = 0
      swing.vz = 0
      swing.vy = 0
    }
    swing.fresh += 1
    swing.x = hookX
    swing.z = hookZ
    swing.y = offset.y
    // Il vento e i rotori lo fanno dondolare anche quando l'elicottero è fermo, e ruotare piano sui cavi.
    const idle = airborne ? 0.022 : 0
    const t = clock.elapsedTime
    const fore = swing.fore + Math.sin(t * 0.9) * idle
    const side = swing.side + Math.sin(t * 1.3) * idle * 0.7
    // Il corpo pende lungo i cavi: carico in avanti = cima inclinata all'indietro.
    swing.euler.set(-fore, layout.yaw + Math.sin(t * 0.4) * (airborne ? 0.07 : 0), side)
    group.quaternion.setFromEuler(swing.euler)
    // Il gancio sta sopra la cima del mech, a un cavo di distanza: da lì il corpo pende.
    const hang = rig.height + CABLE_LENGTH
    swing.up.set(0, 1, 0).applyQuaternion(group.quaternion)
    group.position.set(hookX - swing.up.x * hang, rideHeight + offset.y + hang - swing.up.y * hang + swing.bounce * (airborne ? 1 : 0), hookZ - swing.up.z * hang)
    group.updateMatrixWorld()
    field.drop.hoist.copy(group.matrixWorld)
    // Priorità −2: dopo la regia, prima dell'elicottero, che aggancia i cavi a questa posa.
  }, -2)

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
