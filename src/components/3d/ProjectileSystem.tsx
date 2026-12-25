import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { foeOf } from '@/field/visor'
import { sound } from '@/audio/engine'
import { blastBus, impactBus, fireBus, sparkBus } from '@/lib/events'
import { spawnFlames, spawnPuffs } from '@/field/effects'
import { MISSILE_LAUNCH_FRACTION } from './mecha/useFireControl'
import { damageFromShot } from '@/field/destruction'
import { GRAVITY } from '@/sim/suspension'
import { useHangarStore } from '@/store/useHangarStore'
import type { ImpactEvent, ProjectileEvent, Vec3 } from '@/types/mecha'
import { FxShaderKeeper, SparkBurst } from './FX'
import { creditOf, damagePlayer, locateHullHit, splashEnemies, splashPlayer, strikeEnemy } from '@/field/damage'
import { enemyArms } from '@/field/weaponLoss'
import { fellTarget, field } from '@/field/fieldState'
import { mates } from '@/net/mates'
import { ownSeat } from '@/net/role'
import { ENEMY_PROJECTILE_QUERY, PROJECTILE_QUERY, isTargetBody } from './mecha/collision'
import { blastFoot, creditFoot, hurtFoot, splinterFoot, strikesFoot } from '@/field/infantry'
import { blastRival, hijack, hurtRival, rivalStruck } from '@/field/hijack'
import { hitEmplacements } from '@/field/emplacements'
import { blastUnits, hurtUnit, unitStruck } from '@/field/units'

/**
 * Quanto il vento sposta un colpo, per tipo: i missili lenti e leggeri ne
 * risentono più dei proiettili, i fasci di energia per niente.
 */
const WIND_RESPONSE: Record<ProjectileEvent['kind'], number> = { ballistic: 0.16, missile: 0.42, energy: 0, melee: 0, shield: 0 }

const MAX_PROJECTILES = 160
/** Virata dell'autodirettore di un missile a ricerca, rad/s: stringe più di uno che va su un punto. */
const HOMING_TURN_RATE = 2.8
/** Un missile a ricerca sale di poco sopra la linea di mira, per scavalcare i ripari bassi. */
const HOMING_LOFT = 0.12
/** Sotto questa quota del danno un pallettone lontano non conta più. */
const FALLOFF_FLOOR = 0.12
const MAX_IMPACTS = 24
/** Un colpo che non incontra nulla viene rimosso dopo questo tempo di volo. */
const MAX_FLIGHT_TIME = 6
/** Il motore del missile brucia più a lungo: la gittata viene da lì. */
const MISSILE_FLIGHT_TIME = 9
/** Spinta del motore, m/s², fino alla velocità di crociera. */
const MISSILE_ACCEL = 110
/** Virata massima dell'autodirettore, rad/s. */
const MISSILE_TURN_RATE = 1.4
/** Un missile si accende dopo questo tempo: prima esce dal tubo in linea retta. */
const MISSILE_ARM_TIME = 0.12
/** Intervallo fra due sbuffi della scia di fumo, secondi. */
const TRAIL_EVERY = 0.025
/** Intervallo fra due fiammate lungo il getto di un lanciafiamme, secondi. */
const FLAME_EVERY = 0.03
/** Una granata a grappolo si apre quando, in discesa, il suolo è più vicino di così. */
const CLUSTER_OPEN_HEIGHT = 24
/** Le bombette cadono più svelte della granata: arrivano a terra in pochi istanti. */
const BOMBLET_DROP_SPEED = 26
const DOWN = { x: 0, y: -1, z: 0 }
/** I frame molto lunghi vengono spezzati: l'integrazione resta stabile anche a 10 FPS. */
const MAX_STEP = 1 / 30
const MAX_FRAME_TIME = 0.12
const FORWARD = new THREE.Vector3(0, 0, 1)

interface Projectile extends ProjectileEvent {
  id: number
  position: THREE.Vector3
  motion: THREE.Vector3
  age: number
  node: THREE.Group | null
  /** Velocità di crociera di un missile, m/s. */
  cruise: number
  aim: THREE.Vector3 | null
  trailAt: number
  /** Ha già colpito: resta in lista finché React non lo toglie, ma non deve colpire due volte. */
  spent: boolean
  /** È già passato vicino alla cabina: il sibilo si sente una volta. */
  passed: boolean
  /** Strada percorsa, unità: decide la caduta del danno dei pallettoni e il bonus a lunga distanza. */
  travel: number
  /** Ha già ferito di striscio il pilota a piedi. */
  grazed?: boolean
}

