import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { ChassisPart, ChassisStyle, PaintDefinition } from '@/types/mecha'
import type { LegPose } from '@/sim/legKinematics'
import { cockpitFrame, type MechRig } from '@/sim/rig'
import { getStencilTexture } from '@/lib/textures'
import type { MechaMaterials } from '../materials'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { Joint, Loft, Prism, shell, type LoftStation } from './Armor'
import { Antenna, Beacon, Bolt, Cable, Decal, Hatch, PanelSeam, RivetRow, VentSlats } from './Greebles'
import { SparkAnchor } from '../CircuitSparks'
import { SKINS } from '@/data/skins'
import { SkinPiece } from './SkinParts'
import { FIGURE_SCALE, PILOT_PALETTE, paintFigure } from '../figures'
import { usePilotPoses } from '../pilotPoses'
import { UNBATCHED } from '../StaticBatch'

/** Nome del guscio esterno della cabina: dal posto di guida si nasconde, lì dentro c'è l'abitacolo. */
export const COCKPIT_SHELL = 'cockpit-shell'

interface ChassisModelProps {
  chassis: ChassisPart
  rig: MechRig
  palette: PaintDefinition
  callsign: string
  /** Posa delle gambe: lo sforzo muove ventole e scarichi. */
  pose: LegPose
}

/** Tratti che distinguono i telai oltre alla sagoma dello scafo. */
interface HullTraits {
  /** Grembiuli laterali: lastre appese ai fianchi. */
  skirts: number
  /** Ciminiere di scarico sul retro. */
  stacks: boolean
  /** Derive stabilizzatrici a freccia. */
  fins: boolean
  /** Albero sensori a lungo raggio. */
  mast: boolean
  /** Quanto scendono i piloni dentro il ponte: sugli scafi a cupola il ponte è curvo. */
  pylonSink: number
}

const TRAITS: Record<ChassisStyle, HullTraits> = {
  bastion: { skirts: 0.45, stacks: true, fins: false, mast: false, pylonSink: 0 },
  stiletto: { skirts: 0, stacks: false, fins: true, mast: false, pylonSink: 0.12 },
  colossus: { skirts: 0.6, stacks: true, fins: false, mast: false, pylonSink: 0.32 },
  warden: { skirts: 0, stacks: false, fins: false, mast: true, pylonSink: 0.2 },
  citadel: { skirts: 0.7, stacks: true, fins: false, mast: false, pylonSink: 0 },
  harrier: { skirts: 0, stacks: false, fins: false, mast: false, pylonSink: 0.1 },
  broadside: { skirts: 0.3, stacks: true, fins: false, mast: false, pylonSink: 0.05 },
  breacher: { skirts: 0.55, stacks: true, fins: false, mast: false, pylonSink: 0 },
  model: { skirts: 0, stacks: false, fins: false, mast: false, pylonSink: 0 }
}

/**
 * Scafo del camminatore. Ogni stile di telaio ha una sagoma sua: il bastion è
 * una scatola corazzata con gli spigoli smussati e piastre imbullonate, lo
 * stiletto un guscio a goccia con il tettuccio da caccia, il colossus un carapace
 * a cupola su una base larga, il warden una torretta a tamburo, la citadel una
 * cittadella a due piani con la plancia vetrata. L'harrier è un cuneo stretto
 * proteso in avanti con la trave di coda, il broadside uno scafo basso a T con
 * le armi sulle ali, il breacher una gobba corazzata con lo sperone sul muso.
 */
export function ChassisModel({ chassis, rig, palette, callsign, pose }: ChassisModelProps) {
  const materials = useMechaMaterials(palette)
  const sensorRef = useRef<THREE.Group>(null)

  const { width: w, height: h, depth: d, bottomY, deckY } = rig.hull
  const style = chassis.style
  const traits = TRAITS[style]
  const beltY = bottomY + h * 0.38
  const marking = getStencilTexture(callsign.slice(0, 9), palette.accent)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (sensorRef.current) sensorRef.current.rotation.y = Math.sin(t * 0.42 + chassis.id.length) * 0.5
  })

  // Scafo importato: il modello ha già spalle, cabina, sensori e dettagli.
  if (chassis.skin) {
    return (
      <group name={`chassis-${chassis.id}`}>
        <SkinPiece skin={chassis.skin} piece="hull" position={[0, bottomY - SKINS[chassis.skin].bottomY, 0]} />
      </group>
    )
  }

  return (
    <group name={`chassis-${chassis.id}`}>
      {/* --------------------------- Ralla di torretta --------------------------- */}
      <mesh position={[0, bottomY - 0.09, 0]} material={materials.dark} castShadow>
        <cylinderGeometry args={[Math.min(w, d) * 0.36, Math.min(w, d) * 0.4, 0.24, 20]} />
      </mesh>
      <mesh position={[0, bottomY - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel}>
        <torusGeometry args={[Math.min(w, d) * 0.38, 0.03, 6, 28]} />
      </mesh>

      <HullBody style={style} rig={rig} materials={materials} chassis={chassis} />

      {/* Sigla a stencil sul fianco sinistro */}
      <mesh position={[-(w / 2) * HULL_SIDE[style] - 0.012, bottomY + h * 0.5, -d * 0.08]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[Math.min(d * 0.8, w * 0.6), Math.min(d * 0.8, w * 0.6) / 4]} />
        <meshLambertMaterial map={marking} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>

      {/* ------------------- Alloggi delle spalle e grembiuli ------------------- */}
      {rig.arms.map((arm) => (
        <group key={arm.side} position={[arm.side * (w / 2 - 0.04), arm.pivot[1], 0]}>
          <Loft
            axis="x"
            roundness={2.4}
            stations={arm.side === 1 ? shoulderDrum(d) : shoulderDrum(d).map((station) => ({ ...station, at: -station.at }))}
            material={materials.secondary}
          />
        </group>
      ))}
      {traits.skirts > 0 &&
        ([-1, 1] as const).map((side) => (
          <group key={side} position={[side * (w / 2 + 0.05), beltY - h * traits.skirts * 0.36, -d * 0.04]} rotation={[0, 0, side * 0.1]}>
            <Prism bottom={[0.09, d * 0.62]} top={[0.12, d * 0.9]} height={h * traits.skirts} material={materials.primary} />
            <PanelSeam position={[side * 0.065, 0, 0]} size={[0.012, h * traits.skirts * 0.7, 0.014]} material={materials.dark} />
            <Bolt position={[side * 0.065, h * traits.skirts * 0.36, d * 0.3]} rotation={[0, 0, Math.PI / 2]} material={materials.dark} scale={0.03} />
            <Bolt position={[side * 0.065, h * traits.skirts * 0.36, -d * 0.3]} rotation={[0, 0, Math.PI / 2]} material={materials.dark} scale={0.03} />
          </group>
        ))}

      {/* ---------------------------- Piloni dorsali ---------------------------- */}
      {chassis.hardpoints.map((hardpoint) => {
        const pivot = rig.mounts[hardpoint.id].position
        const base = deckY + 0.1 - h * traits.pylonSink
        const height = Math.max(0.1, pivot[1] - 0.2 - base)
        return (
          <group key={hardpoint.id} position={[pivot[0], base, pivot[2]]}>
            <Loft axis="y" roundness={2.6} stations={shell(height, [0.58, 0.66], [0.42, 0.48], 0.06)} material={materials.primary} />
            <Joint axis="y" position={[0, height + 0.03, 0]} radius={0.24} width={0.08} housing={materials.dark} ring={materials.steel} />
          </group>
        )
      })}

      <Segment name={COCKPIT_SHELL}>
        <Cockpit rig={rig} style={style} materials={materials} />
      </Segment>
      <Equipment rig={rig} style={style} materials={materials} />
      <RearDeck rig={rig} traits={traits} materials={materials} pose={pose} />
      <HullDetails rig={rig} style={style} materials={materials} />

      {/* --------------------------- Sensori e antenne -------------------------- */}
      <group ref={sensorRef} position={[0, deckY + 0.1 + SENSOR_RAISE[style] * h, d * 0.16]}>
        <Segment>
          <SensorHead style={chassis.silhouette.head} width={w} materials={materials} />
        </Segment>
      </group>
    </group>
  )
}

