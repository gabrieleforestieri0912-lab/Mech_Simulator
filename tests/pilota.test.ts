import assert from 'node:assert/strict'
import './localStorage'
import * as THREE from 'three'
import { blankMotion, blankWeaponPose, buildPilotSkeleton, measureJoints, posePilot, stepPhase, type PilotMotion } from '@/components/3d/field/pilotRig'
import { buildFieldLayout } from '@/field/fieldMap'
import { HARD_LANDING, JUMP, JUMP_SPEED, newWalker, stepWalker, type Walker } from '@/field/footMotion'
import { field } from '@/field/fieldState'
import { FOOT_PACE, canJump, createFoot, footPace, reloadFoot, reloadProgress, stepFoot } from '@/field/infantry'
import { FOOT_WEAPONS, footStats, reloadSeconds, type FootWeaponId } from '@/field/pilotKit'
import { WALKER_HEIGHT, WALK_LIMIT, fieldSolids, indexSolids, signedDistance, type SolidBox } from '@/field/solids'
import { WORLD_SCALE } from '@/lib/scale'

/* Salto, corsa veloce e ricarica del pilota a piedi: `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const FRAME = 1 / 60
const open = indexSolids([])
const wall = (x: number, z: number, w: number, d: number, bottom: number, top: number): SolidBox => ({
  source: 'footprint',
  x,
  z,
  w,
  d,
  yaw: 0,
  bottom,
  top,
  round: false,
  mech: true
})

/** Un salto da fermi: quota massima, durata in aria e gli eventi. `hold` tiene premuto il tasto per tutto il volo. */
function jumpOnce(solids = open, hold = false, horizontal = 0): { apex: number; seconds: number; events: string[]; walker: Walker } {
  const walker = newWalker()
  const events: string[] = []
  let apex = 0
  let seconds = 0
  let jump = true
  for (let step = 0; step < 240; step += 1) {
    const event = stepWalker(walker, solids, horizontal * FRAME, 0, jump, FRAME)
    if (event) events.push(event)
    jump = hold
    apex = Math.max(apex, walker.y)
    if (!walker.grounded) seconds += FRAME
    if (event === 'land') break
  }
  return { apex, seconds, events, walker }
}

test('il salto arriva a un metro e dieci e dura meno di un secondo', () => {
  const { apex, seconds, events, walker } = jumpOnce()
  assert.ok(Math.abs(apex * WORLD_SCALE - 1.1) < 0.02, `cima a ${(apex * WORLD_SCALE).toFixed(3)} m`)
  assert.ok(seconds > 0.85 && seconds < 1.05, `${seconds.toFixed(2)} s in aria`)
  assert.deepEqual(events, ['jump', 'land'])
  assert.equal(walker.y, 0)
  assert.equal(walker.grounded, true)
  assert.ok(walker.impact > 0 && Math.abs(walker.impact - JUMP_SPEED) < 0.1, 'atterra alla velocità con cui è partito')
  // La gravità del pilota è quella di un uomo, non quella del modello fisico dei mech.
  assert.ok(Math.abs(JUMP.gravity * WORLD_SCALE - 9.81) < 1e-9)
})

test('non si salta in aria: tenere premuto il tasto non dà un secondo salto', () => {
  const held = jumpOnce(open, true)
  const single = jumpOnce(open, false)
  assert.deepEqual(held.events.slice(0, 2), ['jump', 'land'])
  assert.ok(Math.abs(held.apex - single.apex) < 1e-9)
  // Né a mezz'aria con un solo clic dopo lo stacco.
  const walker = newWalker()
  stepWalker(walker, open, 0, 0, true, FRAME)
  for (let k = 0; k < 20; k += 1) assert.equal(stepWalker(walker, open, 0, 0, true, FRAME), null)
})

