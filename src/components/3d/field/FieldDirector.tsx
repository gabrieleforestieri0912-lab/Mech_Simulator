import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { armAir, stepAir } from '@/field/airstrike'
import { FRESH_STAY, needsResupply, stepDepot } from '@/field/depot'
import { abandonResult, playerKills, stranded } from '@/field/outcomes'
import { armEscort, stepEscort } from '@/field/support'
import { getBayLayout } from '@/data/bays'
import { playerIntegrity } from '@/field/damage'
import { getChassis, resolveLoadout } from '@/data/partsCatalog'
import { MAX_LEAK, ZONE_SHARE } from '@/field/damage'
import { WAVES, WAVE_BREAK, enemyCount, missionOf, pickObjectives } from '@/field/missions'
import { crushAt, destruction, resetDestruction } from '@/field/destruction'
import { SMOKE_CHARGES } from '@/field/smoke'
import { addFire, resetEffects, spawnDamageSmoke, spawnExhaust, spawnPuffs } from '@/field/effects'
import { blastBus } from '@/lib/events'
import {
  BARE_SENSORS,
  cargoMassOf,
  FIELD_REPAIR,
  FUEL_CAPACITY,
  HEAT_COOLING,
  SPARE_KIT,
  type Zone,
  DEPOT_RADIUS,
  DROP_SECONDS,
  EJECT_THRESHOLD,
  ammoMassOf,
  field,
  fellTarget,
  fieldLayout,
  mapCentre,
  missionBus,
  pushMessage,
  resetRuntime,
  loadoutWeapons,
  useFieldStore,
  type FieldResult
} from '@/field/fieldState'
import { travel } from '@/lib/passage'
import { drawForecast, startWeather } from '@/lib/weather'
import { computeBuildStats } from '@/lib/stats'
import { claim } from '@/net/claims'
import { mateClock, mateFighters, mates, musterMates, squadReport, stepMates } from '@/net/mates'
import { inSquad, leading, squadRandom } from '@/net/role'
import { battleOn, outcomeOf } from '@/field/mission'
import type { Loadout } from '@/types/mecha'
import { cockpitFrame, computeMechRig } from '@/sim/rig'
import { EJECTION, ejectionPose } from '@/field/ejection'
import { stepAutopilot } from '@/field/autopilot'
import { stepBailout } from '@/field/bailout'
import { createFoot, stepFoot } from '@/field/infantry'
import { homeSnapshot, resetHijack, setHomeLoadout, stepHijack } from '@/field/hijack'
import { footStats } from '@/field/pilotKit'
import { pilotLevel, pilotOfBay } from '@/store/useCrewStore'
import { armEmplacements, stepEmplacements } from '@/field/emplacements'
import { spawnUnits, stepUnits } from '@/field/units'
import { spawnFleet, stepFleet } from '@/field/fleet'
import { loading } from '@/store/useBootStore'
import { useHangarStore } from '@/store/useHangarStore'
import { spawnEnemies } from './enemyRoster'
import { preloadSkin } from '../parts/SkinParts'

/** Secondi fermi su un deposito per completare il rifornimento. */
const RESUPPLY_SECONDS = 3
/** Secondi fra la fine della missione e il ritorno in hangar. */
const DEBRIEF_SECONDS = 5

/** Gli ostili di un gruppo, con i modelli già in carico. */
function arrivals(...args: Parameters<typeof spawnEnemies>): ReturnType<typeof spawnEnemies> {
  const enemies = spawnEnemies(...args)
  for (const enemy of enemies) preloadSkin(getChassis(enemy.loadout.chassisId)?.skin)
  return enemies
}

/**
 * Regia della missione: prepara il campo alla partenza, conduce lo
 * sgancio, fa evolvere vento e perdite, gestisce i rifornimenti, decide
 * l'espulsione e la vittoria, e riporta tutto in hangar con un rapporto.
 */