/** Tubi di una batteria di lanciafumo. */
const TUBES = [0, 1, 2, 3]

/**
 * Dotazione da campo: ciò che un equipaggio aggiunge a una macchina che usa
 * davvero, e che non è mai uguale sui due lati. Lanciafumogeni sui tamburi
 * delle spalle (in missione sparano), luci di via rossa a sinistra e verde a
 * destra, taniche, un telo arrotolato, scritte di servizio.
 */
function Equipment({ rig, style, materials }: { rig: MechRig; style: ChassisStyle; materials: MechaMaterials }) {
  const { width: w, height: h, depth: d, bottomY, deckY } = rig.hull
  const back = -d / 2 - 0.08
  const shoulderY = (rig.arms[0]?.pivot[1] ?? deckY - h * 0.2) + 0.36
  return (
    <group>
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <group position={[side * (w / 2 + 0.1), shoulderY, d * 0.24]} rotation={[0, side * 0.5, 0]}>
            <mesh position={[0, -0.03, -0.04]} material={materials.dark} castShadow>
              <boxGeometry args={[0.36, 0.07, 0.14]} />
            </mesh>
            {TUBES.map((k) => (
              <group key={k} position={[(k - 1.5) * 0.088, 0.05, 0]} rotation={[0.62, (k - 1.5) * 0.16, 0]}>
                <mesh material={materials.secondary} castShadow>
                  <cylinderGeometry args={[0.04, 0.04, 0.2, 10]} />
                </mesh>
                <mesh position={[0, 0.1, 0]} material={materials.rubber} castShadow={false}>
                  <cylinderGeometry args={[0.032, 0.032, 0.012, 10]} />
                </mesh>
              </group>
            ))}
          </group>
          {/* Di lato e dietro: +X è la sinistra del pilota, quindi rossa. */}
          <Beacon position={[side * (w / 2 + 0.36), shoulderY - 0.2, 0]} color={side > 0 ? '#ff2a1c' : '#19e06a'} size={0.045} material={materials.beacon} />
          <Decal mark={side > 0 ? 'lift' : 'warning'} position={[side * ((w / 2) * HULL_SIDE[style] + 0.03), bottomY + h * 0.24, -d * 0.16]} facing={side > 0 ? 'x' : '-x'} width={d * 0.24} material={materials.decal} />
        </group>
      ))}
      <Beacon position={[0, deckY - h * 0.02, back - 0.1]} color="#fff6e8" size={0.03} material={materials.beacon} />

      {/* Solo a destra: due taniche nella loro gabbia. */}
      <group position={[-w * 0.43, bottomY + h * 0.18, back + 0.02]}>
        {[0, 1].map((k) => (
          <Prism key={k} bottom={[0.1, 0.3]} top={[0.1, 0.26]} height={0.36} position={[k * 0.12, 0, 0]} material={k ? materials.secondary : materials.accent} />
        ))}
        <mesh position={[0.06, 0.02, -0.16]} material={materials.steel} castShadow={false}>
          <boxGeometry args={[0.28, 0.03, 0.012]} />
        </mesh>
      </group>
      {/* Solo a sinistra: il telo mimetico arrotolato con le cinghie. */}
      <group position={[w * 0.43, bottomY + h * 0.72, back - 0.02]} rotation={[0, 0.1, Math.PI / 2 - 0.06]}>
        <mesh material={materials.rubber} castShadow>
          <cylinderGeometry args={[0.1, 0.11, w * 0.26, 10]} />
        </mesh>
        {[-0.3, 0.3].map((k) => (
          <mesh key={k} position={[0, k * w * 0.26, 0]} material={materials.accent} castShadow={false}>
            <cylinderGeometry args={[0.114, 0.114, 0.035, 10]} />
          </mesh>
        ))}
      </group>
      <Decal mark="stripes" position={[0, bottomY + h * 0.085, back - 0.1]} facing="-z" width={w * 0.5} material={materials.decal} />
    </group>
  )
}

/**
 * La cabina di pilotaggio, sul muso dove siede il pilota (è lì che sta la camera
 * in prima persona). Ogni telaio ha la sua faccia: il bastion una testa corazzata
 * con la feritoia vetrata, lo stiletto un tettuccio da caccia lungo dietro un muso
 * a punta, il colossus una cupola a gabbia, il warden una torretta con la fascia
 * vetrata tutt'intorno, la citadel un ponte di comando panoramico.
 */
function Cockpit({ rig, style, materials }: { rig: MechRig; style: ChassisStyle; materials: MechaMaterials }) {
  const { position, span, length, rise } = cockpitFrame(rig.hull)
  const size = { span, length, rise }
  return (
    <group position={position} name="cockpit">
      {style === 'bastion' && <ArmoredHead {...size} materials={materials} />}
      {style === 'stiletto' && <FighterCanopy {...size} materials={materials} />}
      {style === 'colossus' && <CageDome {...size} materials={materials} />}
      {style === 'warden' && <VisorTurret {...size} materials={materials} />}
      {style === 'citadel' && <CommandBridge {...size} materials={materials} />}
      {style === 'harrier' && <SplitVisor {...size} materials={materials} />}
      {style === 'broadside' && <SlotBunker {...size} materials={materials} />}
      {style === 'breacher' && <RamHelm {...size} materials={materials} />}
      {/* Il pilota al suo posto: gli occhi dove la camera si siede in prima persona. */}
      <Suspense fallback={null}>
        <SeatedPilot position={[0, rise * 0.62, length * 0.18]} />
      </Suspense>
      <SparkAnchor position={[span * 0.4, rise * 0.1, -length * 0.2]} />
    </group>
  )
}

const PILOT_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true })

/** Il pilota seduto, con l'origine negli occhi: da fuori si vede dietro i vetri della cabina. */
function SeatedPilot({ position }: { position: [number, number, number] }) {
  const poses = usePilotPoses()
  const geometry = useMemo(() => paintFigure(poses.seduto, PILOT_PALETTE), [poses])
  return (
    <mesh geometry={geometry} material={PILOT_MATERIAL} position={position} scale={FIGURE_SCALE} userData={{ [UNBATCHED]: true }} castShadow={false} />
  )
}

interface CockpitShape {
  span: number
  length: number
  rise: number
  materials: MechaMaterials
}

/** Sedile e consolle accesa: si vedono attraverso i vetri grandi. */
function Seat({ span, length, rise, materials }: CockpitShape) {
  return (
    <>
      <mesh position={[0, rise * 0.32, -length * 0.12]} material={materials.secondary}>
        <boxGeometry args={[span * 0.36, rise * 0.55, 0.12]} />
      </mesh>
      <mesh position={[0, rise * 0.3, length * 0.22]} rotation={[-0.6, 0, 0]} material={materials.dark}>
        <boxGeometry args={[span * 0.7, 0.05, span * 0.26]} />
      </mesh>
      {[-1, 0, 1].map((k) => (
        <mesh key={k} position={[k * span * 0.22, rise * 0.33, length * 0.22]} rotation={[-0.6, 0, 0]} material={materials.screen}>
          <boxGeometry args={[span * 0.18, 0.012, span * 0.13]} />
        </mesh>
      ))}
    </>
  )
}