test('il salto si ferma sotto un soffitto e ricade', () => {
  // Una tettoia a 0,7 unità da terra (2,3 m): la testa (1,75 m) ci arriva a metà salto.
  const solids = indexSolids([wall(0, 0, 4, 4, 0.7, 0.9)])
  const walker = newWalker()
  let highest = 0
  for (let step = 0; step < 120; step += 1) {
    stepWalker(walker, solids, 0, 0, step === 0, FRAME)
    highest = Math.max(highest, walker.y)
  }
  assert.ok(highest <= 0.7 - WALKER_HEIGHT + 1e-9, `cima ${highest}`)
  assert.ok(highest > 0.1, 'sale comunque fin dove può')
  assert.equal(walker.grounded, true)
})

test('si salta sopra un ostacolo basso e ci si posa; uno alto non si scavalca', () => {
  // Un muretto di 80 cm (0,24 unità): da terra non si cammina contro, col salto sì.
  const low = indexSolids([wall(2, 0, 1.2, 4, 0, 0.24)])
  const walker = newWalker()
  for (let step = 0; step < 90; step += 1) stepWalker(walker, low, 1.36 * FRAME, 0, false, FRAME)
  assert.ok(walker.x < 2 - 0.6, `a terra il muretto ferma (x=${walker.x.toFixed(2)})`)
  const hop = newWalker()
  walker.x = 0
  let landed = false
  for (let step = 0; step < 120 && !landed; step += 1) {
    const event = stepWalker(hop, low, 1.36 * FRAME, 0, step === 40, FRAME)
    landed = event === 'land' && hop.x > 1.4
  }
  assert.ok(landed, `si posa sul muretto (x=${hop.x.toFixed(2)})`)
  assert.ok(Math.abs(hop.y - 0.24) < 1e-9, 'sulla sua cima')
  // Camminando oltre il bordo si cade a terra.
  for (let step = 0; step < 120; step += 1) stepWalker(hop, low, 1.36 * FRAME, 0, false, FRAME)
  assert.equal(hop.y, 0)
  assert.equal(hop.grounded, true)
  // Un muro di 3 metri (0,9 unità) non si supera nemmeno saltando di continuo.
  const high = indexSolids([wall(2, 0, 1.2, 8, 0, 0.9)])
  const climber = newWalker()
  for (let step = 0; step < 600; step += 1) stepWalker(climber, high, 1.36 * FRAME, 0, true, FRAME)
  assert.ok(climber.x < 2 - 0.6, `il muro resta oltre (x=${climber.x.toFixed(2)})`)
})

test('il salto non fa uscire dalla mappa né scavalcare i muri di confine', () => {
  const layout = buildFieldLayout('district')
  const solids = fieldSolids(layout)
  // Contro il bordo della mappa, saltando di continuo verso l'esterno.
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    const walker = newWalker(dx * (WALK_LIMIT - 5), dz * (WALK_LIMIT - 5))
    for (let step = 0; step < 900; step += 1) stepWalker(walker, solids, dx * 1.36 * 1.55 * FRAME, dz * 1.36 * 1.55 * FRAME, true, FRAME)
    assert.ok(Math.abs(walker.x) <= WALK_LIMIT + 1e-9 && Math.abs(walker.z) <= WALK_LIMIT + 1e-9, `fuori dalla mappa (${walker.x}, ${walker.z})`)
  }
  // Contro ognuno dei palazzi di confine, a tutta corsa e saltando: non si entra mai.
  const edge = layout.footprints.filter((print) => print.kind === 'building' && (Math.abs(print.x) > 220 || Math.abs(print.z) > 220))
  assert.ok(edge.length > 40)
  for (const print of edge) {
    const index = layout.footprints.indexOf(print)
    const inward = Math.abs(print.x) > Math.abs(print.z) ? [Math.sign(print.x), 0] : [0, Math.sign(print.z)]
    // Da dentro la mappa verso il muro.
    const walker = newWalker(print.x - inward[0] * (print.w / 2 + 6), print.z - inward[1] * (print.d / 2 + 6))
    if (solids.list.some((solid) => signedDistance(solid, walker.x, walker.z) < 0.5)) continue
    for (let step = 0; step < 240; step += 1) stepWalker(walker, solids, inward[0] * 1.36 * 1.55 * FRAME, inward[1] * 1.36 * 1.55 * FRAME, true, FRAME)
    assert.ok(signedDistance(solids.list[index], walker.x, walker.z) >= 0, `entra nel palazzo di confine ${print.x},${print.z}`)
  }
})

