import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { MECH_CATALOG } from '@/data/mechCatalog'
import { findOffer, registraProgetto, togliProgetto } from '@/data/progetti'
import { UNSTABLE_PAIRS, getWeapon, installBan, pairBan, partsFor, resolveLoadout } from '@/data/partsCatalog'
import { computeBuildStats } from '@/lib/stats'
import { FUEL_CAPACITY, SPARE_KIT, ammoMassOf, loadoutWeapons } from '@/field/fieldState'
import { createGait, stepGait } from '@/sim/gait'
import { createLegPose } from '@/sim/legKinematics'
import { buildMassModel, summarizeMass, withCargo } from '@/sim/massModel'
import { computeMechRig } from '@/sim/rig'
import { createSuspensionSolver, stepSuspension } from '@/sim/suspensionSolver'
import type { BayId, ChassisPart, LegsPart, Loadout, MountId } from '@/types/mecha'
import { progettoDiProva } from './robotDiProva'

/* Marcia dei mech di fabbrica a pieno carico, con le sospensioni vere: `npm test`. */

/*
 * Gruppi di collisione come nell'app (src/components/3d/mecha/collision.ts, che non si importa
 * qui perché tira dentro React): mondo = livello 0, mech = livello 1 che urta mondo, bersagli,
 * recinto, proiettili e compagni, raggi delle sospensioni = livello 5 che vedono solo mondo e
 * bersagli. Con il filtro del mondo i raggi vedevano anche i collider del mech stesso: i
 * quadrupedi, con lo scafo sopra i piedi, si appoggiavano su sé stessi e salivano di 1-2 m/s.
 */
const WORLD = 0x0001ffff
const MECH = 0x0002005d
const SUSPENSION_QUERY = 0x00200005

/**
 * Fa marciare il mech di una baia: avanti, curva, sosta. Le braccia sono saldate allo scafo,
 * semplificazione sufficiente a vedere se il telaio regge. `drop` sgancia quell'arma a metà marcia.
 */
function march(bayId: BayId, drop?: MountId, loadout: Loadout = DEFAULT_LOADOUTS[bayId]): { speed: number; fallen: boolean; mass: number } {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const cargo = ammoMassOf(loadoutWeapons(loadout, 1)) + FUEL_CAPACITY[rig.scale > 1 ? 'titan' : 'standard'] + 2 * SPARE_KIT.mass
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
    stepSuspension(world, body, rig, pose, solver, false, SUSPENSION_QUERY)
    world.step()
    const v = body.linvel()
    speed = Math.max(speed, Math.hypot(v.x, v.z))
  }
  return { speed, fallen: solver.fallen, mass: body.mass() }
}

/**
 * Un mech fermo sul posto: per `seconds` secondi simulati le sospensioni lo tengono in piedi e
 * l'inclinazione dello scafo non supera mai la soglia. Misura l'inclinazione massima e se si è dichiarato caduto.
 */
function stand(loadout: Loadout, seconds: number): { fallen: boolean; worst: number; last: number } {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const cargo = ammoMassOf(loadoutWeapons(loadout, 1)) + FUEL_CAPACITY[rig.scale > 1 ? 'titan' : 'standard'] + 2 * SPARE_KIT.mass
  const elements = withCargo(buildMassModel(resolved, rig), rig, cargo)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -(rig.suspension?.staticSag ?? 0), 0).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(false))
  for (const { shape, center, mass, friction } of elements) {
    const desc = shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...shape.half) : RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius)
    world.createCollider(desc.setTranslation(...center).setMass(mass).setFriction(friction).setCollisionGroups(MECH), body)
  }
  const solver = createSuspensionSolver(rig, new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), summarizeMass(elements).com[1])
  const pose = createLegPose(rig.legs.length, 0)
  let fallen = false
  let worst = 0
  let last = 0
  for (let step = 0; step < Math.round(60 * seconds); step += 1) {
    solver.drive.speed = 0
    solver.drive.turn = 0
    stepSuspension(world, body, rig, pose, solver, false, SUSPENSION_QUERY)
    world.step()
    fallen = fallen || solver.fallen
    const r = body.rotation()
    last = Math.acos(Math.min(1, Math.max(-1, 1 - 2 * (r.x * r.x + r.z * r.z))))
    worst = Math.max(worst, last)
  }
  return { fallen, worst, last }
}