/** Bastion: testa corazzata a spigoli, feritoia vetrata inclinata, mento a cuneo e paraluce. */
function ArmoredHead({ span, length, rise, materials }: CockpitShape) {
  const width = span * 1.15
  return (
    <group>
      <Prism bottom={[width, length]} top={[width * 0.78, length * 0.62]} topShift={[0, -length * 0.1]} height={rise * 1.05} position={[0, rise * 0.5, 0]} material={materials.primary} />
      {/* Feritoia: una fascia di vetro inclinata lungo tutta la fronte, con i suoi montanti. */}
      <mesh position={[0, rise * 0.62, length * 0.38]} rotation={[-0.42, 0, 0]} material={materials.canopy}>
        <boxGeometry args={[width * 0.8, rise * 0.24, 0.05]} />
      </mesh>
      {[-0.27, 0, 0.27].map((k) => (
        <mesh key={k} position={[k * width, rise * 0.62, length * 0.4]} rotation={[-0.42, 0, 0]} material={materials.dark}>
          <boxGeometry args={[0.035, rise * 0.26, 0.07]} />
        </mesh>
      ))}
      {/* Paraluce sopra la feritoia e mento a cuneo sotto: il muso del mech. */}
      <Prism bottom={[width * 0.86, 0.1]} top={[width * 0.86, 0.32]} topShift={[0, 0.1]} height={0.06} position={[0, rise * 0.8, length * 0.4]} material={materials.dark} />
      <Prism bottom={[width * 0.5, 0.05]} top={[width * 0.9, length * 0.5]} topShift={[0, -length * 0.1]} height={rise * 0.42} position={[0, rise * 0.1, length * 0.5]} material={materials.secondary} />
      {[-1, 1].map((side) => (
        <Bolt key={side} position={[side * width * 0.36, rise * 0.25, length * 0.52]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} scale={0.04} />
      ))}
    </group>
  )
}

