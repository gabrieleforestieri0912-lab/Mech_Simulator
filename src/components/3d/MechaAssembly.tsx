import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CapsuleCollider, CuboidCollider, RigidBody, useSphericalJoint } from '@react-three/rapier'
import type { RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { ALL_MOUNTS, getArms, getChassis, getLegs, getMountPositions, getPart, getWeapon } from '@/data/partsCatalog'
import { PLATFORM_TOP, bayLocalToWorld, getBayLayout, targetWorldPosition } from '@/data/bays'
import { computeBuildStats, isPhysicallyUnstable } from '@/lib/stats'
import { muzzleName } from '@/lib/names'
import { fireBus, impactBus, shakeBus } from '@/lib/textures'
import { clamp01 } from '@/lib/format'
import { getPalette } from '@/lib/palette'
import type { BayState, EquipSlot, MountId, Vec3 } from '@/types/mecha'
import { MechaModel } from './MechaModel'
import { ArmModel } from './parts/ArmModel'
import { HoloPulse, SparkBurst } from './FX'

const GRAVITY_SCALE = 1
/*
 * Il rinculo è espresso in N·s "di catalogo": va scalato sulla massa reale del
 * telaio. A 120 un singolo ciclo di fuoco da 4 armi spostava il mecha di oltre
 * due metri, facendolo uscire dall'inquadratura; 40 lo fa oscillare e
 * arretrare di poco, come un vero supporto stabilizzato.
 */
const RECOIL_SCALE = 40

interface LocalFx {
  id: number
  kind: 'spark' | 'holo'
  position: Vec3
  color: string
  scale: number
}

let fxCounter = 0

function isMountSlot(slot: EquipSlot): slot is MountId {
  return (ALL_MOUNTS as string[]).includes(slot)
}

function equipWorldPosition(bay: BayState, slot: EquipSlot): Vec3 {
  const layout = getBayLayout(bay.id)
  if (isMountSlot(slot)) {
    const position = getMountPositions(bay.loadout)[slot].position
    return bayLocalToWorld(bay.id, [position[0], PLATFORM_TOP + position[1], position[2]])
  }
  switch (slot) {
    case 'chassis':
      return bayLocalToWorld(bay.id, [0, PLATFORM_TOP + 3.1, 0])
    case 'legs':
      return bayLocalToWorld(bay.id, [0, PLATFORM_TOP + 1.1, 0])
    case 'arms':
      return bayLocalToWorld(bay.id, [layout.yaw > 0 ? -1.4 : 1.4, PLATFORM_TOP + 3.2, 0])
    case 'reactor':
      return bayLocalToWorld(bay.id, [0, PLATFORM_TOP + 3.35, -1])
    default:
      return bayLocalToWorld(bay.id, [0, PLATFORM_TOP + 2.5, 0])
  }
}

interface MechaAssemblyProps {
  bay: BayState
  active: boolean
}

/**
 * Assemblaggio della baia.
 * - build mode / baie inattive: modello statico, nessuna simulazione.
 * - test mode attiva: torso rigido + braccia articolate con giunti sferici,
 *   rinculo reale, instabilità in base a peso e baricentro.
 */
export function MechaAssembly({ bay, active }: MechaAssemblyProps) {
  const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
  const sag = clamp01((stats.loadRatio - 0.86) * 2.4)
  if (active && bay.testMode) {
    return <PhysicsMecha bay={bay} stats={stats} sag={sag} />
  }
  return <StaticMecha bay={bay} active={active} sag={sag} />
}

function StaticMecha({ bay, active, sag }: { bay: BayState; active: boolean; sag: number }) {
  const layout = getBayLayout(bay.id)
  const [fx, setFx] = useState<LocalFx[]>([])
  const lastTick = useRef(bay.lastEquip?.tick ?? 0)

  const removeFx = useCallback((id: number) => {
    setFx((current) => current.filter((entry) => entry.id !== id))
  }, [])

  useEffect(() => {
    const equip = bay.lastEquip
    if (!equip || !active || equip.tick === lastTick.current || equip.tick === 0) return
    lastTick.current = equip.tick
    if (!equip.partId) return
    const part = getPart(equip.partId)
    const position = equipWorldPosition(bay, equip.slot)
    fxCounter += 1
    const id = fxCounter
    setFx((current) => [
      ...current,
      { id, kind: 'holo', position, color: part?.emissive ?? '#5eead4', scale: 1 },
      { id: id + 100000, kind: 'spark', position, color: part?.accent ?? '#f2a33c', scale: 1.2 }
    ])
    const timer = window.setTimeout(() => {
      setFx((current) => current.filter((entry) => entry.id !== id && entry.id !== id + 100000))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [bay, active])

  return (
    <>
      <group position={[layout.position[0], PLATFORM_TOP, layout.position[2]]} rotation={[0, layout.yaw, 0]}>
        <MechaModel loadout={bay.loadout} bayId={bay.id} engineOn={false} sag={sag} dim={!active} />
      </group>
      {fx.map((entry) =>
        entry.kind === 'holo' ? (
          <HoloPulse key={entry.id} position={entry.position} color={entry.color} onDone={() => removeFx(entry.id)} />
        ) : (
          <SparkBurst
            key={entry.id}
            position={entry.position}
            color={entry.color}
            scale={entry.scale}
            count={22}
            onDone={() => removeFx(entry.id)}
          />
        )
      )}
    </>
  )
}

interface PhysicsMechaProps {
  bay: BayState
  stats: ReturnType<typeof computeBuildStats>
  sag: number
}

/**
 * Corpo rigido principale + due braccia collegate da giunti sferici Rapier.
 * Il baricentro è calcolato dal progetto, non dalla densità dei collider:
 * questo permette a build sbilanciate di cadere in modo credibile.
 */
function PhysicsMecha({ bay, stats, sag }: PhysicsMechaProps) {
  const layout = getBayLayout(bay.id)
  const chassis = getChassis(bay.loadout.chassisId)
  const legs = getLegs(bay.loadout.legsId)
  const arms = getArms(bay.loadout.armsId)
  const scene = useThree((state) => state.scene)

  const rootRef = useRef<RapierRigidBody>(null)
  const leftArmRef = useRef<RapierRigidBody>(null)
  const rightArmRef = useRef<RapierRigidBody>(null)
  const [fx, setFx] = useState<LocalFx[]>([])
  const lastFire = useRef(bay.fireTick)
  const lastStress = useRef(bay.stressTick)
  const unstable = isPhysicallyUnstable(stats)

  const width = chassis?.silhouette.torso[0] ?? 1.8
  const height = chassis?.silhouette.torso[1] ?? 1.6
  const depth = chassis?.silhouette.torso[2] ?? 1.1
  const shoulderY = chassis?.silhouette.shoulderY ?? 3.6
  const halfWidth = width / 2
  const shoulderX = halfWidth + 0.44
  const hipHeight = legs?.hipHeight ?? 2.2
  const startY = PLATFORM_TOP + 0.05

  const leftArmPosition = useMemo(
    () => bayLocalToWorld(bay.id, [-shoulderX, startY + shoulderY, 0.05]),
    [bay.id, shoulderX, shoulderY, startY]
  )
  const rightArmPosition = useMemo(
    () => bayLocalToWorld(bay.id, [shoulderX, startY + shoulderY, 0.05]),
    [bay.id, shoulderX, shoulderY, startY]
  )

  /* Giunti sferici: la spalla resta agganciata al torso ma oscilla col rinculo. */
  useSphericalJoint(rootRef, leftArmRef, [[-shoulderX, shoulderY, 0.05], [0, 0, 0]])
  useSphericalJoint(rootRef, rightArmRef, [[shoulderX, shoulderY, 0.05], [0, 0, 0]])

  /* --------------------------- Stabilizzazione --------------------------- */
  const upVector = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const quaternion = useMemo(() => new THREE.Quaternion(), [])
  const tipped = useRef(false)

  useFrame((state, delta) => {
    const body = rootRef.current
    if (!body) return
    const rotation = body.rotation()
    quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w)
    upVector.set(0, 1, 0).applyQuaternion(quaternion)
    const t = state.clock.elapsedTime

    if (upVector.y < 0.35) tipped.current = true

    if (!unstable && !tipped.current && upVector.y > 0.4) {
      // PD leggero: mantiene il telaio eretto senza renderlo invincibile.
      const strength = 3200 * delta * (0.6 + (100 - stats.stability) / 140)
      body.applyTorqueImpulse(
        {
          x: -upVector.z * strength,
          y: 0,
          z: -upVector.x * strength
        },
        true
      )
      const angular = body.angvel()
      body.setAngvel({ x: angular.x * 0.972, y: angular.y * 0.985, z: angular.z * 0.972 }, true)
      if (bay.engineOn) {
        body.applyTorqueImpulse({ x: Math.sin(t * 5.2) * 1.4, y: Math.cos(t * 3.1) * 0.8, z: 0 }, true)
      }
    }

    // Sputtering energetico: micro-impulsi casuali quando il reattore è in deficit.
    if (stats.powerDeficit && upVector.y > 0.6 && Math.random() < delta * 0.6) {
      body.applyTorqueImpulse(
        { x: (Math.random() - 0.5) * 60, y: (Math.random() - 0.5) * 30, z: (Math.random() - 0.5) * 60 },
        true
      )
    }

    // Braccia: smorza il pendolamento eccessivo e mantieni un minimo di rigidità.
    for (const armRef of [leftArmRef, rightArmRef]) {
      const arm = armRef.current
      if (!arm) continue
      const angular = arm.angvel()
      arm.setAngvel({ x: angular.x * 0.96, y: angular.y * 0.94, z: angular.z * 0.96 }, true)
    }
    if (rootRef.current) {
      const bodyPos = rootRef.current.translation()
      if (bodyPos.y < -4) {
        rootRef.current.setTranslation({ x: layout.position[0], y: startY + 1.2, z: layout.position[2] }, true)
        rootRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true)
        rootRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true)
      }
    }
  })

  /* -------------------------- Instabilità iniziale ------------------------ */
  useEffect(() => {
    if (!unstable) return
    const timer = window.setTimeout(() => {
      const body = rootRef.current
      if (!body) return
      const force = 16000 + (100 - stats.stability) * 420 + (stats.isOverweight ? 12000 : 0)
      const top = bayLocalToWorld(bay.id, [0, startY + shoulderY, 0])
      body.applyImpulseAtPoint(
        {
          x: (Math.random() - 0.5) * force,
          y: force * 0.12,
          z: (Math.random() - 0.5) * force
        },
        { x: top[0], y: top[1], z: top[2] },
        true
      )
      body.applyTorqueImpulse(
        { x: (Math.random() - 0.5) * force * 0.4, y: (Math.random() - 0.5) * force * 0.2, z: (Math.random() - 0.5) * force * 0.4 },
        true
      )
    }, 1100)
    return () => window.clearTimeout(timer)
  }, [unstable, stats.stability, stats.isOverweight, bay.id, shoulderY, startY])

  /* ------------------------------- Fuoco -------------------------------- */
  useEffect(() => {
    if (bay.fireTick === lastFire.current) return
    lastFire.current = bay.fireTick
    const body = rootRef.current
    const target = targetWorldPosition(bay.id)

    for (const mount of ALL_MOUNTS) {
      const weaponId = bay.loadout.weapons[mount]
      const weapon = getWeapon(weaponId)
      if (!weapon) continue
      const muzzle = scene.getObjectByName(muzzleName(bay.id, mount))
      const origin = new THREE.Vector3()
      if (muzzle) muzzle.getWorldPosition(origin)
      else {
        const local = mount.includes('Shoulder')
          ? ([mount === 'leftShoulder' ? -shoulderX : shoulderX, startY + shoulderY, 0.4] as Vec3)
          : ([mount === 'leftHand' ? -shoulderX : shoulderX, startY + shoulderY - (arms?.length ?? 1.8), 0.5] as Vec3)
        origin.set(...bayLocalToWorld(bay.id, local))
      }

      const direction = new THREE.Vector3(target[0] - origin.x, target[1] - origin.y, target[2] - origin.z).normalize()

      if (weapon.weaponClass !== 'melee') {
        const shots = weapon.rateOfFire >= 10 ? 3 : weapon.rateOfFire >= 4 ? 2 : 1
        for (let shot = 0; shot < shots; shot += 1) {
          const spread = new THREE.Vector3(
            (Math.random() - 0.5) * (weapon.weaponClass === 'missile' ? 0.05 : 0.018),
            (Math.random() - 0.5) * 0.014,
            (Math.random() - 0.5) * 0.014
          )
          const shotDirection = direction.clone().add(spread).normalize()
          fireBus.emit({
            origin: origin.toArray() as Vec3,
            direction: shotDirection.toArray() as Vec3,
            speed: weapon.projectileSpeed,
            damage: weapon.damage,
            color: weapon.tracerColor,
            size: weapon.weaponClass === 'missile' ? 1.8 : weapon.weaponClass === 'energy' ? 0.8 : 0.55,
            kind: weapon.weaponClass
          })
        }
      } else {
        // Lama termica: scintille di contatto davanti al mecha.
        const contact = bayLocalToWorld(bay.id, [0, startY + 2.4, 2.2])
        impactBus.emit({ position: contact, color: weapon.tracerColor, scale: 1.4 })
      }

      // Rinculo reale sul telaio (e sull'arto, se l'arma è impugnata).
      if (body) {
        const recoil = weapon.recoilImpulse * RECOIL_SCALE
        const impulse = {
          x: -direction.x * recoil,
          y: Math.abs(weapon.recoilImpulse) * 6,
          z: -direction.z * recoil
        }
        body.applyImpulseAtPoint(impulse, { x: origin.x, y: origin.y, z: origin.z }, true)
        if (mount === 'leftHand' || mount === 'rightHand') {
          const armBody = mount === 'leftHand' ? leftArmRef.current : rightArmRef.current
          if (armBody) {
            armBody.applyImpulse(
              { x: -direction.x * weapon.recoilImpulse * 7, y: weapon.recoilImpulse * 2, z: -direction.z * weapon.recoilImpulse * 7 },
              true
            )
          }
          const rootShare = recoil * 0.35
          body.applyImpulse({ x: -direction.x * rootShare, y: 0, z: -direction.z * rootShare }, true)
        }
      }
      shakeBus.emit(Math.min(0.45, weapon.recoilImpulse * 0.008))
    }
  }, [bay.fireTick, bay.id, bay.loadout.weapons, arms?.length, scene, shoulderX, shoulderY, startY])

  /* ------------------------------ Stress test ---------------------------- */
  useEffect(() => {
    if (bay.stressTick === lastStress.current) return
    lastStress.current = bay.stressTick
    const body = rootRef.current
    const hitCount = 3
    for (let index = 0; index < hitCount; index += 1) {
      const local: Vec3 = [
        (Math.random() - 0.5) * width * 1.4,
        startY + 1.4 + Math.random() * 2.8,
        (Math.random() - 0.5) * depth * 1.4
      ]
      const world = bayLocalToWorld(bay.id, local)
      const force = 7000 + Math.random() * 9000
      if (body) {
        body.applyImpulseAtPoint(
          { x: (Math.random() - 0.5) * force, y: Math.random() * force * 0.4, z: (Math.random() - 0.5) * force },
          { x: world[0], y: world[1], z: world[2] },
          true
        )
      }
      impactBus.emit({ position: world, color: index % 2 === 0 ? '#fbbf24' : '#f87171', scale: 1.8 })
    }
    shakeBus.emit(0.7)
    fxCounter += 1
    const id = fxCounter
    setFx((current) => [
      ...current,
      { id, kind: 'spark', position: bayLocalToWorld(bay.id, [0, startY + 3, 0]), color: '#fbbf24', scale: 2 }
    ])
    const timer = window.setTimeout(() => setFx((current) => current.filter((entry) => entry.id !== id)), 1000)
    return () => window.clearTimeout(timer)
  }, [bay.stressTick, bay.id, width, depth, startY])

  const removeFx = useCallback((id: number) => {
    setFx((current) => current.filter((entry) => entry.id !== id))
  }, [])

  return (
    <>
      <RigidBody
        ref={rootRef}
        position={[layout.position[0], startY, layout.position[2]]}
        rotation={[0, layout.yaw, 0]}
        colliders={false}
        linearDamping={0.28}
        angularDamping={0.45}
        canSleep={false}
        ccd
        gravityScale={GRAVITY_SCALE}
      >
        <MechaModel loadout={bay.loadout} bayId={bay.id} engineOn={bay.engineOn} fireTick={bay.fireTick} sag={sag} showArms="none" />
        {chassis && (
          <>
            <CuboidCollider
              args={[halfWidth, height / 2, depth / 2]}
              position={[0, shoulderY - height * 0.34, 0]}
              density={1500}
              friction={0.9}
              restitution={0}
            />
            <CuboidCollider args={[halfWidth * 0.72, 0.28, depth * 0.55]} position={[0, shoulderY - height * 0.9, 0]} density={1100} friction={0.9} />
            {/*
             * Lo zaino sta dietro il baricentro: con densità eccessiva spostava
             * il COM oltre il tallone e il mecha si ribaltava lentamente da solo
             * (visibile sulla baia 05). Massa ridotta e volume avvicinato.
             */}
            <CuboidCollider args={[0.55, 0.6, 0.34]} position={[0, shoulderY - 0.3, -depth / 2 - 0.3]} density={1200} friction={0.7} />
          </>
        )}
        {legs?.legType === 'tracks' && (
          <>
            <CuboidCollider args={[0.45, 0.5, 1.45]} position={[-1.02, 0.64, 0]} density={2200} friction={1.2} />
            <CuboidCollider args={[0.45, 0.5, 1.45]} position={[1.02, 0.64, 0]} density={2200} friction={1.2} />
            <CuboidCollider args={[0.8, 0.45, 0.8]} position={[0, 1.2, 0]} density={1200} friction={0.9} />
          </>
        )}
        {legs?.legType !== 'tracks' && legs?.legType === 'quad' && (
          <>
            {[
              [-1.2, -0.75],
              [1.2, -0.75],
              [-1.2, 0.75],
              [1.2, 0.75]
            ].map(([x, z]) => (
              <group key={`${x}-${z}`}>
                <CapsuleCollider args={[hipHeight * 0.3, 0.2]} position={[x, hipHeight * 0.55, z]} density={1000} friction={1} />
                <CuboidCollider args={[0.26, 0.12, 0.4]} position={[x, 0.12, z + 0.12]} density={2600} friction={1.4} />
              </group>
            ))}
            <CuboidCollider args={[0.85, 0.3, 0.75]} position={[0, hipHeight - 0.3, 0]} density={1300} friction={0.9} />
          </>
        )}
        {legs?.legType === 'biped' && (
          <>
            {[-1, 1].map((side) => (
              <group key={side}>
                <CapsuleCollider
                  args={[hipHeight * 0.3, 0.22]}
                  position={[side * (legs.supportWidth * 0.34), hipHeight * 0.55, 0]}
                  density={1100}
                  friction={1}
                />
                {/*
                 * Il piede fisico è leggermente più lungo del modello: include
                 * il tallone, che tiene il baricentro dentro il poligono di
                 * appoggio anche con lo zaino carico.
                 */}
                <CuboidCollider
                  args={[0.32, 0.13, 0.62]}
                  position={[side * (legs.supportWidth * 0.34), 0.13, 0.02]}
                  density={2600}
                  friction={1.5}
                />
              </group>
            ))}
            <CuboidCollider
              args={[legs.supportWidth * 0.42, 0.25, 0.42]}
              position={[0, hipHeight - 0.1, 0]}
              density={1200}
              friction={0.9}
            />
          </>
        )}
      </RigidBody>

      {/* Braccia come corpi separati, unite da giunti sferici */}
      <RigidBody
        ref={leftArmRef}
        position={leftArmPosition}
        rotation={[0, layout.yaw, 0]}
        colliders={false}
        linearDamping={0.7}
        angularDamping={1.5}
        canSleep={false}
        ccd
      >
        {arms && (
          <>
            <CapsuleCollider args={[arms.length * 0.28, 0.22]} position={[0, -arms.length * 0.45, 0.02]} density={420} friction={0.8} />
            <ArmModel
              side={-1}
              arms={arms}
              palette={getPalette(bay.loadout.paint)}
              weapon={getWeapon(bay.loadout.weapons.leftHand)}
              weaponMuzzleName={muzzleName(bay.id, 'leftHand')}
              engineOn={bay.engineOn}
              fireTick={bay.fireTick}
            />
          </>
        )}
      </RigidBody>
      <RigidBody
        ref={rightArmRef}
        position={rightArmPosition}
        rotation={[0, layout.yaw, 0]}
        colliders={false}
        linearDamping={0.7}
        angularDamping={1.5}
        canSleep={false}
        ccd
      >
        {arms && (
          <>
            <CapsuleCollider args={[arms.length * 0.28, 0.22]} position={[0, -arms.length * 0.45, 0.02]} density={420} friction={0.8} />
            <ArmModel
              side={1}
              arms={arms}
              palette={getPalette(bay.loadout.paint)}
              weapon={getWeapon(bay.loadout.weapons.rightHand)}
              weaponMuzzleName={muzzleName(bay.id, 'rightHand')}
              engineOn={bay.engineOn}
              fireTick={bay.fireTick}
            />
          </>
        )}
      </RigidBody>

      {fx.map((entry) => (
        <SparkBurst
          key={entry.id}
          position={entry.position}
          color={entry.color}
          scale={entry.scale}
          onDone={() => removeFx(entry.id)}
        />
      ))}
    </>
  )
}


