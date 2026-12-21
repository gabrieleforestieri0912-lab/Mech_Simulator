import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { LegsPart, PaintDefinition, SkinId } from '@/types/mecha'
import { skinSide } from '@/data/skins'
import { SkinPiece } from './SkinParts'
import { createLegSolution, solveLeg, type LegPose } from '@/sim/legKinematics'
import type { FootRig, LegRig, MechRig } from '@/sim/rig'
import { OnFrame } from './motion'

interface LegsModelProps {
  legs: LegsPart
  rig: MechRig
  palette: PaintDefinition
  /** Posa scritta dalla fisica (o statica in hangar): schiacciamento e passo. */
  pose: LegPose
}

/* ============================================================================
 * Gambe
 * Ogni paio di gambe è un modello 3D tagliato nei pezzi del rig (coscia, stinco,
 * piede: vedi `data/skins.ts` e `tools/modelli`). Qui i pezzi si appendono ai
 * gruppi che la cinematica inversa muove: il piede resta piantato a terra mentre
 * il bacino avanza, si abbassa o si inclina, e ginocchio e caviglia si piegano
 * davvero sotto il carico. Alla spinta il tallone si stacca e le dita restano giù.
 * ========================================================================== */

const UP = new THREE.Vector3(0, 1, 0)
const SIDEWAYS = new THREE.Vector3(1, 0, 0)
/** Quanto un piede può restare girato rispetto allo scafo prima di trascinarsi, radianti. */
const MAX_TOE_OUT = 0.7

/** Dalla caviglia alla cerniera delle dita, lungo il piede. */
function toeHinge(foot: FootRig): number {
  return foot.toe * 0.42
}

interface LegProps {
  skin: SkinId
  leg: LegRig
  foot: FootRig
  /** Quattro zampe: i pezzi di ogni gamba sono numerati, perché davanti e dietro sono diverse. */
  quad: boolean
  pose: LegPose
}

function Leg({ skin, leg, foot, quad, pose }: LegProps) {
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
  const hinge = toeHinge(foot)
  // Quattro zampe: ogni gamba ha i suoi pezzi, numerati; con due gambe, uno per lato.
  const s = quad ? `q${leg.index}` : skinSide(leg.side)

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

/** Le gambe del mech, una per ogni gamba del rig. */
export function LegsModel({ legs, rig, pose }: LegsModelProps) {
  if (!legs.skin) return null
  return (
    <group name={`legs-${legs.id}`}>
      {rig.legs.map((leg) => (
        <Leg key={leg.index} skin={legs.skin as SkinId} leg={leg} foot={rig.foot} quad={legs.legType === 'quad'} pose={pose} />
      ))}
    </group>
  )
}
