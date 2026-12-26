import type { ChassisPart, PaintDefinition } from '@/types/mecha'
import type { LegPose } from '@/sim/legKinematics'
import type { MechRig } from '@/sim/rig'
import { SKINS } from '@/data/skins'
import { SkinPiece } from './SkinParts'

/** Nome del guscio esterno della cabina: dal posto di guida si nasconde, lì dentro c'è l'abitacolo. */
export const COCKPIT_SHELL = 'cockpit-shell'

interface ChassisModelProps {
  chassis: ChassisPart
  rig: MechRig
  palette: PaintDefinition
  callsign: string
  /** Posa delle gambe. */
  pose: LegPose
}

/**
 * Scafo: un modello 3D tagliato nei pezzi del rig (`data/skins.ts`, `tools/modelli`). Il pezzo `hull`
 * ha cabina, sensori, spalle e dettagli già nel modello, ed è alzato o abbassato in modo che il suo
 * fondo stia sulle gambe che gli sono montate.
 */
export function ChassisModel({ chassis, rig }: ChassisModelProps) {
  if (!chassis.skin) return null
  // Un modello importato è chiuso: dal posto di guida si nasconde tutto, o si guarderebbe attraverso le sue pareti.
  const own = chassis.skin.startsWith('progetto-')
  return (
    <group name={own ? COCKPIT_SHELL : `chassis-${chassis.id}`}>
      <SkinPiece skin={chassis.skin} piece="hull" position={[0, rig.hull.bottomY - SKINS[chassis.skin].bottomY, 0]} />
    </group>
  )
}