export function FieldDirector() {
  const activeBay = useHangarStore((state) => state.activeBay)
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const resupply = field.resupply
  const fallenSince = useRef(-1)
  const finishedAt = useRef(-1)
  const kills = useRef(0)
  const missionBay = useRef(activeBay)
  const reported = useRef(true)
  /** In squadra, chi è fuori combattimento aspetta l'esito sul campo: ecco com'è uscito. */
  const retired = useRef<FieldResult | null>(null)

  // Avvio e chiusura della missione.
  useEffect(() => {
    const store = useFieldStore.getState()
    if (!testing) {
      if (store.phase !== 'idle') report(retired.current ?? abandonResult(store.phase, stranded()))
      store.setPhase('idle')
      // Il collaudo è finito: torna in evidenza la battaglia scelta.
      if (store.mode === 'range' && !inSquad()) useFieldStore.setState({ mode: store.war })
      return
    }
    const bay = useHangarStore.getState().bays[activeBay - 1]
    const layout = getBayLayout(activeBay)
    resetRuntime()
    startWeather(drawForecast(squadRandom()))
    musterMates()
    // Il pilota a piedi con le statistiche di chi siede su questo mech, e nessun abbordaggio in corso.
    const pilotId = pilotOfBay(activeBay)
    field.foot = createFoot(footStats(pilotId, pilotLevel(pilotId)))
    resetHijack()
    setHomeLoadout(bay.loadout)
    const centre = mapCentre(activeBay, store.pad)
    field.centre.set(centre.x, 0, centre.z)
    const stats = computeBuildStats(bay.loadout)
    field.player.maxHp = Math.max(1, stats.totalArmor)
    field.player.hp = field.player.maxHp
    field.player.weapons = loadoutWeapons(bay.loadout, store.ammoLoad)
    field.player.ammoMass = ammoMassOf(field.player.weapons)
    field.player.massKg = stats.totalWeight
    // Consumabili scelti prima di partire: carburante e kit di ricambi pesano sul mech.
    field.player.fuelCapacity = FUEL_CAPACITY[layout.mechClass]
    field.player.fuel = store.fuelLoad
    field.player.battery = 1
    field.player.plates = store.spareKits * SPARE_KIT.plates
    field.player.bolts = store.spareKits * SPARE_KIT.bolts
    field.player.repair = 0
    field.player.cargoMass = store.fuelLoad * field.player.fuelCapacity + store.spareKits * SPARE_KIT.mass
    // Il modulo com'è montato: al livello dell'officina e con il pilota che lo usa.
    const electronics = resolveLoadout(bay.loadout).electronics
    field.player.sensors = electronics
      ? { range: electronics.sensorRange, rangingError: electronics.rangingError, stabilization: electronics.stabilization, ecm: electronics.ecm }
      : { ...BARE_SENSORS }
    field.player.position.set(layout.position[0], 0, layout.position[2])
    field.player.heading = layout.yaw
    // Il rig serve già durante lo sgancio (cavi, inquadratura); il modello simulato lo riprende quando tocca terra.
    field.playerRig = computeMechRig(bay.loadout)
    if (store.mode === 'range') {
      field.targets = fieldLayout().targets.map((spot) => {
        const base = new THREE.Vector3(field.centre.x + spot.x, 0, field.centre.z + spot.z)
        return { id: spot.id, base, position: base.clone(), alive: true, rail: spot.rail }
      })
      pushMessage(`Collaudo: ${field.targets.length} bersagli, e due mech da addestramento in arrivo in elicottero`)
    }
    if (leading()) {
      field.enemies = arrivals(crew(bay.loadout), enemyCount(store.mode, store.difficulty, 0, crew(bay.loadout).length))
      if (store.mode === 'raid') field.objectives = pickObjectives(fieldLayout())
      if (store.mode !== 'range') pushMessage(store.mode === 'raid' ? `Incursione: ${field.objectives.length} edifici da demolire, bandiera arancio sul tetto` : `${missionOf(store.mode).label}: ${field.enemies.length} mech ostili in arrivo in elicottero`)
    }
    field.resupply.current = FRESH_STAY()
    // Soldati e carri: i nemici ai loro ingressi, gli alleati attorno alla piazzola.
    if (leading()) field.units = spawnUnits()
    armEscort(activeBay)
    armAir()
    resetDestruction()
    armEmplacements()
    spawnFleet()
    resetEffects()
    startingFires()
    lastCrush = -1
    missionBay.current = activeBay
    fallenSince.current = -1
    finishedAt.current = -1
    kills.current = 0
    reported.current = false
    retired.current = null
    useFieldStore.setState({ phase: 'drop', result: null, wave: 0, roster: store.roster + 1 })
    // Il rapporto parte una volta sola per missione; `report` legge lo stato corrente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testing, activeBay])

  const report = (result: FieldResult) => {
    if (reported.current) return
    reported.current = true
    const store = useFieldStore.getState()
    const standing = retired.current === null && (store.phase === 'combat' || store.phase === 'drop')
    store.finish(result)
    finishedAt.current = field.time
    // Il rapporto parla del mech della baia, anche se a fine missione se ne guidava uno rubato.
    const home = homeSnapshot()
    const zones = home ? home.zones : field.player.zones
    const weapons = home ? home.weapons : field.player.weapons
    missionBus.emit({
      // Il mech della missione, anche se nel frattempo è stata scelta un'altra baia.
      bayId: missionBay.current,
      result,
      mode: store.mode,
      map: store.map,
      difficulty: store.difficulty,
      zones: { ...zones },
      integrity: home ? (home.maxHp > 0 ? home.hp / home.maxHp : 0) : playerIntegrity(),
      weaponHealth: Object.fromEntries(weapons.map((state) => [state.mount, state.health])),
      // Da soli contano solo gli ostili del pilota, non quelli degli alleati.
      kills: inSquad() ? field.downed + field.enemies.filter((enemy) => !enemy.alive).length : playerKills(),
      targetsDown: field.targets.filter((target) => !target.alive).length,
      // Il volo dell'elicottero non è tempo di missione.
      duration: Math.max(0, field.time - DROP_SECONDS),
      stats: { ...field.stats },
      squad: squadReport(standing)
    })
  }

  /** Il pilota non combatte più. Da soli finisce la missione; in squadra si aspettano gli altri. */
  const retire = (result: FieldResult) => {
    if (!inSquad() || field.outcome) {
      report(result)
      return
    }
    retired.current = result
    useFieldStore.getState().finish(result)
    pushMessage('Fuori combattimento: la squadra continua', 'warning')
  }

  useFrame((_, rawDelta) => {
    const store = useFieldStore.getState()
    if (!testing || store.phase === 'idle') return
    // Dietro la copertina l'orologio aspetta. In squadra no: la partenza è comune.
    if (loading() && !inSquad()) return
    const delta = Math.min(rawDelta, 0.1)
    field.time += delta
    stepMates(mateClock(), delta)
    stepEscort(delta)
    stepAir()
    if (battleOn()) stepBattle(delta, crew(useHangarStore.getState().bays[missionBay.current - 1].loadout))
    // Chi si sta espellendo finisce prima il volo: il suo rapporto parte da `retire`.
    if (!reported.current && field.outcome && store.phase !== 'ejecting') report(retired.current ?? (field.outcome === 'won' ? 'won' : 'aborted'))
    else if (!reported.current && field.abandoned && !field.outcome) {
      pushMessage('Senza chi ospita la battaglia non può continuare: missione interrotta', 'critical')
      report(retired.current ?? (store.phase === 'ejecting' ? 'ejected' : 'aborted'))
    }
    if (useFieldStore.getState().phase !== store.phase) return

    if (store.phase === 'drop') {
      field.drop.progress = Math.min(1, field.time / DROP_SECONDS)
      if (field.drop.progress >= 1) {
        field.drop.released = true
        store.setPhase('combat')
        pushMessage('Cavi sganciati. Mech operativo')
      }
      return
    }

    if (store.phase === 'over') {
      // Il pilota espulso continua il volo sotto l'elicottero fino al rientro.
      if (field.eject.active) ejectionPose(field.time - field.eject.at, field.eject)
      if (finishedAt.current >= 0 && field.time - finishedAt.current > DEBRIEF_SECONDS) {
        finishedAt.current = -1
        const hangar = useHangarStore.getState()
        if (hangar.bays[hangar.activeBay - 1]?.testMode) travel(hangar.activeBay)
      }
      return
    }

    const player = field.player
    field.stats.distance += player.speed * delta
    field.stats.topSpeed = Math.max(field.stats.topSpeed, player.speed)
    tickSystems(delta)
    tickCrush(delta)
    // Serbatoio perforato: l'integrità scende da sola.
    if (player.leak > 0 && player.hp > 0) player.hp = Math.max(0, player.hp - player.leak * player.maxHp * delta)

    if (store.phase === 'ejecting') {
      const eject = field.eject
      const before = eject.stage
      const t = field.time - eject.at
      ejectionPose(t, eject)
      // Il razzo del seggiolino lascia una scia sotto il pilota.
      if (eject.stage === 'rocket') spawnPuffs('smoke', scratchPoint.copy(eject.pilot).setY(eject.pilot.y - 1.6), 1, { radius: 0.3, size: 1.4, rise: -0.6, life: 2.2, alpha: 0.4, shade: 0.75 })
      if (eject.stage !== before) {
        if (eject.stage === 'chute') pushMessage('Paracadute aperto. Elicottero di recupero in arrivo')
        if (eject.stage === 'winch') pushMessage('Agganciato al verricello')
        if (eject.stage === 'carried') pushMessage('Pilota a bordo: si torna in hangar')
      }
      if (t > EJECTION.done) retire('ejected')
      return
    }

    // Un telaio a terra si rialza da solo (vedi il risolutore delle gambe): si avvisa soltanto.
    if (player.fallen) {
      if (fallenSince.current < 0) {
        fallenSince.current = field.time
        pushMessage('Telaio a terra: il mech si rialza da solo', 'warning')
      }
    } else fallenSince.current = -1
    // Pilota lanciato: il paracadute fino a terra, e il mech che va da solo.
    stepBailout(delta)
    stepFoot(delta)
    stepHijack(delta)
    stepFleet(delta)
    if (field.autopilot) stepAutopilot()
    // Il pilota a terra colpito: per lui la missione finisce, con le conseguenze di un'espulsione.
    if (field.foot.active && field.foot.hp <= 0) {
      retire('fallen')
      return
    }
    // A piedi con il mech perduto: da un po' la plancia propone la ritirata, che si sceglie dal menu di pausa.
    if (!stranded()) field.strandedSince = -1
    else if (field.strandedSince < 0) field.strandedSince = field.time
    if (field.retreat) {
      field.retreat = false
      if (field.strandedSince >= 0) {
        pushMessage('Ritirata: la squadra di recupero viene a prendere il pilota e il mech', 'warning')
        retire('withdrawn')
        return
      }
    }
    // Il rischio lo decide il pilota: sotto soglia la plancia lo avvisa e lui può lanciarsi quando vuole; solo a
    // integrità zero, con il mech che cede, il seggiolino parte da sé. Con il pilota già fuori il mech si ferma e basta.
    const outside = field.foot.active || field.eject.bailout
    if (outside && playerIntegrity() <= EJECT_THRESHOLD) {
      if (field.autopilot) {
        field.autopilot = false
        field.input = { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false }
        pushMessage('Il mech è fuori combattimento: sei a piedi', 'critical')
      }
    } else if (playerIntegrity() <= 0) {
      startEjection()
      store.setPhase('ejecting')
      pushMessage('Il mech cede: espulsione', 'critical')
      return
    }

    // Rifornimento: fermi su un deposito per qualche secondo, una volta per sosta.
    const depots = fieldLayout().depots
    let near = -1
    depots.forEach((depot, index) => {
      if (Math.hypot(player.position.x - (field.centre.x + depot.x), player.position.z - (field.centre.z + depot.z)) < DEPOT_RADIUS) near = index
    })
    const still = near >= 0 && player.speed < 0.8 && field.depotUses[near] > 0
    const stop = stepDepot(resupply.current, near, still, needsResupply(player, store.ammoLoad, store.spareKits), delta, RESUPPLY_SECONDS)
    resupply.current = stop.stay
    if (stop.serve) {
      const load = store.ammoLoad
      for (const state of player.weapons) {
        // Un'arma sganciata o fusa non si ricarica.
        if (state.ejected || state.melted) continue
        if (Number.isFinite(state.capacity)) state.ammo = Math.max(state.ammo, Math.round(state.capacity * load))
        // Il deposito rimette in sesto anche lo scudo.
        if (state.shieldMax > 0 && !state.ejected) state.shield = state.shieldMax
        state.nextShot = 0
      }
      player.ammoMass = ammoMassOf(player.weapons)
      // Al deposito c'è anche il carburante e una cassetta di ricambi.
      player.fuel = 1
      player.plates += SPARE_KIT.plates
      player.bolts += SPARE_KIT.bolts
      player.cargoMass = cargoMassOf(player)
      player.smokeCharges = SMOKE_CHARGES
      field.depotUses[near] -= 1
      if (!leading()) claim({ k: 'depot', index: near })
      pushMessage(`Munizioni, carburante, ricambi e fumogeni caricati. Al deposito restano ${field.depotUses[near]} rifornimenti`)
    }
    // Priorità −3: l'orologio della missione avanza prima che qualunque altro lo legga in questo fotogramma.
  }, -3)

  return null
}


/** I mech della squadra: il proprio e quelli dei compagni ancora in campo. */
function crew(own: Loadout): Loadout[] {
  return [own, ...[...mates.values()].map((mate) => mate.loadout)]
}

/**
 * Un passo della battaglia, per chi la conduce: vento, reparti, muri sfondati dai
 * compagni, ondate ed esito. Va avanti anche se il suo pilota è fuori combattimento.
 */
function stepBattle(delta: number, squad: Loadout[]): void {
  if (!leading()) return
  // Vento: direzione che ruota piano, raffiche che vanno e vengono.
  const wind = field.wind
  wind.drift += (Math.random() - 0.5) * 0.004 * delta
  wind.drift = THREE.MathUtils.clamp(wind.drift, -0.03, 0.03)
  wind.direction += wind.drift * delta * 10
  wind.speed = THREE.MathUtils.clamp(wind.speed + (Math.random() - 0.5) * 1.6 * delta, 1, 14)
  stepUnits(delta)
  stepEmplacements(delta)
  for (const mate of mates.values()) {
    const speed = Math.hypot(mate.seen.vx, mate.seen.vz)
    if (mate.shown && speed > 0.1) crushAt(mate.seen.position, mate.rig.hull.width * 0.6 + 0.8, mate.packets.at(-1)?.tons ?? 30, speed, delta)
  }

  const store = useFieldStore.getState()
  const verdict = outcomeOf({
    mode: store.mode,
    wave: store.wave,
    targets: field.targets.map((target) => target.alive),
    enemies: field.enemies.map((enemy) => enemy.alive),
    objectives: field.objectives.map((index) => !destruction.structures[index]?.down),
    pilots: [store.phase === 'combat', ...mateFighters()]
  })
  if (verdict === 'won' || verdict === 'lost') {
    field.outcome = verdict
    pushMessage(verdict === 'lost' ? 'Squadra fuori combattimento' : store.mode === 'range' ? 'Collaudo completato' : store.mode === 'raid' ? 'Obiettivi demoliti' : 'Area bonificata', verdict === 'lost' ? 'critical' : 'info')
  } else if (verdict === 'next-wave' && field.nextWaveAt < 0) {
    field.nextWaveAt = field.time + WAVE_BREAK
    pushMessage(`Ondata respinta. La prossima arriva fra ${WAVE_BREAK} secondi`, 'warning')
  } else if (verdict === 'next-wave' && field.time >= field.nextWaveAt) {
    // I relitti lasciano il posto ai nuovi arrivati: tenerli tutti a schermo costerebbe fotogrammi.
    const wave = store.wave + 1
    field.nextWaveAt = -1
    field.downed += field.enemies.length
    field.enemies = arrivals(squad, enemyCount('waves', store.difficulty, wave, squad.length))
    useFieldStore.setState({ wave, roster: store.roster + 1 })
    pushMessage(`Ondata ${wave + 1} di ${WAVES.length}: ${field.enemies.length} mech ostili`, 'warning')
  }
}

/** Consumo del reattore, quota del serbatoio al secondo: al minimo e in più a piena marcia. */
const FUEL_IDLE = 0.00045
const FUEL_MARCH = 0.0011
/** Ricarica della batteria con il reattore acceso, e consumo del radar. */
const BATTERY_CHARGE = 0.012
const BATTERY_SENSORS = 0.0003
/** A reattore spento le gambe vanno a batteria. */
const BATTERY_MARCH = 0.0035

/**
 * Sistemi di bordo, un passo alla volta: carburante, batteria, raffreddamento
 * delle armi e riparazione in campo.
 */
function tickSystems(delta: number): void {
  const player = field.player
  const march = Math.min(1, player.speed / 4)
  if (field.playerRig) spawnDamageSmoke(player.position, player.heading, field.playerRig.hull, playerIntegrity(), delta)
  if (player.fuel > 0) {
    if (field.playerRig && march > 0.1 && Math.floor(field.time * 12) !== Math.floor((field.time - delta) * 12)) spawnExhaust(player.position, player.heading, field.playerRig.hull, march)
    const before = player.fuel
    player.fuel = Math.max(0, player.fuel - (FUEL_IDLE + FUEL_MARCH * march) * delta)
    player.battery = Math.min(1, player.battery + BATTERY_CHARGE * delta)
    player.cargoMass = cargoMassOf(player)
    if (before > 0.15 && player.fuel <= 0.15) pushMessage('Carburante al 15%: torna a un deposito', 'warning')
    if (before > 0 && player.fuel <= 0) pushMessage('Serbatoio vuoto: reattore spento, si va a batteria', 'critical')
  } else {
    const before = player.battery
    player.battery = Math.max(0, player.battery - BATTERY_MARCH * march * delta)
    if (before > 0 && player.battery <= 0) pushMessage('Batteria scarica: il mech è fermo', 'critical')
  }
  player.battery = Math.max(0, player.battery - BATTERY_SENSORS * delta)

  for (const state of player.weapons) state.heat = Math.max(0, state.heat - HEAT_COOLING * delta)

  // Riparazione in campo: fermi, con R tenuto, una lamiera e otto bulloni sulla zona più colpita.
  const zones = player.zones
  // Anche una zona a zero si ripara: un serbatoio squarciato si tappa.
  const worst = (Object.keys(zones) as Zone[]).filter((zone) => zones[zone] < 1).sort((a, b) => zones[a] - zones[b])[0]
  const can = field.input.repair && player.speed < 0.6 && worst && player.plates >= FIELD_REPAIR.plates && player.bolts >= FIELD_REPAIR.bolts
  if (!can) {
    if (field.input.repair && player.repair === 0 && field.time % 2 < delta) {
      pushMessage(!worst ? 'Niente da riparare' : player.plates < FIELD_REPAIR.plates || player.bolts < FIELD_REPAIR.bolts ? 'Ricambi finiti' : 'Fermati per riparare', 'warning')
    }
    player.repair = 0
    return
  }
  player.repair += delta / FIELD_REPAIR.seconds
  if (player.repair < 1) return
  player.repair = 0
  field.stats.repairs += 1
  player.plates -= FIELD_REPAIR.plates
  player.bolts -= FIELD_REPAIR.bolts
  const gain = Math.min(FIELD_REPAIR.restore, 1 - zones[worst])
  zones[worst] += gain
  player.hp = Math.min(player.maxHp, player.hp + gain * player.maxHp * ZONE_SHARE[worst])
  if (worst === 'tank') player.leak = zones.tank > 0.5 ? 0 : (1 - zones.tank) * MAX_LEAK
  player.cargoMass = cargoMassOf(player)
  pushMessage(`Riparazione: ${worst === 'tank' ? 'serbatoio tappato' : 'lamiera saldata'} (+${Math.round(gain * 100)}%)`)
}


/** Il quartiere brucia già quando si arriva: qualche palazzo in fiamme, fumo che sale. */
function startingFires(): void {
  const prints = fieldLayout().footprints.filter((print) => print.kind === 'building' && Math.abs(print.x) < 200 && Math.abs(print.z) < 200)
  for (let k = 0; k < 7 && prints.length > 0; k += 1) {
    const print = prints[Math.floor(Math.random() * prints.length)]
    const side = Math.random() < 0.5 ? -1 : 1
    const at = new THREE.Vector3(field.centre.x + print.x + side * print.w * 0.3, print.h * (0.3 + Math.random() * 0.4), field.centre.z + print.z + print.d / 2)
    addFire(at, 600, 0.8 + Math.random() * 0.6)
  }
}

const scratchPoint = new THREE.Vector3()

/**
 * Parte l'espulsione: il seggiolino lascia il mech dal posto di guida, nella direzione
 * in cui guardava lo scafo. Lo sguardo del pilota torna dritto, libero di girarsi.
 */
function startEjection(): void {
  const { player, eject } = field
  const rig = field.playerRig
  field.ejectAt = field.time
  eject.active = true
  eject.at = field.time
  eject.heading = player.heading
  eject.origin.copy(player.position)
  if (rig) {
    const seat = cockpitFrame(rig.hull)
    eject.origin.add(scratchPoint.set(seat.position[0], seat.position[1] + seat.rise * 0.62, seat.position[2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, player.heading))
  } else eject.origin.y += 4
  ejectionPose(0, eject)
  field.look.yaw = 0
  field.look.pitch = 0.15
  blastBus.emit({ position: eject.origin.toArray() as [number, number, number], power: 0.5, rubble: false, sound: 'explosion' })
}

let lastCrush = -1

/** Il mech che spinge contro un muro lo sfonda, con rumore e polvere. */
function tickCrush(delta: number): void {
  const player = field.player
  const rig = field.playerRig
  if (!rig || (field.input.forward === 0 && field.input.strafe === 0)) return
  const reach = rig.hull.width * 0.6 + 0.8
  // Le sagome del poligono non fermano il mech: le travolge.
  for (const target of field.targets) {
    if (!target.alive || Math.hypot(target.position.x - player.position.x, target.position.z - player.position.z) > reach) continue
    fellTarget(target.id, 'Bersaglio travolto')
    blastBus.emit({ position: [target.position.x, 1.5, target.position.z], power: 0.3, rubble: false, sound: 'crush' })
  }
  const hit = crushAt(player.position, reach, player.massKg / 1000, player.speed, delta)
  if (hit < 0 || field.time - lastCrush < 0.45) return
  lastCrush = field.time
  const forward = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading))
  const at = player.position.clone().addScaledVector(forward, reach + 0.5)
  at.y = 2.5
  spawnPuffs('dust', at, 2, { radius: 1, size: 2.5, rise: 0.5, life: 5 })
  blastBus.emit({ position: at.toArray() as [number, number, number], power: 0.45, rubble: true, sound: 'crush' })
}
