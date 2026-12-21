import type { ReactNode } from 'react'
import type { ArmStyle, ArmsPart, PaintDefinition } from '@/types/mecha'
import type { ArmRig } from '@/sim/rig'
import { useMechaMaterials } from '../materials'
import { Joint, Loft, Prism, shell } from './Armor'
import { Bolt, Cable, Decal, Hatch, Piston, RivetRow, VentSlats } from './Greebles'
import { skinSide } from '@/data/skins'
import { SkinPiece } from './SkinParts'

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

  // Braccio importato: la spalla del modello, e l'arma appesa al suo perno.
  if (arms.skin) {
    return (
      <group name={`arm-${side === -1 ? 'left' : 'right'}-${arms.id}`}>
        <SkinPiece skin={arms.skin} piece={`arm-${skinSide(side)}`} />
        {children ? <group position={rig.weaponPivot}>{children}</group> : null}
      </group>
    )
  }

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
          <Prism bottom={[0.09, 0.54]} top={[0.11, 0.9]} height={shieldHeight} material={materials.primary} />
          <Prism bottom={[0.05, 0.36]} top={[0.05, 0.56]} height={shieldHeight * 0.46} position={[side * 0.075, -shieldHeight * 0.1, 0]} material={materials.secondary} />
          {[-1, 1].map((z) => (
            <Bolt key={z} position={[side * 0.06, shieldHeight * 0.4, z * 0.34]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} scale={0.028} />
          ))}
          <mesh position={[side * 0.056, shieldHeight * 0.26, 0]} material={materials.accent}>
            <boxGeometry args={[0.012, 0.05, 0.6]} />
          </mesh>
          <Decal mark={side > 0 ? 'unit' : 'stripes'} position={[side * 0.104, -shieldHeight * 0.1, 0]} facing={side > 0 ? 'x' : '-x'} width={0.4} material={materials.decal} />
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

      {/* Staffa che regge l'interfaccia sotto l'avambraccio: si vede quando l'attacco è vuoto. */}
      <Prism bottom={[0.16, 0.3]} top={[0.2, 0.4]} height={0.24} position={[rig.weaponPivot[0], rig.weaponPivot[1] + 0.2, rig.weaponPivot[2]]} material={materials.dark} />
      {children ? <group position={rig.weaponPivot}>{children}</group> : null}
    </group>
  )
}

/**
 * Spallaccio a strati: una piastra superiore a falde inclinate, due labbri
 * davanti e dietro, la struttura scura che si vede nelle fughe. Le braccia
 * leggere hanno solo la piastra.
 */
function Pauldron({ style, materials }: { style: ArmStyle; materials: ReturnType<typeof useMechaMaterials> }) {
  const heavy = style === 'heavy' || style === 'brawler'
  return (
    <>
      <Prism bottom={[0.66, 0.8]} top={[0.5, 0.6]} height={0.3} position={[0, -0.06, 0]} material={materials.secondary} />
      <Prism bottom={[0.8, 1.0]} top={[0.5, 0.62]} height={0.2} position={[0, 0.17, 0]} material={materials.primary} />
      {[-1, 1].map((end) => (
        <Prism key={end} bottom={[0.8, 0.1]} top={[0.74, 0.08]} height={heavy ? 0.34 : 0.24} position={[0, -0.1, end * 0.49]} rotation={[end * -0.14, 0, 0]} material={heavy ? materials.primary : materials.secondary} />
      ))}
      {heavy && <Prism bottom={[0.46, 0.5]} top={[0.36, 0.4]} height={0.06} position={[0, 0.3, 0]} material={materials.secondary} />}
      {/* Rilievo che si legge da vicino: portello d'ispezione in cima, teste dei bulloni lungo i labbri. */}
      <Hatch position={[0, heavy ? 0.34 : 0.28, 0]} rotation={[-Math.PI / 2, 0, 0]} size={[0.24, 0.28]} panel={materials.primary} hardware={materials.steel} />
      {[-1, 1].map((end) => (
        <RivetRow key={`bulloni${end}`} from={[-0.31, heavy ? 0.02 : -0.02, end * 0.53]} to={[0.31, heavy ? 0.02 : -0.02, end * 0.53]} count={5} material={materials.steel} size={0.016} />
      ))}
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, 0.27, end * 0.36]} rotation={[0, Math.PI / 2, 0]} material={materials.steel}>
          <torusGeometry args={[0.06, 0.016, 6, 12, Math.PI]} />
        </mesh>
      ))}
    </>
  )
}
