import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { LegsPart, PaintDefinition, SkinId } from '@/types/mecha'
import { skinSide } from '@/data/skins'
import { SkinPiece } from './SkinParts'
import { createLegSolution, solveLeg, type LegPose, type LegSolution } from '@/sim/legKinematics'
import type { FootRig, LegRig, MechRig } from '@/sim/rig'
import { getHazardTexture } from '@/lib/textures'
import type { MechaMaterials } from '../materials'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { Joint, Loft, Prism, oiledCylinder, shell } from './Armor'
import { OnFrame } from './motion'
import { Bolt, Cable, Decal, VentSlats } from './Greebles'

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

/** `reverse`: zampa inversa, col ginocchio che sporge dietro e tre artigli. */
type LegVariant = 'digitigrade' | 'crab' | 'reverse'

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
    thigh: [0.52, 0.66],
    shin: [0.44, 0.52],
    meta: [0.4, 0.42],
    hipRadius: 0.33,
    thighShield: true,
    toes: [-0.2, 0.2],
    spur: true
  },
  reverse: {
    thigh: [0.44, 0.56],
    shin: [0.32, 0.4],
    meta: [0.28, 0.3],
    hipRadius: 0.28,
    thighShield: false,
    toes: [-0.38, 0, 0.38],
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
 * in modi diversi. L'Atlas ha gusci spessi e piastre doppie, lo Scout una sola
 * piastra e la meccanica a vista, il Ghost smorzatori ai giunti.
 */
interface LegLook {
  /** Moltiplica larghezza e profondità dei gusci. */
  bulk: number
  /** Esponente delle sezioni: 2 tubo, 4 lamiera stampata. */
  roundness: number
  /** Piastre frontali imbullonate su coscia e stinco. */
  plates: boolean
  /** Sopra la ginocchiera in tinta di struttura invece che di corazza. */
  kneeDome: boolean
  /** Dischi smorzatori sui giunti. */
  dampers: boolean
}

const HEAVY_LOOK: LegLook = { bulk: 1.12, roundness: 3.4, plates: true, kneeDome: true, dampers: false }

const LEG_LOOKS: Record<string, LegLook> = {
  'legs-atlas-biped': HEAVY_LOOK,
  'legs-titan-biped': { ...HEAVY_LOOK, bulk: 1.18 },
  'legs-scout-biped': { bulk: 0.84, roundness: 3.2, plates: false, kneeDome: false, dampers: false },
  'legs-ghost-biped': { bulk: 0.94, roundness: 3.4, plates: true, kneeDome: true, dampers: true },
  'legs-bastion-biped': { bulk: 1.12, roundness: 4, plates: true, kneeDome: true, dampers: true },
  'legs-mk4-strider': { bulk: 1.08, roundness: 3, plates: true, kneeDome: false, dampers: true },
  'legs-titan-strider': { bulk: 1.24, roundness: 4, plates: true, kneeDome: true, dampers: true },
  'legs-heron-reverse': { bulk: 0.86, roundness: 2.8, plates: false, kneeDome: true, dampers: true }
}

function lookOf(legs: LegsPart): LegLook {
  return LEG_LOOKS[legs.id] ?? HEAVY_LOOK
}

const UP = new THREE.Vector3(0, 1, 0)
const SIDEWAYS = new THREE.Vector3(1, 0, 0)
/** Quanto un piede può restare girato rispetto allo scafo prima di trascinarsi, radianti. */
const MAX_TOE_OUT = 0.7

/** Punto (y, z) di un segmento inclinato di `angle`, portato nel piano della gamba. */
function onSegment(originY: number, originZ: number, angle: number, y: number, z: number): [number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [originY + y * c + z * s, originZ - y * s + z * c]
}

interface ActuatorAnchors {
  /** Attacco della canna sul segmento superiore e dello stelo su quello inferiore: (y, z) locali. */
  from: [number, number]
  to: [number, number]
}

/** Distanza fra i due attacchi con la gamba nella posa di riposo: decide quanto è lungo il cilindro. */
function restLength(kin: LegRig['kinematics'], hipY: number, reach: number, anchors: ActuatorAnchors, joint: 'knee' | 'hock'): number {
  const rest = solveLeg(kin, -hipY + kin.ankleHeight, reach, createLegSolution())
  const [a, b] = anchorPoints(rest, anchors, joint)
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function anchorPoints(pose: LegSolution, { from, to }: ActuatorAnchors, joint: 'knee' | 'hock'): [[number, number], [number, number]] {
  return joint === 'knee'
    ? [onSegment(0, 0, pose.thighAngle, ...from), onSegment(pose.kneeY, pose.kneeZ, pose.shinAngle, ...to)]
    : [onSegment(pose.kneeY, pose.kneeZ, pose.shinAngle, ...from), onSegment(pose.hockY, pose.hockZ, pose.metaAngle, ...to)]
}

/**
 * Martinetto idraulico a cavallo di un'articolazione: la canna è imperniata sul
 * segmento sopra, lo stelo cromato su quello sotto. A ogni fotogramma si
 * guardano, quindi lo stelo esce e rientra quanto la gamba si apre davvero.
 */
function Actuator({ solution, anchors, joint, rest, xs, radius, materials }: { solution: LegSolution; anchors: ActuatorAnchors; joint: 'knee' | 'hock'; rest: number; xs: number[]; radius: number; materials: MechaMaterials }) {
  const barrel = useRef<THREE.Group>(null)
  const rod = useRef<THREE.Group>(null)
  const barrelLength = rest * 0.56
  const rodLength = rest * 0.66

  useFrame(() => {
    const [a, b] = anchorPoints(solution, anchors, joint)
    const angle = Math.atan2(a[1] - b[1], a[0] - b[0])
    barrel.current?.position.set(0, a[0], a[1])
    barrel.current?.rotation.set(angle, 0, 0)
    rod.current?.position.set(0, b[0], b[1])
    rod.current?.rotation.set(angle + Math.PI, 0, 0)
  })

  return (
    <>
      <group ref={barrel}>
        <Segment>
          {xs.map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dark} castShadow>
                <cylinderGeometry args={[radius * 1.25, radius * 1.25, radius * 2.2, 12]} />
              </mesh>
              <mesh position={[0, -barrelLength * 0.54, 0]} geometry={oiledCylinder(radius, barrelLength * 0.92)} material={materials.dark} castShadow />
              {/* Testata con la guarnizione, da cui esce lo stelo. */}
              <mesh position={[0, -barrelLength * 0.97, 0]} material={materials.secondary} castShadow>
                <cylinderGeometry args={[radius * 1.22, radius * 1.22, radius * 0.9, 14]} />
              </mesh>
              {/* Tubo rigido dell'olio lungo la canna. */}
              <mesh position={[0, -barrelLength * 0.5, -radius * 1.15]} material={materials.rubber}>
                <cylinderGeometry args={[radius * 0.2, radius * 0.2, barrelLength * 0.7, 6]} />
              </mesh>
            </group>
          ))}
        </Segment>
      </group>
      <group ref={rod}>
        <Segment>
          {xs.map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]} material={materials.steel} castShadow>
                <cylinderGeometry args={[radius * 1.05, radius * 1.05, radius * 1.8, 12]} />
              </mesh>
              <mesh position={[0, -rodLength / 2, 0]} material={materials.steel} castShadow>
                <cylinderGeometry args={[radius * 0.56, radius * 0.56, rodLength, 12]} />
              </mesh>
            </group>
          ))}
        </Segment>
      </group>
    </>
  )
}