/** Danno all'arrivo, dalla strada percorsa. */
function arrivingDamage(projectile: Projectile): number {
  let damage = projectile.damage
  if (projectile.falloff) {
    const [full, zero] = projectile.falloff
    const t = THREE.MathUtils.clamp((projectile.travel - full) / Math.max(1, zero - full), 0, 1)
    damage *= Math.max(FALLOFF_FLOOR, 1 - t)
  }
  if (projectile.longRange && projectile.travel > projectile.longRange.from) damage *= projectile.longRange.factor
  return damage
}

const homing = new THREE.Vector3()
/** Dove deve andare ora un missile a ricerca: il centro dell'ostile o del pilota, se c'è ancora. */
function homingPoint(projectile: Projectile): THREE.Vector3 | null {
  if (projectile.homingSeat !== undefined && projectile.homingSeat !== ownSeat()) {
    const mate = mates.get(projectile.homingSeat)
    return mate?.shown ? homing.copy(mate.seen.position).setY(mate.seen.position.y + mate.rig.hull.centerY) : null
  }
  if (projectile.homingSeat !== undefined) {
    const rig = field.playerRig
    return homing.copy(field.player.position).setY(field.player.position.y + (rig ? rig.hull.centerY : 3))
  }
  if (projectile.homingId === undefined) return null
  const foe = foeOf(projectile.homingId)
  return foe ? homing.copy(foe.at) : null
}

/** Distanza entro cui un colpo mancato si sente passare, metri. */
const NEAR_MISS = 9

interface ImpactFx {
  id: number
  position: Vec3
  color: string
  scale: number
  /** Scintille di un circuito: poche, piccole, brevi. */
  spark?: boolean
}

let sequence = 0

const local = new THREE.Vector3()
const turn = new THREE.Quaternion()
const shoulder = new THREE.Vector3()
const along = new THREE.Vector3()

interface HitBody {
  userData?: unknown
  translation: () => { x: number; y: number; z: number }
  rotation: () => { x: number; y: number; z: number; w: number }
}

/** Punto d'impatto nel sistema del corpo colpito. */
function toBody(body: HitBody, point: THREE.Vector3): THREE.Vector3 {
  const t = body.translation()
  const r = body.rotation()
  turn.set(r.x, r.y, r.z, r.w).invert()
  return local.set(point.x - t.x, point.y - t.y, point.z - t.z).applyQuaternion(turn)
}

/** Verso dove andava il colpo, nel sistema del corpo appena passato a `toBody`. */
const course = (projectile: Projectile): THREE.Vector3 => along.copy(projectile.motion).normalize().applyQuaternion(turn)

/** Effetto di un colpo in missione: bersaglio, nemico, pilota o mondo. */
function fieldHit(body: HitBody | null | undefined, projectile: Projectile): 'target' | 'mech' | 'floor' {
  const data = (body?.userData ?? {}) as { kind?: string; id?: number; part?: string; side?: number }
  if (!body || !data.kind) return 'floor'
  // Il danno di un compagno lo conta il suo computer: quello che fa, e quello che prende.
  if (data.kind === 'mate') return 'mech'
  if (projectile.remote && projectile.owner === 'player') return data.kind === 'target' ? 'target' : 'mech'
  if (data.kind === 'target') {
    fellTarget(data.id ?? -1)
    return 'target'
  }
  if (data.kind === 'enemy') {
    const enemy = field.enemies.find((entry) => entry.id === data.id)
    const rig = field.enemyRigs.get(data.id ?? -1)
    if (enemy && rig) strikeEnemy(enemy, locateHullHit(toBody(body, projectile.position), rig, enemyArms(enemy), course(projectile)), arrivingDamage(projectile), projectile.origin, projectile.shieldBonus, creditOf(projectile))
    return 'mech'
  }
  if (data.kind === 'player' && field.playerRig) {
    const rig = field.playerRig
    const at = toBody(body, projectile.position)
    // Il braccio è un corpo a sé, con l'origine nel perno della spalla.
    const pivot = data.part === 'arm' ? rig.arms.find((arm) => arm.side === data.side)?.pivot : undefined
    if (pivot) at.add(shoulder.fromArray(pivot))
    const found = locateHullHit(at, rig, Object.fromEntries(field.player.weapons.filter((state) => !state.ejected).map((state) => [state.mount, state.weapon])), course(projectile))
    const location = data.part === 'arm' && !found.mount ? { zone: 'arms' as const, mount: null } : found
    damagePlayer(location, arrivingDamage(projectile), projectile.origin, projectile.shieldBonus)
    return 'mech'
  }
  return 'floor'
}

