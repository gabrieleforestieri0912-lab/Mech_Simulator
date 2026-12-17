import { useCallback } from 'react'
import { CapsuleCollider, CuboidCollider } from '@react-three/rapier'
import type { RapierCollider } from '@react-three/rapier'
import type { MassElement } from '@/sim/massModel'
import type { Vec3 } from '@/types/mecha'
import { MECH_GROUPS } from './collision'

interface MassColliderProps {
  element: MassElement
  /** Origine del corpo rigido nel sistema del telaio (il perno, per le braccia). */
  origin?: Vec3
  /** Riceve il collider, per chi ne cambia la massa in corsa. */
  onCollider?: (id: string, collider: RapierCollider | null) => void
}

/**
 * Collider di un elemento del modello delle masse. La massa è quella di
 * catalogo: Rapier ne ricava baricentro e inerzia del corpo, senza densità
 * inventate.
 */
export function MassCollider({ element, origin = [0, 0, 0], onCollider }: MassColliderProps) {
  const position: Vec3 = [element.center[0] - origin[0], element.center[1] - origin[1], element.center[2] - origin[2]]
  const ref = useCallback((collider: RapierCollider | null) => onCollider?.(element.id, collider), [onCollider, element.id])
  const common = { ref, position, mass: element.mass, friction: element.friction, restitution: 0, collisionGroups: MECH_GROUPS }
  return element.shape.kind === 'box' ? (
    <CuboidCollider args={element.shape.half} {...common} />
  ) : (
    <CapsuleCollider args={[element.shape.halfHeight, element.shape.radius]} {...common} />
  )
}