interface WalkerLegProps {
  /** Gambe di un modello importato: si appendono i suoi pezzi al posto di quelli disegnati qui. */
  skin?: SkinId
  leg: LegRig
  foot: FootRig
  variant: LegVariant
  look: LegLook
  materials: MechaMaterials
  pose: LegPose
}

/**
 * Gamba a tre segmenti risolta in cinematica inversa: il piede resta piantato
 * a terra mentre il bacino avanza, si abbassa o si inclina, quindi ginocchio e
 * garretto si piegano davvero sotto il carico. Alla spinta il tallone si
 * stacca e le dita restano giù; i martinetti seguono tutto.
 */
function WalkerLeg({ skin, leg, foot, variant, look, materials, pose }: WalkerLegProps) {
  const hipRef = useRef<THREE.Group>(null)
  const swingRef = useRef<THREE.Group>(null)
  const thighRef = useRef<THREE.Group>(null)
  const shinRef = useRef<THREE.Group>(null)
  const metaRef = useRef<THREE.Group>(null)
  const footRef = useRef<THREE.Group>(null)
  const toesRef = useRef<THREE.Group>(null)
  const solution = useMemo(createLegSolution, [])
  const scratch = useMemo(() => ({ up: new THREE.Vector3(), roll: new THREE.Quaternion(), turn: new THREE.Quaternion(), lean: new THREE.Quaternion(), target: new THREE.Vector3(), inverse: new THREE.Matrix4() }), [])

  const kin = leg.kinematics
  const shape = PROPORTIONS[variant]
  const side = leg.side
  const hinge = toeHinge(foot)

  const [thighW, thighD] = shape.thigh.map((value) => value * look.bulk)
  const [shinW, shinD] = shape.shin.map((value) => value * look.bulk)
  const [metaW, metaD] = shape.meta.map((value) => value * look.bulk)
  const round = look.roundness
  // Da che parte sporge il ginocchio: davanti nelle gambe normali, dietro nella zampa inversa.
  const knee = variant === 'reverse' ? -1 : 1

  // La corsa dei martinetti si misura una volta, con la gamba a riposo.
  const jacks = useMemo(() => {
    // I martinetti stanno dentro l'angolo del giunto: nella zampa inversa i lati si scambiano.
    const kneeJack: ActuatorAnchors = { from: [-kin.thigh * 0.2, -knee * (thighD * 0.5 + 0.06)], to: [-kin.shin * 0.52, -knee * (shinD * 0.5 + 0.05)] }
    const hockJack: ActuatorAnchors = { from: [-kin.shin * 0.4, knee * (shinD * 0.5 + 0.07)], to: [-kin.meta * 0.66, knee * (metaD * 0.5 + 0.06)] }
    return {
      knee: { anchors: kneeJack, rest: restLength(kin, leg.hip[1], leg.reach, kneeJack, 'knee') },
      hock: { anchors: hockJack, rest: restLength(kin, leg.hip[1], leg.reach, hockJack, 'hock') }
    }
  }, [kin, leg.hip, leg.reach, thighD, shinD, metaD, knee])

  const drive = () => {
    const compression = pose.compression[leg.index] ?? 0
    const lift = pose.lift[leg.index] ?? 0
    const pitch = pose.pitch[leg.index] ?? 0
    // Inclinandosi il piede fa perno sulle dita o sul tallone: la caviglia sale di conseguenza.
    const raise = pitch > 0 ? Math.sin(pitch) * hinge : Math.sin(-pitch) * foot.heel * 0.8

    // Il piede è fermo nel mondo: si chiede al modello così com'è a schermo dove si trova rispetto
    // all'anca. Partendo dalla posa del passo fisico, lo scafo interpolato lo farebbe tremare.
    let ahead = leg.reach
    let aside = 0
    let toeOut = 0
    if (pose.planted && hipRef.current) {
      hipRef.current.updateWorldMatrix(true, false)
      const m = hipRef.current.matrixWorld
      const k = leg.index * 3
      // Alla quota dell'anca: conta solo la pianta, l'altezza la danno le sospensioni.
      scratch.target.set(pose.feet[k], m.elements[13], pose.feet[k + 1]).applyMatrix4(scratch.inverse.copy(m).invert())
      const heading = Math.atan2(m.elements[8], m.elements[10])
      toeOut = THREE.MathUtils.clamp(Math.atan2(Math.sin(pose.feet[k + 2] + leg.yaw - heading), Math.cos(pose.feet[k + 2] + leg.yaw - heading)), -MAX_TOE_OUT, MAX_TOE_OUT)
      // Il piede resta dov'è mentre lo scafo gira: il perno della caviglia gli sta davanti o dietro.
      ahead = scratch.target.z + leg.reach * Math.cos(toeOut)
      aside = scratch.target.x + leg.reach * Math.sin(toeOut)
    }
    // Metà della rotazione la prende l'anca, il resto la caviglia: il ginocchio guarda dove va il piede.
    const hipTurn = toeOut * 0.5
    const along = ahead * Math.cos(hipTurn) + aside * Math.sin(hipTurn)
    const across = aside * Math.cos(hipTurn) - ahead * Math.sin(hipTurn)
    const down = leg.hip[1] - compression - lift - raise - kin.ankleHeight
    // Di lato la gamba si apre attorno all'anca, e il piano in cui si piega si inclina con lei.
    const spread = Math.atan2(across, down)
    solveLeg(kin, -Math.hypot(down, across), along, solution)
    swingRef.current?.rotation.set(0, hipTurn, spread, 'YXZ')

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
      scratch.up.set(pose.up[0], pose.up[1], pose.up[2]).applyAxisAngle(UP, -leg.yaw)
      // Si disfano apertura e rotazione dell'anca, poi la suola segue il terreno nella sua direzione.
      footRef.current.quaternion
        .copy(swingRef.current?.quaternion ?? scratch.turn.identity())
        .invert()
        .multiply(scratch.lean.setFromUnitVectors(UP, scratch.up))
        .multiply(scratch.turn.setFromAxisAngle(UP, toeOut))
        .multiply(scratch.roll.setFromAxisAngle(SIDEWAYS, pitch))
    }
    // A terra le dita restano piatte mentre il piede si alza; in volo si rilassano.
    toesRef.current?.rotation.set(-Math.max(0, pitch) * (lift > 0.02 ? 0.35 : 1), 0, 0)
  }

  if (skin) {
    // Quattro zampe: ogni gamba ha i suoi pezzi, numerati; con due gambe, uno per lato.
    const s = variant === 'crab' ? `q${leg.index}` : skinSide(side)
    return (
      <group ref={hipRef} position={leg.hip} rotation={[0, leg.yaw, 0]}>
        <OnFrame run={drive} />
        <group ref={swingRef}>
          <group ref={thighRef}>
            <SkinPiece skin={skin} piece={`thigh-${s}`} />
          </group>
          <group ref={shinRef}>
            <SkinPiece skin={skin} piece={`shin-${s}`} />
          </group>
          <group ref={metaRef}>
            <SkinPiece skin={skin} piece={`meta-${s}`} />
          </group>
          <group ref={footRef} name={`foot-${leg.index}`}>
            <SkinPiece skin={skin} piece={`foot-${s}`} />
          </group>
        </group>
      </group>
    )
  }

  return (
    <group ref={hipRef} position={leg.hip} rotation={[0, leg.yaw, 0]}>
      {/* Prima dei martinetti: devono leggere la posa di questo fotogramma, non del precedente. */}
      <OnFrame run={drive} />
      <Joint radius={shape.hipRadius} width={thighW + 0.14} housing={materials.dark} ring={materials.steel} />
      {/* Coperchio imbullonato del perno d'anca */}
      <group position={[side * (thighW / 2 + 0.1), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <mesh material={materials.secondary} castShadow>
          <cylinderGeometry args={[shape.hipRadius * 0.82, shape.hipRadius * 0.9, 0.07, 10]} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <Bolt key={k} position={[Math.cos((k * Math.PI) / 3) * shape.hipRadius * 0.64, -side * 0.04, Math.sin((k * Math.PI) / 3) * shape.hipRadius * 0.64]} material={materials.steel} scale={0.024} />
        ))}
      </group>

      <group ref={swingRef}>
      {/* ------------------------------ Coscia ------------------------------ */}
      <group ref={thighRef}>
        <Segment>
          <Loft axis="y" roundness={round} stations={shell(kin.thigh, [thighW * 0.8, thighD * 0.74], [thighW, thighD], 0.12)} position={[0, -kin.thigh, 0]} material={materials.secondary} />
          {/* Corazza applicata: due piastre a scaglia, con la luce fra l'una e l'altra */}
          <Prism bottom={[thighW * 0.86, 0.09]} top={[thighW * 1.04, 0.12]} height={kin.thigh * 0.44} position={[0, -kin.thigh * 0.3, thighD * 0.5 + 0.04]} rotation={[0.05, 0, 0]} material={materials.primary} />
          {look.plates && <Prism bottom={[thighW * 0.7, 0.08]} top={[thighW * 0.9, 0.1]} height={kin.thigh * 0.34} position={[0, -kin.thigh * 0.71, thighD * 0.46 + 0.03]} rotation={[-0.03, 0, 0]} material={materials.primary} />}
          {shape.thighShield && (
            <group position={[side * (thighW / 2 + 0.1), -kin.thigh * 0.5, 0.02]}>
              <Prism bottom={[0.07, thighD * 0.8]} top={[0.1, thighD * 1.16]} height={kin.thigh * (look.plates ? 0.86 : 0.6)} material={materials.primary} />
              {/* Distanziali: la piastra è sospesa, non incollata */}
              {[-1, 1].map((end) => (
                <mesh key={end} position={[-side * 0.06, kin.thigh * 0.2 * end, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.dark}>
                  <cylinderGeometry args={[0.045, 0.045, 0.1, 8]} />
                </mesh>
              ))}
              <Decal mark={side > 0 ? 'serial' : 'hydraulic'} position={[side * 0.056, -kin.thigh * 0.12, 0]} facing={side > 0 ? 'x' : '-x'} width={thighD * 0.62} material={materials.decal} />
              {[-1, 1].flatMap((y) => [-1, 1].map((z) => <Bolt key={`${y}${z}`} position={[side * 0.052, kin.thigh * 0.28 * y, thighD * 0.36 * z]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} scale={0.026} />))}
            </group>
          )}
          <VentSlats position={[-side * (thighW * 0.5), -kin.thigh * 0.42, 0]} rotation={[0, Math.PI / 2, 0]} count={5} width={thighD * 0.46} material={materials.dark} />
          {/* Manichette idrauliche che scendono verso il ginocchio */}
          {[0.1, 0.2].map((offset) => (
            <Cable
              key={offset}
              points={[
                [side * thighW * (offset + 0.16), -0.06, -thighD * 0.46],
                [side * thighW * (offset + 0.3), -kin.thigh * 0.5, -thighD * 0.6],
                [side * thighW * (offset + 0.16), -kin.thigh + 0.04, -thighD * 0.44]
              ]}
              material={materials.rubber}
              radius={0.026}
              segments={12}
            />
          ))}
        </Segment>
      </group>

      {/* ------------------------------ Stinco ------------------------------ */}
      <group ref={shinRef}>
        <Segment>
          <Joint radius={shape.hipRadius * 0.86} width={shinW + 0.16} housing={materials.dark} ring={materials.steel} />
          {/* Ginocchiera a tre facce, con il bordo che copre il perno */}
          <group rotation={[0, knee < 0 ? Math.PI : 0, 0]}>
            <Prism bottom={[shinW * 0.72, 0.16]} top={[shinW * 1.08, 0.26]} height={0.36} position={[0, -0.06, shape.hipRadius * 0.92]} rotation={[-0.12, 0, 0]} material={materials.primary} />
            <Prism bottom={[shinW * 1.08, 0.24]} top={[shinW * 0.66, 0.1]} topShift={[0, -0.1]} height={0.2} position={[0, 0.23, shape.hipRadius * 0.86]} rotation={[-0.2, 0, 0]} material={look.kneeDome ? materials.secondary : materials.primary} />
            {[-1, 1].map((end) => (
              <Bolt key={end} position={[end * shinW * 0.36, 0, shape.hipRadius * 0.92 + 0.14]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} scale={0.028} />
            ))}
          </group>
          <Loft axis="y" roundness={round} stations={shell(kin.shin, [shinW * 0.8, shinD * 0.74], [shinW, shinD], 0.1)} position={[0, -kin.shin, 0]} material={materials.secondary} />
          {/* Schiniere laterale e polpaccio: le piastre lasciano scoperti i martinetti */}
          {[-1, 1].map((flank) => (
            <Prism key={flank} bottom={[0.06, shinD * 0.7]} top={[0.08, shinD * 1.02]} height={kin.shin * 0.6} position={[flank * (shinW / 2 + 0.03), -kin.shin * 0.5, 0.01]} material={materials.primary} />
          ))}
          {look.dampers &&
            [-1, 1].map((end) => (
              <mesh key={end} position={[end * (shinW / 2 + 0.1), 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.secondary} castShadow>
                <cylinderGeometry args={[shape.hipRadius * 0.7, shape.hipRadius * 0.8, 0.07, 12]} />
              </mesh>
            ))}
        </Segment>
      </group>

      {/* ----------------------------- Metatarso ---------------------------- */}
      <group ref={metaRef}>
        <Segment>
          <Joint radius={shape.hipRadius * 0.76} width={metaW + 0.16} housing={materials.dark} ring={materials.steel} />
          <Loft axis="y" roundness={round} stations={shell(kin.meta, [metaW * 1.06, metaD], [metaW * 0.9, metaD * 0.92], 0.08)} position={[0, -kin.meta, 0]} material={materials.secondary} />
          <Prism bottom={[metaW * 1.1, 0.09]} top={[metaW * 0.86, 0.08]} height={kin.meta * 0.7} position={[0, -kin.meta * 0.5, -metaD * 0.5 - 0.02]} material={materials.primary} />
          {/* Soffietto di gomma che chiude la caviglia */}
          {[0.1, 0.18, 0.26].map((up) => (
            <mesh key={up} position={[0, -kin.meta + up, 0]} scale={[metaW * 0.58, 1, metaD * 0.6]} material={materials.rubber}>
              <cylinderGeometry args={[1, 1.08, 0.05, 14]} />
            </mesh>
          ))}
        </Segment>
      </group>

      {/* ------------------------------- Piede ------------------------------ */}
      <group ref={footRef} name={`foot-${leg.index}`}>
        <Segment>
          <Sole foot={foot} ankleHeight={kin.ankleHeight} materials={materials} spur={shape.spur} />
        </Segment>
        <group ref={toesRef} position={[0, -kin.ankleHeight + 0.1, hinge]}>
          <Segment>
            <Toes foot={foot} angles={shape.toes} hinge={hinge} materials={materials} />
          </Segment>
        </group>
      </group>

      <Actuator solution={solution} joint="knee" {...jacks.knee} xs={[-thighW * 0.2, thighW * 0.2]} radius={0.062 * Math.sqrt(look.bulk)} materials={materials} />
      <Actuator solution={solution} joint="hock" {...jacks.hock} xs={[0]} radius={0.07 * Math.sqrt(look.bulk)} materials={materials} />
      </group>
    </group>
  )
}