/** Dimensione dell'esplosione in funzione di ciò che arriva sul bersaglio. */
function impactScale(projectile: ProjectileEvent): number {
  if (projectile.kind === 'missile') return 1.1
  return Math.min(2.2, 0.8 + Math.sqrt(projectile.momentum) / 65)
}

const heading = new THREE.Vector3()
const footEnd = new THREE.Vector3()
const wanted = new THREE.Vector3()

/** Motore e autodirettore: il missile accelera fino alla crociera e vira verso il punto mirato. */
function steerMissile(projectile: Projectile, dt: number): void {
  const speed = projectile.motion.length()
  if (speed < 1e-3) return
  heading.copy(projectile.motion).divideScalar(speed)
  const lit = projectile.age >= MISSILE_ARM_TIME
  // A ricerca: il punto si aggiorna a ogni passo, finché il bersaglio c'è.
  const tracked = homingPoint(projectile)
  if (tracked) projectile.aim = (projectile.aim ?? new THREE.Vector3()).copy(tracked)
  if (lit && projectile.aim && projectile.position.distanceToSquared(projectile.aim) > 16) {
    wanted.subVectors(projectile.aim, projectile.position)
    // Lontano dal bersaglio sale un poco: così scavalca muretti e macerie.
    if (tracked) wanted.y += wanted.length() * HOMING_LOFT
    wanted.normalize()
    const angle = heading.angleTo(wanted)
    const rate = tracked ? HOMING_TURN_RATE : MISSILE_TURN_RATE
    if (angle > 1e-4) heading.lerp(wanted, Math.min(1, (rate * dt) / angle)).normalize()
  }
  const next = lit ? Math.min(projectile.cruise, speed + MISSILE_ACCEL * dt) : speed
  projectile.motion.copy(heading).multiplyScalar(next)
  // Scia: fumo chiaro che resta nell'aria e la fiammata del motore.
  if (lit && projectile.age >= projectile.trailAt) {
    projectile.trailAt = projectile.age + TRAIL_EVERY
    spawnPuffs('smoke', projectile.position, 1, { radius: 0.15, size: 1.5, rise: 0.2, life: 3.6, alpha: 0.5, shade: 0.6 })
    spawnFlames(projectile.position, 1, { radius: 0.04, size: 0.6, rise: 0, life: 0.1 })
  }
}

/** Getto di fiamme: lingue di fuoco che si allargano e si spengono mentre avanzano. */
function burnFlame(projectile: Projectile): void {
  if (projectile.age < projectile.trailAt) return
  projectile.trailAt = projectile.age + FLAME_EVERY
  const life = projectile.life ?? 1
  const grown = Math.min(1, projectile.age / life)
  spawnFlames(projectile.position, 1, { radius: 0.15 + grown * 0.9, size: 0.7 + grown * 2.2, rise: 0.6, life: 0.22 + grown * 0.2 })
  if (grown > 0.6 && Math.random() < 0.3) spawnPuffs('smoke', projectile.position, 1, { radius: 0.4, size: 1.6, rise: 1.4, life: 1.6, alpha: 0.25, shade: 0.35 })
}

/* Geometrie e materiali dei traccianti, condivisi: crearli a ogni colpo costa più che disegnarli. */
const TRACER_ROD = new THREE.CylinderGeometry(1, 0.6, 1, 6)
const TRACER_TIP = new THREE.SphereGeometry(1, 6, 6)
const tracerMaterials = new Map<string, THREE.MeshBasicMaterial>()
function tracerMaterial(color: string): THREE.MeshBasicMaterial {
  let material = tracerMaterials.get(color)
  if (!material) {
    // I colori arrivano anche dalla rete: un tetto evita di accumularne senza fine.
    if (tracerMaterials.size >= 64) tracerMaterials.clear()
    material = new THREE.MeshBasicMaterial({ color })
    tracerMaterials.set(color, material)
  }
  return material
}

