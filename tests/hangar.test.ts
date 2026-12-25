import assert from 'node:assert/strict'
import test from 'node:test'
import { armPose, craneAt, HOOK_LOW, LINK, PADS, SHOULDER } from '@/components/3d/hangarMotion'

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
