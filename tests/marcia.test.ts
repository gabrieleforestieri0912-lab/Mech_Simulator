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
  // Il piede in appoggio sta fermo nel mondo: la sua corsa sotto lo scafo annulla la marcia.
  for (const id of [1, 2, 3, 4, 5, 6] as BayId[]) {
    const rig = computeMechRig(DEFAULT_LOADOUTS[id])
    for (const speed of [1, 3, 4.5, -2]) {
      const gait = createGait(2)
      const pose = createLegPose(2, 0)
      let worst = 0
      for (let step = 0; step < 900; step += 1) {
        const before = pose.stride[0]
        const wasPlanted = gait.lift[0] === 0
        stepGait(gait, pose, rig.legs, speed, 0, rig.hipHeight, rig.scale, true, 1 / 120)
        const planted = wasPlanted && gait.lift[0] === 0 && step > 600
        if (planted) worst = Math.max(worst, Math.abs((pose.stride[0] - before) * rig.scale * 120 + speed))
      }
      assert.ok(worst < 0.15, `${DEFAULT_LOADOUTS[id].callsign} a ${speed} m/s: il piede slitta di ${worst.toFixed(2)} m/s`)
    }
  }
  console.log('ok  a ogni velocità fino a 4,5 m/s il piede in appoggio non slitta')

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
