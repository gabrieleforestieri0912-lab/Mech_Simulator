import assert from 'node:assert/strict'
import * as THREE from 'three'
import { landingHurt, launchChute, stepChute, touchdown, windAt, type ChuteInput, type ChuteState } from '@/sim/parachute'

/* Il paracadute: quote, planata, virata, richiamata, stallo e apertura ad alta velocità. */

const calm = new THREE.Vector3()
const free: ChuteInput = { steer: 0, flare: 0, dive: 0 }
const fly = (c: ChuteState, input: ChuteInput, seconds: number, wind = calm, watch?: (c: ChuteState) => void) => {
  for (let k = 0; k < seconds * 60; k += 1) {
    stepChute(c, input, wind, 1 / 60)
    watch?.(c)
  }
}
const start = (height = 6) => launchChute(new THREE.Vector3(0, height, 0), new THREE.Vector3(), 0.6)
const gliding = () => {
  const c = start(900)
  fly(c, free, 18)
  return c
}

// Lancio dal mech fermo: il razzo lo porta sopra i palazzi, la vela è aperta prima di scendere.
{
  const c = start()
  let top = 0
  fly(c, free, 6, calm, () => (top = Math.max(top, c.at.y)))
  assert.ok(top > 45 && top < 110, `culmine a ${top.toFixed(0)} m`)
  assert.equal(c.open, 1)
  assert.ok(c.at.y > 25, `aperta ancora a ${c.at.y.toFixed(0)} m`)
}
// Planata a mani alte: 9-14 m/s avanti, 3-4,6 m/s in giù, nella direzione della vela.
{
  const c = gliding()
  const run = Math.hypot(c.velocity.x, c.velocity.z)
  assert.ok(run > 9 && run < 14, `avanti ${run.toFixed(1)}`)
  assert.ok(-c.velocity.y > 3 && -c.velocity.y < 4.6, `discesa ${(-c.velocity.y).toFixed(1)}`)
  assert.ok(Math.abs(c.heading - 0.6) < 0.02, 'senza comandi va dritta')
  // Col vento vola nell'aria come prima, e il terreno le scorre sotto di quanto soffia.
  const blown = gliding()
  const wind = new THREE.Vector3(3, 0, 0)
  fly(blown, free, 20, wind)
  const inAir = blown.velocity.clone().sub(wind)
  assert.ok(Math.abs(Math.hypot(inAir.x, inAir.z) - run) < 0.3, 'stessa velocità nell\'aria')
  assert.ok(Math.abs(Math.sin(Math.atan2(inAir.x, inAir.z) - blown.heading)) < 0.05, 'la vela punta dove va nell\'aria')
}
// Freno sinistro: vira a sinistra (rotta che cresce), inclinandosi e scendendo di più; il destro al contrario.
for (const steer of [1, -1]) {
  const c = gliding()
  const sink = -c.velocity.y
  const from = c.heading
  fly(c, { ...free, steer }, 4)
  assert.ok((c.heading - from) * steer > 1, `virata ${(c.heading - from).toFixed(2)} rad in 4 s`)
  assert.ok(c.bank * steer > 0.3)
  assert.ok(-c.velocity.y > sink, 'in virata si scende più in fretta')
}
// Richiamata: tirando i freni la discesa cala per un paio di secondi e la presa di terra è morbida; tenuti a fondo, stalla.
{
  const c = gliding()
  const hard = touchdown(c.velocity)
  let soft = Infinity
  fly(c, { ...free, flare: 1 }, 2, calm, () => (soft = Math.min(soft, touchdown(c.velocity))))
  assert.ok(soft < hard * 0.7, `presa di terra da ${hard.toFixed(1)} a ${soft.toFixed(1)} m/s`)
  assert.equal(landingHurt(soft), 0)
  fly(c, { ...free, flare: 1 }, 4)
  assert.ok(c.stalled && -c.velocity.y > 5, 'stallo: si cade')
  fly(c, free, 5)
  assert.ok(!c.stalled && -c.velocity.y < 4.8, 'mollando i freni riprende a volare')
}
// Bretelle davanti: più veloce e più ripida, e a terra fa male.
{
  const c = gliding()
  const calmSink = -c.velocity.y
  fly(c, { ...free, dive: 1 }, 5)
  assert.ok(-c.velocity.y > calmSink * 1.25)
  assert.ok(landingHurt(touchdown(c.velocity)) > 5)
}
// Lancio dal caccia a 900 km/h: prima frena, poi si apre; niente numeri impazziti.
{
  const c = launchChute(new THREE.Vector3(0, 600, 0), new THREE.Vector3(0, 0, 250), 0)
  let opened = 0
  fly(c, free, 20, calm, () => {
    if (c.open > 0 && opened === 0) opened = c.velocity.length()
  })
  assert.ok(opened > 0 && opened < 72, `aperta a ${opened.toFixed(0)} m/s`)
  assert.ok(c.velocity.length() < 16 && Number.isFinite(c.at.y))
  assert.ok(Math.abs(c.up.length() - 1) < 1e-6)
}
assert.ok(windAt(100, 5, new THREE.Vector3()).length() < 6)
console.log('paracadute: ok')
