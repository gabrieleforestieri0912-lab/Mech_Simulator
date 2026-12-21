import type { ReactNode } from 'react'
import type { ArmsPart, PaintDefinition } from '@/types/mecha'
import type { ArmRig } from '@/sim/rig'
import { skinSide } from '@/data/skins'
import { SkinPiece } from './SkinParts'

interface ArmModelProps {
  arms: ArmsPart
  rig: ArmRig
  palette: PaintDefinition
  /** Arma appesa al perno del braccio, già orientata dal chiamante. */
  children?: ReactNode
}

/**
 * Braccio: la spalla del modello 3D (`data/skins.ts`, `tools/modelli`) e, sul perno dell'arma, quella
 * montata. L'origine coincide con il perno della spalla, così lo stesso componente serve sia al modello
 * statico sia al corpo rigido separato del collaudo. Un modello senza braccia (il quadrupede) lascia
 * solo l'affusto.
 */
export function ArmModel({ arms, rig, children }: ArmModelProps) {
  return (
    <group name={`arm-${rig.side === -1 ? 'left' : 'right'}-${arms.id}`}>
      {arms.skin ? <SkinPiece skin={arms.skin} piece={`arm-${skinSide(rig.side)}`} /> : null}
      {children ? <group position={rig.weaponPivot}>{children}</group> : null}
    </group>
  )
}
