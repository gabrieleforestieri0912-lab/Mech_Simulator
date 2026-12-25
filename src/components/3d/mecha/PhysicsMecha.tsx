import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RigidBody, useAfterPhysicsStep, useBeforePhysicsStep, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { playerEffects } from '@/field/damage'
import { field, useFieldStore } from '@/field/fieldState'
import { PLATFORM_TOP, bayLocalToWorld, getBayLayout } from '@/data/bays'
import { getArms } from '@/data/partsCatalog'
import { fallBus, shakeBus } from '@/lib/events'
import { weaponSlotName } from '@/lib/names'
import type { LegPose } from '@/sim/legKinematics'
import { CARGO_ID, buildMassModel, summarizeMass, withCargo, type BodyId } from '@/sim/massModel'
import type { MechRig } from '@/sim/rig'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayState, ResolvedLoadout, Vec3 } from '@/types/mecha'
import { SegmentBatching } from '../StaticBatch'
import { MechaModel } from '../MechaModel'
import { MassCollider } from './MassCollider'
import { PhysicsArm } from './PhysicsArm'
import { findShown, useFireControl, type MechBodies } from './useFireControl'
import { useLegSuspension } from './useLegSuspension'
import { useStressTest } from './useStressTest'

/** Sotto questa quota il telaio è uscito dal mondo: lo si riporta sulla piattaforma. */
const OUT_OF_WORLD_Y = -4

interface PhysicsMechaProps {
  bay: BayState
  rig: MechRig
  resolved: ResolvedLoadout
  pose: LegPose
  /** Il modello è fuso e a schermo: fino a quel momento non si vede nulla. */
  onReady?: () => void
  /** In missione il pilota lo guida: marcia, mira e fuoco vengono dai comandi. */
  mission?: boolean
  /**
   * Dove nasce, se non sulla piattaforma della baia: un mech rubato o ripreso a missione
   * in corso parte da dove stava, con il suo orientamento (vedi `hijack.ts`).
   */
  spawn?: { x: number; z: number; yaw: number }
}

/** Velocità massima di marcia per tipo di gambe, m/s. */
const MAX_SPEED = { biped: 8, reverse: 9.5, quad: 5, tracks: 6 } as const
/** Velocità massima di rotazione dello scafo, rad/s: il busto va dove guarda il pilota quasi subito. */
const MAX_TURN = { biped: 3, reverse: 3.2, quad: 2.2, tracks: 2.4 } as const
/** Quanto la virata insegue lo sguardo: a 0,2 rad di scarto il mech gira alla massima velocità. */
const LOOK_FOLLOW = 5
/** Velocità di lato, in quota di quella in avanti. */
const STRAFE_FRACTION = 0.6
/** Quota del serbatoio bruciata da un salto. */
const JUMP_FUEL = 0.004
const PLAYER_HULL = { kind: 'player', part: 'hull' } as const

/**
 * Mecha in collaudo.
 * - Scafo, reattore, gambe e armi dorsali formano un corpo rigido la cui massa
 *   e il cui baricentro derivano dal modello delle masse.
 * - Le gambe lo reggono con sospensioni attive (vedi `useLegSuspension`).
 * - Le braccia sono corpi separati, incernierati con servo alla spalla.
 * - Rinculo e impatti sono impulsi applicati nel punto in cui avvengono.
 * - Il modello è disegnato a segmenti rigidi (vedi `StaticBatch`), così anche
 *   in movimento costa poche decine di draw call.
 */