/**
 * Guida diretta di un mech di fabbrica: marcia a 5 m/s per quattro secondi, rilascio,
 * virata da fermo, poi un salto. Misura quanto ci mette ad andare e a fermarsi.
 */
function drive(bayId: BayId, loadout: Loadout = DEFAULT_LOADOUTS[bayId]): { fallen: boolean; reach: number; cruise: number; stop: number; yaw: number; jump: number; aside: number; ahead: number } {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const elements = buildMassModel(resolved, rig)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -(rig.suspension?.staticSag ?? 0), 0).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(false))
  for (const { shape, center, mass, friction } of elements) {
    const desc = shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...shape.half) : RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius)
    world.createCollider(desc.setTranslation(...center).setMass(mass).setFriction(friction).setCollisionGroups(MECH), body)
  }
  const solver = createSuspensionSolver(rig, new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), summarizeMass(elements).com[1])
  solver.direct = true
  const pose = createLegPose(rig.legs.length, 0)
  const target = 5
  const speeds: number[] = []
  let stop = Infinity
  let low = Infinity
  let high = 0
  let headingAt = 0
  let yaw = 0
  let rest = 0
  let jump = 0
  /** Posizione e direzione prima dello spostamento laterale, e quanto si è mosso di lato e in avanti. */
  const from = { x: 0, z: 0, heading: 0 }
  let aside = 0
  let ahead = 0
  for (let step = 0; step < 60 * 14; step += 1) {
    const t = step / 60
    solver.drive.speed = t >= 1 && t < 5 ? target : 0
    solver.drive.turn = t >= 6 && t < 7 ? 3 : 0
    solver.drive.strafe = t >= 12 && t < 13 ? 3 : 0
    if (step === 60 * 8) solver.jump = true
    stepSuspension(world, body, rig, pose, solver, true, SUSPENSION_QUERY)
    world.step()
    const v = body.linvel()
    const speed = Math.hypot(v.x, v.z)
    speeds.push(speed)
    if (t >= 3 && t < 5) {
      low = Math.min(low, speed)
      high = Math.max(high, speed)
    }
    if (t >= 5 && stop === Infinity && speed < 0.3) stop = t - 5
    const r = body.rotation()
    const heading = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x))
    if (step === 60 * 6) headingAt = heading
    if (step === 60 * 7) yaw = Math.abs(Math.atan2(Math.sin(heading - headingAt), Math.cos(heading - headingAt)))
    if (step === 60 * 8 - 1) rest = body.translation().y
    if (t > 8 && t < 12) jump = Math.max(jump, body.translation().y - rest)
    const at = body.translation()
    if (step === 60 * 12) Object.assign(from, { x: at.x, z: at.z, heading })
    if (step === 60 * 14 - 1) {
      const [dx, dz] = [at.x - from.x, at.z - from.z]
      // La sinistra del pilota è (cos, −sin) della direzione; avanti è (sin, cos).
      aside = dx * Math.cos(from.heading) - dz * Math.sin(from.heading)
      ahead = dx * Math.sin(from.heading) + dz * Math.cos(from.heading)
    }
  }
  // La velocità di crociera dipende dal mech (sovraccarico, reattore): conta quanto presto ci arriva.
  const cruise = (high + low) / 2
  const reached = speeds.findIndex((speed, step) => step >= 60 && speed > cruise * 0.9)
  const reach = reached < 0 ? Infinity : reached / 60 - 1
  return { fallen: solver.fallen, reach, cruise: (high - low) / Math.max(0.1, cruise), stop, yaw, jump: jump / rig.scale, aside, ahead }
}

/**
 * Maltrattamenti in guida diretta: una spinta di lato in cima allo scafo da 8 m/s, poi
 * quattro secondi di marcia contro un muro. Misura l'inclinazione massima e quella finale.
 */
