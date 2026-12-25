import { PLATFORM_TOP } from '@/data/bays'
import type { MechRig } from '@/sim/rig'
import type { MountId, ResolvedLoadout } from '@/types/mecha'

/* ============================================================================
 * Giro attorno al mech
 * Dove sta l'occhio quando si gira attorno a un mech nella sua baia: tutto si
 * ricava dall'ingombro del mech, non da numeri fissi, così il giro completo
 * vale per il più piccolo e per il Titan più grande, e l'inquadratura contiene
 * sempre il mech intero. Funzioni pure: le usano la regia (`CameraRig`) e le prove.
 * ========================================================================== */

/**
 * Ciò che contiene il mech, appoggiato sulla piattaforma: due cilindri sovrapposti,
 * le gambe (strette) sotto e il corpo con le armi (largo) sopra, perché un mech non
 * è un cilindro e uno solo, largo come le armi, lo farebbe sembrare piccolo.
 */
export interface Envelope {
  /** Raggio del corpo sul piano della piattaforma, canne delle armi comprese. */
  radius: number
  /** Altezza dalla piattaforma alla cima. */
  height: number
  /** Raggio delle gambe, cioè dell'appoggio dei piedi. */
  foot: number
  /** Quota a cui le gambe finiscono e comincia il corpo largo. */
  waist: number
}

/** Margine di sicurezza sui raggi: proporzionale, e un tanto in più (unità di progetto) per scudi, braccia e armi che brandeggiano. */
const RADIUS_MARGIN = 1.1
const RADIUS_PAD = 0.5
/** Quanto sale un'arma sopra il suo perno, e quanto scende sotto, unità di progetto. */
const WEAPON_HEIGHT = 0.35
const WEAPON_DROP = 0.5

/** Ingombro di un mech: i piedi, lo scafo con la prua e ogni arma montata, con la sua canna. */
export function mechEnvelope(rig: MechRig, weapons: Partial<Record<MountId, { barrelLength: number } | undefined>> = {}): Envelope {
  const { hull, support } = rig
  const foot = Math.hypot(Math.max(-support.minX, support.maxX), Math.max(-support.minZ, support.maxZ))
  // La cima è `rig.height`, che sopra il ponte dello scafo conta cabina e antenne; un'arma sui piloni può stare più in alto.
  let top = rig.height
  let waist = hull.bottomY
  let radius = Math.hypot(hull.width / 2, hull.depth / 2 + hull.prowLength)
  for (const id of Object.keys(rig.mounts) as MountId[]) {
    const mount = rig.mounts[id]
    if (!mount.available) continue
    // Le armi guardano in avanti, verso il bersaglio: la canna allunga la punta, non il fianco.
    const barrel = (weapons[id]?.barrelLength ?? 0) * rig.scale
    radius = Math.max(radius, Math.hypot(mount.position[0], Math.abs(mount.position[2]) + barrel))
    top = Math.max(top, mount.position[1] + WEAPON_HEIGHT * rig.scale)
    waist = Math.min(waist, mount.position[1] - WEAPON_DROP * rig.scale)
  }
  const pad = RADIUS_PAD * rig.scale
  return { radius: Math.max(radius, foot) * RADIUS_MARGIN + pad, height: top, foot: foot * RADIUS_MARGIN + pad, waist: Math.max(0, waist) }
}

/** Gli stessi dati a partire da un equipaggiamento risolto. */
export function envelopeOf(rig: MechRig, resolved: ResolvedLoadout): Envelope {
  return mechEnvelope(rig, resolved.weapons)
}

export interface Orbit {
  /** Il punto attorno a cui si gira, rispetto al centro della piattaforma: a metà altezza del mech. */
  centerY: number
  /** Distanza fissa dell'occhio dal centro: sempre la stessa, non si fa zoom. */
  distance: number
}

/** Angolo di visione verticale della scena, gradi (vedi `SCENE_CAMERA`), e proporzioni dello schermo di riferimento. */
export const FOV = 32
export const REFERENCE_ASPECT = 16 / 9

