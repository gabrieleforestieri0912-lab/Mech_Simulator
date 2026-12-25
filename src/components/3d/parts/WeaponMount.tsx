import { useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { field } from '@/field/fieldState'
import type { MountId, PaintDefinition, Vec3 } from '@/types/mecha'
import { solveLaunchElevation, type AimAngles } from '@/sim/ballistics'
import { GRAVITY } from '@/sim/suspension'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { Joint, Prism } from './Armor'
import { MountInterface, type MountSize } from './MountInterface'

/** Velocità di brandeggio e d'alzo dei servocomandi, rad/s. */
const TRAVERSE_RATE = 4.5
/**
 * Le armi aspettano il busto: oltre il secondo angolo restano dritte sulla prua mentre lo scafo
 * gira, sotto il primo puntano davvero. In mezzo si passa da una cosa all'altra.
 */
const WAIT_FOR_HULL: [number, number] = [0.22, 0.5]

export interface AimLimits {
  /** Brandeggio massimo a destra e a sinistra, radianti. */
  yaw: number
  /** Alzo minimo e massimo, radianti. */
  pitch: [number, number]
}

export const DORSAL_LIMITS: AimLimits = { yaw: 2.1, pitch: [-0.35, 1.0] }
export const HAND_LIMITS: AimLimits = { yaw: 0.45, pitch: [-0.5, 0.6] }

interface WeaponMountProps {
  /** Perno dell'arma. */
  position?: Vec3
  /** Brandeggio e alzo di riposo, dalla soluzione di tiro verso il bersaglio del collaudo. */
  aim: AimAngles
  /**
   * Punto del mondo da inquadrare, aggiornato da fuori a ogni fotogramma (il
   * mirino del pilota o il bersaglio di un nemico). Senza, l'arma resta ferma.
   */
  aimAt?: THREE.Vector3
  limits?: AimLimits
  /** I piloni dorsali hanno una culla brandeggiabile; sul braccio l'arma è già appesa alla slitta. */
  cradle?: boolean
  palette: PaintDefinition
  size?: MountSize
  /** L'arma montata; senza, resta a vista l'interfaccia d'attacco. */
  children?: ReactNode
  /** Nome del gruppo dell'arma: in missione lo si nasconde quando il pilota la sgancia. */
  slotName?: string
  /** Velocità alla volata di un colpo che cade: l'alzo compensa la caduta. Zero per fasci e missili. */
  muzzleSpeed?: number
  /** Senza interfaccia d'attacco: l'arma è un pezzo del modello. */
  bare?: boolean
}

/**
 * Supporto orientabile, presente anche senza arma: culla, interfaccia
 * d'attacco e, se c'è, l'arma. Brandeggio e alzo sono due gruppi distinti,
 * ciascuno un segmento rigido: in missione i servocomandi li girano davvero
 * verso il punto mirato, alla loro velocità e nei loro limiti, e il colpo
 * parte lungo la canna così com'è.
 */
export function WeaponMount({ position, aim, aimAt, limits = DORSAL_LIMITS, cradle = false, palette, size, children, slotName, muzzleSpeed = 0, bare = false }: WeaponMountProps) {
  const materials = useMechaMaterials(palette)
  const base = useRef<THREE.Group>(null)
  const yawGroup = useRef<THREE.Group>(null)
  const pitchGroup = useRef<THREE.Group>(null)
  const scratch = useMemo(() => ({ local: new THREE.Vector3(), inverse: new THREE.Matrix4(), pivot: new THREE.Vector3() }), [])

  useFrame((_, delta) => {
    if (!aimAt || !base.current || !yawGroup.current || !pitchGroup.current) return
    const { local, inverse, pivot } = scratch
    base.current.updateWorldMatrix(true, false)
    local.copy(aimAt).applyMatrix4(inverse.copy(base.current.matrixWorld).invert())
    const bearing = Math.atan2(local.x, local.z)
    const aligned = 1 - THREE.MathUtils.smoothstep(Math.abs(bearing), WAIT_FOR_HULL[0], WAIT_FOR_HULL[1])
    const wantYaw = THREE.MathUtils.clamp(bearing, -limits.yaw, limits.yaw) * aligned
    let pitchToAim = Math.atan2(local.y, Math.hypot(local.x, local.z))
    if (muzzleSpeed > 0) {
      // Alzo in più per la caduta del colpo, calcolato in metri veri (il mech può essere in scala).
      pivot.setFromMatrixPosition(base.current.matrixWorld)
      const flat = Math.hypot(aimAt.x - pivot.x, aimAt.z - pivot.z)
      const rise = aimAt.y - pivot.y
      pitchToAim += solveLaunchElevation(flat, rise, muzzleSpeed, GRAVITY) - Math.atan2(rise, flat)
    }
    const wantPitch = THREE.MathUtils.clamp(pitchToAim, limits.pitch[0], limits.pitch[1]) * aligned
    const step = TRAVERSE_RATE * Math.min(delta, 0.05)
    const yaw = yawGroup.current.rotation.y
    const pitch = -pitchGroup.current.rotation.x
    yawGroup.current.rotation.y = yaw + THREE.MathUtils.clamp(wantYaw - yaw, -step, step)
    pitchGroup.current.rotation.x = -(pitch + THREE.MathUtils.clamp(wantPitch - pitch, -step, step))
    // L'arma del pilota dice al mirino dove guarda la canna.
    if (aimAt === field.player.aimPoint && slotName) {
      const mount = slotName.slice(slotName.lastIndexOf('-') + 1) as MountId
      const barrel = (field.player.barrels[mount] ??= { from: new THREE.Vector3(), dir: new THREE.Vector3() })
      pitchGroup.current.getWorldPosition(barrel.from)
      barrel.dir.set(0, 0, 1).transformDirection(pitchGroup.current.matrixWorld)
    }
  })

  return (
    <group ref={base} position={position}>
      <group ref={yawGroup} rotation={[0, aim.yaw, 0]}>
        <Segment>
          {cradle && (
            <>
              <Joint axis="y" position={[0, -0.3, 0]} radius={0.27} width={0.1} housing={materials.dark} ring={materials.steel} />
              <Prism bottom={[0.4, 0.5]} top={[0.26, 0.3]} height={0.22} position={[0, -0.18, 0]} material={materials.secondary} />
              <Joint position={[0, -0.07, 0]} radius={0.11} width={0.44} housing={materials.dark} ring={materials.steel} />
            </>
          )}
          <group ref={pitchGroup} rotation={[-aim.elevation, 0, 0]} name={slotName}>
            <Segment>
              {!bare && <MountInterface palette={palette} size={size} loaded={Boolean(children)} />}
              {children}
            </Segment>
          </group>
        </Segment>
      </group>
    </group>
  )
}
