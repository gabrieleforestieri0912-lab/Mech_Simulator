import type { ReactNode } from 'react'
import type { ArmStyle, ArmsPart, PaintDefinition } from '@/types/mecha'
import type { ArmRig } from '@/sim/rig'
import { useMechaMaterials } from '../materials'
import { Joint, Loft, Prism, shell } from './Armor'
import { Bolt, Cable, Piston, VentSlats } from './Greebles'

interface ArmModelProps {
  arms: ArmsPart
  rig: ArmRig
  palette: PaintDefinition
  /** Arma appesa all'avambraccio, già orientata dal chiamante. */
  children?: ReactNode
}

const PAULDRON_SCALE: Record<ArmStyle, number> = { heavy: 1.15, brawler: 1.05, medium: 0.95, light: 0.82 }

/**
 * Braccio d'arma: spallaccio a strati con scudo laterale, omero, gomito e
 * avambraccio portato in avanti, sotto cui è appesa l'arma.
 * L'origine coincide con il perno della spalla, così lo stesso componente serve
 * sia al modello statico sia al corpo rigido separato del collaudo.
 */
export function ArmModel({ arms, rig, palette, children }: ArmModelProps) {
  const materials = useMechaMaterials(palette)
  const { side, upperLength: upper, foreLength: fore } = rig
  const scale = PAULDRON_SCALE[arms.style]
  const shieldHeight = upper * 0.95

  return (
    <group name={`arm-${side === -1 ? 'left' : 'right'}-${arms.id}`}>
      <Joint position={[-side * 0.1, 0, 0]} radius={0.24} width={0.5} housing={materials.dark} ring={materials.steel} />

      {/* ------------------------------ Spallaccio ------------------------------ */}
      <group position={[side * 0.14, 0.16, 0]} scale={scale}>
        <Pauldron style={arms.style} materials={materials} />
        <Bolt position={[side * 0.1, 0.33, 0.24]} material={materials.dark} scale={0.03} />
        <Bolt position={[side * 0.1, 0.33, -0.24]} material={materials.dark} scale={0.03} />
        {/* Scudo laterale appeso allo spallaccio */}
        <group position={[side * 0.42, -0.2 - shieldHeight / 2, 0]} rotation={[0, 0, side * 0.08]}>
          <Loft axis="y" roundness={6} stations={shell(shieldHeight, [0.09, 0.56], [0.12, 0.94], 0.05)} position={[0, -shieldHeight / 2, 0]} material={materials.primary} />
          <mesh position={[side * 0.065, shieldHeight * 0.26, 0]} material={materials.accent}>
            <boxGeometry args={[0.02, 0.06, 0.7]} />
          </mesh>
          {arms.style === 'brawler' && (
            <Prism axis="z" bottom={[0.1, 0.4]} top={[0.04, 0.1]} height={0.34} position={[0, shieldHeight * 0.1, 0.6]} material={materials.accent} />
          )}
        </group>
      </group>

      {/* --------------------------------- Omero -------------------------------- */}
      <group rotation={[-rig.upperAngle, 0, 0]}>
        <Loft axis="y" roundness={3} stations={shell(upper, [0.3, 0.34], [0.38, 0.44], 0.08)} position={[0, -upper, 0]} material={materials.secondary} />
        <Prism bottom={[0.3, 0.09]} top={[0.4, 0.11]} height={upper * 0.6} position={[0, -upper * 0.48, 0.2]} material={materials.primary} />
        <VentSlats position={[-side * 0.18, -upper * 0.5, 0]} rotation={[0, Math.PI / 2, 0]} count={3} width={0.22} material={materials.dark} />
        <Piston from={[-side * 0.1, -0.12, -0.2]} to={[-side * 0.1, -upper + 0.08, -0.2]} radius={0.032} housing={materials.dark} rod={materials.steel} />
        <Cable
          points={[
            [side * 0.14, -0.05, -0.18],
            [side * 0.24, -upper * 0.5, -0.12],
            [side * 0.14, -upper + 0.05, -0.16]
          ]}
          material={materials.rubber}
          radius={0.02}
          segments={10}
        />
      </group>

      {/* ------------------------------ Avambraccio ----------------------------- */}
      <group position={rig.elbow}>
        <Joint radius={0.2} width={0.46} housing={materials.dark} ring={materials.steel} />
        <group rotation={[-rig.foreAngle, 0, 0]}>
          <Loft axis="y" roundness={3} stations={shell(fore, [0.34, 0.36], [0.42, 0.46], 0.08)} position={[0, -fore, 0]} material={materials.primary} />
          {/* Con l'avambraccio orizzontale il lato +Z guarda in alto: è la corazza superiore. */}
          <Prism bottom={[0.34, 0.09]} top={[0.46, 0.12]} height={fore * 0.7} position={[0, -fore * 0.46, 0.25]} material={materials.secondary} />
          <VentSlats position={[side * 0.2, -fore * 0.5, 0]} rotation={[0, Math.PI / 2, 0]} count={3} width={0.2} material={materials.dark} />
          {/* Slitta porta-arma sul lato inferiore */}
          <mesh position={[0, -fore * 0.34, -0.22]} material={materials.dark} castShadow>
            <boxGeometry args={[0.2, fore * 0.44, 0.12]} />
          </mesh>
          {/* Pinza a tre artigli */}
          <group position={[0, -fore, 0]}>
            <Joint axis="y" radius={0.15} width={0.14} housing={materials.dark} ring={materials.steel} />
            {[0, 1, 2].map((index) => {
              const angle = (index / 3) * Math.PI * 2 + Math.PI / 2
              return (
                <group key={index} position={[Math.cos(angle) * 0.1, -0.06, Math.sin(angle) * 0.1]} rotation={[0, -angle + Math.PI / 2, 0]}>
                  <Prism bottom={[0.05, 0.05]} top={[0.09, 0.11]} topShift={[0, -0.03]} height={0.24} position={[0, -0.12, 0.03]} material={materials.dark} />
                </group>
              )
            })}
          </group>
        </group>
        <Cable
          points={[
            [side * 0.12, 0.1, -0.16],
            [side * 0.2, -0.06, -0.24],
            [side * 0.12, -0.12, 0.1]
          ]}
          material={materials.rubber}
          radius={0.024}
        />
      </group>

      {children ? <group position={rig.weaponPivot}>{children}</group> : null}
    </group>
  )
}

/**
 * Spallaccio: a cupola per le braccia pesanti, a guscio stampato per le medie,
 * a calotta sottile per le leggere.
 */
function Pauldron({ style, materials }: { style: ArmStyle; materials: ReturnType<typeof useMechaMaterials> }) {
  if (style === 'heavy' || style === 'brawler') {
    return (
      <>
        <mesh position={[0, -0.16, 0]} scale={[0.44, 0.3, 0.56]} material={materials.primary} castShadow receiveShadow>
          <sphereGeometry args={[1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <Loft
          axis="y"
          roundness={2.2}
          position={[0, -0.22, 0]}
          stations={[
            { at: 0, width: 0.92, height: 1.16 },
            { at: 0.07, width: 0.92, height: 1.16 }
          ]}
          material={materials.secondary}
        />
      </>
    )
  }
  return (
    <Loft
      axis="y"
      roundness={style === 'light' ? 2.4 : 4}
      position={[0, -0.22, 0]}
      stations={shell(0.44, [0.78, 1.0], [0.5, 0.62], 0.08)}
      material={materials.primary}
    />
  )
}
