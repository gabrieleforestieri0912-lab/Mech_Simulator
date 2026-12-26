import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PLATFORM_TOP } from '@/data/bays'
import { armPose, craneAt, HOOK_LOW, LINK, PADS, SHOULDER } from '@/components/3d/hangarMotion'
import { CRANE_Y, gantryLayout } from '@/components/3d/hangarShell'

test('il carroponte non fa salti e posa il carico dove lo riprende', () => {
  let before = craneAt(0)
  for (let t = 0.05; t < 300; t += 0.05) {
    const now = craneAt(t)
    assert.ok(Math.hypot(now.x - before.x, now.z - before.z) < 0.15, `traslazione a ${t.toFixed(2)} s`)
    assert.ok(Math.abs(now.hook - before.hook) < 0.12, `gancio a ${t.toFixed(2)} s`)
    assert.ok(Math.abs(now.sway - before.sway) < 0.01, `oscillazione a ${t.toFixed(2)} s`)
    if (Boolean(now.resting) !== Boolean(before.resting)) {
      const pad = (now.resting ?? before.resting)!
      assert.ok(Math.hypot(now.x - pad[0], now.z - pad[1]) < 0.05 && Math.abs(now.hook - HOOK_LOW) < 0.05, 'aggancia e sgancia a terra, sulla piazzola')
    }
    before = now
  }
  assert.deepEqual(craneAt(0).resting, PADS[0])
})

test('il braccio robot arriva con la punta dove deve saldare', () => {
  for (const target of [[-5, 5.3, -5.9], [3, 1, 4], [0.5, 8, 2], [-4.7, 8.4, -5]] as Array<[number, number, number]>) {
    const { yaw, upper, fore } = armPose(target)
    const flat = LINK * (Math.sin(upper) + Math.sin(fore))
    const tip = [Math.sin(yaw) * flat, SHOULDER + LINK * (Math.cos(upper) + Math.cos(fore)), Math.cos(yaw) * flat]
    tip.forEach((value, k) => assert.ok(Math.abs(value - target[k]) < 0.02, `${tip} invece di ${target}`))
  }
})

test('nel modello del capannone ci sono tutti i pezzi, e i ponteggi stanno dove cammina la squadra', () => {
  const file = readFileSync('src/assets/models/hangar.glb')
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString())
  const box = (name: string): { min: number[]; max: number[] } => {
    const node = gltf.nodes.find((entry: { name: string }) => entry.name === name)
    assert.ok(node, `manca ${name}`)
    return gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION]
  }
  for (const name of ['pavimento', 'vernice', 'pareti', 'parete-fondo', 'fondo', 'insegna', 'tetto', 'lampade', 'arredi', 'sala', 'torre-1', 'torre-2', 'torre-4', 'torre-5', 'torre-t1', 'torre-t2']) box(name)
  // Il carroponte sta alla quota su cui corre il carrello.
  const { min, max } = box('carroponte')
  assert.ok(min[1] < CRANE_Y && max[1] > CRANE_Y)
  for (const mechClass of ['standard', 'titan'] as const) {
    const { x, half, height } = gantryLayout(mechClass)
    const towers = box(`ponteggi-${mechClass}`)
    assert.ok(Math.abs(towers.max[0] - (x + half)) < 0.12, `ponteggio ${mechClass}: x ${towers.max[0]}`)
    assert.ok(Math.abs(towers.max[1] - (PLATFORM_TOP + height + 0.34)) < 0.1, `ponteggio ${mechClass}: alto ${towers.max[1]}`)
    assert.ok(Math.abs(box(`piano-${mechClass}`).max[1] - PLATFORM_TOP) < 1e-3)
  }
})
