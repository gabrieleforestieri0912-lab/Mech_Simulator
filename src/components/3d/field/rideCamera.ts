import type { World } from '@dimforge/rapier3d-compat'
import type * as Rapier from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { field } from '@/field/fieldState'
import { VEHICLES, fleet, pointOf, type Vehicle } from '@/field/fleet'
import { WORLD_SCALE } from '@/lib/scale'
import { GRAVITY } from '@/sim/suspension'
import { boreOf } from '@/sim/vehicles'
import { leadPoint, lockedFoe } from '@/field/visor'
import { CAMERA_QUERY, PROJECTILE_QUERY } from '../mecha/collision'

/* ============================================================================
 * Al posto di guida di un mezzo
 * Lo sguardo del pilota dà la mira: torre, mitragliatrice e muso del caccia la
 * raggiungono con i loro tempi. In prima persona la testa sta nel mezzo e ne
 * segue rollio e molleggio; da fuori la camera gli sta dietro.
 * ========================================================================== */

/** Tasti di marcia: avanti e sterzo (+ a sinistra), −1…1, e freno. */
export interface DriveKeys {
  forward: number
  steer: number
  brake: boolean
}

/** Da fuori: quanto dietro e quanto sopra il mezzo, metri. */
const CHASE = { car: { back: 8.5, up: 2.7, pivot: 1.7 }, tank: { back: 14, up: 3.4, pivot: 3 }, jet: { back: 23, up: 4.2, pivot: 0.6 } }
/** Campo visivo in gradi con il tasto destro: ottica del cannoniere sul carro. */
const ZOOM = { car: 38, tank: 13, jet: 34 }
/** Punto più vicino disegnato dal posto di guida, unità: volante e cruscotto stanno a mezzo metro. */
const NEAR_INSIDE = 0.07
const RANGE = 900

const euler = new THREE.Euler(0, 0, 0, 'YXZ')
const turn = new THREE.Quaternion()
const inverse = new THREE.Quaternion()
const forward = new THREE.Vector3()
const local = new THREE.Vector3()
const eye = new THREE.Vector3()
const pivot = new THREE.Vector3()
const gun = new THREE.Vector3()
const bore = new THREE.Vector3()
const tilt = new THREE.Quaternion()
const AXIS_X = new THREE.Vector3(1, 0, 0)

/** Dove punta davvero l'arma, a schermo (−1…1): la canna arriva dopo lo sguardo. */
export const gunMark = { x: 0, y: 0, visible: false, range: 0 }

/** Gli occhi del carrista: dalla cupola, o nell'ottica accanto al cannone quando si ingrandisce. */
function tankEye(v: Vehicle, aiming: boolean, out: THREE.Vector3): THREE.Vector3 {
  const a = v.body.turret
  const [x, y, z] = aiming ? [-0.78, 0.7, 2.5] : [-0.55, 1.32, -0.42]
  return pointOf(v, [x * Math.cos(a) + z * Math.sin(a), 1.66 + y, -0.1 - x * Math.sin(a) + z * Math.cos(a)], out)
}

