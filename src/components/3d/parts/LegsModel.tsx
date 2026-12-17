import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { LegsPart, PaintDefinition } from '@/types/mecha'
import { createLegSolution, solveLeg, type LegPose } from '@/sim/legKinematics'
import type { FootRig, LegRig, MechRig } from '@/sim/rig'
import { getHazardTexture } from '@/lib/textures'
import type { MechaMaterials } from '../materials'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { Joint, Loft, Prism, shell } from './Armor'
import { Bolt, Cable, Piston, RivetRow, VentSlats } from './Greebles'

interface LegsModelProps {
  legs: LegsPart
  rig: MechRig
  palette: PaintDefinition
  /** Posa scritta dalla fisica (o statica in hangar): schiacciamento e passo. */
  pose: LegPose
}

/* -------------------------------------------------------------------------- */
/* Gamba articolata                                                           */
/* -------------------------------------------------------------------------- */

type LegVariant = 'digitigrade' | 'crab'

interface LegProportions {
  thigh: [number, number]
  shin: [number, number]
  meta: [number, number]
  hipRadius: number
  /** Scudo laterale sulla coscia: la piastra che dà la sagoma "a zampa di rapace". */
  thighShield: boolean
  /** Angoli di apertura delle dita attorno alla verticale. */
  toes: number[]
  spur: boolean
}

const PROPORTIONS: Record<LegVariant, LegProportions> = {
  digitigrade: {
    thigh: [0.5, 0.64],
    shin: [0.38, 0.46],
    meta: [0.34, 0.4],
    hipRadius: 0.3,
    thighShield: true,
    toes: [-0.2, 0.2],
    spur: true
  },
  crab: {
    thigh: [0.42, 0.5],
    shin: [0.36, 0.5],
    meta: [0.3, 0.34],
    hipRadius: 0.26,
    thighShield: false,
    toes: [-0.75, 0, 0.75],
    spur: false
  }
}

/**
 * Come sono carenate le gambe di ciascun modulo: la stessa cinematica vestita
 * in modi diversi. L'Atlas ha gusci spessi e ginocchiere a cupola, lo Scout
 * tubi sottili con i pistoni a vista, il Ghost carene lisce e smorzatori tondi.
 */
interface LegLook {
  /** Moltiplica larghezza e profondità dei gusci. */
  bulk: number
  /** Esponente delle sezioni: 2 tubo, 4 lamiera stampata. */
  roundness: number
  /** Piastre frontali imbullonate su coscia e stinco. */
  plates: boolean
  /** Ginocchiera a cupola. */
  kneeDome: boolean
  /** Dischi smorzatori sui giunti. */
  dampers: boolean
}

const HEAVY_LOOK: LegLook = { bulk: 1.12, roundness: 3.4, plates: true, kneeDome: true, dampers: false }

const LEG_LOOKS: Record<string, LegLook> = {
  'legs-atlas-biped': HEAVY_LOOK,
  'legs-titan-biped': { ...HEAVY_LOOK, bulk: 1.18 },
  'legs-scout-biped': { bulk: 0.74, roundness: 2.1, plates: false, kneeDome: false, dampers: false },
  'legs-ghost-biped': { bulk: 0.92, roundness: 2.5, plates: false, kneeDome: true, dampers: true },
  'legs-bastion-biped': { bulk: 1.12, roundness: 4, plates: true, kneeDome: true, dampers: true },
  'legs-mk4-strider': { bulk: 1.08, roundness: 3, plates: true, kneeDome: false, dampers: true },
  'legs-titan-strider': { bulk: 1.24, roundness: 4, plates: true, kneeDome: true, dampers: true }
}

function lookOf(legs: LegsPart): LegLook {
  return LEG_LOOKS[legs.id] ?? HEAVY_LOOK
}

const UP = new THREE.Vector3(0, 1, 0)

