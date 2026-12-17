import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { resolveLoadout } from '@/data/partsCatalog'
import { FUEL_CAPACITY, SPARE_KIT, ammoMassOf, loadoutWeapons } from '@/field/fieldState'
import { createGait, stepGait } from '@/sim/gait'
import { createLegPose } from '@/sim/legKinematics'
import { buildMassModel, summarizeMass, withCargo } from '@/sim/massModel'
import { computeMechRig } from '@/sim/rig'
import { createSuspensionSolver, stepSuspension } from '@/sim/suspensionSolver'
import type { BayId, MountId } from '@/types/mecha'

/* Marcia dei mech di fabbrica a pieno carico, con le sospensioni vere: `npm test`. */

const WORLD = 0x0001ffff
const MECH = 0x00020001

/**
 * Fa marciare il mech di una baia: avanti, curva, sosta. Le braccia sono saldate allo scafo,
 * semplificazione sufficiente a vedere se il telaio regge. `drop` sgancia quell'arma a metà marcia.
 */
function march(bayId: BayId, drop?: MountId): { speed: number; fallen: boolean; mass: number } {
  const loadout = DEFAULT_LOADOUTS[bayId]
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const cargo = ammoMassOf(loadoutWeapons(loadout, 1)) + FUEL_CAPACITY[bayId === 6 ? 'titan' : 'standard'] + 2 * SPARE_KIT.mass
  const elements = withCargo(buildMassModel(resolved, rig), rig, cargo)

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -(rig.suspension?.staticSag ?? 0), 0).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(false))
  const colliders = new Map(
    elements.map((element) => {
      const { shape } = element
      const desc = shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...shape.half) : RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius)
      return [element.id, world.createCollider(desc.setTranslation(...element.center).setMass(element.mass).setFriction(element.friction).setCollisionGroups(MECH), body)] as const
    })
  )
  const solver = createSuspensionSolver(rig, new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), summarizeMass(elements).com[1])
  const pose = createLegPose(rig.legs.length, 0)
  let speed = 0
  for (let step = 0; step < 60 * 22; step += 1) {
    const t = step / 60
    solver.drive.speed = t < 2 || t > 16 ? 0 : 6
    solver.drive.turn = t > 9 && t < 13 ? 0.6 : 0
    if (drop && step === 60 * 7) colliders.get(`weapon-${drop}`)?.setMass(0)
    stepSuspension(world, body, rig, pose, solver, false, WORLD)
    world.step()
    const v = body.linvel()
    speed = Math.max(speed, Math.hypot(v.x, v.z))
  }
  return { speed, fallen: solver.fallen, mass: body.mass() }
}

