import { startTransition, useCallback, useEffect, useMemo, useState } from 'react'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { PLATFORM_TOP, bayLocalToWorld, getBayLayout } from '@/data/bays'
import { isDisarmed, resolveLoadout } from '@/data/partsCatalog'
import { createLegPose, resetLegPose } from '@/sim/legKinematics'
import { computeMechRig } from '@/sim/rig'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { DisarmedHologram } from '../DisarmedHologram'
import { useFieldStore } from '@/field/fieldState'
import { useRideStore } from '@/field/hijack'
import type { BayId, BayState } from '@/types/mecha'
import { IdleMecha } from './IdleMecha'
import { PhysicsMecha } from './PhysicsMecha'
import { StaticMecha } from './StaticMecha'

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface MechaAssemblyProps {
  bayId: BayId
  active: boolean
  /** Tolto dalla scena perché sta sulla corsia di tiro di un'altra baia. */
  cleared?: boolean
  /** Nascosto senza smontarlo: la sala di un altro mech è aperta. */
  veiled?: boolean
}

/**
 * Lo stato del bersaglio cambia a ogni colpo e non riguarda il mecha: chi lo
 * ignora non ridisegna il modello durante una raffica.
 */
function sameMech(a: BayState, b: BayState): boolean {
  return (
    a.loadout === b.loadout &&
    a.testMode === b.testMode &&
    a.engineOn === b.engineOn &&
    a.fireTick === b.fireTick &&
    a.stressTick === b.stressTick &&
    a.lastEquip === b.lastEquip
  )
}

/**
 * Mecha di una baia.
 * Ricava dal loadout il rig (geometria) e il canale di posa delle gambe, poi
 * sceglie la rappresentazione: statica in costruzione e nelle baie in secondo
 * piano, simulata quando la baia attiva è in collaudo.
 * Il modello statico resta montato anche in collaudo, nascosto: copre i
 * fotogrammi in cui quello simulato viene montato e fuso, e a collaudo finito
 * è già pronto, senza una nuova fusione.
 * Il modello simulato sono centinaia di elementi: montarli in un colpo solo
 * ferma il rendering per un decimo di secondo, quindi entra come transizione
 * e React lo prepara a pezzi tra un fotogramma e l'altro.
 */
export function MechaAssembly({ bayId, active, cleared = false, veiled = false }: MechaAssemblyProps) {
  const bay = useStoreWithEqualityFn(useHangarStore, (state) => state.bays[bayId - 1], sameMech)
  const resolved = useMemo(() => resolveLoadout(bay.loadout), [bay.loadout])
  const { targetDistance } = getBayLayout(bay.id)
  const rig = useMemo(() => computeMechRig(bay.loadout, resolved, { targetDistance }), [bay.loadout, resolved, targetDistance])
  // La posa delle gambe è alla scala di progetto del modello.
  const restSag = (rig.suspension?.staticSag ?? 0) / rig.scale
  const pose = useMemo(() => createLegPose(rig.legs.length, restSag), [rig, restSag])
  const testing = active && bay.testMode
  const [simulated, setSimulated] = useState(false)
  const [simulatedReady, setSimulatedReady] = useState(false)
  const markSimulatedReady = useCallback(() => setSimulatedReady(true), [])

  // In missione il modello simulato arriva a terra con lo sgancio: fino ad allora il mech è appeso.
  const phase = useFieldStore((state) => state.phase)
  const hanging = testing && (phase === 'drop' || phase === 'idle')

  useEffect(() => {
    if (testing) {
      if (!hanging) startTransition(() => setSimulated(true))
      return
    }
    // Finito il collaudo le gambe tornano alla posa di riposo.
    resetLegPose(pose, restSag)
    setSimulated(false)
    setSimulatedReady(false)
  }, [testing, hanging, pose, restSag])

  // A missione in corso il pilota può guidare un altro mech: uno rubato, o il suo ripreso altrove.
  const ride = useRideStore((state) => (testing ? state.ride : null))
  const rideBay = useMemo(() => (ride ? { ...bay, loadout: ride.loadout } : bay), [bay, ride])
  const rideResolved = useMemo(() => (ride ? resolveLoadout(ride.loadout) : resolved), [ride, resolved])
  const rideRig = useMemo(() => (ride ? computeMechRig(ride.loadout, rideResolved, { targetDistance }) : rig), [ride, rideResolved, targetDistance, rig])
  const ridePose = useMemo(() => (ride ? createLegPose(rideRig.legs.length, (rideRig.suspension?.staticSag ?? 0) / rideRig.scale) : pose), [ride, rideRig, pose])
  const spawn = useMemo(() => (ride ? { x: ride.x, z: ride.z, yaw: ride.yaw } : undefined), [ride])

  // Rottamato, o ancora sul campo con la squadra di recupero: la piattaforma è vuota.
  const scrapped = useCompanyStore((state) => {
    const status = state.wear[bay.id]?.status
    return status === 'empty' || status === 'recovering'
  })
  // Il mech della baia aperta è acceso: entra quando è fuso, fino ad allora resta quello fermo.
  const opened = useHangarStore((state) => state.cameraMode === 'bay')
  const idling = active && opened && !testing && !scrapped && !REDUCED_MOTION
  const [idleReady, setIdleReady] = useState(false)
  const markIdleReady = useCallback(() => setIdleReady(true), [])
  useEffect(() => {
    if (!idling) setIdleReady(false)
  }, [idling])
  const disarmed = useMemo(() => isDisarmed(bay.loadout), [bay.loadout])
  // Davanti al centro dello scafo, all'altezza del ponte: è lì che mancano le armi.
  const hologram = useMemo(() => {
    const { hull } = rig.design
    const ride = PLATFORM_TOP - (rig.suspension?.staticSag ?? 0)
    const local: [number, number, number] = [0, ride + (hull.centerY + hull.height * 0.2) * rig.scale, (hull.depth / 2 + hull.prowLength + 0.5) * rig.scale]
    return { position: bayLocalToWorld(bay.id, local), size: 1.5 * rig.scale }
  }, [rig, bay.id])

  // A missione appena finita il mech è ancora sul campo: sparisce solo tornando in hangar.
  if (scrapped && !testing) return null

  return (
    <>
      {disarmed && !cleared && !veiled && !testing && <DisarmedHologram position={hologram.position} size={hologram.size} />}
      {idling && <IdleMecha bay={bay} rig={rig} onReady={markIdleReady} />}
      {testing && simulated && <PhysicsMecha key={ride?.key ?? 'baia'} bay={rideBay} rig={rideRig} resolved={rideResolved} pose={ridePose} spawn={spawn} onReady={markSimulatedReady} mission />}
      {/* In missione i modelli fermi non servono: smontati, non solo nascosti, perché three.js
          ricalcola ogni frame le matrici anche degli oggetti invisibili (circa 900 per mech). */}
      {cleared || (testing && simulatedReady) ? null : <StaticMecha bay={bay} rig={rig} pose={pose} active={active} hidden={veiled || (idling && idleReady)} hoist={testing && hanging} />}
    </>
  )
}