interface WalkerLegProps {
  leg: LegRig
  foot: FootRig
  variant: LegVariant
  look: LegLook
  materials: MechaMaterials
  pose: LegPose
}

/**
 * Gamba a tre segmenti risolta in cinematica inversa: il piede resta piantato
 * a terra mentre il bacino si abbassa, oscilla o si inclina, quindi ginocchio
 * e garretto si piegano davvero sotto il carico.
 */
function WalkerLeg({ leg, foot, variant, look, materials, pose }: WalkerLegProps) {
  const thighRef = useRef<THREE.Group>(null)
  const shinRef = useRef<THREE.Group>(null)
  const metaRef = useRef<THREE.Group>(null)
  const footRef = useRef<THREE.Group>(null)
  const solution = useMemo(createLegSolution, [])
  const localUp = useMemo(() => new THREE.Vector3(), [])

  const kin = leg.kinematics
  const shape = PROPORTIONS[variant]
  const side = leg.side

  useFrame(() => {
    const compression = pose.compression[leg.index] ?? 0
    const lift = pose.lift[leg.index] ?? 0
    solveLeg(kin, -leg.hip[1] + compression + lift + kin.ankleHeight, leg.reach, solution)

    thighRef.current?.rotation.set(-solution.thighAngle, 0, 0)
    if (shinRef.current) {
      shinRef.current.position.set(0, solution.kneeY, solution.kneeZ)
      shinRef.current.rotation.set(-solution.shinAngle, 0, 0)
    }
    if (metaRef.current) {
      metaRef.current.position.set(0, solution.hockY, solution.hockZ)
      metaRef.current.rotation.set(-solution.metaAngle, 0, 0)
    }
    if (footRef.current) {
      footRef.current.position.set(0, solution.ankleY, solution.ankleZ)
      // La suola segue il terreno, non il telaio: si annulla l'inclinazione dello scafo.
      localUp.set(pose.up[0], pose.up[1], pose.up[2]).applyAxisAngle(UP, -leg.yaw)
      footRef.current.quaternion.setFromUnitVectors(UP, localUp)
    }
  })

  const [thighW, thighD] = shape.thigh.map((value) => value * look.bulk)
  const [shinW, shinD] = shape.shin.map((value) => value * look.bulk)
  const [metaW, metaD] = shape.meta.map((value) => value * look.bulk)
  const round = look.roundness

  return (
    <group position={leg.hip} rotation={[0, leg.yaw, 0]}>
      <Joint radius={shape.hipRadius} width={thighW + 0.12} housing={materials.dark} ring={materials.steel} />

      {/* ------------------------------ Coscia ------------------------------ */}
      <group ref={thighRef}>
        <Segment>
          <Loft
            axis="y"
            roundness={round}
            stations={shell(kin.thigh, [thighW * 0.74, thighD * 0.7], [thighW, thighD], 0.12)}
            position={[0, -kin.thigh, 0]}
            material={materials.primary}
          />
          {look.plates && (
            <Prism
              bottom={[thighW * 0.7, 0.1]}
              top={[thighW * 0.92, 0.14]}
              height={kin.thigh * 0.78}
              position={[0, -kin.thigh * 0.5, thighD * 0.46]}
              material={materials.secondary}
            />
          )}
          {shape.thighShield && look.plates && (
            <group position={[side * (thighW / 2 + 0.07), -kin.thigh * 0.46, 0.03]}>
              <Prism bottom={[0.1, thighD * 0.82]} top={[0.13, thighD * 1.3]} height={kin.thigh * 1.08} material={materials.primary} />
              <mesh position={[side * 0.07, kin.thigh * 0.2, 0]} material={materials.accent}>
                <boxGeometry args={[0.02, 0.07, thighD * 0.9]} />
              </mesh>
              <Bolt position={[side * 0.07, kin.thigh * 0.4, thighD * 0.44]} rotation={[0, 0, Math.PI / 2]} material={materials.dark} scale={0.035} />
              <Bolt position={[side * 0.07, kin.thigh * 0.4, -thighD * 0.44]} rotation={[0, 0, Math.PI / 2]} material={materials.dark} scale={0.035} />
            </group>
          )}
          <VentSlats
            position={[-side * (thighW * 0.44), -kin.thigh * 0.42, 0]}
            rotation={[0, Math.PI / 2, 0]}
            count={4}
            width={thighD * 0.5}
            material={materials.dark}
          />
          <Piston
            from={[-side * thighW * 0.2, -0.16, -thighD * 0.46]}
            to={[-side * thighW * 0.2, -kin.thigh + 0.1, -thighD * 0.36]}
            radius={0.05}
            housing={materials.dark}
            rod={materials.steel}
          />
          {/* Tubi idraulici che scendono lungo il retro della coscia verso il ginocchio */}
          {[0.12, 0.2].map((offset) => (
            <Cable
              key={offset}
              points={[
                [side * thighW * offset, -0.08, -thighD * 0.5],
                [side * thighW * (offset + 0.12), -kin.thigh * 0.5, -thighD * 0.62],
                [side * thighW * offset, -kin.thigh + 0.06, -thighD * 0.5]
              ]}
              material={materials.rubber}
              radius={0.022}
              segments={12}
            />
          ))}
          <RivetRow from={[side * (thighW / 2) * 0.98, -kin.thigh * 0.15, thighD * 0.3]} to={[side * (thighW / 2) * 0.9, -kin.thigh * 0.85, thighD * 0.24]} count={6} normal="x" material={materials.dark} />
        </Segment>
      </group>

      {/* ------------------------------ Stinco ------------------------------ */}
      <group ref={shinRef}>
        <Segment>
          <Joint radius={shape.hipRadius * 0.86} width={shinW + 0.14} housing={materials.dark} ring={materials.steel} />
          {look.kneeDome ? (
            <mesh position={[0, 0.04, shape.hipRadius * 0.7]} rotation={[Math.PI / 2, 0, 0]} scale={[shinW * 0.62, 0.2, 0.3]} material={materials.secondary} castShadow>
              <sphereGeometry args={[1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
          ) : (
            <Prism
              bottom={[shinW * 0.8, 0.14]}
              top={[shinW, 0.18]}
              height={0.44}
              position={[0, 0.02, shape.hipRadius * 0.95]}
              material={materials.secondary}
            />
          )}
          <Loft
            axis="y"
            roundness={round}
            stations={shell(kin.shin, [shinW * 0.76, shinD * 0.72], [shinW, shinD], 0.1)}
            position={[0, -kin.shin, 0]}
            material={materials.primary}
          />
          {look.plates && (
            <Prism
              bottom={[shinW * 0.74, 0.1]}
              top={[shinW * 1.06, 0.13]}
              height={kin.shin * 0.72}
              position={[0, -kin.shin * 0.5, shinD * 0.47]}
              material={materials.secondary}
            />
          )}
          {look.dampers &&
            [-1, 1].map((end) => (
              <mesh key={end} position={[end * (shinW / 2 + 0.05), 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.dark}>
                <cylinderGeometry args={[shape.hipRadius * 0.9, shape.hipRadius * 0.9, 0.06, 20]} />
              </mesh>
            ))}
          {[-1, 1].map((offset) => (
            <Piston
              key={offset}
              from={[offset * shinW * 0.24, -0.12, -shinD * 0.5]}
              to={[offset * shinW * 0.24, -kin.shin + 0.12, -shinD * 0.42]}
              radius={0.04}
              housing={materials.dark}
              rod={materials.steel}
            />
          ))}
        </Segment>
      </group>

      {/* ----------------------------- Metatarso ---------------------------- */}
      <group ref={metaRef}>
        <Segment>
          <Joint radius={shape.hipRadius * 0.74} width={metaW + 0.14} housing={materials.dark} ring={materials.steel} />
          <Loft
            axis="y"
            roundness={round}
            stations={shell(kin.meta, [metaW * 1.06, metaD], [metaW * 0.86, metaD * 0.9], 0.08)}
            position={[0, -kin.meta, 0]}
            material={materials.primary}
          />
          {look.plates && (
            <Prism
              bottom={[metaW * 1.16, 0.12]}
              top={[metaW * 0.9, 0.1]}
              height={kin.meta * 0.8}
              position={[0, -kin.meta * 0.52, metaD * 0.5]}
              material={materials.secondary}
            />
          )}
        </Segment>
      </group>

      {/* ------------------------------- Piede ------------------------------ */}
      <group ref={footRef}>
        <Segment>
          <Foot foot={foot} ankleHeight={kin.ankleHeight} shape={shape} materials={materials} />
        </Segment>
      </group>
    </group>
  )
}

/** Piede ad artigli: pianta larga, dita rastremate e sperone posteriore. */
function Foot({
  foot,
  ankleHeight,
  shape,
  materials
}: {
  foot: FootRig
  ankleHeight: number
  shape: LegProportions
  materials: MechaMaterials
}) {
  const ground = -ankleHeight
  const padLength = Math.min(0.7, foot.heel + 0.3)
  const toeStart = 0.22
  const toeLength = Math.max(0.3, foot.toe - toeStart)
  const toeWidth = Math.min(0.3, (foot.width * 0.92) / shape.toes.length)

  return (
    <>
      <Joint radius={0.17} width={foot.width * 0.9} housing={materials.dark} ring={materials.steel} />
      {/* Pianta */}
      <Prism
        bottom={[foot.width, padLength]}
        top={[foot.width * 0.74, padLength * 0.62]}
        height={ankleHeight - 0.02}
        position={[0, ground + (ankleHeight - 0.02) / 2, 0.04]}
        material={materials.secondary}
      />
      <mesh position={[0, ground + 0.02, 0.04]} material={materials.rubber} receiveShadow>
        <boxGeometry args={[foot.width * 1.02, 0.04, padLength * 1.02]} />
      </mesh>

      {/* Dita: cunei coricati, con la suola allineata al terreno */}
      {shape.toes.map((angle) => (
        <group key={angle} position={[Math.sin(angle) * 0.1, 0, toeStart * Math.cos(angle)]} rotation={[0, angle, 0]}>
          <Prism
            axis="z"
            bottom={[toeWidth, 0.2]}
            top={[toeWidth * 0.62, 0.08]}
            topShift={[0, 0.06]}
            height={toeLength}
            position={[0, ground + 0.1, toeLength / 2]}
            material={materials.primary}
          />
          <Prism
            axis="z"
            bottom={[toeWidth * 0.62, 0.08]}
            top={[toeWidth * 0.2, 0.03]}
            topShift={[0, 0.025]}
            height={0.16}
            position={[0, ground + 0.04, toeLength + 0.08]}
            material={materials.dark}
          />
          <mesh position={[0, ground + 0.205, toeLength * 0.4]} material={materials.accent}>
            <boxGeometry args={[toeWidth * 0.5, 0.012, toeLength * 0.36]} />
          </mesh>
        </group>
      ))}

      {shape.spur && (
        <>
          <Prism
            axis="-z"
            bottom={[foot.width * 0.5, 0.18]}
            top={[foot.width * 0.28, 0.07]}
            topShift={[0, -0.055]}
            height={Math.max(0.2, foot.heel - 0.12)}
            position={[0, ground + 0.09, -0.12 - Math.max(0.2, foot.heel - 0.12) / 2]}
            material={materials.primary}
          />
        </>
      )}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Bacini                                                                     */
/* -------------------------------------------------------------------------- */

function BipedPelvis({ legs, rig, materials }: { legs: LegsPart; rig: MechRig; materials: MechaMaterials }) {
  const h = legs.hipHeight
  const hipX = Math.abs(rig.legs[0]?.hip[0] ?? 0.5)
  const width = hipX * 2 - 0.34
  return (
    <group position={[0, h, 0]}>
      <Prism bottom={[width * 0.7, 0.5]} top={[width * 1.1, 0.78]} height={0.52} material={materials.secondary} />
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.2, 0.2, hipX * 2, 12]} />
      </mesh>
      {/* Piastra inguinale e paracolpi posteriore */}
      <Prism bottom={[width * 0.4, 0.14]} top={[width * 0.86, 0.2]} height={0.66} position={[0, -0.16, 0.42]} rotation={[0.18, 0, 0]} material={materials.primary} />
      <Prism bottom={[width * 0.5, 0.12]} top={[width * 0.8, 0.16]} height={0.5} position={[0, -0.08, -0.42]} rotation={[-0.14, 0, 0]} material={materials.primary} />
      <mesh position={[0, 0.04, 0.53]} material={materials.accent}>
        <boxGeometry args={[width * 0.5, 0.06, 0.03]} />
      </mesh>
      <VentSlats position={[0, -0.3, -0.36]} rotation={[0, Math.PI, 0]} count={3} width={width * 0.4} material={materials.dark} />
    </group>
  )
}

function QuadCarriage({ legs, rig, materials }: { legs: LegsPart; rig: MechRig; materials: MechaMaterials }) {
  const h = legs.hipHeight
  return (
    <group position={[0, h, 0]}>
      <mesh rotation={[0, Math.PI / 8, 0]} material={materials.secondary} castShadow receiveShadow>
        <cylinderGeometry args={[1.02, 0.84, 0.56, 8]} />
      </mesh>
      <mesh position={[0, 0.3, 0]} rotation={[0, Math.PI / 8, 0]} material={materials.primary} castShadow>
        <cylinderGeometry args={[0.74, 0.96, 0.12, 8]} />
      </mesh>
      <mesh position={[0, -0.32, 0]} material={materials.dark}>
        <cylinderGeometry args={[0.6, 0.46, 0.14, 12]} />
      </mesh>
      {/* Torrette d'anca: ogni gamba brandeggia su una ralla verticale */}
      {rig.legs.map((leg) => (
        <group key={leg.index} position={[leg.hip[0], 0, leg.hip[2]]}>
          <Joint axis="y" radius={0.36} width={0.62} housing={materials.dark} ring={materials.steel} />
          <Prism bottom={[0.6, 0.6]} top={[0.42, 0.42]} height={0.16} position={[0, 0.38, 0]} material={materials.primary} />
        </group>
      ))}
      <VentSlats position={[0, 0, 1.0]} count={4} width={0.5} material={materials.dark} />
      <VentSlats position={[0, 0, -1.0]} rotation={[0, Math.PI, 0]} count={4} width={0.5} material={materials.dark} />
    </group>
  )
}

/* -------------------------------------------------------------------------- */
/* Cingoli                                                                    */
/* -------------------------------------------------------------------------- */

const TRACK_HEIGHT = 0.95

function TrackPod({
  leg,
  length,
  materials,
  pose
}: {
  leg: LegRig
  length: number
  materials: MechaMaterials
  pose: LegPose
}) {
  const groupRef = useRef<THREE.Group>(null)
  const hazard = getHazardTexture()
  const side = leg.side
  const wheelZ = useMemo(() => [-0.375, -0.125, 0.125, 0.375].map((t) => t * (length - 0.5) * 1.12), [length])

  useFrame(() => {
    // Il carrello resta a terra mentre lo scafo affonda sulle sospensioni.
    if (groupRef.current) groupRef.current.position.y = pose.compression[leg.index] ?? 0
  })

  return (
    <group ref={groupRef} position={[leg.hip[0], 0, 0]}>
      <Segment>
        <RoundedBox args={[0.78, TRACK_HEIGHT, length]} radius={0.08} smoothness={2} position={[0, 0.62, 0]} material={materials.secondary} castShadow />
        {/* Parafango corazzato a cuneo */}
        <Prism bottom={[0.96, length * 0.9]} top={[0.8, length * 0.66]} height={0.24} position={[side * 0.1, 1.2, 0]} material={materials.primary} />
        <Prism axis="z" bottom={[0.9, 0.5]} top={[0.84, 0.16]} topShift={[0, -0.17]} height={0.5} position={[side * 0.06, 0.82, length / 2 + 0.1]} material={materials.primary} />
        <mesh position={[side * 0.44, 0.98, 0]} material={materials.dark}>
          <boxGeometry args={[0.04, 0.18, length * 0.76]} />
        </mesh>
        {wheelZ.map((z) => (
          <group key={z} position={[side * 0.4, 0.32, z]} rotation={[0, 0, Math.PI / 2]}>
            <mesh material={materials.dark} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 0.18, 14]} />
            </mesh>
            <mesh material={materials.accent}>
              <cylinderGeometry args={[0.2, 0.2, 0.2, 10]} />
            </mesh>
          </group>
        ))}
        {/* Cingolo: nastro superiore e inferiore più i rinvii alle estremità */}
        {[0.96, 0.05].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={materials.rubber} castShadow>
            <boxGeometry args={[0.9, 0.1, length]} />
          </mesh>
        ))}
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, 0.5, end * (length / 2 - 0.25)]} rotation={[0, 0, Math.PI / 2]} material={materials.rubber}>
            <cylinderGeometry args={[0.47, 0.47, 0.9, 14]} />
          </mesh>
        ))}
        <mesh position={[side * 0.1, 1.325, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.6, length * 0.5]} />
          <meshStandardMaterial map={hazard} roughness={0.6} metalness={0.4} />
        </mesh>
        <mesh position={[side * 0.47, 0.55, length / 2 - 0.1]} rotation={[0, Math.PI / 2, 0]} material={materials.accent}>
          <planeGeometry args={[0.26, 0.1]} />
        </mesh>
      </Segment>
    </group>
  )
}

