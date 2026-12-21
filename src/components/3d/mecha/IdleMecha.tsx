import { useCallback, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { spawnPuffs, spawnVentHeat } from '@/field/effects'
import { createLegPose } from '@/sim/legKinematics'
import type { MechRig } from '@/sim/rig'
import type { BayState } from '@/types/mecha'
import { MechaModel } from '../MechaModel'
import { SegmentBatching } from '../StaticBatch'
import { bayTurn, bayYaw, setBayTurn } from '../turntable'

/** Il mech passa il peso da una gamba all'altra ogni tanti secondi. */
const SHIFT_PERIOD = 17
/** Quanto cede la gamba carica, unità di progetto. */
const SHIFT_DEPTH = 0.03
/** Respiro delle sospensioni in pressione. */
const BREATH = 0.006
/** Punto di collimazione delle armi davanti al mech, metri. */
const AIM_DISTANCE = 45

/**
 * La piattaforma presenta il mech: gira piano, si ferma, torna. Ogni partenza e ogni
 * arresto fanno lavorare la molla del busto. Angolo piccolo: le ombre dell'hangar sono
 * congelate, e oltre i dieci gradi si vedrebbe che non seguono.
 */
const TURN_PERIOD = 30
const TURN_ANGLE = 0.15
/** All'accensione le gambe cedono e le sospensioni lo riportano su, con un rimbalzo. */
const WAKE = { depth: 0.11, decay: 1.2, beat: 2.7 }
/** Secondi fra due sfiati dei martinetti. */
const RELEASE_EVERY: [number, number] = [7, 15]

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
 * brandeggio e l'antenna gira; dalle ventole sale aria calda e ogni tanto un
 * martinetto scarica la pressione. Nessuna fisica: è la stessa posa che in missione
 * scrive il motore, scritta qui a mano.
 */
export function IdleMecha({ bay, rig, onReady }: IdleMechaProps) {
  const layout = getBayLayout(bay.id)
  const root = useRef<THREE.Group>(null)
  const sag = rig.suspension?.staticSag ?? 0
  const pose = useMemo(() => createLegPose(rig.legs.length, sag / rig.scale), [rig, sag])
  const aim = useMemo(() => new THREE.Vector3(), [])
  const signature = useMemo(() => JSON.stringify(bay.loadout), [bay.loadout])

  const awake = useRef({ since: 0, shown: false, ventAt: 0, releaseAt: 3 })
  const jet = useMemo(() => new THREE.Vector3(), [])
  const show = useCallback(() => {
    awake.current.shown = true
    onReady()
  }, [onReady])

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + bay.id * 3.7
    const life = awake.current
    if (life.shown) life.since += Math.min(delta, 0.05)
    const shift = dwell(t, SHIFT_PERIOD) * SHIFT_DEPTH
    const wake = life.shown ? WAKE.depth * Math.exp(-WAKE.decay * life.since) * Math.cos(WAKE.beat * life.since) : 0
    const breath = Math.sin(t * 1.1) * BREATH + wake
    // Si entra nel giro piano: all'accensione la piattaforma è ancora dove l'aveva lasciata.
    const turnTo = dwell(life.since, TURN_PERIOD) * TURN_ANGLE
    setBayTurn(bay.id, bayTurn(bay.id) + (turnTo - bayTurn(bay.id)) * Math.min(1, delta * 4))
    const yaw = bayYaw(bay.id)
    for (const leg of rig.legs) pose.compression[leg.index] = sag / rig.scale + breath + leg.side * shift * 0.5
    // Scafo e bacino scendono insieme dalla parte carica.
    const halfStance = Math.max(0.2, Math.abs(rig.design.legs[0]?.hip[0] ?? 0.5))
    root.current?.position.set(layout.position[0], PLATFORM_TOP - sag - breath * rig.scale, layout.position[2])
    root.current?.rotation.set(0, yaw, -(shift * 0.5) / halfStance)
    pose.up[0] = Math.sin(-(shift * 0.5) / halfStance)
    pose.sway[0] = shift * 0.6

    const sweep = dwell(t * 0.9, 17) * 0.3 + yaw
    aim.set(layout.position[0] + Math.sin(sweep) * AIM_DISTANCE, 3 + dwell(t, 13) * 4 + 4, layout.position[2] + Math.cos(sweep) * AIM_DISTANCE)

    if (!life.shown || !root.current) return
    if (clock.elapsedTime > life.ventAt) {
      life.ventAt = clock.elapsedTime + 0.11
      spawnVentHeat(root.current.position, yaw, rig.hull, 0.35 + Math.abs(shift) * 8)
    }
    if (life.since > life.releaseAt) {
      life.releaseAt = life.since + RELEASE_EVERY[0] + Math.random() * (RELEASE_EVERY[1] - RELEASE_EVERY[0])
      const leg = rig.legs[Math.floor(Math.random() * rig.legs.length)]
      if (!leg) return
      // Dal ginocchio, verso l'esterno.
      jet.set(leg.hip[0] + leg.side * 0.35 * rig.scale, leg.hip[1] * 0.55, -0.2 * rig.scale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(root.current.position)
      spawnPuffs('smoke', jet, 7, { radius: 0.12, size: 0.28, rise: 0.5, life: 1.3, alpha: 0.2, shade: 0.8 })
      sound.vent([jet.x, jet.y, jet.z])
    }
  })

  return (
    <group ref={root} position={[layout.position[0], PLATFORM_TOP - sag, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
      <SegmentBatching signature={signature} onReady={show} fused={rig.height * 1.4}>
        <MechaModel loadout={bay.loadout} bayId={bay.id} rig={rig} pose={pose} aimAt={aim} />
      </SegmentBatching>
    </group>
  )
}