/** Dalla caviglia alla cerniera delle dita, lungo il piede. */
function toeHinge(foot: FootRig): number {
  return foot.toe * 0.42
}

/** Pianta del piede: blocco portante, battistrada di gomma, tallone e perno di caviglia. */
function Sole({ foot, ankleHeight, materials, spur }: { foot: FootRig; ankleHeight: number; materials: MechaMaterials; spur: boolean }) {
  const ground = -ankleHeight
  const hinge = toeHinge(foot)
  const back = spur ? foot.heel * 0.45 : foot.heel * 0.6
  const length = hinge + back
  const middle = (hinge - back) / 2
  return (
    <>
      <Joint radius={0.18} width={foot.width * 0.86} housing={materials.dark} ring={materials.steel} />
      <Prism bottom={[foot.width, length]} top={[foot.width * 0.72, length * 0.66]} height={ankleHeight - 0.07} position={[0, ground + 0.06 + (ankleHeight - 0.07) / 2, middle]} material={materials.primary} />
      {[-1, 0, 1].map((k) => (
        <mesh key={k} position={[0, ground + 0.03, middle + k * length * 0.32]} material={materials.rubber} receiveShadow>
          <boxGeometry args={[foot.width * 0.98, 0.06, length * 0.22]} />
        </mesh>
      ))}
      {/* Cerniera delle dita, a vista */}
      <mesh position={[0, ground + 0.1, hinge]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} castShadow>
        <cylinderGeometry args={[0.055, 0.055, foot.width * 0.96, 12]} />
      </mesh>
      {/* Fianchi che reggono il perno della caviglia */}
      {[-1, 1].map((side) => (
        <Prism key={side} bottom={[0.06, length * 0.5]} top={[0.05, 0.22]} height={ankleHeight + 0.06} position={[side * foot.width * 0.47, ground + 0.05 + (ankleHeight + 0.06) / 2, 0]} material={materials.secondary} />
      ))}
      {spur && (
        <>
          <Prism axis="-z" bottom={[foot.width * 0.56, 0.17]} top={[foot.width * 0.36, 0.09]} topShift={[0, -0.03]} height={foot.heel * 0.5} position={[0, ground + 0.12, -back - foot.heel * 0.25 + 0.03]} material={materials.secondary} />
          <mesh position={[0, ground + 0.03, -foot.heel * 0.82]} material={materials.rubber}>
            <boxGeometry args={[foot.width * 0.4, 0.06, foot.heel * 0.26]} />
          </mesh>
        </>
      )}
    </>
  )
}