/** Inclinazione dell'occhio (0 = dall'alto, π/2 = orizzontale), appena sopra il petto del mech: fissa, si gira solo attorno. */
export const POLAR = 1.4

/**
 * Il giro della panoramica: attorno al centro dell'hangar, con dentro tutte e sei le baie.
 * Ai lati l'occhio passa fra i mech e le pareti; dietro esce dal fondo, che allora non si disegna.
 */
export const HANGAR_ORBIT = { center: [0, 4.4, -4] as const, distance: 30, polar: 1.49, fov: 40 }

/** Parte dello schermo che l'ingombro deve occupare: la striscia centrale, libera fra il pannello a sinistra e la scheda a destra. */
export interface Frame {
  x: number
  y: number
}
export const START_FRAME: Frame = { x: 0.55, y: 0.85 }

/** Punti dei due cilindri: gli anelli ai quattro livelli (piede, vita sotto e sopra, cima) e l'asse. */
function envelopePoints(env: Envelope, samples = 24): [number, number, number][] {
  const body = env.radius
  const leg = env.foot
  const points: [number, number, number][] = [[0, 0, 0], [0, env.height, 0]]
  const rings: [number, number][] = [[0, leg], [env.waist, leg], [env.waist, body], [env.height, body]]
  for (const [y, radius] of rings) {
    for (let i = 0; i < samples; i += 1) {
      const a = (i / samples) * Math.PI * 2
      points.push([Math.cos(a) * radius, y, Math.sin(a) * radius])
    }
  }
  return points
}

/**
 * Coordinate sullo schermo (−1…1) di un punto visto da un occhio che guarda il
 * centro, tenendo l'asse verticale in alto. `null` se il punto sta dietro l'occhio.
 */
export function project(
  eye: readonly [number, number, number],
  target: readonly [number, number, number],
  point: readonly [number, number, number],
  fov = FOV,
  aspect = REFERENCE_ASPECT
): [number, number] | null {
  const f = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]
  const fl = Math.hypot(f[0], f[1], f[2])
  f[0] /= fl
  f[1] /= fl
  f[2] /= fl
  // right = f × up(0,1,0), poi up = right × f.
  let r = [-f[2], 0, f[0]]
  const rl = Math.hypot(r[0], r[1], r[2]) || 1
  r = [r[0] / rl, 0, r[2] / rl]
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
  const d = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]
  const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]
  if (depth <= 0.05) return null
  const tan = Math.tan((fov * Math.PI) / 360)
  return [(d[0] * r[0] + d[2] * r[2]) / depth / (tan * aspect), (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / depth / tan]
}

/** Posizione dell'occhio sul giro attorno al centro: `azimuth` 0 = davanti al mech (verso +z della baia). */
export function eyeAt(orbit: Orbit, azimuth: number): [number, number, number] {
  const s = Math.sin(POLAR) * orbit.distance
  return [Math.sin(azimuth) * s, orbit.centerY + Math.cos(POLAR) * orbit.distance, Math.cos(azimuth) * s]
}

/** L'ingombro sta tutto nella porzione `frame` dello schermo? */
export function fits(env: Envelope, orbit: Orbit, azimuth: number, frame: Frame, aspect = REFERENCE_ASPECT): boolean {
  const eye = eyeAt(orbit, azimuth)
  const target: [number, number, number] = [0, orbit.centerY, 0]
  return envelopePoints(env).every((point) => {
    const p = project(eye, target, [point[0], point[1] + PLATFORM_TOP, point[2]], FOV, aspect)
    return p !== null && Math.abs(p[0]) <= frame.x && Math.abs(p[1]) <= frame.y
  })
}

/** Il giro completo per un ingombro: centro e distanza, la minima a cui sta tutto nell'inquadratura. */
export function orbitFor(env: Envelope): Orbit {
  const centerY = PLATFORM_TOP + env.height / 2
  let low = env.radius
  let high = 400
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2
    if (fits(env, { centerY, distance: mid }, 0, START_FRAME)) high = mid
    else low = mid
  }
  return { centerY, distance: high }
}