function TrackPedestal({ legs, materials }: { legs: LegsPart; materials: MechaMaterials }) {
  const h = legs.hipHeight
  return (
    <group>
      <Prism bottom={[1.7, 1.7]} top={[1.3, 1.3]} height={0.5} position={[0, h - 0.72, 0]} material={materials.primary} />
      <mesh position={[0, h - 0.24, 0]} material={materials.secondary} castShadow>
        <cylinderGeometry args={[0.62, 0.7, 0.5, 12]} />
      </mesh>
      <VentSlats position={[0, h - 0.7, -0.87]} rotation={[0, Math.PI, 0]} count={3} width={0.7} material={materials.dark} />
    </group>
  )
}

/* -------------------------------------------------------------------------- */
/* Assemblaggio                                                               */
/* -------------------------------------------------------------------------- */

/** Locomozione completa: bacino o carrello più le gambe descritte dal rig. */
export function LegsModel({ legs, rig, palette, pose }: LegsModelProps) {
  const materials = useMechaMaterials(palette)

  if (legs.legType === 'tracks') {
    return (
      <group name={`legs-${legs.id}`}>
        {rig.legs.map((leg) => (
          <TrackPod key={leg.index} leg={leg} length={rig.foot.length} materials={materials} pose={pose} />
        ))}
        <TrackPedestal legs={legs} materials={materials} />
      </group>
    )
  }

  const quad = legs.legType === 'quad'
  const look = lookOf(legs)
  return (
    <group name={`legs-${legs.id}`}>
      {quad ? <QuadCarriage legs={legs} rig={rig} materials={materials} /> : <BipedPelvis legs={legs} rig={rig} materials={materials} />}
      {rig.legs.map((leg) => (
        <WalkerLeg key={leg.index} leg={leg} foot={rig.foot} variant={quad ? 'crab' : 'digitigrade'} look={look} materials={materials} pose={pose} />
      ))}
    </group>
  )
}
