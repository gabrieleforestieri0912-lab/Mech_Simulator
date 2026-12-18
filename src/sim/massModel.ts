import type { MountId, ResolvedLoadout, Vec3, WeaponPart } from '@/types/mecha'
import type { MechRig, MountCarrier } from './rig'

/* ============================================================================
 * Modello delle masse
 * Scompone il mecha in elementi rigidi, ciascuno con la massa di catalogo e
 * una forma semplice. Gli stessi elementi diventano i collider Rapier (che ne
 * ricava baricentro e tensore d'inerzia) e alimentano le statistiche di build:
 * la massa mostrata nella UI è esattamente quella simulata.
 * ========================================================================== */

export type BodyId = MountCarrier

export type MassShape =
  | { kind: 'box'; half: Vec3 }
  /** Capsula con asse verticale. */
  | { kind: 'capsule'; halfHeight: number; radius: number }

export interface MassElement {
  id: string
  body: BodyId
  /** kg */
  mass: number
  /** Centro nel sistema del telaio, a riposo. */
  center: Vec3
  shape: MassShape
  friction: number
}

export interface MassSummary {
  mass: number
  com: Vec3
}

const HAND_CARRIER: Partial<Record<MountId, BodyId>> = { leftHand: 'leftArm', rightHand: 'rightArm' }

function weaponElement(mount: MountId, weapon: WeaponPart, rig: MechRig): MassElement {
  const length = 0.6 + weapon.barrelLength
  const pivot = rig.mounts[mount].position
  return {
    id: `weapon-${mount}`,
    body: HAND_CARRIER[mount] ?? 'hull',
    mass: weapon.weight,
    // Il corpo dell'arma parte poco dietro il perno e si allunga con la canna.
    center: [pivot[0], pivot[1], pivot[2] + length / 2 - 0.25],
    shape: { kind: 'box', half: [0.2, 0.18, length / 2] },
    friction: 0.6
  }
}

function legElements(resolved: ResolvedLoadout, rig: MechRig, travel: number): MassElement[] {
  const legs = resolved.legs
  if (!legs || !rig.suspension) return []
  const h = legs.hipHeight
  // I fine corsa sono i collider più bassi: toccano terra solo a sospensione esaurita.
  const stopY = travel
  const elements: MassElement[] = []

  if (legs.legType === 'tracks') {
    elements.push({
      id: 'pedestal',
      body: 'hull',
      mass: legs.weight * 0.2,
      center: [0, h - 0.4, 0],
      shape: { kind: 'box', half: [0.7, 0.35, 0.7] },
      friction: 0.8
    })
    for (const leg of rig.legs) {
      elements.push({
        id: `track-${leg.index}`,
        body: 'hull',
        mass: legs.weight * 0.4,
        center: [leg.hip[0], stopY + 0.42, 0],
        shape: { kind: 'box', half: [0.42, 0.42, rig.foot.length / 2 - 0.05] },
        friction: 1.2
      })
    }
    return elements
  }

  const quad = legs.legType === 'quad'
  const frameShare = quad ? 0.3 : 0.22
  const legShare = (1 - frameShare) / rig.legs.length
  elements.push({
    id: 'pelvis',
    body: 'hull',
    mass: legs.weight * frameShare,
    center: [0, h, 0],
    shape: { kind: 'box', half: quad ? [0.8, 0.28, 0.8] : [legs.supportWidth * 0.3, 0.26, 0.4] },
    friction: 0.8
  })

  for (const leg of rig.legs) {
    const pad = rig.pads[leg.pads[0]]
    // Bipede: la gamba resta sotto l'anca. Quadrupede: lo stinco scende vicino al piede.
    const footX = quad ? pad.x : leg.hip[0]
    const footZ = quad ? pad.z : (rig.support.minZ + rig.support.maxZ) / 2
    const strutX = quad ? pad.x * 0.93 : leg.hip[0]
    // Zampa inversa: il ginocchio sporge dietro l'anca, e la massa della gamba con lui.
    const strutZ = quad ? pad.z * 0.93 : legs.legType === 'reverse' ? -0.08 : 0.12
    elements.push(
      {
        id: `leg-${leg.index}`,
        body: 'hull',
        mass: legs.weight * legShare * 0.62,
        center: [strutX, h * 0.62, strutZ],
        shape: { kind: 'capsule', halfHeight: h * 0.2, radius: quad ? 0.2 : 0.26 },
        friction: 0.9
      },
      {
        id: `foot-${leg.index}`,
        body: 'hull',
        mass: legs.weight * legShare * 0.38,
        center: [footX, stopY + 0.11, footZ],
        shape: { kind: 'box', half: quad ? [0.24, 0.11, 0.24] : [0.2, 0.11, rig.foot.length * 0.3] },
        friction: 1.3
      }
    )
  }
  return elements
}

function scaleElement(element: MassElement, s: number): MassElement {
  const { center, shape } = element
  return {
    ...element,
    center: [center[0] * s, center[1] * s, center[2] * s],
    shape:
      shape.kind === 'box'
        ? { kind: 'box', half: [shape.half[0] * s, shape.half[1] * s, shape.half[2] * s] }
        : { kind: 'capsule', halfHeight: shape.halfHeight * s, radius: shape.radius * s }
  }
}

/**
 * Le forme sono definite alla scala di progetto e poi portate in metri reali;
 * le masse sono quelle di catalogo.
 */