export function rideCamera(v: Vehicle, keys: DriveKeys, camera: THREE.PerspectiveCamera, world: World, ray: Rapier.Ray, baseFov: number, shake: number, delta: number): void {
  const { foot, look, view } = field
  const { body } = v
  const { helm } = fleet
  helm.drive = keys.forward
  helm.steer = keys.steer
  helm.brake = keys.brake
  const inside = view === 'cockpit'
  const heading = foot.heading + look.yaw
  forward.set(Math.sin(heading) * Math.cos(look.pitch), Math.sin(look.pitch), Math.cos(heading) * Math.cos(look.pitch))
  const speed = body.velocity.length()

  const zoomed = foot.aiming
  const fov = zoomed ? ZOOM[v.kind] : baseFov + Math.min(v.kind === 'tank' ? 0 : 9, speed * (v.kind === 'jet' ? 0.03 : 0.22))
  const near = inside ? NEAR_INSIDE : 0.3
  if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== near) {
    camera.fov += (fov - camera.fov) * Math.min(1, delta * 12)
    camera.near = near
    camera.updateProjectionMatrix()
  }

  if (inside) {
    if (v.kind === 'tank') tankEye(v, zoomed, eye)
    else pointOf(v, VEHICLES[v.kind].seat, eye)
    camera.position.copy(eye)
    // La testa è legata al mezzo: lo sguardo si scompone nei suoi assi, così rollio e molleggio si vedono.
    turn.copy(body.attitude)
    if (v.tilt !== 0) turn.multiply(tilt.setFromAxisAngle(AXIS_X, v.tilt))
    // L'ottica del cannoniere è stabilizzata: non dondola.
    if (v.kind === 'tank') turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, body.heading)
    local.copy(forward).applyQuaternion(inverse.copy(turn).invert())
    euler.set(Math.asin(THREE.MathUtils.clamp(local.y, -1, 1)), Math.atan2(local.x, local.z) + Math.PI, 0)
    camera.quaternion.copy(turn).multiply(inverse.setFromEuler(euler))
  } else {
    const chase = CHASE[v.kind]
    pivot.copy(body.at).divideScalar(WORLD_SCALE)
    pivot.y += v.ground + chase.pivot / WORLD_SCALE
    const back = (chase.back * (zoomed ? 0.6 : 1)) / WORLD_SCALE
    eye.copy(pivot).addScaledVector(forward, -back)
    eye.y = Math.max(0.35, eye.y + chase.up / WORLD_SCALE)
    // Un muro alle spalle spinge la camera avanti.
    const reach = eye.distanceTo(pivot)
    ray.origin.x = pivot.x
    ray.origin.y = pivot.y
    ray.origin.z = pivot.z
    ray.dir.x = (eye.x - pivot.x) / reach
    ray.dir.y = (eye.y - pivot.y) / reach
    ray.dir.z = (eye.z - pivot.z) / reach
    const wall = world.castRay(ray, reach + 0.3, true, undefined, CAMERA_QUERY)
    if (wall) eye.lerpVectors(pivot, eye, Math.max(0.2, (wall.timeOfImpact - 0.3) / reach))
    camera.position.copy(eye)
    euler.set(look.pitch, heading + Math.PI, 0)
    camera.quaternion.setFromEuler(euler)
  }
  // Vibrazioni: motore e fondo per chi sta a terra, aria separata vicino allo stallo; e gli scossoni dei colpi.
  const buffet = v.kind === 'jet' ? THREE.MathUtils.smoothstep(Math.abs(body.alpha), 0.24, 0.42) * 0.012 : Math.min(1, speed / 25) * (inside ? 0.0016 : 0)
  const amount = shake * shake * 0.04 + buffet
  if (amount > 0) {
    camera.rotateX((Math.random() - 0.5) * amount)
    camera.rotateY((Math.random() - 0.5) * amount)
  }

  // Dove guarda il pilota: il primo solido lungo lo sguardo, partendo oltre il mezzo.
  const skip = inside ? 1 : CHASE[v.kind].back / WORLD_SCALE + 1.5
  ray.origin.x = camera.position.x + forward.x * skip
  ray.origin.y = camera.position.y + forward.y * skip
  ray.origin.z = camera.position.z + forward.z * skip
  ray.dir.x = forward.x
  ray.dir.y = forward.y
  ray.dir.z = forward.z
  const hit = world.castRay(ray, RANGE, true, undefined, PROJECTILE_QUERY)
  // In volo o contro il cielo niente telemetro: si converge lontano.
  const range = (hit ? hit.timeOfImpact : RANGE) + skip
  const point = pivot.copy(camera.position).addScaledVector(forward, range)
  field.player.aimPoint.copy(point)
  gunMark.range = hit ? range : 0
  /** Quanto cade il colpo in volo, unità: la canna si alza di tanto. */
  let drop = 0
  let reach = hit ? range : 300
  if (v.kind === 'jet') helm.aim.copy(forward)
  else {
    const spec = VEHICLES[v.kind]
    pointOf(v, spec.pivot, gun)
    helm.aim.copy(point).sub(gun)
    // Il calcolatore di tiro alza la canna di quanto il colpo cadrà in volo.
    const weapon = fleet.second && spec.second ? spec.second : spec.main
    const foe = lockedFoe()
    if (foe) {
      // Agganciato: l'arma segue l'ostile da sola, con l'anticipo, e lo sguardo resta libero.
      helm.aim.copy(leadPoint(foe, gun, v, weapon.speed, point)).sub(gun)
      field.player.aimPoint.copy(foe.at)
      reach = foe.at.distanceTo(gun)
      gunMark.range = reach
    }
    const flight = helm.aim.length() / weapon.speed
    if (foe || hit) drop = 0.5 * GRAVITY * flight * flight
    if (!foe) helm.aim.y += drop
    helm.aim.normalize()
  }

  boreOf(body, bore)
  local.copy(v.kind === 'jet' ? camera.position : gun).addScaledVector(bore, reach)
  // Il segno sta dove il colpo arriverà: la caduta compensata si ritoglie.
  local.y -= drop
  camera.updateMatrixWorld()
  local.project(camera)
  gunMark.x = local.x
  gunMark.y = local.y
  gunMark.visible = local.z < 1 && Math.abs(local.x) < 1 && Math.abs(local.y) < 1
}
