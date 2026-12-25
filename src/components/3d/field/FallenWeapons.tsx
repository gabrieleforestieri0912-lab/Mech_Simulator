import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { spawnDebris, spawnPuffs } from '@/field/effects'
import { sound } from '@/audio/engine'
import { ejectBus } from '@/lib/events'
import { weaponFinish } from '@/lib/palette'
import { GRAVITY } from '@/sim/suspension'
import { useHangarStore } from '@/store/useHangarStore'
import type { WeaponPart } from '@/types/mecha'
import { findShown } from '../mecha/useFireControl'
import { WeaponModel } from '../parts/WeaponModel'

/* ============================================================================
 * Armi cadute
 * L'arma che si stacca da un mech, strappata da un colpo o sganciata dal
 * pilota: vola via girando, rimbalza e resta a terra dov'è caduta.
 * ========================================================================== */

/** Pezzi tenuti a terra: oltre, spariscono i più vecchi. */
const KEPT = 8
/** Mezzo spessore di un'arma coricata, alla scala di progetto. */
const LYING = 0.24
const BOUNCE = 0.28

interface Fallen {
  id: number
  weapon: WeaponPart
  scale: number
  position: THREE.Vector3
  rotation: THREE.Euler
  velocity: THREE.Vector3
  spin: THREE.Vector3
  resting: boolean
}

let sequence = 0

export function FallenWeapons() {
  const scene = useThree((state) => state.scene)
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const [pieces, setPieces] = useState<Fallen[]>([])

  useEffect(() => {
    if (!testing) return
    const off = ejectBus.on(({ position, weapon, scale, heading, slot }) => {
      const at = new THREE.Vector3(...position)
      // Il punto esatto lo dà il modello, che ha braccia e servocomandi in movimento.
      const node = findShown(scene, slot)
      if (node) node.getWorldPosition(at)
      spawnPuffs('smoke', at, 4, { radius: 0.4 * scale, size: 1.2 * scale, rise: 1, life: 1.6, alpha: 0.5, shade: 0.35 })
      spawnDebris(at, 6, 5, 0.22 * scale, { mix: 'metal', up: 1, spread: 0.3 })
      sequence += 1
      const away = heading + (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random() * 1.2)
      const piece: Fallen = {
        id: sequence,
        weapon,
        scale,
        position: at,
        rotation: new THREE.Euler(0, heading, 0, 'YXZ'),
        velocity: new THREE.Vector3(Math.sin(away) * 3, 3 + Math.random() * 2.5, Math.cos(away) * 3),
        spin: new THREE.Vector3((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7),
        resting: false
      }
      setPieces((current) => [...current, piece].slice(-KEPT))
    })
    return () => {
      off()
      setPieces([])
    }
  }, [testing, scene])

  return pieces.map((piece) => <Piece key={piece.id} piece={piece} />)
}

function Piece({ piece }: { piece: Fallen }) {
  const group = useRef<THREE.Group>(null)
  useFrame((_, raw) => {
    if (piece.resting || !group.current) return
    const delta = Math.min(raw, 0.05)
    const { position, velocity, spin, rotation } = piece
    velocity.y -= GRAVITY * delta
    position.addScaledVector(velocity, delta)
    rotation.x += spin.x * delta
    rotation.y += spin.y * delta
    rotation.z += spin.z * delta
    const floor = LYING * piece.scale
    // shortcut: il terreno è piano a quota zero e i palazzi non la fermano, usare un corpo di Rapier se si dovrà raccoglierla.
    if (position.y < floor) {
      position.y = floor
      if (velocity.y < -1.5) {
        sound.clank(position.toArray())
        spawnPuffs('dust', position, 3, { radius: 0.5, size: 1.4, life: 1.8, alpha: 0.35 })
      }
      velocity.set(velocity.x * 0.45, -velocity.y * BOUNCE, velocity.z * 0.45)
      spin.multiplyScalar(0.4)
      // Si corica: niente armi in piedi sulla canna.
      rotation.x *= 0.3
      rotation.z = Math.round(rotation.z / (Math.PI / 2)) * (Math.PI / 2)
      if (velocity.y < 0.6) {
        piece.resting = true
        rotation.x = 0
      }
    }
    group.current.position.copy(position)
    group.current.rotation.copy(rotation)
  })
  return (
    <group ref={group} position={piece.position} rotation={piece.rotation} scale={piece.scale}>
      <WeaponModel weapon={piece.weapon} palette={weaponFinish(piece.weapon.id)} muzzleName={`caduta-${piece.id}`} />
    </group>
  )
}