/** Stiletto: tettuccio da caccia lungo e basso, arco del parabrezza e muso conico con la sonda. */
function FighterCanopy({ span, length, rise, materials }: CockpitShape) {
  return (
    <group>
      <mesh position={[0, 0.02, 0]} material={materials.dark} castShadow>
        <cylinderGeometry args={[span * 0.44, span * 0.48, 0.1, 20]} />
      </mesh>
      <Seat span={span} length={length} rise={rise} materials={materials} />
      <mesh position={[0, 0.06, -length * 0.05]} scale={[span * 0.42, rise * 0.92, length * 0.72]} material={materials.canopy}>
        <sphereGeometry args={[1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {/* Arco del parabrezza e dorsale. */}
      <mesh position={[0, 0.06, length * 0.3]} scale={[span * 0.42, rise * 0.92 * Math.sqrt(1 - 0.47 * 0.47), 1]} material={materials.dark}>
        <torusGeometry args={[1, 0.04 / Math.max(0.3, span * 0.42), 6, 24, Math.PI]} />
      </mesh>
      <mesh position={[0, 0.06, -length * 0.05]} rotation={[0, Math.PI / 2, 0]} scale={[length * 0.72, rise * 0.92, 1]} material={materials.dark}>
        <torusGeometry args={[1, 0.028 / Math.max(0.3, length * 0.72), 6, 24, Math.PI]} />
      </mesh>
    </group>
  )
}

/** Colossus: cupola panoramica con la gabbia di centine e la visiera frontale. */
function CageDome({ span, length, rise, materials }: CockpitShape) {
  const radius = span * 0.56
  const height = rise * 1.05
  return (
    <group>
      <mesh position={[0, 0.03, 0]} material={materials.dark} castShadow>
        <cylinderGeometry args={[radius * 1.04, radius * 1.1, 0.14, 24]} />
      </mesh>
      <Seat span={span} length={length * 0.8} rise={rise} materials={materials} />
      <mesh position={[0, 0.08, 0]} scale={[radius, height, radius]} material={materials.canopy}>
        <sphereGeometry args={[1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {/* Centine della gabbia, a raggiera. */}
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <mesh key={k} position={[0, 0.08, 0]} rotation={[0, (k * Math.PI) / 6, 0]} scale={[radius, height, 1]} material={materials.dark}>
          <torusGeometry args={[1.01, 0.035 / Math.max(0.3, radius), 5, 24, Math.PI]} />
        </mesh>
      ))}
      {/* Calotta corazzata sopra e dietro: il vetro resta solo dove serve guardare. */}
      <mesh position={[0, 0.08, 0]} scale={[radius * 1.05, height * 1.05, radius * 1.05]} material={materials.primary} castShadow>
        <sphereGeometry args={[1, 28, 8, 0, Math.PI * 2, 0, Math.PI * 0.2]} />
      </mesh>
      <mesh position={[0, 0.08, 0]} scale={[radius * 1.04, height * 1.04, radius * 1.04]} material={materials.primary} castShadow>
        <sphereGeometry args={[1, 20, 10, Math.PI, Math.PI, 0, Math.PI / 2]} />
      </mesh>
      {/* Visiera: un anello spesso davanti, a metà cupola. */}
      <mesh position={[0, 0.08 + height * 0.45, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[radius * 0.9, radius * 0.9, 1]} material={materials.dark}>
        <torusGeometry args={[1, 0.05 / Math.max(0.3, radius), 6, 28, Math.PI]} />
      </mesh>
    </group>
  )
}

/** Warden: torretta a tamburo con la fascia vetrata che gira tutt'intorno e il cappello corazzato. */
function VisorTurret({ span, rise, materials }: CockpitShape) {
  const radius = span * 0.5
  return (
    <group>
      <mesh position={[0, rise * 0.4, 0]} material={materials.primary} castShadow>
        <cylinderGeometry args={[radius * 0.98, radius * 1.06, rise * 0.8, 24]} />
      </mesh>
      {/* Fascia vetrata: tre quarti di giro, rivolta in avanti. */}
      <mesh position={[0, rise * 0.55, 0]} rotation={[0, Math.PI * 0.75, 0]} material={materials.canopy}>
        <cylinderGeometry args={[radius * 1.01, radius * 1.03, rise * 0.24, 28, 1, true, 0, Math.PI * 1.5]} />
      </mesh>
      <mesh position={[0, rise * 0.86, 0]} material={materials.secondary} castShadow>
        <cylinderGeometry args={[radius * 0.7, radius * 1.12, rise * 0.14, 24]} />
      </mesh>
      {/* Guance con i fari, il muso della torretta. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * radius * 0.55, rise * 0.3, radius * 0.92]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
            <cylinderGeometry args={[0.09, 0.11, 0.12, 12]} />
          </mesh>
          <mesh position={[0, 0, 0.065]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
            <cylinderGeometry args={[0.065, 0.065, 0.01, 12]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Citadel: ponte di comando largo, tre vetrate inclinate fra montanti e una tettoia sporgente. */
function CommandBridge({ span, length, rise, materials }: CockpitShape) {
  const width = span * 1.6
  return (
    <group>
      <Prism bottom={[width, length]} top={[width * 0.94, length * 0.8]} topShift={[0, -length * 0.08]} height={rise} position={[0, rise * 0.5, 0]} material={materials.secondary} />
      {[-1, 0, 1].map((k) => (
        <group key={k} position={[k * width * 0.31, rise * 0.55, length * 0.47]} rotation={[-0.32, -k * 0.28, 0]}>
          <mesh material={materials.canopy}>
            <boxGeometry args={[width * 0.29, rise * 0.5, 0.05]} />
          </mesh>
          <mesh position={[width * 0.15, 0, 0.01]} material={materials.dark}>
            <boxGeometry args={[0.04, rise * 0.54, 0.07]} />
          </mesh>
        </group>
      ))}
      <Prism bottom={[width * 1.04, length * 0.9]} top={[width * 1.08, length * 1.04]} topShift={[0, length * 0.08]} height={0.08} position={[0, rise * 0.86, 0.04]} material={materials.primary} />
    </group>
  )
}

/** Harrier: muso a cuneo con due oblò a fessura separati da una costola, come una maschera. */
function SplitVisor({ span, length, rise, materials }: CockpitShape) {
  const width = span * 0.9
  return (
    <group>
      <Prism axis="z" bottom={[width, rise * 0.9]} top={[width * 0.5, rise * 0.4]} topShift={[0, -rise * 0.12]} height={length} position={[0, rise * 0.45, 0]} material={materials.primary} />
      {[-1, 1].map((side) => (
        <group key={side} position={[side * width * 0.2, rise * 0.62, length * 0.08]} rotation={[-0.55, side * 0.22, 0]}>
          <mesh material={materials.canopy}>
            <boxGeometry args={[width * 0.28, rise * 0.16, length * 0.6]} />
          </mesh>
        </group>
      ))}
      {/* Costola centrale e sonda sul mento */}
      <mesh position={[0, rise * 0.66, length * 0.05]} rotation={[-0.55, 0, 0]} material={materials.dark}>
        <boxGeometry args={[0.05, rise * 0.22, length * 0.66]} />
      </mesh>
      <mesh position={[0, rise * 0.2, length * 0.62]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel}>
        <cylinderGeometry args={[0.014, 0.022, length * 0.4, 6]} />
      </mesh>
    </group>
  )
}

/** Broadside: casamatta bassa e larga, una sola feritoia orizzontale e due periscopi sul tetto. */
function SlotBunker({ span, length, rise, materials }: CockpitShape) {
  const width = span * 1.35
  return (
    <group>
      <Prism bottom={[width, length]} top={[width * 0.9, length * 0.7]} topShift={[0, -length * 0.1]} height={rise * 0.7} position={[0, rise * 0.35, 0]} material={materials.secondary} />
      <mesh position={[0, rise * 0.42, length * 0.39]} rotation={[-0.25, 0, 0]} material={materials.canopy}>
        <boxGeometry args={[width * 0.82, rise * 0.12, 0.05]} />
      </mesh>
      <Prism bottom={[width * 0.9, 0.06]} top={[width * 0.9, 0.24]} topShift={[0, 0.08]} height={0.05} position={[0, rise * 0.52, length * 0.38]} material={materials.dark} />
      {[-1, 1].map((side) => (
        <group key={side} position={[side * width * 0.28, rise * 0.7, -length * 0.08]}>
          <mesh material={materials.dark}>
            <boxGeometry args={[0.1, 0.18, 0.1]} />
          </mesh>
          <mesh position={[0, 0.06, 0.052]} material={materials.lens}>
            <boxGeometry args={[0.07, 0.04, 0.01]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Breacher: elmo corazzato arretrato dietro lo sperone, con tre feritoie verticali. */
function RamHelm({ span, length, rise, materials }: CockpitShape) {
  const width = span * 1.05
  return (
    <group>
      <Loft
        roundness={4}
        position={[0, rise * 0.02, 0]}
        axis="y"
        stations={[
          { at: 0, width, height: length },
          { at: rise * 0.7, width: width * 0.92, height: length * 0.86 },
          { at: rise * 1.02, width: width * 0.6, height: length * 0.5 }
        ]}
        material={materials.primary}
      />
      {[-1, 0, 1].map((k) => (
        <mesh key={k} position={[k * width * 0.22, rise * 0.62, length * 0.44]} rotation={[-0.2, k * 0.35, 0]} material={materials.canopy}>
          <boxGeometry args={[width * 0.07, rise * 0.34, 0.04]} />
        </mesh>
      ))}
      {/* Cresta di rinforzo sopra l'elmo */}
      <Prism axis="z" bottom={[0.12, 0.14]} top={[0.04, 0.06]} height={length * 0.9} position={[0, rise * 1.02, -length * 0.05]} material={materials.secondary} />
    </group>
  )
}

/**
 * Dettagli di servizio comuni a tutti gli scafi: portelli d'ispezione sui
 * fianchi, file di rivetti lungo le giunzioni, fasci di tubi idraulici che
 * vanno dallo scafo ai tamburi delle spalle, prese di ricarica e ganci di
 * sollevamento sul ponte.
 */
function HullDetails({ rig, style, materials }: { rig: MechRig; style: ChassisStyle; materials: MechaMaterials }) {
  const { width: w, height: h, depth: d, bottomY, deckY } = rig.hull
  const side = (w / 2) * HULL_SIDE[style] + 0.01
  const y = bottomY + h * 0.5
  return (
    <group>
      {([-1, 1] as const).map((s) => (
        <group key={s}>
          {/* Portello d'ispezione sul fianco, dietro la sigla */}
          <Hatch position={[s * side, y - h * 0.08, d * 0.26]} rotation={[0, s * (Math.PI / 2), 0]} size={[d * 0.26, h * 0.26]} panel={materials.secondary} hardware={materials.steel} />
          {/* Rivetti lungo la giunzione orizzontale del fianco */}
          <RivetRow from={[s * side, y + h * 0.22, -d * 0.42]} to={[s * side, y + h * 0.22, d * 0.42]} count={9} normal="x" material={materials.dark} />
          <RivetRow from={[s * side, y - h * 0.3, -d * 0.42]} to={[s * side, y - h * 0.3, d * 0.42]} count={9} normal="x" material={materials.dark} />
          {/* Fascio idraulico verso la spalla */}
          {rig.arms.length > 0 &&
            [0, 1].map((k) => (
              <Cable
                key={k}
                points={[
                  [s * (w * 0.32 + k * 0.05), deckY - 0.02, -d * 0.2 + k * 0.06],
                  [s * (w * 0.46 + k * 0.04), deckY + 0.06, -d * 0.05 + k * 0.06],
                  [s * (w / 2 + 0.12), rig.arms[0].pivot[1] + 0.2, -d * 0.12 + k * 0.08]
                ]}
                material={k === 0 ? materials.rubber : materials.dark}
                radius={0.028}
                segments={12}
              />
            ))}
          {/* Gancio di sollevamento sul ponte */}
          <mesh position={[s * w * 0.18, deckY + 0.04, -d * 0.36]} rotation={[0, Math.PI / 2, 0]} material={materials.steel} castShadow={false}>
            <torusGeometry args={[0.06, 0.016, 5, 12, Math.PI]} />
          </mesh>
        </group>
      ))}
      {/* Presa di ricarica e connettore diagnostico sul retro del ponte */}
      <group position={[w * 0.12, deckY - h * 0.08, -d / 2 - 0.02]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow={false}>
          <cylinderGeometry args={[0.07, 0.07, 0.05, 12]} />
        </mesh>
        <mesh position={[0, 0, -0.03]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent} castShadow={false}>
          <cylinderGeometry args={[0.055, 0.055, 0.02, 12]} />
        </mesh>
      </group>
    </group>
  )
}

/** Semilarghezza dello scafo all'altezza della sigla, in frazioni di `w / 2`. */
const HULL_SIDE: Record<ChassisStyle, number> = { bastion: 1, stiletto: 0.98, colossus: 1, warden: 0.97, citadel: 0.98, harrier: 0.9, broadside: 0.7, breacher: 1, model: 1 }
/** Di quanto la torretta sensori sta sopra il ponte, in frazioni dell'altezza dello scafo. */
const SENSOR_RAISE: Record<ChassisStyle, number> = { bastion: 0, stiletto: -0.06, colossus: 0, warden: 0.02, citadel: 0.12, harrier: -0.1, broadside: -0.12, breacher: 0.16, model: 0 }

/** Tamburo della spalla, dal fianco verso l'esterno. */
function shoulderDrum(depth: number): LoftStation[] {
  return [
    { at: 0, width: depth * 0.6, height: 0.62 },
    { at: 0.22, width: depth * 0.64, height: 0.66 },
    { at: 0.34, width: depth * 0.5, height: 0.5 },
    { at: 0.38, width: depth * 0.3, height: 0.3 }
  ]
}

interface HullBodyProps {
  style: ChassisStyle
  rig: MechRig
  materials: MechaMaterials
  chassis: ChassisPart
}

function HullBody({ style, rig, materials, chassis }: HullBodyProps) {
  if (style === 'stiletto') return <StilettoHull rig={rig} materials={materials} chassis={chassis} />
  if (style === 'colossus') return <ColossusHull rig={rig} materials={materials} chassis={chassis} />
  if (style === 'warden') return <WardenHull rig={rig} materials={materials} />
  if (style === 'citadel') return <CitadelHull rig={rig} materials={materials} chassis={chassis} />
  if (style === 'harrier') return <HarrierHull rig={rig} materials={materials} chassis={chassis} />
  if (style === 'broadside') return <BroadsideHull rig={rig} materials={materials} chassis={chassis} />
  if (style === 'breacher') return <BreacherHull rig={rig} materials={materials} chassis={chassis} />
  return <BastionHull rig={rig} materials={materials} chassis={chassis} />
}

type HullProps = Omit<HullBodyProps, 'style'>

/** Fascia scura attorno allo scafo, che segue la sua sezione. */
function Belt({ y, width, depth, roundness, materials }: { y: number; width: number; depth: number; roundness: number; materials: MechaMaterials }) {
  return (
    <Loft
      axis="y"
      roundness={roundness}
      position={[0, y - 0.035, 0]}
      stations={[
        { at: 0, width, height: depth },
        { at: 0.07, width, height: depth }
      ]}
      material={materials.dark}
      shadow={false}
    />
  )
}

/** Bastion: scatola corazzata smussata, glacis a piastre imbullonate e prua spigolosa. */
function BastionHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  const cy = bottomY + h / 2
  return (
    <group>
      <Loft
        roundness={7}
        position={[0, cy, 0]}
        stations={[
          { at: -front - 0.05, width: w * 0.8, height: h * 0.76, lift: h * 0.04 },
          { at: -front + 0.1, width: w * 0.97, height: h * 0.96 },
          { at: d * 0.2, width: w, height: h },
          { at: front, width: w * 0.86, height: h * 0.82, lift: -h * 0.06 }
        ]}
        material={materials.primary}
      />
      <Belt y={bottomY + h * 0.38} width={w * 1.02} depth={d * 1.0} roundness={7} materials={materials} />
      {/* Prua spigolosa: è l'unico telaio che resta a facce piane davanti */}
      <Prism
        axis="z"
        bottom={[w * 0.62, h * 0.54]}
        top={[w * 0.28, h * 0.22]}
        topShift={[0, h * 0.1]}
        height={length}
        position={[0, bottomY + h * 0.5, front + length / 2 - 0.06]}
        material={materials.primary}
      />
      <Prism
        axis="z"
        bottom={[w * 0.42, h * 0.14]}
        top={[w * 0.22, h * 0.06]}
        topShift={[0, h * 0.13]}
        height={length * 0.7}
        position={[0, bottomY + h * 0.74, front + length * 0.3]}
        material={materials.glass}
      />
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, bottomY + h * 0.4, front + length - 0.04]} materials={materials} />
      {/* Piastre del glacis */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * w * 0.34, bottomY + h * 0.68, front - 0.02]} rotation={[-0.2, side * 0.2, 0]}>
          <Prism bottom={[w * 0.28, 0.1]} top={[w * 0.22, 0.08]} height={h * 0.5} material={materials.secondary} />
          <VentSlats position={[0, -h * 0.1, 0.07]} count={4} width={w * 0.16} material={materials.dark} />
          <Bolt position={[w * 0.1, h * 0.21, 0.05]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} scale={0.03} />
          <Bolt position={[-w * 0.1, h * 0.21, 0.05]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} scale={0.03} />
        </group>
      ))}
    </group>
  )
}

/** Stiletto: guscio a goccia che si allunga nel muso, tettuccio a bolla e chiglia. */
function StilettoHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  const cy = bottomY + h / 2
  return (
    <group>
      <Loft
        roundness={2.3}
        position={[0, cy, 0]}
        stations={[
          { at: -front - 0.14, width: w * 0.46, height: h * 0.42, lift: h * 0.1 },
          { at: -front + 0.02, width: w * 0.84, height: h * 0.84, lift: h * 0.04 },
          { at: -d * 0.08, width: w, height: h },
          { at: d * 0.3, width: w * 0.94, height: h * 0.9, lift: -h * 0.03 },
          { at: front, width: w * 0.74, height: h * 0.68, lift: -h * 0.09 },
          { at: front + length * 0.5, width: w * 0.48, height: h * 0.4, lift: -h * 0.16 },
          { at: front + length * 0.88, width: w * 0.22, height: h * 0.16, lift: -h * 0.21 },
          { at: front + length, width: w * 0.08, height: h * 0.06, lift: -h * 0.22 }
        ]}
        material={materials.primary}
      />
      {/* Chiglia sotto il ventre */}
      <Loft
        roundness={2.2}
        position={[0, bottomY + h * 0.08, 0]}
        stations={[
          { at: -front * 0.8, width: w * 0.12, height: h * 0.12 },
          { at: 0, width: w * 0.2, height: h * 0.2 },
          { at: front * 0.9, width: w * 0.1, height: h * 0.1, lift: h * 0.06 }
        ]}
        material={materials.dark}
      />
      {/* Prese d'aria laterali */}
      {([-1, 1] as const).map((side) => (
        <Loft
          key={side}
          roundness={2.2}
          position={[side * w * 0.44, cy - h * 0.12, d * 0.1]}
          stations={[
            { at: -d * 0.3, width: w * 0.08, height: h * 0.18 },
            { at: d * 0.1, width: w * 0.16, height: h * 0.3 },
            { at: d * 0.22, width: w * 0.14, height: h * 0.26 }
          ]}
          material={materials.secondary}
        />
      ))}
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, cy - h * 0.2, front + length * 0.7]} materials={materials} />
    </group>
  )
}

/** Colossus: base larga e piatta, carapace a cupola e serbatoi tondi sui fianchi. */
function ColossusHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  return (
    <group>
      <Loft
        roundness={6}
        position={[0, bottomY + h * 0.27, 0]}
        stations={[
          { at: -front, width: w * 0.92, height: h * 0.5 },
          { at: -front + 0.08, width: w, height: h * 0.54 },
          { at: front - 0.08, width: w, height: h * 0.54 },
          { at: front, width: w * 0.92, height: h * 0.5 }
        ]}
        material={materials.secondary}
      />
      {/* Carapace: mezza cupola schiacciata */}
      <mesh position={[0, bottomY + h * 0.5, -d * 0.02]} scale={[w * 0.53, h * 0.5, d * 0.6]} material={materials.primary} castShadow receiveShadow>
        <sphereGeometry args={[1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <Belt y={bottomY + h * 0.52} width={w * 1.06} depth={d * 1.2} roundness={2.2} materials={materials} />
      {/* Serbatoi laterali */}
      {([-1, 1] as const).map((side) => (
        <Loft
          key={side}
          roundness={2}
          position={[side * (w / 2 + 0.02), bottomY + h * 0.22, -d * 0.04]}
          stations={[
            { at: -d * 0.46, width: h * 0.2, height: h * 0.2 },
            { at: -d * 0.4, width: h * 0.34, height: h * 0.34 },
            { at: d * 0.36, width: h * 0.34, height: h * 0.34 },
            { at: d * 0.42, width: h * 0.2, height: h * 0.2 }
          ]}
          material={materials.dark}
        />
      ))}
      {/* Muso tozzo e arrotondato */}
      <Loft
        roundness={3}
        position={[0, bottomY + h * 0.36, front - 0.1]}
        stations={[
          { at: 0, width: w * 0.72, height: h * 0.52 },
          { at: length * 0.7, width: w * 0.6, height: h * 0.44, lift: -h * 0.03 },
          { at: length, width: w * 0.42, height: h * 0.3, lift: -h * 0.06 }
        ]}
        material={materials.primary}
      />
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, bottomY + h * 0.38, front + length - 0.1]} materials={materials} />
    </group>
  )
}

/** Warden: torretta a tamburo con cupola e feritoia vetrata tutta attorno al fronte. */
function WardenHull({ rig, materials }: Omit<HullProps, 'chassis'>) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  const drum = h * 0.84
  return (
    <group>
      <Loft
        axis="y"
        roundness={2.2}
        position={[0, bottomY, 0]}
        stations={[
          { at: 0, width: w * 0.82, height: d * 0.96 },
          { at: 0.12, width: w * 0.96, height: d * 1.14 },
          { at: drum, width: w, height: d * 1.18 }
        ]}
        material={materials.primary}
      />
      <mesh position={[0, bottomY + drum, 0]} scale={[w * 0.5, h * 0.2, d * 0.59]} material={materials.secondary} castShadow receiveShadow>
        <sphereGeometry args={[1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {/* Feritoia: una fascia di vetro curva sul fronte del tamburo */}
      <group position={[0, bottomY + drum * 0.74, 0]} scale={[w * 0.505, 1, d * 0.597]}>
        <mesh material={materials.glass}>
          <cylinderGeometry args={[1, 1, h * 0.1, 24, 1, true, -0.9, 1.8]} />
        </mesh>
      </group>
      <Belt y={bottomY + drum * 0.3} width={w * 0.99} depth={d * 1.17} roundness={2.2} materials={materials} />
      {/* Mento con il sensore */}
      <Loft
        roundness={2.4}
        position={[0, bottomY + h * 0.26, front * 0.9]}
        stations={[
          { at: 0, width: w * 0.42, height: h * 0.3 },
          { at: length * 0.55, width: w * 0.3, height: h * 0.22, lift: -h * 0.03 },
          { at: length * 0.7, width: w * 0.2, height: h * 0.14, lift: -h * 0.04 }
        ]}
        material={materials.secondary}
      />
      <group position={[0, bottomY + h * 0.22, front * 0.9 + length * 0.7]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
          <cylinderGeometry args={[0.1, 0.12, 0.08, 16]} />
        </mesh>
        <mesh position={[0, 0, 0.045]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
          <cylinderGeometry args={[0.065, 0.065, 0.02, 16]} />
        </mesh>
      </group>
    </group>
  )
}

/** Citadel: cittadella a due piani, plancia vetrata rialzata e bastioni tondi. */
function CitadelHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  return (
    <group>
      <Loft
        roundness={7}
        position={[0, bottomY + h * 0.3, 0]}
        stations={[
          { at: -front - 0.04, width: w * 0.86, height: h * 0.5 },
          { at: -front + 0.12, width: w, height: h * 0.6 },
          { at: front - 0.1, width: w, height: h * 0.6 },
          { at: front + 0.04, width: w * 0.88, height: h * 0.5, lift: -h * 0.03 }
        ]}
        material={materials.primary}
      />
      <Belt y={bottomY + h * 0.6} width={w * 1.0} depth={d * 1.06} roundness={7} materials={materials} />
      {/* Corazza applicata sul ventre: tre piastre su distanziali, la centrale con i ganci di traino */}
      {[-1, 0, 1].map((k) => (
        <group key={k} position={[k * w * 0.29, bottomY + h * 0.25, front + 0.1]} rotation={[-0.06, 0, 0]}>
          <Prism bottom={[w * 0.25, 0.08]} top={[w * 0.27, 0.1]} height={h * 0.34} material={k === 0 ? materials.secondary : materials.primary} />
          {[-1, 1].flatMap((x) => [-1, 1].map((y) => <Bolt key={`${x}${y}`} position={[x * w * 0.1, y * h * 0.12, 0.05]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} scale={0.03} />))}
        </group>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * w * 0.07, bottomY + h * 0.16, front + 0.19]} rotation={[0, Math.PI / 2, 0]} material={materials.steel} castShadow>
          <torusGeometry args={[0.07, 0.022, 8, 14]} />
        </mesh>
      ))}
      <Loft
        roundness={6}
        position={[0, bottomY + h * 0.8, -d * 0.04]}
        stations={[
          { at: -front, width: w * 0.7, height: h * 0.34 },
          { at: -front + 0.14, width: w * 0.84, height: h * 0.42 },
          { at: front * 0.7, width: w * 0.8, height: h * 0.42 },
          { at: front * 0.86, width: w * 0.66, height: h * 0.34, lift: -h * 0.02 }
        ]}
        material={materials.secondary}
      />
      {/* Plancia: muso rialzato con la fascia vetrata */}
      <Loft
        roundness={5}
        position={[0, bottomY + h * 0.62, front - 0.08]}
        stations={[
          { at: 0, width: w * 0.66, height: h * 0.5 },
          { at: length * 0.75, width: w * 0.56, height: h * 0.42, lift: -h * 0.03 },
          { at: length, width: w * 0.4, height: h * 0.3, lift: -h * 0.06 }
        ]}
        material={materials.primary}
      />
      <Loft
        roundness={5}
        position={[0, bottomY + h * 0.74, front - 0.06]}
        stations={[
          { at: length * 0.3, width: w * 0.64, height: h * 0.1 },
          { at: length * 0.78, width: w * 0.56, height: h * 0.08, lift: -h * 0.03 }
        ]}
        material={materials.glass}
        shadow={false}
      />
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, bottomY + h * 0.54, front + length - 0.1]} materials={materials} />
    </group>
  )
}