function abuse(bayId: BayId, loadout: Loadout = DEFAULT_LOADOUTS[bayId]): { fallen: boolean; worst: number; settled: number } {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const elements = buildMassModel(resolved, rig)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  // Un palazzo davanti, a dodici metri di modello.
  world.createCollider(RAPIER.ColliderDesc.cuboid(20, 15, 3).setTranslation(0, 15, 12 * rig.scale + 3).setCollisionGroups(WORLD))
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -(rig.suspension?.staticSag ?? 0), 0).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(false).setCcdEnabled(true))
  for (const { shape, center, mass, friction } of elements) {
    const desc = shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...shape.half) : RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius)
    world.createCollider(desc.setTranslation(...center).setMass(mass).setFriction(friction).setCollisionGroups(MECH), body)
  }
  const solver = createSuspensionSolver(rig, new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), summarizeMass(elements).com[1])
  solver.direct = true
  const pose = createLegPose(rig.legs.length, 0)
  let worst = 0
  let settled = 0
  for (let step = 0; step < 60 * 10; step += 1) {
    const t = step / 60
    if (step === 60) {
      const at = body.translation()
      body.applyImpulseAtPoint({ x: body.mass() * 8, y: 0, z: 0 }, { x: at.x, y: at.y + rig.hull.deckY, z: at.z }, true)
    }
    solver.drive.speed = t >= 4 && t < 8 ? 6 : 0
    stepSuspension(world, body, rig, pose, solver, true, SUSPENSION_QUERY)
    world.step()
    const r = body.rotation()
    // Coseno dell'inclinazione: la componente verticale dell'asse Y dello scafo.
    const tilt = Math.acos(Math.min(1, 1 - 2 * (r.x * r.x + r.z * r.z)))
    worst = Math.max(worst, tilt)
    if (step === 60 * 10 - 1) settled = tilt
  }
  return { fallen: solver.fallen, worst, settled }
}

/**
 * Un mech rovesciato a forza (fuori dalla guida diretta, come nel collaudo in hangar):
 * deve dichiararsi a terra e poi rimettersi in piedi da solo.
 */
function knockdown(bayId: BayId, loadout: Loadout = DEFAULT_LOADOUTS[bayId]): { fell: boolean; standing: boolean; seconds: number; tilt: number } {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const elements = buildMassModel(resolved, rig)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setTranslation(0, -0.5, 0).setCollisionGroups(WORLD))
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -(rig.suspension?.staticSag ?? 0), 0).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(false))
  for (const { shape, center, mass, friction } of elements) {
    const desc = shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...shape.half) : RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius)
    world.createCollider(desc.setTranslation(...center).setMass(mass).setFriction(friction).setCollisionGroups(MECH), body)
  }
  const solver = createSuspensionSolver(rig, new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), summarizeMass(elements).com[1])
  const pose = createLegPose(rig.legs.length, 0)
  let fell = false
  let fellAt = 0
  let seconds = Infinity
  let tilt = 0
  for (let step = 0; step < 60 * 25; step += 1) {
    const t = step / 60
    // Una spinta che lo rovescia di sicuro: in cima allo scafo, di lato.
    if (step === 30) {
      const at = body.translation()
      body.applyImpulseAtPoint({ x: body.mass() * 14, y: 0, z: 0 }, { x: at.x, y: at.y + rig.hull.deckY, z: at.z }, true)
    }
    stepSuspension(world, body, rig, pose, solver, true, SUSPENSION_QUERY)
    world.step()
    if (solver.fallen && !fell) {
      fell = true
      fellAt = t
    }
    if (fell && !solver.fallen && seconds === Infinity) seconds = t - fellAt
    const r = body.rotation()
    tilt = Math.acos(Math.min(1, Math.max(-1, 1 - 2 * (r.x * r.x + r.z * r.z))))
  }
  return { fell, standing: !solver.fallen, seconds, tilt }
}