test('quando si può saltare: vivo, a terra, con il fiato, non mentre ci si cura o si sale su un mech', () => {
  const foot = createFoot(footStats('maran', 1))
  foot.active = true
  assert.equal(canJump(foot), true)
  foot.grounded = false
  assert.equal(canJump(foot), false)
  foot.grounded = true
  foot.stamina = JUMP.stamina - 1
  assert.equal(canJump(foot), false)
  foot.stamina = 100
  for (const kind of ['heal', 'plate', 'climb'] as const) {
    foot.action = { kind, at: 0, until: 10 }
    assert.equal(canJump(foot), false, kind)
  }
  foot.action = { kind: 'melee', at: 0, until: 10 }
  assert.equal(canJump(foot), true)
  foot.action = { kind: 'none', at: 0, until: 0 }
  foot.bagOpen = true
  assert.equal(canJump(foot), false)
  foot.bagOpen = false
  foot.hp = 0
  assert.equal(canJump(foot), false)
  assert.ok(HARD_LANDING < JUMP_SPEED, 'un salto normale atterra duro')
})

/* -------------------------------------------------------------------------- */
/* Corsa veloce                                                                 */
/* -------------------------------------------------------------------------- */

test('lo scatto va più veloce della corsa e costa fiato', () => {
  field.foot = createFoot(footStats('maran', 1))
  field.foot.active = true
  field.time = 10
  const run = footPace()
  field.foot.sprint = true
  const sprint = footPace()
  assert.ok(sprint > run * 1.5 && sprint < run * 1.6, `${sprint} contro ${run}`)
  assert.ok(Math.abs(run - FOOT_PACE.run) < 1e-9)
  field.foot.sprint = true
  field.foot.speed = sprint
  field.foot.stamina = 100
  stepFoot(1)
  assert.ok(field.foot.stamina < 90, 'lo scatto consuma fiato')
  // Senza fiato, niente scatto.
  field.foot.stamina = 0
  assert.ok(footPace() < sprint)
})

/* -------------------------------------------------------------------------- */
/* Ricarica                                                                     */
/* -------------------------------------------------------------------------- */

test("la ricarica dura quanto il tempo di ricarica dell'arma e finisce con l'arma pronta", () => {
  for (const pilot of ['maran', 'vasile']) {
    for (const id of ['carbine', 'pistol', 'shotgun'] as FootWeaponId[]) {
      const foot = createFoot(footStats(pilot, 3))
      field.foot = foot
      foot.active = true
      foot.weapon = id
      foot.inventory.ammo = { rifle: 150, pistol: 45, shells: 28 }
      foot.inventory.loaded = { carbine: 4, pistol: 2, shotgun: 1 }
      field.time = 100
      reloadFoot()
      const seconds = reloadSeconds(FOOT_WEAPONS[id], foot.stats)
      assert.ok(Math.abs(foot.reloadUntil - field.time - seconds) < 1e-9)
      assert.ok(Math.abs((reloadProgress(foot, field.time) ?? 1) - 0) < 1e-9)
      // Il progresso cresce in modo uniforme e non finisce prima.
      let last = 0
      let end = field.time
      for (let t = 0; t < seconds; t += FRAME) {
        field.time = 100 + t
        stepFoot(FRAME)
        const progress = reloadProgress(foot, field.time)
        if (progress === null) break
        assert.ok(progress >= last - 1e-9)
        last = progress
        end = field.time
      }
      assert.ok(Math.abs(end - (100 + seconds)) < 2 * FRAME, `${id}: finita dopo ${(end - 100).toFixed(2)} s su ${seconds.toFixed(2)}`)
      field.time = 100 + seconds + FRAME
      stepFoot(FRAME)
      assert.equal(foot.reloadUntil, 0, `${id}: torna pronta`)
      assert.equal(reloadProgress(foot, field.time), null)
      assert.equal(foot.inventory.loaded[id], FOOT_WEAPONS[id].magazine, `${id}: caricatore pieno`)
    }
  }
  // Una seconda richiesta mentre si ricarica non la fa ricominciare.
  field.foot = createFoot(footStats('maran', 1))
  field.foot.active = true
  field.foot.inventory.loaded = { carbine: 1 }
  field.time = 5
  reloadFoot()
  const until = field.foot.reloadUntil
  field.time = 6
  reloadFoot()
  assert.equal(field.foot.reloadUntil, until)
})