/** Harrier: cuneo stretto e alto dietro, che si protende in un muso lungo; trave di coda con il contrappeso. */
function HarrierHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  const cy = bottomY + h / 2
  return (
    <group>
      <Loft
        roundness={4}
        position={[0, cy, 0]}
        stations={[
          { at: -front, width: w * 0.7, height: h * 0.86, lift: h * 0.08 },
          { at: -d * 0.2, width: w * 0.9, height: h, lift: h * 0.04 },
          { at: d * 0.2, width: w * 0.82, height: h * 0.86 },
          { at: front, width: w * 0.64, height: h * 0.62, lift: -h * 0.1 },
          { at: front + length * 0.6, width: w * 0.36, height: h * 0.34, lift: -h * 0.18 },
          { at: front + length, width: w * 0.1, height: h * 0.1, lift: -h * 0.24 }
        ]}
        material={materials.primary}
      />
      <Belt y={bottomY + h * 0.3} width={w * 0.9} depth={d * 1.0} roundness={4} materials={materials} />
      {/* Guance a lama ai lati del muso */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * w * 0.36, cy - h * 0.1, front + length * 0.18]} rotation={[0, side * 0.32, 0]}>
          <Prism axis="z" bottom={[0.06, h * 0.42]} top={[0.04, h * 0.08]} topShift={[0, -h * 0.12]} height={length * 0.7} material={materials.secondary} />
        </group>
      ))}
      {/* Trave di coda con il contrappeso: bilancia il muso lungo */}
      <group position={[0, cy + h * 0.12, -front]}>
        <Loft
          roundness={2.4}
          stations={[
            { at: 0, width: w * 0.2, height: h * 0.22 },
            { at: -d * 0.55, width: w * 0.12, height: h * 0.14, lift: h * 0.06 }
          ]}
          material={materials.dark}
        />
        <Prism bottom={[w * 0.26, h * 0.24]} top={[w * 0.22, h * 0.2]} height={h * 0.3} position={[0, h * 0.02, -d * 0.6]} material={materials.secondary} />
        <Prism axis="z" bottom={[0.04, h * 0.36]} top={[0.03, h * 0.1]} topShift={[0, h * 0.14]} height={d * 0.24} position={[0, h * 0.3, -d * 0.58]} material={materials.primary} />
      </group>
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, cy - h * 0.22, front + length * 0.62]} materials={materials} />
    </group>
  )
}