/** I mech da provare: quelli di fabbrica delle sei baie e quelli nuovi del catalogo, ciascuno con la baia della sua classe. */
const NEW_OFFERS = ['orbital-hawk', 'korvax-pike', 'meridian-paladin', 'meridian-treader', 'korvax-colosso', 'korvax-aracnide', 'meridian-sr3', 'ferrum-bordata', 'korvax-cuneo', 'ferrum-ironclad', 'aegis-tempra', 'aegis-araldo', 'meridian-medusa', 'ferrum-demolitore', 'orbital-falcata', 'korvax-scorpione', 'meridian-grifone']
const FLEET: { bay: BayId; loadout: Loadout }[] = [
  ...([1, 2, 3, 4, 5, 6] as BayId[]).map((bay) => ({ bay, loadout: DEFAULT_LOADOUTS[bay] })),
  ...MECH_CATALOG.filter((offer) => NEW_OFFERS.includes(offer.id)).map((offer) => ({ bay: 1 as BayId, loadout: offer.loadout }))
]

/** Un mech importato da un file 3D cammina con le sue misure, non con quelle del modello di serie. */
function importato(): void {
  const base = MECH_CATALOG.find((offer) => offer.mechClass === 'standard')!
  assert.ok(registraProgetto(progettoDiProva(base.id)))
  const { loadout } = findOffer('progetto-prova1')!
  const fermo = stand(loadout, 8)
  assert.ok(!fermo.fallen && fermo.last < 0.12, `il mech importato non sta in piedi: ${fermo.last.toFixed(3)} rad`)
  const marcia = march(4, undefined, loadout)
  assert.ok(!marcia.fallen && marcia.speed > 1, `il mech importato non marcia: ${marcia.speed.toFixed(2)} m/s`)
  console.log(`ok  mech importato: in piedi (${fermo.last.toFixed(3)} rad) e in marcia a ${marcia.speed.toFixed(2)} m/s`)
  togliProgetto('progetto-prova1')
}