/* -------------------------------------------------------------------------- */
/* Pose: lo scatto, il salto, la ricarica                                       */
/* -------------------------------------------------------------------------- */

/** Una figura finta con le misure di quella vera: basta alle ossa, che si muovono per le articolazioni. */
function skeleton() {
  const geometry = new THREE.BufferGeometry()
  const positions: number[] = []
  const arms: number[] = []
  const parts: number[] = []
  for (let y = 0; y <= 1.7; y += 0.05) {
    for (const x of [-0.18, 0, 0.18]) {
      positions.push(x, y, 0)
      arms.push(0)
      parts.push(1)
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('_arm', new THREE.Float32BufferAttribute(arms, 1))
  geometry.setAttribute('_part', new THREE.Float32BufferAttribute(parts, 1))
  return buildPilotSkeleton(geometry, measureJoints(geometry), new THREE.MeshBasicMaterial())
}
const rig = skeleton()
const weaponPose = blankWeaponPose()

function pose(change: Partial<PilotMotion>): {
  chest: THREE.Quaternion
  pelvisY: number
  feet: THREE.Vector3[]
  knees: THREE.Vector3[]
  weapon: THREE.Vector3
  weaponTurn: THREE.Quaternion
  magazine: { x: number; y: number; z: number; hidden: boolean }
} {
  const motion = { ...blankMotion(), ...change }
  posePilot(rig, motion, weaponPose)
  rig.mesh.updateMatrixWorld(true)
  return {
    chest: rig.bones.chest.quaternion.clone(),
    pelvisY: rig.bones.pelvis.position.y,
    feet: [rig.bones.footL.position.clone(), rig.bones.footR.position.clone()],
    knees: [rig.bones.shinL.position.clone(), rig.bones.shinR.position.clone()],
    weapon: weaponPose.position.clone(),
    weaponTurn: weaponPose.quaternion.clone(),
    magazine: { x: weaponPose.magazine.position.x, y: weaponPose.magazine.position.y, z: weaponPose.magazine.position.z, hidden: weaponPose.magazine.hidden }
  }
}

const pitchOf = (q: THREE.Quaternion): number => new THREE.Euler().setFromQuaternion(q, 'YXZ').x

test('lo scatto: più chino, passo più lungo e braccia che seguono il ritmo; con «riduci il movimento» meno', () => {
  const run = pose({ gait: 1, along: 1, phase: Math.PI / 2 })
  const sprint = pose({ gait: 1.55, along: 1, phase: Math.PI / 2 })
  const calm = pose({ gait: 1.55, along: 1, phase: Math.PI / 2, calm: true })
  assert.ok(Math.abs(pitchOf(sprint.chest)) > Math.abs(pitchOf(run.chest)) + 0.1, `busto ${pitchOf(sprint.chest).toFixed(2)} contro ${pitchOf(run.chest).toFixed(2)}`)
  /** Strada fatta in un ciclo, metri: nello scatto cresce il volo, non quanto si aprono le gambe. */
  const stride = (speed: number) => (2 * Math.PI * speed) / stepPhase(speed)
  assert.ok(stride(4.5 * 1.55) > stride(4.5) * 1.2, 'passo più lungo')
  assert.ok(Math.abs(pitchOf(calm.chest)) < Math.abs(pitchOf(sprint.chest)) && Math.abs(pitchOf(calm.chest)) > Math.abs(pitchOf(run.chest)), 'ridotto, ma sempre uno scatto')
  // L'arma sale e scende col passo.
  const up = pose({ gait: 1.55, along: 1, phase: Math.PI / 2 }).weapon.y
  const down = pose({ gait: 1.55, along: 1, phase: 0 }).weapon.y
  assert.ok(Math.abs(up - down) > 0.02)
})

test('il piede a terra non scivola: mentre appoggia resta fermo e il corpo gli passa sopra', () => {
  for (const speed of [1.2, 2.7, 4.5]) {
    const turn = stepPhase(speed)
    // Il sinistro tocca a π/2: poco dopo è piatto a terra.
    const from = Math.PI / 2 + 0.15
    const seconds = 0.05
    const a = pose({ gait: speed / 4.5, along: 1, phase: from }).feet[0]
    const b = pose({ gait: speed / 4.5, along: 1, phase: from + turn * seconds }).feet[0]
    const slip = b.z - a.z + speed * seconds
    assert.ok(Math.abs(slip) < 0.025, `a ${speed} m/s scivola di ${(slip * 100).toFixed(1)} cm`)
  }
})

test("il salto: gambe raccolte e piedi staccati da terra; all'atterraggio le ginocchia si piegano", () => {
  const stand = pose({})
  const rising = pose({ airborne: true, rise: 1 })
  const falling = pose({ airborne: true, rise: -1 })
  assert.ok(Math.min(rising.feet[0].y, rising.feet[1].y) > Math.min(stand.feet[0].y, stand.feet[1].y) + 0.05, 'piedi in alto')
  assert.ok(rising.feet[0].y !== falling.feet[0].y, 'salita e discesa non sono la stessa posa')
  const landing = pose({ landing: 1 })
  const calm = pose({ landing: 1, calm: true })
  const kneeBend = (p: { knees: THREE.Vector3[]; feet: THREE.Vector3[] }) => Math.abs(p.feet[0].z - p.knees[0].z)
  assert.ok(kneeBend(landing) > kneeBend(stand) + 0.1, 'ginocchia piegate')
  assert.ok(kneeBend(calm) < kneeBend(stand) + 1e-9, 'senza movimento, in piedi')
  assert.ok(landing.pelvisY < stand.pelvisY - 0.03, 'il corpo si abbassa')
})

test("la ricarica: l'arma si inclina, il caricatore esce, la mano lo porta alla tasca e lo rimette", () => {
  for (const weapon of ['carbine', 'pistol'] as const) {
    const ready = pose({ weapon })
    const at = (progress: number) => pose({ weapon, action: 'reload', progress })
    const slot = ready.magazine
    assert.ok(Math.abs(at(0).magazine.x - slot.x) + Math.abs(at(0).magazine.y - slot.y) + Math.abs(at(0).magazine.z - slot.z) < 1e-6, `${weapon}: all'inizio sta nel pozzetto`)
    const pulled = at(0.35).magazine
    assert.ok(Math.hypot(pulled.x - slot.x, pulled.y - slot.y, pulled.z - slot.z) > 0.15, `${weapon}: fuori dall'arma`)
    assert.equal(at(0.5).magazine.hidden, true, `${weapon}: nella tasca si cambia`)
    const inserted = at(0.78).magazine
    assert.ok(Math.hypot(inserted.x - slot.x, inserted.y - slot.y, inserted.z - slot.z) < 0.2, `${weapon}: rientra`)
    const end = at(1)
    assert.ok(Math.abs(end.magazine.y - slot.y) < 1e-6 && !end.magazine.hidden, `${weapon}: a fine ricarica è al suo posto`)
    assert.ok(end.weaponTurn.angleTo(ready.weaponTurn) < 0.05, `${weapon}: a fine ricarica l'arma è dritta`)
    assert.ok(at(0.3).weaponTurn.angleTo(ready.weaponTurn) > 0.2, `${weapon}: a metà è inclinata`)
  }
  const shotgun = (progress: number) => pose({ weapon: 'shotgun', action: 'reload', progress })
  assert.ok(shotgun(0.3).weaponTurn.angleTo(shotgun(0).weaponTurn) > 0.2)
  assert.equal(shotgun(0.5).magazine.hidden, true, 'a pompa niente caricatore: le cartucce una per una')
})