/** Broadside: corpo basso e largo a T, ali laterali che reggono le armi dorsali, prua corta. */
function BroadsideHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  return (
    <group>
      {/* Corpo centrale: stretto e profondo, la gamba della T */}
      <Loft
        roundness={6}
        position={[0, bottomY + h * 0.4, 0]}
        stations={[
          { at: -front - 0.04, width: w * 0.42, height: h * 0.66 },
          { at: -front + 0.1, width: w * 0.52, height: h * 0.8 },
          { at: front - 0.08, width: w * 0.52, height: h * 0.8 },
          { at: front + 0.04, width: w * 0.44, height: h * 0.66, lift: -h * 0.04 }
        ]}
        material={materials.secondary}
      />
      {/* Traversa della T: ali basse e larghe con il bordo smussato */}
      <Loft
        roundness={7}
        position={[0, bottomY + h * 0.78, -d * 0.06]}
        stations={[
          { at: -front * 0.86, width: w * 0.9, height: h * 0.3 },
          { at: -front * 0.7, width: w, height: h * 0.44 },
          { at: front * 0.5, width: w, height: h * 0.44 },
          { at: front * 0.72, width: w * 0.88, height: h * 0.3, lift: -h * 0.04 }
        ]}
        material={materials.primary}
      />
      <Belt y={bottomY + h * 0.6} width={w * 1.01} depth={d * 0.9} roundness={7} materials={materials} />
      {/* Contenitori delle munizioni sotto le ali */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * w * 0.38, bottomY + h * 0.48, -d * 0.08]}>
          <Prism bottom={[w * 0.18, d * 0.5]} top={[w * 0.22, d * 0.62]} height={h * 0.22} material={materials.dark} />
          <VentSlats position={[side * w * 0.11, 0, 0]} rotation={[0, side * (Math.PI / 2), 0]} count={3} width={d * 0.3} material={materials.steel} />
        </group>
      ))}
      {/* Prua corta e ottusa */}
      <Prism axis="z" bottom={[w * 0.42, h * 0.5]} top={[w * 0.3, h * 0.3]} topShift={[0, -h * 0.04]} height={length} position={[0, bottomY + h * 0.36, front + length / 2 - 0.04]} material={materials.primary} />
      <NoseLights head={chassis.silhouette.head} width={w * 0.6} position={[0, bottomY + h * 0.3, front + length - 0.02]} materials={materials} />
    </group>
  )
}