async function main(): Promise<void> {
  await RAPIER.init()
  for (const id of [1, 2, 3, 4, 5, 6] as BayId[]) {
    const run = march(id)
    const report = `${DEFAULT_LOADOUTS[id].callsign}: ${run.speed.toFixed(1)} m/s${run.fallen ? ', caduto' : ''}`
    assert.ok(!run.fallen && run.speed > 1, report)
    console.log(`ok  marcia ${report}`)
  }
  // Il piede in appoggio sta fermo nel mondo, e la gamba ci arriva, comunque si muova lo scafo.
  for (const id of [1, 2, 3, 4, 5, 6] as BayId[]) {
    const rig = computeMechRig(DEFAULT_LOADOUTS[id])
    const { callsign } = DEFAULT_LOADOUTS[id]
    for (const [name, forward, aside, turn] of [
      ['avanti', 6, 0, 0],
      ['indietro', -2, 0, 0],
      ['di lato', 0, 1.5, 0],
      ['in diagonale', 1.5, -1.2, 0],
      ['sul posto', 0, 0, 0.9],
      ['in curva', 3, 0, 0.5]
    ] as const) {
      const gait = createGait(2)
      const pose = createLegPose(2, 0)
      const motion = { x: 5, z: -3, heading: 0.4, vx: 0, vz: 0, turn: 0 }
      const before = new Float32Array(6)
      let jump = 0
      let stretch = 0
      let steps = 0
      let both = 0
      let apart = Infinity
      for (let step = 0; step < 1800; step += 1) {
        // Dieci secondi di moto, con partenza e arresto graduali, poi cinque da fermo.
        const k = Math.min(1, step / 90, Math.max(0, (1200 - step) / 90))
        const [sin, cos] = [Math.sin(motion.heading), Math.cos(motion.heading)]
        motion.vx = (forward * sin + aside * cos) * k
        motion.vz = (forward * cos - aside * sin) * k
        motion.turn = turn * k
        motion.x += motion.vx / 120
        motion.z += motion.vz / 120
        motion.heading += motion.turn / 120
        const planted = [gait.lift[0] === 0, gait.lift[1] === 0]
        before.set(pose.feet)
        stepGait(gait, pose, rig.legs, motion, rig.hipHeight, rig.scale, k > 0, 1 / 120)
        if (gait.lift[0] > 0 && gait.lift[1] > 0) both += 1
        // Distanza laterale fra i due piedi: se scende sotto la larghezza della suola si pestano.
        apart = Math.min(apart, (pose.feet[3] - pose.feet[0]) * Math.cos(motion.heading) - (pose.feet[4] - pose.feet[1]) * Math.sin(motion.heading))
        for (const leg of rig.legs) {
          const i = leg.index * 3
          const moved = Math.hypot(pose.feet[i] - before[i], pose.feet[i + 1] - before[i + 1])
          if (step > 0 && planted[leg.index] && gait.lift[leg.index] === 0) jump = Math.max(jump, moved)
          if (planted[leg.index] && gait.lift[leg.index] > 0) steps += 1
          const hipX = motion.x + leg.hip[0] * Math.cos(motion.heading)
          const hipZ = motion.z - leg.hip[0] * Math.sin(motion.heading)
          const down = rig.hipHeight - leg.kinematics.ankleHeight
          const hock = Math.hypot(down - leg.kinematics.meta * Math.sin(leg.kinematics.metaPitch), Math.hypot(pose.feet[i] - hipX, pose.feet[i + 1] - hipZ))
          if (gait.lift[leg.index] === 0) stretch = Math.max(stretch, hock / (leg.kinematics.thigh + leg.kinematics.shin))
        }
      }
      const where = `${callsign} ${name}`
      assert.ok(jump < 1e-4, `${where}: il piede in appoggio si sposta di ${jump}`)
      assert.equal(both, 0, `${where}: due piedi in aria`)
      assert.ok(steps > 8, `${where}: cammina`)
      assert.ok(apart > rig.foot.width * 0.5, `${where}: i piedi si incrociano (${apart.toFixed(2)} contro ${rig.foot.width.toFixed(2)})`)
      assert.ok(stretch < 1, `${where}: la gamba non arriva al piede (${stretch.toFixed(2)})`)
      for (const leg of rig.legs) {
        const i = leg.index * 3
        const off = Math.hypot(pose.feet[i] - motion.x - leg.hip[0] * Math.cos(motion.heading), pose.feet[i + 1] - motion.z + leg.hip[0] * Math.sin(motion.heading))
        assert.ok(off < 0.09 * rig.scale && gait.lift[leg.index] === 0, `${where}: da fermo i piedi tornano sotto le anche (${off.toFixed(2)})`)
      }
    }
  }
  console.log('ok  avanti, indietro, di lato, in diagonale, sul posto e in curva il piede in appoggio non si muove')

  const whole = march(1)
  const light = march(1, 'rightShoulder')
  assert.ok(!light.fallen)
  assert.ok(Math.abs(whole.mass - light.mass - 1800) < 1, `massa ${whole.mass} -> ${light.mass}`)
  console.log("ok  sganciare un'arma alleggerisce il corpo simulato senza farlo cadere")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
