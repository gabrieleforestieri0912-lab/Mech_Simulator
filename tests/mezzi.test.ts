import assert from 'node:assert/strict'
import * as THREE from 'three'
import { boardingPose, standOf } from '@/field/boarding'
import { field, resetRuntime, useFieldStore } from '@/field/fieldState'
import { fleet, spawnFleet, stepFleet } from '@/field/fleet'
import { createFoot } from '@/field/infantry'
import { foes, heldLock, leadPoint, lockedFoe, toggleLock, velocityOf } from '@/field/visor'
import { WORLD_SCALE } from '@/lib/scale'
import { CAR, JET, TANK, blankHelm, createBody, groundSpeed, liftCurve, stepBody, type Body, type Helm } from '@/sim/vehicles'

/* I mezzi che si guidano seguono la fisica: aderenza, potenza, portanza e stallo. */
const run = (body: Body, helm: Helm, seconds: number, each?: (t: number) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    stepBody(body, helm, 1 / 60)
    each?.(t)
    assert.ok(Number.isFinite(body.at.x + body.at.y + body.at.z + body.heading), 'numeri finiti')
  }
}

// Auto: accelera, arriva alla sua velocità, frena in uno spazio da asfalto.
{
  const car = createBody('car', 0, 0, 0)
  const helm = { ...blankHelm(), drive: 1 }
  let to100 = 0
  run(car, helm, 60, (t) => { if (!to100 && groundSpeed(car).ahead > 27.8) to100 = t })
  const top = groundSpeed(car).ahead
  assert.ok(to100 > 8 && to100 < 22, `0-100 in ${to100.toFixed(1)} s`)
  assert.ok(top > 33 && top <= CAR.top + 0.5, `velocità massima ${(top * 3.6).toFixed(0)} km/h`)
  const from = car.at.z
  helm.drive = -1
  for (let k = 0; k < 1200 && groundSpeed(car).ahead > 0.6; k += 1) stepBody(car, helm, 1 / 60)
  const room = car.at.z - from
  assert.ok(room > (top * top) / (2 * 9.81) && room < 110, `frenata in ${room.toFixed(0)} m`)
}
// Auto: in curva l'accelerazione laterale non supera l'aderenza; sterzo a sinistra gira a sinistra; il freno a mano fa partire il dietro.
{
  const car = createBody('car', 0, 0, 0)
  const helm = { ...blankHelm(), drive: 1 }
  run(car, helm, 8)
  helm.steer = 1
  helm.drive = 0.3
  let worst = 0
  // L'accelerazione vera, dalla velocità nel mondo: quella che le gomme possono dare, di traverso al moto.
  const before = car.velocity.clone()
  run(car, helm, 3, () => {
    const pace = Math.hypot(before.x, before.z)
    const side = ((car.velocity.x - before.x) * before.z - (car.velocity.z - before.z) * before.x) / pace
    worst = Math.max(worst, Math.abs(side) * 60)
    before.copy(car.velocity)
  })
  assert.ok(car.heading > 0.5, 'gira a sinistra')
  assert.ok(worst > 4 && worst < CAR.grip * 9.81 * 1.05, `laterale ${worst.toFixed(1)} m/s²`)
  const slide = (brake: boolean) => {
    const other = createBody('car', 0, 0, 0)
    const hands = { ...blankHelm(), drive: 1 }
    run(other, hands, 7)
    Object.assign(hands, { steer: 1, drive: 0, brake })
    let most = 0
    run(other, hands, 1.5, () => { const g = groundSpeed(other); most = Math.max(most, Math.abs(Math.atan2(g.aside, Math.abs(g.ahead) + 1))) })
    return most
  }
  assert.ok(slide(true) > slide(false) * 1.5, 'col freno a mano il retrotreno scivola')
}
// Auto: a gas aperto sterza davvero, a ogni andatura e nei due versi, e in retromarcia il muso va dall'altra parte.
{
  const quarter = (speed: number, steer: number) => {
    const car = createBody('car', 0, 0, 0)
    car.velocity.z = speed
    let at = Infinity
    run(car, { ...blankHelm(), drive: 1, steer }, 8, (t) => { if (at === Infinity && Math.abs(car.heading) > Math.PI / 2) at = t })
    assert.equal(Math.sign(car.heading), Math.sign(steer), 'gira dalla parte dello sterzo')
    return at
  }
  for (const [speed, limit] of [[0, 4], [6, 3.5], [10, 4], [20, 6]]) {
    for (const steer of [1, -1]) {
      const time = quarter(speed, steer)
      assert.ok(time < limit, `da ${speed} m/s, sterzo ${steer}: 90° in ${time.toFixed(1)} s`)
    }
  }
  const back = createBody('car', 0, 0, 0)
  run(back, { ...blankHelm(), drive: -1, steer: 1 }, 5)
  assert.ok(groundSpeed(back).ahead < -3 && back.heading < -0.5, 'in retromarcia si muove e gira')
}
// Carro: pesante, gira sul posto, la torre arriva dopo lo sguardo.
{
  const tank = createBody('tank', 0, 0, 0)
  const helm = { ...blankHelm(), drive: 1 }
  run(tank, helm, 2)
  assert.ok(groundSpeed(tank).ahead < 12, 'non scatta come un’auto')
  run(tank, helm, 40)
  assert.ok(Math.abs(groundSpeed(tank).ahead - TANK.top) < 1.5, `velocità ${(groundSpeed(tank).ahead * 3.6).toFixed(0)} km/h`)
  const still = createBody('tank', 0, 0, 0)
  const turn = { ...blankHelm(), steer: 1 }
  run(still, turn, 3)
  assert.ok(still.heading > 1 && still.at.length() < 0.5, 'gira sul posto a sinistra')
  assert.ok(still.tracks[1] > 0 && still.tracks[0] < 0, 'i cingoli vanno in versi opposti')
  const aim = createBody('tank', 0, 0, 0)
  const look = { ...blankHelm(), aim: new THREE.Vector3(1, 0, 0) }
  run(aim, look, 1)
  assert.ok(aim.turret > 0.6 && aim.turret < 0.9, 'brandeggio a velocità di motore')
  run(aim, look, 2)
  assert.ok(Math.abs(aim.turret - Math.PI / 2) < 0.02, 'arriva sul bersaglio')
}
// Caccia: fermo sta sulle ruote; decolla entro la pista; tiene la quota; vira; senza spinta scende; troppo lento stalla.
{
  const parked = createBody('jet', 0, 0, 0)
  run(parked, blankHelm(), 5)
  assert.ok(Math.abs(parked.at.y - JET.stance) < 0.4 && parked.velocity.length() < 0.2 && parked.at.length() < 3.2, 'fermo sulle ruote')

  const jet = createBody('jet', 0, 0, 0)
  const helm = { ...blankHelm(), drive: 1, aim: new THREE.Vector3(0, 0.17, 1).normalize() }
  let off = 0
  run(jet, helm, 25, () => { if (!off && !jet.grounded && jet.at.y > JET.stance + 1) off = jet.at.z })
  assert.ok(off > 150 && off < 700, `decollo in ${off.toFixed(0)} m`)
  assert.ok(jet.at.y > 80, `quota ${jet.at.y.toFixed(0)} m`)
  assert.ok(jet.gear === 0, 'carrello rientrato')
  helm.aim.set(0, 0, 1)
  helm.drive = 0
  jet.throttle = 0.4
  run(jet, helm, 8)
  const level = jet.at.y
  run(jet, helm, 10)
  assert.ok(Math.abs(jet.at.y - level) < 60, `in volo livellato la quota cambia di ${(jet.at.y - level).toFixed(0)} m`)
  // Virata a sinistra di 90°: ci mette quanto permette il fattore di carico.
  helm.aim.set(1, 0, 0)
  let load = 0
  const speed = jet.velocity.length()
  let turned = 0
  run(jet, helm, 20, (t) => { load = Math.max(load, jet.load); if (!turned && Math.abs(jet.heading - Math.PI / 2) < 0.12) turned = t })
  assert.ok(turned > (Math.PI / 2) * speed / (12 * 9.81), `virata in ${turned.toFixed(1)} s a ${(speed * 3.6).toFixed(0)} km/h`)
  assert.ok(turned < 18 && load > 2 && load < 11, `fattore di carico ${load.toFixed(1)}`)
  // Motori spenti e muso alto: la velocità diventa quota, ma l'energia cala sempre e alla fine l'aereo cade.
  jet.throttle = 0
  const energy = () => jet.at.y * 9.81 + jet.velocity.lengthSq() / 2
  helm.aim.set(1, 0.5, 0).normalize()
  run(jet, helm, 1)
  let last = energy()
  run(jet, helm, 40, () => { assert.ok(energy() <= last + 1, 'senza spinta non si guadagna energia'); last = energy() })
  assert.ok(jet.velocity.y < 0, 'senza spinta scende')
  assert.ok(liftCurve(JET.stall, 0) > liftCurve(JET.stall + 0.2, 0) * 1.4, 'oltre lo stallo la portanza crolla')
}
// Salire: si parte dal punto a terra, si finisce con gli occhi al posto di guida, senza salti; la testa non buca il tetto.
for (const [kind, seat] of [['car', [0.46, 1.68, -0.12]], ['tank', [-0.55, 2.95, -0.45]], ['jet', [0, 1.02, 4.75]]] as const) {
  for (const side of [1, -1] as const) {
    let last = boardingPose(kind, side, seat, 0)
    assert.equal(last.ground, 1, `${kind}: si comincia dal punto a terra`)
    for (let k = 1; k <= 400; k += 1) {
      const pose = boardingPose(kind, side, seat, k / 400)
      const before = last.ground > 0 ? standOf(kind, side, seat) : last.at
      if (pose.ground === 0) assert.ok(Math.hypot(...pose.at.map((v, i) => v - before[i])) < 0.12, `${kind}: scatto al ${k / 4}%`)
      if (kind === 'car' && Math.abs(pose.at[0]) < 1.05) assert.ok(pose.at[1] + 1.65 < 1.76, `testa a ${(pose.at[1] + 1.65).toFixed(2)} m nel vano della portiera`)
      last = pose
    }
    assert.ok(Math.abs(last.at[1] + 1.65 - seat[1]) < 1e-9 && Math.abs(last.at[0] - seat[0]) < 1e-9, `${kind}: seduto al suo posto`)
    assert.equal(last.door, kind === 'tank' ? 1 : 0)
  }
}
// Uno schianto contro un carro: l'auto si ferma e si ammacca una volta, ma chi guida resta al volante finché non decide lui di scendere.
{
  resetRuntime()
  field.foot = createFoot()
  spawnFleet()
  useFieldStore.setState({ phase: 'combat' })
  field.foot.active = true
  const car = fleet.list.find((v) => v.kind === 'car')!
  const tank = fleet.list.find((v) => v.kind === 'tank')!
  fleet.ride = car
  // Lungo la strada che corre da nord a sud, sgombra per i mech.
  car.body.at.set(-30 * WORLD_SCALE, 0, 60 * WORLD_SCALE)
  car.body.heading = 0
  car.body.velocity.set(0, 0, 18)
  tank.body.at.set(car.body.at.x, 0, car.body.at.z + 25)
  tank.body.heading = Math.PI / 2
  const before = { hp: car.hp, gap: 25 }
  for (let k = 0; k < 240; k += 1) {
    field.time += 1 / 60
    stepFleet(1 / 60)
    before.gap = Math.min(before.gap, Math.hypot(car.body.at.x - tank.body.at.x, car.body.at.z - tank.body.at.z))
  }
  assert.ok(before.gap > 2.5 && before.gap < 9, `l'auto arriva a ${before.gap.toFixed(1)} m dal centro del carro, non ci entra`)
  assert.ok(car.hp < before.hp && car.hp > before.hp * 0.4, `ammaccata, non distrutta: ${car.hp.toFixed(0)} su ${before.hp}`)
  assert.equal(fleet.ride, car, 'il pilota è ancora al volante')
  assert.equal(field.foot.active, true)
  assert.equal(field.eject.active, false)

  // La visiera, dal mezzo: riconosce il carro nemico, lo tiene agganciato, mira in anticipo e lo lascia quando è fuori combattimento.
  field.enemies = []
  field.targets = []
  field.foot.position.copy(car.body.at).divideScalar(WORLD_SCALE).setY(0)
  const at = field.foot.position
  field.units = [{ id: 7, kind: 'tank', team: 'enemy', model: 0, position: new THREE.Vector3(at.x, 0, at.z + 40), heading: 0, hp: 1, alive: true, moving: true, nextShot: 1e9, shotAt: -1, diedAt: -1 }]
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000)
  camera.position.set(at.x, 1, at.z)
  camera.lookAt(at.x, 1, at.z + 40)
  camera.updateMatrixWorld()
  const seen = foes().filter((foe) => foe.kind === 'tank')
  assert.equal(seen.length, 1, 'il carro è nella visiera')
  toggleLock(camera)
  assert.equal(lockedFoe()?.id, seen[0].id, 'agganciato')
  // Si sposta di traverso a cinque unità al secondo: il punto di mira gli sta davanti.
  for (let k = 0; k < 90; k += 1) {
    field.time += 1 / 60
    field.units[0].position.x += 5 / 60
    velocityOf(lockedFoe()!)
  }
  car.body.velocity.set(0, 0, 0)
  const lead = leadPoint(lockedFoe()!, at, car, 250, new THREE.Vector3())
  assert.ok(lead.x > field.units[0].position.x + 0.5 && lead.y > lockedFoe()!.at.y, "l'anticipo guarda dove sarà, e un po' più in alto")
  field.units[0].alive = false
  assert.equal(lockedFoe(), null)
  assert.equal(heldLock(), null, "l'aggancio si scioglie da sé")
}
console.log('mezzi: ok')