/** Breacher: gobba corazzata alta sul retro, petto inclinato e sperone d'acciaio basso sul muso. */
function BreacherHull({ rig, materials, chassis }: HullProps) {
  const { width: w, height: h, depth: d, bottomY, prowLength: length } = rig.hull
  const front = d / 2
  const cy = bottomY + h / 2
  return (
    <group>
      <Loft
        roundness={5}
        position={[0, cy, 0]}
        stations={[
          { at: -front - 0.06, width: w * 0.8, height: h * 0.8, lift: h * 0.06 },
          { at: -d * 0.24, width: w, height: h * 1.06, lift: h * 0.06 },
          { at: d * 0.12, width: w * 0.98, height: h * 0.92 },
          { at: front, width: w * 0.86, height: h * 0.66, lift: -h * 0.12 }
        ]}
        material={materials.primary}
      />
      {/* Gobba: la corazza della schiena che sale sopra il ponte */}
      <mesh position={[0, bottomY + h * 0.86, -d * 0.18]} scale={[w * 0.4, h * 0.3, d * 0.34]} material={materials.secondary} castShadow receiveShadow>
        <sphereGeometry args={[1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <Belt y={bottomY + h * 0.34} width={w * 1.03} depth={d * 1.02} roundness={5} materials={materials} />
      {/* Petto inclinato a piastre */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * w * 0.24, bottomY + h * 0.5, front - 0.02]} rotation={[-0.5, side * 0.18, 0]}>
          <Prism bottom={[w * 0.4, 0.12]} top={[w * 0.34, 0.1]} height={h * 0.5} material={materials.secondary} />
          <Bolt position={[0, h * 0.18, 0.07]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} scale={0.035} />
        </group>
      ))}
      {/* Sperone: cuneo d'acciaio basso, con le guide laterali */}
      <Prism axis="z" bottom={[w * 0.7, h * 0.36]} top={[w * 0.1, h * 0.08]} topShift={[0, -h * 0.08]} height={length} position={[0, bottomY + h * 0.22, front + length / 2 - 0.06]} material={materials.steel} />
      {([-1, 1] as const).map((side) => (
        <mesh key={side} position={[side * w * 0.3, bottomY + h * 0.26, front + length * 0.3]} rotation={[0, side * -0.5, 0]} material={materials.dark} castShadow>
          <boxGeometry args={[0.06, h * 0.26, length * 0.6]} />
        </mesh>
      ))}
      <NoseLights head={chassis.silhouette.head} width={w} position={[0, bottomY + h * 0.58, front + 0.06]} materials={materials} />
    </group>
  )
}

/** Ottiche sul muso, diverse per tipo di testa. */
function NoseLights({ head, width: w, position, materials }: { head: ChassisPart['silhouette']['head']; width: number; position: [number, number, number]; materials: MechaMaterials }) {
  if (head === 'sensor') {
    return (
      <group position={position}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
          <cylinderGeometry args={[0.11, 0.13, 0.1, 16]} />
        </mesh>
        <mesh position={[0, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
          <cylinderGeometry args={[0.07, 0.07, 0.02, 16]} />
        </mesh>
      </group>
    )
  }
  if (head === 'command') {
    return (
      <group position={position}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * w * 0.08, 0, 0]} material={materials.lens}>
            <boxGeometry args={[w * 0.09, 0.04, 0.014]} />
          </mesh>
        ))}
      </group>
    )
  }
  return (
    <mesh position={position} material={materials.lens}>
      <boxGeometry args={[w * 0.2, 0.035, 0.014]} />
    </mesh>
  )
}

