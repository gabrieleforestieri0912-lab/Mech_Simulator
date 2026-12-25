import type { VehicleKind } from '@/sim/vehicles'

/* ============================================================================
 * Salire e scendere, gesto per gesto
 * La coreografia di ogni mezzo in metri, negli assi del mezzo (x a sinistra, z
 * avanti), funzione del solo avanzamento 0-1: dove stanno i piedi, verso dove
 * guarda il corpo, quanto è seduto, quanto è aperta la portiera (o il portello,
 * il tettuccio con la scaletta), che cosa toccano le mani. Per scendere si
 * percorre al contrario. Chi disegna e la camera leggono la stessa posa.
 * ========================================================================== */

type Point = readonly [number, number, number]
type Gait = 'walk' | 'climb' | 'still'

interface Key {
  t: number
  /** I piedi; senza, è il punto a terra da cui si parte. */
  at?: Point
  yaw: number
  sit?: number
  /** Come ci si arriva dalla chiave precedente. */
  by: Gait
  /** Il punto gira con la torre. */
  turret?: boolean
}

export interface BoardingPose {
  at: [number, number, number]
  yaw: number
  sit: number
  gait: Gait
  /** Quanto del punto di partenza a terra resta nella posizione: 1 all'inizio, 0 appena arrivati al mezzo. */
  ground: number
  /** 0 chiuso, 1 aperto. */
  door: number
  /** Presa di ogni mano (sinistra, destra), negli assi del mezzo, e quanto la tiene. */
  grip: Array<{ at: [number, number, number]; weight: number }>
}

/** Secondi per salire: portiera, scafo da scalare, scaletta. */
export const BOARD_SECONDS: Record<VehicleKind, number> = { car: 3, tank: 5, jet: 5.4 }

const LEFT = Math.PI / 2
/** Occhi della figura in piedi: il posto di guida meno questi dà i piedi di chi è seduto. */
const EYE: Point = [0, 1.65, 0.08]
/** La torre gira attorno a x = 0, z = −0,1. */
export const TURRET_Z = -0.1
/** Cerniere: portiera sul montante davanti, portello dietro la botola, tettuccio in coda. */
export const HINGE = { car: [1.02, 0, 0.94], tank: [-0.55, 0.95, -0.66], jet: [0, 0.76, 3.98] } as const
/** Da fuori la camera guarda la manovra dal lato di chi sale: quanto si gira dall'asse del mezzo, radianti. */
export const SIDE_VIEW: Record<VehicleKind, number> = { car: 0.95, tank: 0.95, jet: 1.4 }
export const OPENING = { car: 1.15, tank: 1.75, jet: 0.75 }

/** Il giro della torre applicato a un punto dello scafo. */
export function withTurret(at: Point, turret: number): [number, number, number] {
  const z = at[2] - TURRET_Z
  return [at[0] * Math.cos(turret) + z * Math.sin(turret), at[1], TURRET_Z - at[0] * Math.sin(turret) + z * Math.cos(turret)]
}

const seated = (seat: Point): Point => [seat[0] - EYE[0], seat[1] - EYE[1], seat[2] - EYE[2]]

function keysOf(kind: VehicleKind, side: 1 | -1, seat: Point): Key[] {
  if (kind === 'car') {
    return [
      { t: 0, yaw: -LEFT, by: 'walk' },
      { t: 0.2, at: [1.72, 0, -0.2], yaw: -LEFT, by: 'walk' },
      { t: 0.42, at: [1.62, 0, -0.18], yaw: -LEFT, by: 'still' },
      // Ci si abbassa prima di infilarsi: la testa passa sotto la cornice, non attraverso il tetto.
      { t: 0.56, at: [1.3, -0.12, -0.2], yaw: -LEFT * 0.7, sit: 0.4, by: 'still' },
      { t: 0.74, at: [0.72, seated(seat)[1] - 0.04, -0.16], yaw: -0.5, sit: 0.9, by: 'still' },
      { t: 0.84, at: seated(seat), yaw: 0, sit: 1, by: 'still' },
      { t: 1, at: seated(seat), yaw: 0, sit: 1, by: 'still' }
    ]
  }
  if (kind === 'jet') {
    return [
      { t: 0, yaw: -LEFT, by: 'walk' },
      { t: 0.15, at: [1.5, -2.55, 5.25], yaw: -LEFT, by: 'walk' },
      { t: 0.5, at: [1.06, -0.75, 5.25], yaw: -LEFT, by: 'climb' },
      { t: 0.63, at: [0.62, 0.3, 5.1], yaw: -LEFT, sit: 0.1, by: 'climb' },
      { t: 0.76, at: [0.1, 0.05, 4.8], yaw: -0.6, sit: 0.55, by: 'still' },
      { t: 0.85, at: seated(seat), yaw: 0, sit: 1, by: 'still' },
      { t: 1, at: seated(seat), yaw: 0, sit: 1, by: 'still' }
    ]
  }
  // Carro: su per la fiancata, sul parafango, poi sul tetto della torre fino alla botola del capocarro.
  const facing = -side * LEFT
  const beside: Point = side > 0 ? [-0.02, 2.49, -0.45] : [-1.04, 2.49, -0.45]
  return [
    { t: 0, yaw: facing, by: 'walk' },
    { t: 0.14, at: [side * 2.4, 0, 0.5], yaw: facing, by: 'walk' },
    { t: 0.38, at: [side * 1.68, 1.89, 0.45], yaw: facing, by: 'climb' },
    { t: 0.52, at: [side * 0.98, 2.49, 0.02], yaw: facing, by: 'climb', turret: true },
    { t: 0.62, at: beside, yaw: facing, by: 'walk', turret: true },
    { t: 0.74, at: beside, yaw: facing, by: 'still', turret: true },
    { t: 0.84, at: [-0.55, 2.3, -0.45], yaw: facing * 0.4, by: 'climb', turret: true },
    { t: 1, at: seated(seat), yaw: 0, by: 'still', turret: true }
  ]
}

