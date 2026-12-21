import assert from 'node:assert/strict'
import './localStorage'
import { adapt, fullResolution, type Resolution } from '@/lib/resolution'
import { frameCap, targetFps } from '@/store/useSettingsStore'

/* Limite di fps e risoluzione adattiva: `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

/** Un computer finto: gli fps li decide il più lento fra CPU e scheda video, che paga i pixel. */
function play(state: Resolution, windows: number, { cpu, gpu, target, max }: { cpu: number; gpu: number; target: number; max: number }): number {
  let sum = 0
  for (let i = 0; i < windows; i += 1) {
    const fps = Math.min(target, cpu, gpu * (max / state.dpr) ** 2)
    sum += fps
    adapt(state, fps, target, max)
  }
  return sum / windows
}

test('il limite: automatico e valori alti li dà lo schermo, i valori bassi il simulatore', () => {
  const screen = { hz: 144, unlocked: false }
  assert.equal(frameCap('auto', screen), Infinity)
  assert.equal(frameCap(60, screen), 60)
  assert.equal(frameCap(144, screen), Infinity)
  assert.equal(frameCap(240, screen), Infinity)
  assert.equal(frameCap('none', screen), Infinity)
  // Partiti senza aspettare lo schermo, il freno lo mette tutto il simulatore.
  assert.equal(frameCap('auto', { hz: 144, unlocked: true }), 144)
  assert.equal(frameCap(240, { hz: 144, unlocked: true }), 240)
  assert.equal(targetFps('none', screen), 144)
  assert.equal(targetFps(240, screen), 144)
  assert.equal(targetFps(60, screen), 60)
})

test('un computer che regge resta alla risoluzione piena', () => {
  const state = fullResolution(1.25)
  play(state, 100, { cpu: 400, gpu: 300, target: 144, max: 1.25 })
  assert.equal(state.dpr, 1.25)
})

test('sotto i 60 si scende quanto serve, fra i 60 e lo schermo solo un poco', () => {
  const weak = fullResolution(1)
  play(weak, 60, { cpu: 400, gpu: 30, target: 60, max: 1 })
  assert.ok(weak.dpr < 0.75, `${weak.dpr}`)
  const decent = fullResolution(1)
  play(decent, 60, { cpu: 400, gpu: 80, target: 144, max: 1 })
  assert.ok(decent.dpr >= 0.85 - 1e-9 && decent.dpr < 1, `${decent.dpr}`)
})

test('se il freno è la CPU la nitidezza non si butta via', () => {
  const state = fullResolution(1)
  let blurred = 0
  for (let i = 0; i < 200; i += 1) {
    play(state, 1, { cpu: 45, gpu: 300, target: 144, max: 1 })
    if (state.dpr < 1) blurred += 1
  }
  assert.ok(blurred < 12, `${blurred} finestre su 200`)
})