/** Torretta sensori sul ponte: l'unico elemento che ruota a riposo. */
function SensorHead({ style, width, materials }: { style: ChassisPart['silhouette']['head']; width: number; materials: MechaMaterials }) {
  if (style === 'command') {
    return (
      <>
        <mesh position={[0, 0.16, 0]} rotation={[0, Math.PI / 8, 0]} material={materials.primary} castShadow>
          <cylinderGeometry args={[width * 0.13, width * 0.17, 0.32, 8]} />
        </mesh>
        <mesh position={[0, 0.18, 0]} rotation={[0, Math.PI / 8, 0]} material={materials.glass}>
          <cylinderGeometry args={[width * 0.155, width * 0.165, 0.09, 8]} />
        </mesh>
        <mesh position={[0, 0.18, width * 0.16]} material={materials.lens}>
          <boxGeometry args={[width * 0.12, 0.03, 0.012]} />
        </mesh>
        <Antenna position={[-width * 0.09, 0.3, -0.04]} height={0.74} material={materials.dark} tip={materials.accent} tilt={0.16} />
        <Antenna position={[width * 0.09, 0.3, -0.04]} height={0.52} material={materials.dark} tip={materials.accent} tilt={-0.16} />
      </>
    )
  }
  if (style === 'sensor') {
    return (
      <>
        <Joint axis="y" position={[0, 0.04, 0]} radius={0.12} width={0.08} housing={materials.dark} ring={materials.steel} />
        <Prism axis="z" bottom={[0.26, 0.16]} top={[0.2, 0.12]} height={0.36} position={[0, 0.16, 0.04]} material={materials.secondary} />
        <mesh position={[0, 0.16, 0.23]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
          <cylinderGeometry args={[0.05, 0.05, 0.02, 14]} />
        </mesh>
        <Antenna position={[0.08, 0.22, -0.1]} height={0.4} material={materials.dark} tip={materials.accent} tilt={-0.2} />
      </>
    )
  }
  return (
    <>
      <Prism bottom={[width * 0.26, 0.34]} top={[width * 0.18, 0.2]} height={0.18} position={[0, 0.09, 0]} material={materials.secondary} />
      <mesh position={[0, 0.1, 0.16]} rotation={[-0.38, 0, 0]} material={materials.lens}>
        <boxGeometry args={[width * 0.14, 0.026, 0.012]} />
      </mesh>
      <Antenna position={[-width * 0.1, 0.16, -0.08]} height={0.56} material={materials.dark} tip={materials.accent} tilt={0.18} />
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Poppa                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Vano motore. Il reattore sta dentro lo scafo: da dietro si vedono i due
 * portelli con le feritoie, le ventole di raffreddamento dietro la griglia, gli
 * scarichi con il coperchio a molla e l'attrezzatura di un mezzo da lavoro.
 * Ventole e coperchi girano e si aprono con lo sforzo delle gambe.
 */
function RearDeck({ rig, traits, materials, pose }: { rig: MechRig; traits: HullTraits; materials: MechaMaterials; pose: LegPose }) {
  const { width: w, height: h, depth: d, bottomY, deckY } = rig.hull
  const back = -d / 2 - 0.08
  const midY = bottomY + h * 0.5
  const bayWidth = w * 0.72
  const fanRadius = Math.min(bayWidth * 0.2, h * 0.15)
  const fanY = midY + h * 0.2
  const doorHeight = h * 0.36
  const doorY = midY - h * 0.12
  const fans = useRef<Array<THREE.Group | null>>([])
  const lids = useRef<Array<THREE.Group | null>>([])
  const speed = useRef(0)

  useFrame(({ clock }, delta) => {
    // Inerzia: le ventole salgono di giri in un paio di secondi e non si fermano mai del tutto.
    speed.current += (2.5 + pose.effort * 22 - speed.current) * Math.min(1, delta * 0.8)
    fans.current.forEach((fan, index) => fan && (fan.rotation.z += speed.current * delta * (index ? -1 : 1)))
    const flutter = Math.sin(clock.elapsedTime * 31) * 0.05 * pose.effort
    lids.current.forEach((lid) => lid && (lid.rotation.x = -0.12 - pose.effort * 0.75 - flutter))
  })

  return (
    <group>
      {/* Telaio del vano, più scuro: i portelli ci stanno dentro */}
      <Prism bottom={[bayWidth, 0.18]} top={[bayWidth * 0.92, 0.16]} height={h * 0.74} position={[0, midY, back]} material={materials.secondary} />

      {([-1, 1] as const).map((side) => (
        <group key={side}>
          {/* Portello con feritoie, cerniere e maniglia */}
          <group position={[side * bayWidth * 0.245, doorY, back - 0.1]}>
            <Prism bottom={[bayWidth * 0.45, 0.06]} top={[bayWidth * 0.43, 0.06]} height={doorHeight} material={materials.primary} />
            {[0, 1, 2, 3].map((k) => (
              <mesh key={k} position={[0, doorHeight * (0.3 - k * 0.16), -0.035]} rotation={[0.5, 0, 0]} material={materials.dark}>
                <boxGeometry args={[bayWidth * 0.32, 0.05, 0.014]} />
              </mesh>
            ))}
            {[-1, 1].map((end) => (
              <mesh key={end} position={[side * bayWidth * 0.222, end * doorHeight * 0.32, -0.02]} material={materials.steel}>
                <cylinderGeometry args={[0.022, 0.022, 0.12, 8]} />
              </mesh>
            ))}
            <mesh position={[-side * bayWidth * 0.17, -doorHeight * 0.34, -0.045]} rotation={[0, Math.PI / 2, 0]} material={materials.steel}>
              <torusGeometry args={[0.045, 0.012, 5, 10, Math.PI]} />
            </mesh>
          </group>

          {/* Ventola nel suo convogliatore, dietro tre sbarre */}
          <group position={[side * bayWidth * 0.24, fanY, back - 0.08]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
              <cylinderGeometry args={[fanRadius, fanRadius, 0.06, 20]} />
            </mesh>
            <mesh position={[0, 0, -0.05]} material={materials.dark} castShadow>
              <torusGeometry args={[fanRadius * 1.04, 0.026, 8, 24]} />
            </mesh>
            <group ref={(node) => (fans.current[side === 1 ? 1 : 0] = node)} position={[0, 0, -0.045]}>
              <Segment>
                <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.secondary}>
                  <cylinderGeometry args={[fanRadius * 0.26, fanRadius * 0.26, 0.04, 12]} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((k) => (
                  <group key={k} rotation={[0, 0, (k * Math.PI) / 3]}>
                    <mesh position={[0, fanRadius * 0.6, 0]} rotation={[0, 0.6, 0]} material={materials.secondary}>
                      <boxGeometry args={[fanRadius * 0.34, fanRadius * 0.72, 0.01]} />
                    </mesh>
                  </group>
                ))}
              </Segment>
            </group>
            {[-0.5, 0, 0.5].map((k) => (
              <mesh key={k} position={[0, k * fanRadius, -0.085]} rotation={[0, 0, Math.PI / 2]} material={materials.steel}>
                <cylinderGeometry args={[0.01, 0.01, fanRadius * 2 * Math.sqrt(1 - k * k), 6]} />
              </mesh>
            ))}
          </group>

          {/* Cassetta attrezzi sul fianco del vano e gancio di traino */}
          <Prism bottom={[w * 0.12, 0.26]} top={[w * 0.12, 0.22]} height={h * 0.3} position={[side * (bayWidth / 2 + w * 0.05), midY - h * 0.06, back + 0.02]} material={materials.secondary} />
          <mesh position={[side * bayWidth * 0.3, bottomY + h * 0.12, back - 0.11]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} castShadow>
            <torusGeometry args={[0.07, 0.022, 8, 14]} />
          </mesh>
          <mesh position={[side * bayWidth * 0.43, fanY + fanRadius * 0.9, back - 0.09]} material={side < 0 ? materials.statusGreen : materials.statusAmber}>
            <sphereGeometry args={[0.024, 8, 6]} />
          </mesh>
          <SparkAnchor position={[side * bayWidth * 0.4, doorY, back - 0.14]} />
        </group>
      ))}

      {/* Cavo di traino avvolto sotto i portelli */}
      {[0, 1].map((k) => (
        <mesh key={k} position={[0, bottomY + h * 0.14, back - 0.11 - k * 0.03]} scale={[1.5, 0.7, 1]} material={materials.rubber}>
          <torusGeometry args={[0.11 - k * 0.02, 0.018, 6, 20]} />
        </mesh>
      ))}

      {traits.stacks &&
        ([-1, 1] as const).map((side) => (
          <group key={side} position={[side * w * 0.36, deckY - h * 0.1, back + 0.02]} rotation={[-0.12, 0, 0]}>
            <mesh material={materials.dark} castShadow>
              <cylinderGeometry args={[0.085, 0.1, h * 0.56, 14]} />
            </mesh>
            {/* Schermo termico forato attorno al tubo */}
            <Prism bottom={[0.26, 0.05]} top={[0.24, 0.05]} height={h * 0.34} position={[0, -h * 0.02, -0.12]} material={materials.secondary} />
            {/* Coperchio a molla: lo apre il gas di scarico */}
            <group ref={(node) => (lids.current[side === 1 ? 1 : 0] = node)} position={[0, h * 0.285, 0.09]}>
              <Segment>
                <mesh position={[0, 0, -0.09]} material={materials.steel} castShadow>
                  <cylinderGeometry args={[0.1, 0.1, 0.018, 14]} />
                </mesh>
              </Segment>
            </group>
          </group>
        ))}

      {traits.fins &&
        ([-1, 1] as const).map((side) => (
          <group key={side} position={[side * w * 0.3, deckY - h * 0.04, back + 0.1]} rotation={[-0.75, 0, side * 0.3]}>
            <Prism bottom={[0.06, 0.5]} top={[0.04, 0.16]} topShift={[0, -0.2]} height={h * 0.62} position={[0, h * 0.28, 0]} material={materials.primary} />
          </group>
        ))}

      {traits.mast && (
        <group position={[-w * 0.3, deckY + 0.08, back + 0.24]}>
          <mesh position={[0, 0.5, 0]} material={materials.dark} castShadow>
            <cylinderGeometry args={[0.03, 0.045, 1.0, 8]} />
          </mesh>
          <Prism axis="z" bottom={[0.4, 0.05]} top={[0.3, 0.03]} height={0.22} position={[0, 1.02, 0]} material={materials.secondary} />
        </group>
      )}
    </group>
  )
}