export function buildMassModel(resolved: ResolvedLoadout, rig: MechRig): MassElement[] {
  const elements = designMassModel(resolved, rig.design, (rig.suspension?.travel ?? 0) / rig.scale)
  return rig.scale === 1 ? elements : elements.map((element) => scaleElement(element, rig.scale))
}

function designMassModel(resolved: ResolvedLoadout, rig: MechRig, travel: number): MassElement[] {
  const elements: MassElement[] = []
  const { chassis, arms, reactor } = resolved
  const { width, height, depth, bottomY, prowLength } = rig.hull

  if (chassis) {
    elements.push(
      {
        id: 'carapace',
        body: 'hull',
        mass: chassis.weight * 0.6,
        center: [0, bottomY + height * 0.7, 0],
        shape: { kind: 'box', half: [width / 2, height * 0.3, depth / 2] },
        friction: 0.7
      },
      {
        id: 'belly',
        body: 'hull',
        mass: chassis.weight * 0.3,
        center: [0, bottomY + height * 0.2, 0],
        shape: { kind: 'box', half: [width * 0.36, height * 0.2, depth * 0.4] },
        friction: 0.7
      },
      {
        id: 'prow',
        body: 'hull',
        mass: chassis.weight * 0.1,
        center: [0, bottomY + height * 0.5, depth / 2 + prowLength / 2],
        shape: { kind: 'box', half: [width * 0.22, height * 0.16, prowLength / 2] },
        friction: 0.7
      }
    )
  }

  if (reactor) {
    elements.push({
      id: 'reactor',
      body: 'hull',
      mass: reactor.weight,
      center: [rig.reactor[0], rig.reactor[1], rig.reactor[2]],
      shape: { kind: 'box', half: [0.4, 0.42, 0.26] },
      friction: 0.7
    })
  }

  // Elettronica: schede e cablaggio sono distribuiti nello scafo, il gruppo sensori sta sul ponte.
  if (resolved.electronics) {
    const { width, depth, deckY } = rig.hull
    elements.push({
      id: 'electronics',
      body: 'hull',
      mass: resolved.electronics.weight,
      center: [0, deckY - 0.25, depth * 0.05],
      shape: { kind: 'box', half: [width * 0.2, 0.12, depth * 0.2] },
      friction: 0.7
    })
  }

  elements.push(...legElements(resolved, rig, travel))

  if (arms) {
    for (const arm of rig.arms) {
      const body: BodyId = arm.side === -1 ? 'leftArm' : 'rightArm'
      const [px, py, pz] = arm.pivot
      elements.push(
        {
          id: `${body}-upper`,
          body,
          mass: arms.weight * 0.25,
          center: [px, py - arm.upperLength / 2, pz + arm.elbow[2] / 2],
          shape: { kind: 'capsule', halfHeight: Math.max(0.05, arm.upperLength / 2 - 0.2), radius: 0.2 },
          friction: 0.8
        },
        {
          id: `${body}-fore`,
          body,
          mass: arms.weight * 0.25,
          center: [px, py + arm.elbow[1] - 0.08, pz + arm.elbow[2] + arm.foreLength / 2],
          shape: { kind: 'box', half: [0.2, 0.2, arm.foreLength / 2] },
          friction: 0.8
        }
      )
    }
  }

  for (const mount of Object.keys(resolved.weapons) as MountId[]) {
    const weapon = resolved.weapons[mount]
    if (weapon && rig.mounts[mount].available) elements.push(weaponElement(mount, weapon, rig))
  }

  return elements
}

/** Id dell'elemento che rappresenta munizioni, carburante e ricambi. */
export const CARGO_ID = 'cargo'

/** Aggiunge il carico di missione, kg, nel vano posteriore dello scafo. */
export function withCargo(elements: MassElement[], rig: MechRig, mass: number): MassElement[] {
  const { hull } = rig
  return [
    ...elements,
    {
      id: CARGO_ID,
      body: 'hull',
      mass,
      center: [0, hull.bottomY + hull.height * 0.3, -hull.depth * 0.18],
      shape: { kind: 'box', half: [hull.width * 0.25, hull.height * 0.15, hull.depth * 0.2] },
      friction: 0.5
    }
  ]
}

export function summarizeMass(elements: MassElement[]): MassSummary {
  const com: Vec3 = [0, 0, 0]
  let mass = 0
  for (const element of elements) {
    mass += element.mass
    com[0] += element.mass * element.center[0]
    com[1] += element.mass * element.center[1]
    com[2] += element.mass * element.center[2]
  }
  if (mass > 0) {
    com[0] /= mass
    com[1] /= mass
    com[2] /= mass
  }
  return { mass, com }
}

/**
 * Momento d'inerzia attorno a un asse parallelo a X passante per (`y`, `z`):
 * è l'asse attorno a cui il mecha ruota quando si ribalta avanti o indietro.
 * Gli elementi sono trattati come masse puntiformi più il termine proprio dei box.
 */
export function pitchInertiaAbout(elements: MassElement[], y: number, z: number): number {
  let inertia = 0
  for (const element of elements) {
    const dy = element.center[1] - y
    const dz = element.center[2] - z
    const own =
      element.shape.kind === 'box'
        ? (element.shape.half[1] ** 2 + element.shape.half[2] ** 2) / 3
        : (element.shape.halfHeight + element.shape.radius) ** 2 / 3
    inertia += element.mass * (dy * dy + dz * dz + own)
  }
  return inertia
}