const smooth = (a: number, b: number, t: number): number => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return k * k * (3 - 2 * k)
}
/** Sale da `a` a `b`, tiene, scende da `c` a `d`. */
const hold = (t: number, a: number, b: number, c: number, d: number): number => smooth(a, b, t) * (1 - smooth(c, d, t))

/** La maniglia segue la portiera che gira. */
function handle(open: number): [number, number, number] {
  const a = open * OPENING.car
  const [x, , z] = HINGE.car
  return [x + 0.82 * Math.sin(a), 1.2, z - 0.82 * Math.cos(a)]
}

/** La posa a `p` (0 a terra, 1 al posto di guida). `side`: +1 dal lato sinistro del mezzo. */
export function boardingPose(kind: VehicleKind, side: 1 | -1, seat: Point, p: number, turret = 0): BoardingPose {
  const keys = keysOf(kind, side, seat)
  let k = 1
  while (k < keys.length - 1 && p > keys[k].t) k += 1
  const a = keys[k - 1]
  const b = keys[k]
  const f = b.by === 'climb' ? Math.min(1, Math.max(0, (p - a.t) / (b.t - a.t))) : smooth(a.t, b.t, p)
  const place = (key: Key): Point => (key.at ? (key.turret ? withTurret(key.at, turret) : key.at) : [0, 0, 0])
  const [from, to] = [place(a), place(b)]
  const yawOf = (key: Key) => key.yaw + (key.turret ? turret : 0)
  // Salendo si va prima in alto e poi in dentro: i piedi non attraversano la fiancata.
  const across = b.by === 'climb' ? f * f * f : f
  const door =
    kind === 'car' ? hold(p, 0.22, 0.4, 0.86, 0.98) : kind === 'tank' ? smooth(0.62, 0.74, p) : hold(p, 0.03, 0.3, 0.86, 1)
  const grip = [0, 1].map((): BoardingPose['grip'][number] => ({ at: [0, 0, 0], weight: 0 }))
  if (kind === 'car') {
    grip[0] = { at: handle(door), weight: Math.max(hold(p, 0.16, 0.22, 0.4, 0.46), hold(p, 0.82, 0.87, 0.97, 1)) }
    grip[1] = { at: [0.95, 1.95, 0.0], weight: hold(p, 0.42, 0.5, 0.66, 0.76) }
  } else if (kind === 'tank') {
    const lid: [number, number, number] = [-0.55, 1.66 + 0.98 + 0.55 * Math.sin(Math.min(1, door) * 1.5), -0.45 - 0.5 * door]
    const rim = smooth(0.78, 0.86, p)
    grip.forEach((_, hand) => {
      const s = hand === 0 ? 1 : -1
      grip[hand] = rim > 0 ? { at: withTurret([-0.55 + s * 0.36, 2.66, -0.32], turret), weight: rim } : { at: withTurret([lid[0], lid[1], lid[2] + s * 0.08], turret), weight: hold(p, 0.58, 0.64, 0.72, 0.77) }
    })
  } else {
    // I pioli: le mani salgono con il corpo, poi stringono il bordo dell'abitacolo.
    grip.forEach((_, hand) => { grip[hand] = { at: [0.56, 0.66, 5.0 + (hand === 0 ? 0.32 : -0.28)], weight: hold(p, 0.44, 0.52, 0.72, 0.8) } })
  }
  return {
    at: [from[0] + (to[0] - from[0]) * across, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * across],
    yaw: yawOf(a) + (yawOf(b) - yawOf(a)) * f,
    sit: (a.sit ?? 0) + ((b.sit ?? 0) - (a.sit ?? 0)) * f,
    gait: b.by,
    ground: a.at ? 0 : 1 - f,
    door,
    grip
  }
}

/** Il punto a terra da cui comincia (o dove finisce) la manovra. */
export const standOf = (kind: VehicleKind, side: 1 | -1, seat: Point): Point => keysOf(kind, side, seat)[1].at!