/** Dita incernierate alla pianta: acciaio con la punta lisa dall'uso e tasselli di gomma sotto. */
function Toes({ foot, angles, hinge, materials }: { foot: FootRig; angles: number[]; hinge: number; materials: MechaMaterials }) {
  const length = foot.toe - hinge
  const width = (foot.width * 1.04) / angles.length
  return (
    <>
      {angles.map((angle, index) => (
        <group key={angle} position={[(index - (angles.length - 1) / 2) * width * 1.04, 0, 0]} rotation={[0, angle * 0.25, 0]}>
          <Prism axis="z" bottom={[width * 0.96, 0.2]} top={[width * 0.86, 0.11]} topShift={[0, 0.04]} height={length * 0.8} position={[0, 0.03, length * 0.42]} material={materials.primary} />
          <Prism axis="z" bottom={[width * 0.84, 0.11]} top={[width * 0.7, 0.05]} topShift={[0, 0.025]} height={length * 0.22} position={[0, -0.025, length * 0.9]} material={materials.steel} />
          {[0.22, 0.52, 0.78].map((t) => (
            <mesh key={t} position={[0, -0.075, length * t]} material={materials.rubber}>
              <boxGeometry args={[width * 0.84, 0.05, length * 0.16]} />
            </mesh>
          ))}
          <Bolt position={[0, 0.13, length * 0.2]} material={materials.steel} scale={0.026} />
        </group>
      ))}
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
      {/* Martinetti che tengono dritta la ralla */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * width * 0.42, 0.06, 0.34]} rotation={[0.35, 0, side * 0.2]} material={materials.steel} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.5, 10]} />
        </mesh>
      ))}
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
  const variant: LegVariant = quad ? 'crab' : legs.legType === 'reverse' ? 'reverse' : 'digitigrade'
  const look = lookOf(legs)
  return (
    <group name={`legs-${legs.id}`}>
      {/* Le gambe importate non hanno un bacino loro: sta nello scafo del modello. */}
      {legs.skin ? null : quad ? <QuadCarriage legs={legs} rig={rig} materials={materials} /> : <BipedPelvis legs={legs} rig={rig} materials={materials} />}
      {rig.legs.map((leg) => (
        <WalkerLeg key={leg.index} skin={legs.skin} leg={leg} foot={rig.foot} variant={variant} look={look} materials={materials} pose={pose} />
      ))}
    </group>
  )
}
