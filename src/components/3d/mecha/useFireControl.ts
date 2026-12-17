import { useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import { useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { ALL_MOUNTS } from '@/data/partsCatalog'
import { enemyGap, playerEffects, strikeEnemy } from '@/field/damage'
import { damageAt } from '@/field/destruction'
import { ENERGY_SHOT_COST, MELT_DAMAGE, ammoMassOf, field, heatPerShot, pushMessage, useFieldStore, type WeaponState } from '@/field/fieldState'
import { spawnPuffs } from '@/field/effects'
import { sound } from '@/audio/engine'
import { fireBus, impactBus, shakeBus, shotBus } from '@/lib/events'
import { muzzleName } from '@/lib/names'
import { burstCount, burstInterval, dispersion, gravityScale, shotMomentum, solveLaunchElevation } from '@/sim/ballistics'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'
import { GRAVITY } from '@/sim/suspension'
import type { BodyId } from '@/sim/massModel'
import type { MechRig } from '@/sim/rig'
import type { BayState, MountId, ResolvedLoadout, Vec3, WeaponPart } from '@/types/mecha'

/** Durata del fendente di una lama, secondi. */
const MELEE_SWING_TIME = 0.24
/** Quantità di moto che porta lo scuotimento della regia al massimo. */
const SHAKE_REFERENCE_MOMENTUM = 20000
const MAX_SHOT_SHAKE = 0.45

const TRACER_SIZE: Record<WeaponPart['weaponClass'], number> = { ballistic: 0.55, missile: 1.8, energy: 0.8, melee: 0 }
/**
 * Scarto massimo fra la canna e la linea di tiro verso il mirino, radianti: entro questo
 * angolo il calcolatore di tiro corregge l'ultimo grado e il colpo va dove si mira.
 * Oltre (arma a fine corsa o ancora in brandeggio) parte lungo la canna.
 */
const FIRE_CONTROL_CONE = 0.14
/** Un missile esce dal tubo a questa quota della velocità di crociera, poi accelera. */
export const MISSILE_LAUNCH_FRACTION = 0.3

export type MechBodies = Record<BodyId, RefObject<RapierRigidBody>>

/**
 * Il nodo `name` che si vede a schermo. In collaudo il modello fermo resta
 * montato e nascosto, con le sue volate dallo stesso nome: il colpo deve
 * partire da quella del modello simulato.
 */
function findShown(root: THREE.Object3D, name: string): THREE.Object3D | null {
  if (!root.visible) return null
  if (root.name === name) return root
  for (const child of root.children) {
    const found = findShown(child, name)
    if (found) return found
  }
  return null
}

interface QueuedShot {
  at: number
  mount: MountId
  weapon: WeaponPart
}

export interface FireControl {
  /** Orologio della simulazione, avanzato a passo fisico. */
  clock: MutableRefObject<number>
  /** Istante fino al quale ciascun braccio sta eseguendo un fendente. */
  swingUntil: MutableRefObject<Partial<Record<BodyId, number>>>
}

interface FireControlOptions {
  bay: BayState
  rig: MechRig
  resolved: ResolvedLoadout
  bodies: MechBodies
  /** In missione il fuoco viene dal grilletto del pilota, colpo per colpo. */
  mission?: boolean
}

/** Probabilità d'inceppamento per colpo di un'arma integra, e in più per un'arma a pezzi. */
/** Ultimo avviso di batteria scarica: uno ogni cinque secondi basta. */
let batteryWarnedAt = -Infinity

const JAM_BASE = 0.003
const JAM_WORN = 0.06

/**
 * Controllo del tiro.
 * Un comando di fuoco accoda una raffica per ogni arma; i colpi partono a passo
 * fisico, distanziati dalla cadenza reale. Ogni colpo esce lungo l'asse della
 * canna così com'è in quell'istante (quindi un telaio che oscilla spara storto)
 * e scarica sul corpo che regge l'arma un rinculo pari alla quantità di moto
 * del proiettile, applicato alla volata.
 */
export function useFireControl({ bay, rig, resolved, bodies, mission = false }: FireControlOptions): FireControl {
  const scene = useThree((state) => state.scene)
  const clock = useRef(0)
  const swingUntil = useRef<Partial<Record<BodyId, number>>>({})
  const queue = useRef<QueuedShot[]>([])
  const lastFire = useRef(bay.fireTick)

  const scratch = useMemo(
    () => ({ origin: new THREE.Vector3(), direction: new THREE.Vector3(), orientation: new THREE.Quaternion(), spread: new THREE.Vector3(), solution: new THREE.Vector3() }),
    []
  )

  useEffect(() => {
    if (bay.fireTick === lastFire.current) return
    lastFire.current = bay.fireTick
    for (const mount of ALL_MOUNTS) {
      const weapon = resolved.weapons[mount]
      if (!weapon || !rig.mounts[mount].available) continue
      const interval = burstInterval(weapon)
      for (let shot = 0; shot < burstCount(weapon); shot += 1) {
        queue.current.push({ at: clock.current + shot * interval, mount, weapon })
      }
    }
  }, [bay.fireTick, resolved, rig])

  const fire = ({ mount, weapon }: QueuedShot): void => {
    const name = muzzleName(bay.id, mount)
    const muzzle = findShown(scene, name)
    if (!muzzle) return
    const { origin, direction, orientation, spread, solution } = scratch
    muzzle.getWorldPosition(origin)
    muzzle.getWorldQuaternion(orientation)
    direction.set(0, 0, 1).applyQuaternion(orientation)
    const aimed = mission && field.player.aimPoint.lengthSq() > 0
    if (aimed && weapon.weaponClass !== 'melee') {
      // Calcolatore di tiro: dalla volata al punto del mirino, con l'alzo per la caduta del colpo.
      const target = field.player.aimPoint
      const flat = Math.hypot(target.x - origin.x, target.z - origin.z)
      const rise = target.y - origin.y
      const elevation = solveLaunchElevation(flat, rise, weapon.projectileSpeed, GRAVITY * gravityScale(weapon))
      const bearing = Math.atan2(target.x - origin.x, target.z - origin.z)
      solution.set(Math.sin(bearing) * Math.cos(elevation), Math.sin(elevation), Math.cos(bearing) * Math.cos(elevation))
      if (solution.angleTo(direction) < FIRE_CONTROL_CONE) direction.copy(solution)
    }
    shotBus.emit(name)

    const carrier = bodies[rig.mounts[mount].carrier].current ?? bodies.hull.current

    if (weapon.weaponClass === 'melee') {
      // La lama non spara: il servo della spalla esegue un fendente e il telaio ne subisce la reazione.
      swingUntil.current[rig.mounts[mount].carrier] = clock.current + MELEE_SWING_TIME
      impactBus.emit({ position: origin.toArray() as Vec3, color: weapon.tracerColor, scale: 1.4, surface: 'blade' })
      if (mission) {
        // Il fendente prende ciò che sta davanti alla lama, entro la sua portata.
        for (const enemy of field.enemies) {
          const ahead = (enemy.position.x - origin.x) * direction.x + (enemy.position.z - origin.z) * direction.z > 0
          if (enemy.alive && ahead && enemyGap(enemy, origin) < weapon.range) strikeEnemy(enemy, { zone: 'structure', mount: null }, weapon.damage)
        }
        damageAt(origin, weapon.damage, weapon.range / 2)
      }
      return
    }

    const hand = mount === 'leftHand' || mount === 'rightHand'
    // In marcia le armi ballano: la stabilizzazione dell'elettronica di bordo ne annulla una parte.
    const moving = mission ? Math.min(1, field.player.speed / 8) * (1 - field.player.sensors.stabilization) : 0
    const sigma = dispersion(weapon) * (mission && hand ? playerEffects().spread : 1) * (1 + moving)
    spread.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * sigma)
    direction.add(spread).normalize()

    const momentum = shotMomentum(weapon)
    const missile = weapon.weaponClass === 'missile'
    fireBus.emit({
      bayId: bay.id,
      origin: origin.toArray() as Vec3,
      velocity: direction.clone().multiplyScalar(weapon.projectileSpeed * (missile ? MISSILE_LAUNCH_FRACTION : 1)).toArray() as Vec3,
      target: missile && aimed ? (field.player.aimPoint.toArray() as Vec3) : undefined,
      gravityScale: gravityScale(weapon),
      damage: weapon.damage,
      momentum,
      color: weapon.tracerColor,
      size: TRACER_SIZE[weapon.weaponClass] * rig.scale,
      kind: weapon.weaponClass,
      owner: mission ? 'player' : undefined,
      blast: weapon.blastRadius
    })

    if (momentum > 0 && carrier) {
      carrier.applyImpulseAtPoint(
        { x: -direction.x * momentum, y: -direction.y * momentum, z: -direction.z * momentum },
        { x: origin.x, y: origin.y, z: origin.z },
        true
      )
    }
    shakeBus.emit(Math.min(MAX_SHOT_SHAKE, 0.04 + momentum / SHAKE_REFERENCE_MOMENTUM))
  }

  /** Grilletto del pilota: ogni arma selezionata spara alla sua cadenza finché ha colpi e funziona. */
  const pull = (state: WeaponState): void => {
    // Tempi d'arma sull'orologio della missione: lo stesso che legge la plancia.
    const now = field.time
    if (state.health <= 0 || state.melted || state.ejected || now < state.nextShot) return
    if (now < state.jammedUntil) return
    if (state.ammo <= 0) {
      if (state.nextShot > 0 && state.ammo === 0) {
        pushMessage(`${state.weapon.name}: munizioni finite`, 'warning')
        state.nextShot = Infinity
      }
      return
    }
    // Le armi a energia sparano dalla batteria di bordo.
    if (state.weapon.weaponClass === 'energy') {
      if (field.player.battery < ENERGY_SHOT_COST) {
        // L'orologio riparte da zero a ogni missione: un avviso «nel futuro» è di quella prima.
        if (now - batteryWarnedAt > 5 || now < batteryWarnedAt) {
          batteryWarnedAt = now
          pushMessage('Batteria scarica: le armi a energia non sparano', 'warning')
        }
        state.nextShot = now + 1
        return
      }
      field.player.battery -= ENERGY_SHOT_COST
    }
    const effects = playerEffects()
    const interval = burstInterval(state.weapon) / (state.weapon.weaponClass === 'energy' ? effects.power : 1)
    state.nextShot = now + interval
    if (Number.isFinite(state.ammo)) state.ammo -= 1
    fire({ at: now, mount: state.mount, weapon: state.weapon })
    if (state.weapon.weaponClass !== 'melee') field.stats.shots += 1
    const origin = scratch.origin.toArray() as Vec3
    // Calore: oltre il surriscaldamento ogni colpo deforma la canna, e a salute zero l'arma è fusa.
    state.heat = Math.min(1.4, state.heat + heatPerShot(state.weapon))
    // La canna calda fuma.
    if (state.heat > 0.45) spawnPuffs('smoke', scratch.origin, 1, { radius: 0.08, size: 0.35, rise: 0.9, life: 1.1, alpha: 0.12 + state.heat * 0.12, shade: 0.6 })
    if (state.heat >= 0.75 && state.heatWarned < 1) {
      state.heatWarned = 1
      pushMessage(`${state.weapon.name} calda`, 'warning')
    }
    if (state.heat >= 1) {
      if (state.heatWarned < 2) {
        state.heatWarned = 2
        pushMessage(`${state.weapon.name} surriscaldata: ogni colpo la danneggia`, 'critical')
      }
      state.health = Math.max(0, state.health - MELT_DAMAGE)
      if (state.health <= 0) {
        state.melted = true
        if (origin) sound.hiss(origin)
        pushMessage(`${state.weapon.name} fusa: inutilizzabile, sganciala con ${keyName(useSettingsStore.getState().bindings.eject)}`, 'critical')
        return
      }
    } else if (state.heat < 0.5) state.heatWarned = 0
    if (Math.random() < JAM_BASE + (1 - state.health) * JAM_WORN + Math.max(0, state.heat - 0.8) * 0.05) {
      state.jammedUntil = now + 2.5 + Math.random() * 2
      pushMessage(`${state.weapon.name} inceppata`, 'warning')
    }
  }

  useBeforePhysicsStep((world) => {
    clock.current += world.timestep
    if (mission && useFieldStore.getState().phase === 'combat') {
      const { trigger, fireAll } = field.input
      if (trigger || fireAll) {
        for (const state of field.player.weapons) {
          if (fireAll || field.selection === 'all' || field.selection === state.mount) pull(state)
        }
        field.player.ammoMass = ammoMassOf(field.player.weapons)
      }
    }
    if (queue.current.length === 0) return
    const pending: QueuedShot[] = []
    for (const shot of queue.current) {
      if (shot.at <= clock.current) fire(shot)
      else pending.push(shot)
    }
    queue.current = pending
  })

  return useMemo(() => ({ clock, swingUntil }), [])
}