export function PhysicsMecha({ bay, rig, resolved, pose, onReady, mission = false, spawn }: PhysicsMechaProps) {
  const bayLayout = getBayLayout(bay.id)
  const layout = useMemo(() => (spawn ? { ...bayLayout, position: [spawn.x, 0, spawn.z] as Vec3, yaw: spawn.yaw } : bayLayout), [bayLayout, spawn])
  const arms = getArms(bay.loadout.armsId)
  const pushLog = useHangarStore((state) => state.pushLog)

  const hull = useRef<RapierRigidBody>(null)
  const leftArm = useRef<RapierRigidBody>(null)
  const rightArm = useRef<RapierRigidBody>(null)
  const bodies = useMemo<MechBodies>(() => ({ hull, leftArm, rightArm }), [])

  // In missione le munizioni a bordo sono un elemento di massa in più, nel vano posteriore dello scafo.
  const elements = useMemo(() => {
    const base = buildMassModel(resolved, rig)
    // Munizioni, carburante e ricambi: tutto ciò che il pilota ha imbarcato.
    return mission ? withCargo(base, rig, field.player.ammoMass + field.player.cargoMass) : base
  }, [resolved, rig, mission])
  /** Collider per elemento: in missione il carico cala e le armi sganciate non pesano più. */
  const colliders = useRef(new Map<string, RapierCollider>())
  const trackCollider = useCallback((id: string, collider: RapierCollider | null) => {
    if (collider) colliders.current.set(id, collider)
    else colliders.current.delete(id)
  }, [])
  const weighed = useRef({ cargo: -1, dropped: 0 })
  const elementsOf = useCallback((body: BodyId) => elements.filter((element) => element.body === body), [elements])
  const massSummary = useMemo(() => summarizeMass(elements), [elements])
  const comHeight = massSummary.com[1]

  const scene = useThree((state) => state.scene)
  // Il telaio nasce già assestato sulle sospensioni: niente caduta iniziale.
  // Sul campo, fuori dalla piattaforma, il mech poggia sul terreno.
  const rideHeight = (spawn ? 0 : PLATFORM_TOP) - (rig.suspension?.staticSag ?? 0)
  const toWorld = useCallback(
    (local: Vec3): Vec3 => {
      if (!spawn) return bayLocalToWorld(bay.id, [local[0], local[1] + rideHeight, local[2]])
      const c = Math.cos(spawn.yaw)
      const s = Math.sin(spawn.yaw)
      return [spawn.x + local[0] * c + local[2] * s, local[1] + rideHeight, spawn.z - local[0] * s + local[2] * c]
    },
    [bay.id, rideHeight, spawn]
  )
  const hullPosition = useMemo(() => toWorld([0, 0, 0]), [toWorld])
  const hullRotation = useMemo<Vec3>(() => [0, layout.yaw, 0], [layout.yaw])

  // I pezzi rigidi del modello si rifondono solo se cambia l'equipaggiamento.
  const signature = useMemo(() => JSON.stringify(bay.loadout), [bay.loadout])

  const onFallen = useCallback(() => {
    pushLog('critical', 'Telaio a terra: fra poco si rialza da solo')
    shakeBus.emit(0.9)
    const position = hull.current?.translation()
    if (position) fallBus.emit({ position: [position.x, position.y, position.z], tons: massSummary.mass / 1000 })
  }, [pushLog, massSummary.mass])

  const suspension = useLegSuspension({ body: hull, rig, comHeight, pose, engineOn: bay.engineOn, mass: massSummary.mass, onFallen })
  const control = useFireControl({ bay, rig, resolved, bodies, mission })
  useStressTest(bay.stressTick, rig, hull)

  /* --------------------------- Guida in missione --------------------------- */
  const maxLoad = Math.max(1, resolved.legs?.maxLoad ?? 0)
  const legType = rig.legType ?? 'biped'
  // Il Titan allunga il passo; il telaio leggero ha gambe più corte e le muove più in fretta, ma non abbastanza da pareggiare.
  const titanFactor = rig.scale > 1 ? 1.25 : Math.sqrt(rig.scale)

  useEffect(() => {
    if (!mission) return
    field.playerRig = rig
    return () => {
      field.playerRig = null
    }
  }, [mission, rig])

  useBeforePhysicsStep(() => {
    if (!mission) return
    // In missione la marcia è diretta: velocità costante finché si tiene premuto, ferma al rilascio.
    suspension.direct = true
    // Il peso vero: colpi sparati, carburante bruciato, armi sganciate. A passi di 20 kg, che il telaio non avverte.
    const cargo = field.player.ammoMass + field.player.cargoMass
    if (Math.abs(cargo - weighed.current.cargo) > 20) {
      weighed.current.cargo = cargo
      colliders.current.get(CARGO_ID)?.setMass(cargo)
    }
    const dropped = field.player.weapons.filter((state) => state.ejected)
    if (dropped.length !== weighed.current.dropped) {
      weighed.current.dropped = dropped.length
      for (const { mount } of dropped) {
        // Con la massa se ne va anche l'ingombro: i colpi passano dove l'arma non c'è più.
        colliders.current.get(`weapon-${mount}`)?.setMass(0)
        colliders.current.get(`weapon-${mount}`)?.setEnabled(false)
        const slot = findShown(scene, weaponSlotName(bay.id, mount))
        if (slot) slot.visible = false
      }
    }
    const live = useFieldStore.getState().phase === 'combat'
    const effects = playerEffects()
    // Lo stesso peso che mostra la plancia: scende sparando, bruciando carburante e sganciando armi.
    const loadRatio = (field.player.massKg + field.player.ammoMass + field.player.cargoMass) / maxLoad
    const cap = MAX_SPEED[legType] * titanFactor * Math.max(0.35, 1.2 - 0.45 * loadRatio) * effects.speed
    // Senza carburante né batteria le gambe non hanno energia.
    const powered = field.player.fuel > 0 || field.player.battery > 0
    const forward = live && powered ? field.input.forward : 0
    suspension.drive.speed = forward * (forward < 0 ? cap * 0.45 : cap)
    // Di lato si va a poco più di metà della marcia avanti; in diagonale la somma non la supera.
    const strafe = live && powered ? field.input.strafe : 0
    suspension.drive.strafe = strafe * cap * STRAFE_FRACTION
    if (forward !== 0 && strafe !== 0) {
      suspension.drive.speed *= Math.SQRT1_2
      suspension.drive.strafe *= Math.SQRT1_2
    }
    // Con A/D il pilota gira il mech a mano; altrimenti scafo e gambe ruotano verso dove guarda.
    // Col pilota automatico il mech gira solo dove lo manda lui, non dove guarda chi sta in cabina.
    const following = !field.autopilot && field.input.turn === 0 && field.time >= field.look.holdUntil
    const steer = field.input.turn !== 0 ? field.input.turn : following ? THREE.MathUtils.clamp(field.look.yaw * LOOK_FOLLOW, -1, 1) : 0
    suspension.drive.turn = (live && powered ? steer : 0) * MAX_TURN[legType] * (rig.scale > 1 ? 0.7 : 1) * (0.5 + 0.5 * effects.speed)
    // Salto: una richiesta per pressione, che il risolutore esegue solo con i piedi a terra.
    if (field.input.jump) {
      field.input.jump = false
      if (live && powered && !suspension.airborne && field.time >= suspension.jumpReady) {
        suspension.jump = true
        field.player.fuel = Math.max(0, field.player.fuel - JUMP_FUEL)
        shakeBus.emit(0.35)
      }
    }
  })
  useAfterPhysicsStep(() => {
    const body = hull.current
    if (body && mission) {
      const t = body.translation()
      const r = body.rotation()
      const v = body.linvel()
      field.player.position.set(t.x, t.y, t.z)
      field.player.velocity.set(v.x, v.y, v.z)
      // Direzione dello scafo: l'asse +Z locale proiettato sul piano.
      field.player.heading = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x))
      field.player.speed = Math.hypot(v.x, v.z)
      field.player.fallen = suspension.fallen
      field.player.stalled = suspension.stalled
      // Atterraggio: il colpo sui piedi si sente in cabina e fa tremare il terreno.
      if (suspension.landed > 0) {
        shakeBus.emit(Math.min(1, 0.3 + suspension.landed * 0.08))
        fallBus.emit({ position: [t.x, t.y, t.z], tons: (massSummary.mass / 1000) * Math.min(1, suspension.landed / 8) })
        suspension.landed = 0
      }
    }
    if (suspension.rose) {
      suspension.rose = false
      pushLog('success', 'Telaio di nuovo in piedi')
    }
    if (!body || body.translation().y > OUT_OF_WORLD_Y) return
    body.setTranslation({ x: hullPosition[0], y: hullPosition[1] + 1, z: hullPosition[2] }, true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  })

  return (
    <SegmentBatching signature={signature} onReady={onReady} fused={rig.height * 1.4}>
      <RigidBody
        ref={hull}
        position={hullPosition}
        rotation={hullRotation}
        colliders={false}
        linearDamping={0.05}
        angularDamping={0.25}
        canSleep={false}
        ccd
        userData={mission ? PLAYER_HULL : undefined}
      >
        {elementsOf('hull').map((element) => (
          <MassCollider key={element.id} element={element} onCollider={trackCollider} />
        ))}
        <MechaModel loadout={bay.loadout} bayId={bay.id} rig={rig} pose={pose} showArms={false} aimAt={mission ? field.player.aimPoint : undefined} />
      </RigidBody>

      {arms &&
        rig.arms.map((arm) => {
          const id: BodyId = arm.side === -1 ? 'leftArm' : 'rightArm'
          return (
            <PhysicsArm
              key={id}
              bay={bay}
              rig={rig}
              arm={arm}
              arms={arms}
              hull={hull}
              body={bodies[id]}
              elements={elementsOf(id)}
              position={toWorld(arm.pivot)}
              yaw={layout.yaw}
              control={control}
              suspension={suspension}
              mission={mission}
              onCollider={trackCollider}
            />
          )
        })}
    </SegmentBatching>
  )
}