const Tracer = memo(function Tracer({ projectile }: { projectile: Projectile }) {
  const energy = projectile.kind === 'energy'
  const length = energy ? 2.8 : projectile.kind === 'missile' ? 0.5 : 1.1
  const radius = energy ? 0.022 : 0.04 * projectile.size
  const attach = useCallback(
    (node: THREE.Group | null) => {
      projectile.node = node
    },
    [projectile]
  )

  // Il getto di fiamme si disegna con le fiamme lungo la strada, senza tracciante.
  if (projectile.flame) return <group ref={attach} position={projectile.position} />
  return (
    <group ref={attach} position={projectile.position}>
      <mesh rotation={[Math.PI / 2, 0, 0]} scale={[radius, length, radius]} geometry={TRACER_ROD} material={tracerMaterial(projectile.color)} />
      {!energy && (
        <mesh position={[0, 0, -length * 0.6]} scale={radius * 1.8} geometry={TRACER_TIP} material={tracerMaterial(projectile.color)} />
      )}
    </group>
  )
})

const ImpactBurst = memo(function ImpactBurst({ impact, onDone }: { impact: ImpactFx; onDone: (id: number) => void }) {
  const done = useCallback(() => onDone(impact.id), [impact.id, onDone])
  if (impact.spark) return <SparkBurst position={impact.position} color={impact.color} scale={impact.scale} count={14} duration={0.45} onDone={done} />
  return <SparkBurst position={impact.position} scale={impact.scale} count={impact.scale > 1.5 ? 40 : 20} onDone={done} />
})

/**
 * Proiettili e impatti.
 * Ogni colpo è un punto materiale: parte dalla volata con la velocità ricevuta,
 * i proiettili balistici cadono per gravità, e il percorso di ogni passo viene
 * verificato con un raggio contro i collider reali. Colpisce ciò che incontra
 * (bersaglio, pavimento, piattaforme) e non ciò verso cui "era diretto".
 */