async function main(): Promise<void> {
  await RAPIER.init()
  importato()
  assert.equal(FLEET.length, 6 + NEW_OFFERS.length, 'un mech nuovo manca dal catalogo')
  for (const { bay, loadout } of FLEET) {
    const run = march(bay, undefined, loadout)
    const report = `${loadout.callsign}: ${run.speed.toFixed(1)} m/s${run.fallen ? ', caduto' : ''}`
    assert.ok(!run.fallen && run.speed > 1, report)
    console.log(`ok  marcia ${report}`)
  }
  // Ogni scafo su ogni paio di gambe, con le armi più pesanti: sovraccarico o con il reattore
  // in deficit va più piano, ma cammina e non cade.
  for (const [mechClass, bay] of [['standard', 1], ['titan', 6]] as const) {
    const base = DEFAULT_LOADOUTS[bay]
    const chassisList = partsFor('chassis', mechClass) as ChassisPart[]
    const legsList = partsFor('legs', mechClass) as LegsPart[]
    const quadSkins = new Set(legsList.filter((legs) => legs.legType === 'quad').map((legs) => legs.skin))
    for (const [i, chassis] of chassisList.entries()) {
      for (const [j, legs] of legsList.entries()) {
        // Il PALADIN ha le armi e il baricentro molto avanti: sta in piedi sulle sue gambe, non su ogni altra.
        if (chassis.id === 'chassis-paladin-d1' && legs.id !== 'legs-paladin-d1') continue
        // Con tanti modelli non si provano tutte le coppie: quelle dello stesso modello e una su quattro delle altre.
        if (chassis.skin !== legs.skin && (i + j) % 4 !== 0) continue
        // Il quadrupede vuole il suo carapace, e il carapace le sue quattro zampe.
        if ((legs.legType === 'quad') !== quadSkins.has(chassis.skin) || (legs.legType === 'quad' && legs.skin !== chassis.skin)) continue
        const loadout = { ...base, chassisId: chassis.id, legsId: legs.id, weapons: { ...base.weapons } }
        const run = march(bay, undefined, loadout)
        const report = `${chassis.name} su ${legs.name}: ${run.speed.toFixed(1)} m/s${run.fallen ? ', caduto' : ''}`
        assert.ok(!run.fallen && run.speed > 1.5, report)
      }
    }
  }
  // Tutte le coppie di telaio e gambe che l'arsenale lascia montare (anche quelle fra modelli diversi,
  // quadrupedi compresi), con le armi, il reattore e le braccia di fabbrica della baia della loro classe:
  // ferme otto secondi simulati. I più instabili cedono dopo tre o sei secondi, non subito.
  // Quelle che non reggono devono essere vietate con un motivo; tutte le altre restano in piedi.
  const started = Date.now()
  let pairs = 0
  const banned: string[] = []
  for (const [mechClass, bay] of [['standard', 1], ['titan', 6]] as const) {
    const base = DEFAULT_LOADOUTS[bay]
    for (const chassis of partsFor('chassis', mechClass) as ChassisPart[]) {
      for (const legs of partsFor('legs', mechClass) as LegsPart[]) {
        pairs += 1
        const loadout = { ...base, chassisId: chassis.id, legsId: legs.id, weapons: { ...base.weapons } }
        const run = stand(loadout, 8)
        const report = `${chassis.name} su ${legs.name}: ${run.fallen ? 'caduto, ' : ''}inclinazione massima ${run.worst.toFixed(2)} rad`
        const ban = pairBan(chassis.id, legs.id)
        if (ban) {
          // Un divieto che non serve più non deve restare: la coppia vietata cade davvero.
          assert.ok(run.fallen || run.worst > 0.35, `vietata ma regge (togli il divieto): ${report}`)
          // Montando il telaio sulle gambe, o le gambe sul telaio, l'arsenale dice perché no.
          assert.equal(installBan({ chassisId: base.chassisId, legsId: legs.id }, chassis), ban, `montare il telaio: ${report}`)
          assert.equal(installBan({ chassisId: chassis.id, legsId: base.legsId }, legs), ban, `montare le gambe: ${report}`)
          assert.ok(computeBuildStats(loadout).warnings.some((warning) => warning.id === 'unstable-pair' && warning.severity === 'critical'), `manca l'avviso critico: ${report}`)
          banned.push(`${chassis.id} + ${legs.id}`)
        } else {
          assert.ok(!run.fallen && run.worst <= 0.35, `non vietata ma non regge (aggiungi il divieto): ${report}`)
        }
      }
    }
  }
  const seconds = (Date.now() - started) / 1000
  assert.equal(pairs, 21 * 20 + 2 * 2, 'il catalogo di telai o gambe è cambiato: la prova delle coppie va riletta')
  assert.equal(banned.length, Object.keys(UNSTABLE_PAIRS).length, 'un divieto riguarda una coppia che non esiste')
  // Nessun mech di fabbrica o del catalogo nasce con una coppia vietata.
  for (const loadout of [...Object.values(DEFAULT_LOADOUTS), ...MECH_CATALOG.map((offer) => offer.loadout)]) {
    assert.equal(pairBan(loadout.chassisId, loadout.legsId), null, `${loadout.callsign}: la coppia di fabbrica è vietata`)
  }
  console.log(`ok  ${pairs} coppie di telaio e gambe in piedi da ferme per 8 s, tranne le ${banned.length} vietate (${seconds.toFixed(1)} s)`)

  // Uno scafo leggero sulle gambe pesanti con il reattore piccolo: cadeva nei cali di potenza.
  const underpowered = { ...DEFAULT_LOADOUTS[5], chassisId: 'chassis-viper-9', armsId: 'arms-bulwark', legsId: 'legs-atlas-biped', reactorId: 'reactor-viper-cold', weapons: { ...DEFAULT_LOADOUTS[5].weapons } }
  const weak = march(5, undefined, underpowered)
  assert.ok(!weak.fallen && weak.speed > 1.5, `reattore in deficit: ${weak.speed.toFixed(1)} m/s${weak.fallen ? ', caduto' : ''}`)
  console.log('ok  ogni scafo su ogni paio di gambe cammina, anche sovraccarico o con il reattore in deficit')

  // Guida diretta, come in missione: velocità costante subito, ferma al rilascio, e un salto.
  for (const { bay, loadout } of FLEET) {
    const run = drive(bay, loadout)
    const where = loadout.callsign
    assert.ok(!run.fallen, `${where}: caduto in guida diretta`)
    assert.ok(run.reach < 0.35, `${where}: ci mette ${run.reach.toFixed(2)} s ad arrivare alla velocità`)
    assert.ok(run.cruise < 0.1, `${where}: in marcia la velocità oscilla del ${(run.cruise * 100).toFixed(0)}%`)
    assert.ok(run.stop < 0.35, `${where}: ci mette ${run.stop.toFixed(2)} s a fermarsi`)
    assert.ok(run.yaw > 1.2, `${where}: in un secondo gira solo di ${run.yaw.toFixed(2)} rad`)
    assert.ok(run.jump > 0.6, `${where}: salta solo ${run.jump.toFixed(2)}`)
    assert.ok(run.jump <= 2.2, `${where}: salta ${run.jump.toFixed(2)} altezze del modello, oltre il tetto di 2,2`)
    assert.ok(run.aside > 1.2 && Math.abs(run.ahead) < 0.4, `${where}: di lato fa ${run.aside.toFixed(2)} a sinistra e ${run.ahead.toFixed(2)} in avanti`)
    console.log(`ok  guida ${where}: a regime in ${run.reach.toFixed(2)} s, fermo in ${run.stop.toFixed(2)} s, virata ${run.yaw.toFixed(2)} rad/s, salto ${run.jump.toFixed(2)}, di lato ${run.aside.toFixed(1)} in un secondo`)
  }
  console.log('ok  guida diretta: velocità costante subito, ferma al rilascio, virata rapida, salto e passo laterale senza cadere')
  for (const { bay, loadout } of FLEET) {
    const run = abuse(bay, loadout)
    const where = loadout.callsign
    assert.ok(!run.fallen, `${where}: caduto fra spinta e muro`)
    assert.ok(run.worst < 0.6, `${where}: si inclina di ${run.worst.toFixed(2)} rad`)
    assert.ok(run.settled < 0.06, `${where}: resta storto di ${run.settled.toFixed(2)} rad`)
    console.log(`ok  urti ${where}: inclinazione massima ${((run.worst * 180) / Math.PI).toFixed(0)}°, alla fine ${((run.settled * 180) / Math.PI).toFixed(1)}°`)
  }

  for (const { bay, loadout } of FLEET) {
    const run = knockdown(bay, loadout)
    const where = loadout.callsign
    assert.ok(run.fell, `${where}: la spinta non lo ha rovesciato, la prova non vale`)
    assert.ok(run.standing && run.tilt < 0.15, `${where}: non si è rialzato (inclinazione ${run.tilt.toFixed(2)} rad)`)
    console.log(`ok  rialzo ${where}: in piedi ${run.seconds.toFixed(1)} s dopo la caduta, inclinazione finale ${((run.tilt * 180) / Math.PI).toFixed(1)}°`)
  }

  // Il piede in appoggio sta fermo nel mondo, e la gamba ci arriva, comunque si muova lo scafo.
  for (const { loadout } of FLEET) {
    const rig = computeMechRig(loadout)
    const { callsign } = loadout
    // Le due gambe di un bipede: il quadrupede trotta a diagonali e ha una prova sua (marcia, urti, rialzo).
    if (rig.legs.length !== 2) continue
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
      // Il telaio leggero è più piccolo e va in proporzione: stessa andatura, gambe più corte.
      const size = Math.min(1, Math.sqrt(rig.scale))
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
        motion.vx = (forward * sin + aside * cos) * k * size
        motion.vz = (forward * cos - aside * sin) * k * size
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
  const dropped = getWeapon(DEFAULT_LOADOUTS[1].weapons.rightShoulder)?.weight ?? 0
  assert.ok(Math.abs(whole.mass - light.mass - dropped) < 1, `massa ${whole.mass} -> ${light.mass}`)
  console.log("ok  sganciare un'arma alleggerisce il corpo simulato senza farlo cadere")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