export function ProjectileSystem() {
  const { world, rapier } = useRapier()
  const [projectiles, setProjectiles] = useState<Projectile[]>([])
  const [impacts, setImpacts] = useState<ImpactFx[]>([])
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))

  const live = useRef<Projectile[]>([])
  live.current = projectiles

  const scratch = useMemo(
    () => ({
      ray: new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
      step: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      spent: new Set<number>()
    }),
    [rapier]
  )

  useEffect(() => {
    const stopFire = fireBus.on((event: ProjectileEvent) => {
      sequence += 1
      const projectile: Projectile = {
        ...event,
        id: sequence,
        position: new THREE.Vector3(...event.origin),
        motion: new THREE.Vector3(...event.velocity),
        age: 0,
        node: null,
        cruise: event.kind === 'missile' ? Math.hypot(...event.velocity) / MISSILE_LAUNCH_FRACTION : 0,
        aim: event.target ? new THREE.Vector3(...event.target) : null,
        trailAt: 0,
        spent: false,
        passed: false,
        travel: 0
      }
      setProjectiles((current) => {
        if (current.length < MAX_PROJECTILES) return [...current, projectile]
        // Al completo cede il più vecchio dei compagni: il danno dei propri si conta solo qui.
        const oldest = Math.max(0, current.findIndex((entry) => entry.remote && entry.owner === 'player'))
        return [...current.filter((_, index) => index !== oldest), projectile]
      })
    })
    const stopImpact = impactBus.on((event: ImpactEvent) => {
      sequence += 1
      const impact: ImpactFx = { id: sequence, position: event.position, color: event.color, scale: event.scale ?? 1 }
      setImpacts((current) => [...current.slice(1 - MAX_IMPACTS), impact])
    })
    const stopSpark = sparkBus.on((event) => {
      sequence += 1
      const impact: ImpactFx = { id: sequence, position: event.position, color: event.color, scale: event.size, spark: true }
      setImpacts((current) => [...current.slice(1 - MAX_IMPACTS), impact])
    })
    return () => {
      stopFire()
      stopImpact()
      stopSpark()
    }
  }, [])

  // A collaudo chiuso il mondo fisico è fermo: i colpi ancora in volo vengono ritirati.
  useEffect(() => {
    if (!testing) setProjectiles([])
  }, [testing])

  const removeImpact = useCallback((id: number) => {
    setImpacts((current) => current.filter((entry) => entry.id !== id))
  }, [])

  /**
   * Granata a grappolo: in discesa, quando il suolo è vicino, si apre in bombette
   * che si spargono attorno al punto in cui sarebbe caduta. Restituisce true se si è aperta.
   */
  const openCluster = (projectile: Projectile): boolean => {
    const cluster = projectile.cluster
    if (!cluster || projectile.motion.y >= 0 || projectile.age < 0.3) return false
    const { ray } = scratch
    ray.origin.x = projectile.position.x
    ray.origin.y = projectile.position.y
    ray.origin.z = projectile.position.z
    ray.dir.x = DOWN.x
    ray.dir.y = DOWN.y
    ray.dir.z = DOWN.z
    const ground = world.castRay(ray, CLUSTER_OPEN_HEIGHT, true, undefined, projectile.owner === 'enemy' ? ENEMY_PROJECTILE_QUERY : PROJECTILE_QUERY)
    if (!ground) return false
    // Tempo di caduta delle bombette: da lì la velocità laterale che le porta entro `spread`.
    const fall = Math.max(0.4, ground.timeOfImpact / BOMBLET_DROP_SPEED)
    // Le bombette di un compagno arrivano dal suo computer.
    for (let k = 0; k < cluster.count && !projectile.remote; k += 1) {
      const angle = (k / cluster.count) * Math.PI * 2 + Math.random() * 0.8
      const reach = (cluster.spread * (0.35 + Math.random() * 0.65)) / fall
      fireBus.emit({
        bayId: projectile.bayId,
        origin: projectile.position.toArray() as Vec3,
        velocity: [projectile.motion.x * 0.15 + Math.cos(angle) * reach, -BOMBLET_DROP_SPEED, projectile.motion.z * 0.15 + Math.sin(angle) * reach],
        gravityScale: 1,
        damage: projectile.damage,
        momentum: projectile.momentum / cluster.count,
        color: projectile.color,
        size: projectile.size * 0.5,
        kind: 'ballistic',
        owner: projectile.owner,
        blast: projectile.blast,
        shieldBonus: projectile.shieldBonus,
        support: projectile.support,
        ally: projectile.ally,
        splashPlayer: projectile.splashPlayer,
        life: 4,
        bomblet: true
      })
    }
    spawnPuffs('smoke', projectile.position, 3, { radius: 0.6, size: 1.8, rise: 0.4, life: 1.8, alpha: 0.45, shade: 0.55 })
    spawnFlames(projectile.position, 2, { radius: 0.3, size: 1.2, rise: 0, life: 0.15 })
    sound.pop(projectile.position.toArray() as Vec3)
    return true
  }

  /** Avanza il colpo di `dt` secondi; restituisce true se ha finito la corsa. */
  const advance = (projectile: Projectile, dt: number): boolean => {
    const { ray, step, direction } = scratch
    if (projectile.cluster && openCluster(projectile)) return true
    if (projectile.flame) burnFlame(projectile)
    if (projectile.kind === 'missile') steerMissile(projectile, dt)
    projectile.motion.y -= GRAVITY * projectile.gravityScale * dt
    // Il vento spinge il colpo verso la sua velocità: deriva che cresce con il tempo di volo.
    // I razzi d'artiglieria hanno le alette stabilizzatrici: il vento non li sposta.
    if (projectile.owner && projectile.gravityScale <= 1) {
      const k = WIND_RESPONSE[projectile.kind] * dt
      projectile.motion.x += Math.sin(field.wind.direction) * field.wind.speed * k
      projectile.motion.z += Math.cos(field.wind.direction) * field.wind.speed * k
    }
    step.copy(projectile.motion).multiplyScalar(dt)
    const distance = step.length()
    if (distance < 1e-6) return false
    direction.copy(step).divideScalar(distance)

    ray.origin.x = projectile.position.x
    ray.origin.y = projectile.position.y
    ray.origin.z = projectile.position.z
    ray.dir.x = direction.x
    ray.dir.y = direction.y
    ray.dir.z = direction.z
    const hit = world.castRay(ray, distance, true, undefined, projectile.owner === 'enemy' ? ENEMY_PROJECTILE_QUERY : PROJECTILE_QUERY)

    // Il pilota a piedi non ha un corpo fisico: un colpo nemico che gli passa addosso lo prende.
    if (projectile.owner === 'enemy' && field.foot.active) {
      const reach = hit ? hit.timeOfImpact : distance
      footEnd.copy(projectile.position).addScaledVector(direction, reach)
      const share = projectile.grazed ? 0 : strikesFoot(projectile.position, footEnd)
      // Di striscio il colpo prosegue: ferisce una volta e va avanti.
      if (share > 0 && share < 1) {
        projectile.grazed = true
        hurtFoot(arrivingDamage(projectile) * share)
      }
      if (share >= 1) {
        projectile.travel += reach
        projectile.position.copy(footEnd)
        hurtFoot(arrivingDamage(projectile))
        blastFoot(projectile.position, projectile.damage * 0.5, projectile.blast ?? 0)
        if ((projectile.blast ?? 0) > 0) blastBus.emit({ position: projectile.position.toArray() as Vec3, power: Math.min(1.6, 0.4 + (projectile.blast ?? 0) / 3), rubble: false, sound: 'explosion' })
        impactBus.emit({ position: projectile.position.toArray() as Vec3, color: projectile.color, scale: 0.6, surface: 'floor' })
        return true
      }
    }
    // Il pilota rivale di un abbordaggio non ha un corpo fisico: i colpi dell'utente che gli passano addosso lo prendono.
    if (projectile.owner === 'player' && !projectile.remote && hijack.rival && hijack.rival.stage !== 'down') {
      const reach = hit ? hit.timeOfImpact : distance
      footEnd.copy(projectile.position).addScaledVector(direction, reach)
      const at = rivalStruck(projectile.position, footEnd)
      if (at) {
        projectile.travel += at.distanceTo(projectile.position)
        projectile.position.copy(at)
        const dealt = arrivingDamage(projectile)
        const killed = hurtRival(dealt)
        if (projectile.infantry) creditFoot(dealt, killed)
        if ((projectile.blast ?? 0) > 0) {
          blastFoot(projectile.position, projectile.damage, projectile.blast ?? 0)
          blastBus.emit({ position: projectile.position.toArray() as Vec3, power: Math.min(1.6, 0.4 + (projectile.blast ?? 0) / 3), rubble: false, sound: 'explosion' })
        }
        impactBus.emit({ position: projectile.position.toArray() as Vec3, color: '#7f1d1d', scale: 0.4, surface: 'floor' })
        return true
      }
    }
    // Soldati e carri non hanno corpi fisici: un colpo che passa loro addosso li prende.
    if (projectile.owner && !projectile.remote && field.units.length > 0) {
      const reach = hit ? hit.timeOfImpact : distance
      footEnd.copy(projectile.position).addScaledVector(direction, reach)
      const struck = unitStruck(projectile.position, footEnd, projectile.owner === 'enemy')
      if (struck && struck.share < 1 && !projectile.grazed) {
        projectile.grazed = true
        hurtUnit(struck.self, arrivingDamage(projectile) * struck.share)
        if (projectile.infantry) creditFoot(arrivingDamage(projectile) * struck.share, !struck.self.alive)
      } else if (struck && struck.share >= 1) {
        projectile.travel += struck.at.distanceTo(projectile.position)
        projectile.position.copy(struck.at)
        hurtUnit(struck.self, arrivingDamage(projectile))
        if (projectile.infantry) creditFoot(arrivingDamage(projectile), !struck.self.alive)
        const blast = projectile.blast ?? 0
        if (blast > 0) {
          blastUnits(projectile.position, projectile.damage, blast)
          blastFoot(projectile.position, projectile.damage, blast)
          blastBus.emit({ position: projectile.position.toArray() as Vec3, power: Math.min(1.6, 0.4 + blast / 3), rubble: false, sound: 'explosion' })
        }
        impactBus.emit({ position: projectile.position.toArray() as Vec3, color: projectile.color, scale: struck.self.kind === 'tank' ? 1 : 0.5, surface: struck.self.kind === 'tank' ? 'mech' : 'floor' })
        return true
      }
    }
    projectile.travel += distance
    if (!hit) {
      projectile.position.add(step)
      if (projectile.owner === 'enemy' && !projectile.passed && projectile.position.distanceToSquared(field.player.position) < NEAR_MISS * NEAR_MISS) {
        projectile.passed = true
        sound.whiz(projectile.position.toArray() as Vec3)
      }
      projectile.age += dt
      return projectile.age > (projectile.life ?? (projectile.kind === 'missile' ? MISSILE_FLIGHT_TIME : MAX_FLIGHT_TIME))
    }

    projectile.position.addScaledVector(direction, hit.timeOfImpact)
    if (projectile.owner) {
      const body = hit.collider?.parent()
      const surface = fieldHit(body, projectile)
      if (projectile.owner === 'player' && surface !== 'floor' && !projectile.support && !projectile.remote) field.stats.hits += 1
      // Muri, auto e container si danneggiano; un'esplosione colpisce tutto nel suo raggio.
      const blast = projectile.blast ?? 0
      if (surface === 'floor' || blast > 0) damageFromShot(projectile, projectile.position)
      if (projectile.owner === 'player' && !projectile.remote) hitEmplacements(projectile.position, direction, arrivingDamage(projectile), blast)
      if (blast > 0 && projectile.owner === 'player' && !projectile.remote) splashEnemies(projectile.position, projectile.damage, blast, (body?.userData as { id?: number } | undefined)?.id, creditOf(projectile))
      if (blast > 0 && projectile.splashPlayer && surface !== 'mech') splashPlayer(projectile.position, projectile.damage, blast, projectile.origin)
      if (blast > 0) blastBus.emit({ position: projectile.position.toArray() as Vec3, power: Math.min(1.6, 0.4 + blast / 3), rubble: surface === 'floor', sound: 'explosion' })
      // Un'esplosione investe anche il pilota a piedi, se è vicino: anche quelle del suo mech, non quelle dei compagni.
      if (blast > 0 && !(projectile.remote && projectile.owner === 'player')) blastFoot(projectile.position, projectile.damage, blast)
      if (blast > 0 && !projectile.remote) blastRival(projectile.position, projectile.damage, blast, !projectile.ally)
      if (blast > 0 && !projectile.remote) blastUnits(projectile.position, projectile.damage, blast)
      else if (projectile.owner === 'enemy' && blast <= 0) splinterFoot(projectile.position, projectile.damage)
      // Le fiamme lambiscono quello che toccano: niente scintille, solo fuoco.
      if (projectile.flame) {
        spawnFlames(projectile.position, 2, { radius: 0.5, size: 1.6, rise: 1.2, life: 0.4 })
        return true
      }
      impactBus.emit({
        position: projectile.position.toArray() as Vec3,
        color: projectile.color,
        scale: surface === 'floor' ? 0.9 : impactScale(projectile),
        surface
      })
      return true
    }
    const onTarget = isTargetBody(hit.collider?.parent()?.userData)
    // Il danno va alla baia da cui è partito il colpo, anche se nel frattempo
    // l'operatore ha cambiato postazione.
    if (onTarget) useHangarStore.getState().damageTarget(projectile.bayId, projectile.damage)
    impactBus.emit({
      position: projectile.position.toArray() as Vec3,
      color: projectile.color,
      scale: onTarget ? impactScale(projectile) : 0.8,
      surface: onTarget ? 'target' : 'floor'
    })
    return true
  }

  useFrame((_, delta) => {
    const flying = live.current
    if (flying.length === 0) return
    const { spent } = scratch
    spent.clear()
    let remaining = Math.min(delta, MAX_FRAME_TIME)

    while (remaining > 1e-5) {
      const dt = Math.min(MAX_STEP, remaining)
      remaining -= dt
      for (const projectile of flying) {
        if (!projectile.spent && advance(projectile, dt)) {
          projectile.spent = true
          spent.add(projectile.id)
        }
      }
    }

    for (const projectile of flying) {
      const node = projectile.node
      if (!node) continue
      node.position.copy(projectile.position)
      if (projectile.motion.lengthSq() > 1e-6) {
        node.quaternion.setFromUnitVectors(FORWARD, scratch.direction.copy(projectile.motion).normalize())
      }
    }

    if (spent.size > 0) {
      const done = new Set(spent)
      setProjectiles((current) => current.filter((entry) => !done.has(entry.id)))
    }
  })

  return (
    <>
      <FxShaderKeeper />
      {projectiles.map((projectile) => (
        <Tracer key={projectile.id} projectile={projectile} />
      ))}
      {impacts.map((impact) => (
        <ImpactBurst key={impact.id} impact={impact} onDone={removeImpact} />
      ))}
    </>
  )
}
