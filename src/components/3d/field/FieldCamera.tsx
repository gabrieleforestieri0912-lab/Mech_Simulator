import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { callStrike } from '@/field/support'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { DROP_ALTITUDE, DROP_INSIDE_FROM, ammoMassOf, dropPose, field, fieldLayout, pushMessage, useFieldStore } from '@/field/fieldState'
import { useDestruction } from '@/field/destruction'
import { HARD_LANDING, JUMP, newWalker, stepWalker } from '@/field/footMotion'
import { WALKER_RADIUS, fieldSolids } from '@/field/solids'
import { launchSmoke } from '@/field/smoke'
import { claim } from '@/net/claims'
import { leading } from '@/net/role'
import { watchNext, watched, watching } from '@/field/spectator'
import { EJECTION, EYE_HEIGHT } from '@/field/ejection'
import { toggleAutopilot } from '@/field/autopilot'
import { startBailout, tryBoard } from '@/field/bailout'
import { playerIntegrity } from '@/field/damage'
import { FOOT_PACE, canJump, cycleFootWeapon, footPace, footSlot, melee, pickUp, reloadFoot } from '@/field/infantry'
import { EJECT_THRESHOLD } from '@/field/fieldState'
import { sound } from '@/audio/engine'
import { ejectBus, shakeBus, stepBus } from '@/lib/events'
import type { BayId } from '@/types/mecha'
import { weaponSlotName } from '../MechaModel'
import { useHangarStore } from '@/store/useHangarStore'
import { usePauseStore } from '@/store/usePauseStore'
import { FOV_DEFAULT } from '@/lib/impostazioni'
import { useSettingsStore, type PilotAction } from '@/store/useSettingsStore'
import { clearOfVehicles, fleet } from '@/field/fleet'
import { lockedFoe, toggleLock, velocityOf, visor } from '@/field/visor'
import { rideCamera } from './rideCamera'
import { cockpitFrame } from '@/sim/rig'
import { LOB_ANGLE, gravityScale, lobSpeed } from '@/sim/ballistics'
import { GRAVITY } from '@/sim/suspension'
import { CAMERA_QUERY, PROJECTILE_QUERY } from '../mecha/collision'

/* ============================================================================
 * Camera e comandi in missione
 * Prima persona dal posto di guida (V per la vista esterna), mouse catturato
 * per guardare e mirare, tastiera per la marcia. Il mirino è un raggio dal
 * centro dello schermo: il punto che tocca è dove le armi si orientano.
 * Nessuna correzione: caduta del colpo e vento li compensa il pilota.
 * ========================================================================== */

/** Il campo visivo di bordo lo sceglie il pilota nelle opzioni (60-110, di partenza 68). */
const cockpitFov = (): number => useSettingsStore.getState().fov
/**
 * Gli occhi del pilota seguono lo scafo attraverso un filtro: in pianta stretto e
 * con l'anticipo della velocità (così non restano indietro), in quota più morbido,
 * perché i rimbalzi delle sospensioni a ogni passo non arrivino alla testa. Secondi.
 */
const EYE_FOLLOW = { across: 0.03, up: 0.2 }
/** Oltre questo tempo dall'ultimo passo di fisica non si prolunga più il moto, secondi. */
const MAX_EXTRAPOLATION = 1 / 20
/** Oltre questo salto (un teletrasporto, la fine dello sgancio) gli occhi si rimettono a posto di colpo. */
const EYE_RESET = 4
/** Il passo in cabina: una molla smorzata che scende e torna, non un colpo. Rad/s e smorzamento. */
const STEP_SPRING = { omega: 11, damping: 0.75 }
const MAX_AIM_RANGE = 900
const LOOK_SENSITIVITY = 0.0022
const LOOK_YAW_LIMIT = 1.9
/** Secondi dopo il rilascio di A/D in cui la vista resta solidale allo scafo. */
const KEY_TURN_SETTLE = 1
/** La cabina è chiusa sopra la testa: in alto si guarda solo fin dove arriva il parabrezza. */
const LOOK_PITCH: [number, number] = [-0.55, 0.5]
const MISSION_FAR = 900
/** Durante l'espulsione si guarda quasi in verticale, in su e in giù. */
const EJECT_PITCH = 1.4
/** A piedi: aria fra il pilota e un muro, unità: il raggio con cui urta i solidi della mappa. */
const FOOT_GAP = WALKER_RADIUS
/** A piedi, mirando con l'arma alla spalla: campo stretto, in proporzione a quello scelto (46 su 68). */
const aimFov = (): number => (useSettingsStore.getState().fov * 46) / FOV_DEFAULT
/** Ondeggiare della testa a piedi: passi al secondo e ampiezza, unità. */
const FOOT_BOB = { rate: 9, size: 0.012 }
/** Punto più vicino disegnato a piedi in prima persona, unità: mani e arma stanno a due palmi dagli occhi. */
const NEAR_FOOT = 0.045
/** Terza persona a piedi: quanto dietro, di lato e sopra gli occhi sta la camera, unità. */
/** Quanto si allontana la camera mentre il pilota sale su un mezzo o ne scende, unità. */
const BOARD_CHASE = { car: 1.3, tank: 2.8, jet: 3.6 }
/** Sotto la vela: la camera dal razzo alla vela aperta, unità. */
const CHUTE_CHASE = { near: 2.2, far: 5.2 }
const FOOT_CHASE = { back: 1.1, side: 0.25, up: 0.18 }

/** Le frecce valgono sempre, oltre ai tasti scelti nelle opzioni. */
const ARROWS: Partial<Record<PilotAction, string>> = { forward: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

/* Gamepad con la disposizione standard del browser (Xbox, PlayStation). */
const PAD = { repair: 0, eject: 1, smoke: 2, view: 3, previous: 4, next: 5, fireAll: 6, fire: 7, options: 9, jump: 10, lock: 11 } as const
const STICK_DEADZONE = 0.16
/** Velocità dello sguardo con la levetta a fondo corsa, rad/s. */
const STICK_LOOK = 2.2

function stick(value = 0): number {
  const size = Math.abs(value)
  return size < STICK_DEADZONE ? 0 : (Math.sign(value) * (size - STICK_DEADZONE)) / (1 - STICK_DEADZONE)
}

function turnLook(yaw: number, rawPitch: number): void {
  // Asse verticale invertito: su il mouse o la levetta, giù lo sguardo.
  const pitch = useSettingsStore.getState().invertY ? -rawPitch : rawPitch
  if (field.eject.active || field.foot.active) {
    // Appeso al paracadute il pilota si guarda attorno liberamente: giù il mech, su la calotta.
    field.look.yaw = Math.atan2(Math.sin(field.look.yaw - yaw), Math.cos(field.look.yaw - yaw))
    field.look.pitch = THREE.MathUtils.clamp(field.look.pitch - pitch, -EJECT_PITCH, EJECT_PITCH)
    return
  }
  field.look.yaw = THREE.MathUtils.clamp(field.look.yaw - yaw, -LOOK_YAW_LIMIT, LOOK_YAW_LIMIT)
  field.look.pitch = THREE.MathUtils.clamp(field.look.pitch - pitch, LOOK_PITCH[0], LOOK_PITCH[1])
}

/** Salva di fumogeni davanti al mech, nella direzione dello sguardo. */
function popSmoke(): void {
  const { player } = field
  if (useFieldStore.getState().phase !== 'combat') return
  if (player.smokeCharges <= 0) {
    pushMessage('Fumogeni finiti: si ricaricano ai depositi', 'warning')
    return
  }
  player.smokeCharges -= 1
  field.stats.smoke += 1
  const bearing = player.heading + field.look.yaw
  // In squadra la cortina la apre chi conduce la battaglia: deve accecare gli ostili, uguale per tutti.
  if (leading()) launchSmoke(field.smoke, player.position, bearing, field.time)
  else claim({ k: 'smoke', at: [player.position.x - field.centre.x, 0, player.position.z - field.centre.z], bearing })
  sound.smoke([player.position.x, 4, player.position.z])
}

/** Secondi per passare dal posto di guida alle spalle del mech, e ritorno. */
const VIEW_SECONDS = 0.45
/** Vista esterna: spostata sulla destra, così il mech non copre il mirino. */
const SHOULDER = 2.6
/** Aria fra la camera e il muro che ha dietro, metri. */
const WALL_GAP = 0.8
/** Prontezza con cui la camera segue un compagno, al secondo. */
const SPECTATE_EASE = 9

/**
 * Secondi di volo dei colpi delle armi scelte fino a `distance`, per l'anticipo: quelli
 * dell'arma più lenta, che è quella che sbaglia di più. I razzi a parabola volano a lungo.
 */
function leadTime(distance: number): number {
  const times = field.player.weapons
    .filter((state) => !state.ejected && !state.melted && state.weapon.weaponClass !== 'melee' && state.weapon.weaponClass !== 'shield' && (field.selection === 'all' || state.mount === field.selection))
    .map(({ weapon }) => {
      if (weapon.arc) return distance / (lobSpeed(distance, 0, GRAVITY * gravityScale(weapon)) * Math.cos(LOB_ANGLE))
      return weapon.projectileSpeed > 0 ? distance / weapon.projectileSpeed : 0
    })
  return times.length ? Math.max(...times) : 0
}

/** Arma successiva o precedente: tutte, poi una per volta. */
function cycleWeapon(step: number): void {
  const choices = ['all' as const, ...field.player.weapons.filter((state) => !state.ejected).map((state) => state.mount)]
  field.selection = choices[(Math.max(0, choices.indexOf(field.selection)) + step + choices.length) % choices.length]
}

/** Oltre questa velocità di virata, rad/s, è un salto di posizione e non un giro. */
const MAX_TURN_RATE = 4

/** Da un angolo all'altro per la strada corta. */
function angleBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function FieldCamera() {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const { world, rapier } = useRapier()
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const activeBay = useHangarStore((state) => state.activeBay)
  const pressed = useRef(new Set<string>())
  /** Tasti del gamepad premuti al fotogramma prima, e se stava comandando lui. */
  const pad = useRef({ held: new Set<number>(), driving: false })
  const saved = useRef<{ fov: number; far: number; near: number } | null>(null)
  const shake = useRef(0)
  /** Tasti di marcia premuti: vanno al mech o, sceso a terra, al pilota. */
  const walk = useRef({ forward: 0, strafe: 0, turn: 0, brake: false })
  /** Fase del passo a piedi, per l'ondeggiare della testa. */
  const footStep = useRef(0)
  /** Errore attuale del telemetro: cambia qualche volta al secondo, entro la precisione del modulo. */
  const rangeError = useRef({ value: 0, at: 0 })
  const scratch = useMemo(
    () => ({
      ray: new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
      hull: new THREE.Quaternion(),
      look: new THREE.Quaternion(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
      eye: new THREE.Vector3(),
      forward: new THREE.Vector3(),
      drop: new THREE.Vector3(),
      base: new THREE.Vector3(),
      pit: new THREE.Vector3(),
      pivot: new THREE.Vector3(),
      tilt: new THREE.Quaternion(),
      walker: newWalker()
    }),
    [rapier]
  )

  // Ottica di bordo: campo largo e lontananza della mappa, ripristinati all'uscita.
  useEffect(() => {
    if (!testing) return
    rangeError.current = { value: 0, at: -Infinity }
    visor.camera = camera as THREE.PerspectiveCamera
    saved.current = { fov: camera.fov, far: camera.far, near: camera.near }
    camera.fov = cockpitFov()
    camera.far = MISSION_FAR
    camera.updateProjectionMatrix()
    return () => {
      visor.camera = null
      field.cabin.active = false
      if (saved.current) {
        camera.fov = saved.current.fov
        camera.far = saved.current.far
        camera.near = saved.current.near
        camera.updateProjectionMatrix()
      }
      if (document.pointerLockElement) document.exitPointerLock()
    }
  }, [testing, camera])

  useEffect(() => shakeBus.on((amount) => (shake.current = Math.max(shake.current, amount))), [])
  // Ogni passo si sente in cabina: una spinta verso il basso su una molla, più forte per un mech pesante.
  const bob = useRef({ dip: 0, rate: 0, phase: 0 })
  /** Posizione filtrata dello scafo, da cui partono gli occhi. */
  const smoothed = useRef({ at: new THREE.Vector3(), primed: false })
  /** Ultimo passo di fisica visto: dove era lo scafo e quando, per prolungarne il moto fino al fotogramma. */
  const stepped = useRef({ position: new THREE.Vector3(), heading: 0, turnRate: 0, at: 0 })
  const lastHeading = useRef(0)
  /** Quanto la camera è uscita dalla cabina, 0-1. */
  const out = useRef(0)
  /** Inquadratura del compagno seguito: raggiunge il nuovo in poco meno di mezzo secondo. */
  const spectate = useRef({ on: false, at: new THREE.Vector3(), heading: 0 })
  useEffect(() => stepBus.on((step) => (bob.current.rate -= 0.45 + Math.min(0.5, step.tons / 100))), [])

  // Comandi: tastiera per la marcia, mouse catturato per lo sguardo e il grilletto.
  useEffect(() => {
    if (!testing) return
    const canvas = gl.domElement
    const update = () => {
      const { bindings } = useSettingsStore.getState()
      const has = (action: PilotAction) => pressed.current.has(bindings[action]) || pressed.current.has(ARROWS[action] ?? '')
      walk.current.forward = (has('forward') ? 1 : 0) - (has('back') ? 1 : 0)
      walk.current.strafe = (has('strafeLeft') ? 1 : 0) - (has('strafeRight') ? 1 : 0)
      walk.current.turn = (has('left') ? 1 : 0) - (has('right') ? 1 : 0)
      walk.current.brake = has('jump')
      // Sotto la vela gli stessi tasti sono i freni e le bretelle.
      field.eject.input.steer = THREE.MathUtils.clamp(walk.current.strafe + walk.current.turn, -1, 1)
      field.eject.input.flare = has('back') || has('jump') ? 1 : 0
      field.eject.input.dive = has('forward') ? 1 : 0
      field.foot.sprint = sprintHeld() && walk.current.forward > 0 && field.foot.stamina > 5
      // Il mech lo comanda il pilota automatico: i tasti di marcia servono al pilota a piedi.
      if (field.autopilot) return
      field.input.forward = walk.current.forward
      field.input.strafe = walk.current.strafe
      field.input.turn = (has('left') ? 1 : 0) - (has('right') ? 1 : 0)
      field.input.fireAll = has('fireAll')
      field.input.repair = has('repair')
    }
    /** A piedi: Maiusc tenuto per scattare, solo andando avanti. */
    const sprintHeld = () => pressed.current.has('ShiftLeft') || pressed.current.has('ShiftRight')
    const down = (event: KeyboardEvent) => {
      const { open, bindings } = useSettingsStore.getState()
      if (event.target instanceof HTMLInputElement || open || usePauseStore.getState().view) return
      if (watching()) {
        if (event.code === 'ArrowRight') watchNext(1)
        if (event.code === 'ArrowLeft') watchNext(-1)
        return
      }
      pressed.current.add(event.code)
      const riding = fleet.ride !== null
      const onFoot = field.foot.active && !riding
      if (event.code === bindings.view && !event.repeat) useFieldStore.getState().toggleView()
      // A piedi alcuni tasti del mech cambiano compito: C si accuccia, E raccoglie, F colpisce di mano, I apre lo zaino.
      if (event.code === bindings.smoke && !event.repeat) {
        if (onFoot) field.foot.crouch = !field.foot.crouch
        else if (!riding) popSmoke()
      }
      if (event.code === bindings.eject && !event.repeat && !onFoot && !riding) ejectSelected(scene, activeBay)
      // A piedi il salto è del pilota (altezza, gravità e fiato suoi), non del mech che ha lasciato.
      if (event.code === bindings.jump && !event.repeat) {
        if (onFoot) field.foot.jump = true
        else if (!riding) field.input.jump = true
      }
      if (event.code === bindings.lock && !event.repeat) {
        // A piedi lo stesso tasto raccoglie, se c'è qualcosa ai suoi piedi.
        if (!onFoot || !pickUp()) toggleLock(camera)
      }
      if (event.code === bindings.fireAll && !event.repeat && onFoot) melee()
      if (event.code === 'KeyI' && !event.repeat && field.foot.active) {
        field.foot.bagOpen = !field.foot.bagOpen
        sound.uiClick(field.foot.bagOpen ? 'open' : 'close')
        // Lo zaino si usa col mouse: il puntatore torna libero.
        if (field.foot.bagOpen && document.pointerLockElement) document.exitPointerLock()
      }
      if (event.code === bindings.strike && !event.repeat) callStrike()
      if (event.code === bindings.autopilot && !event.repeat) toggleAutopilot()
      // A piedi il tasto della riparazione cambia il caricatore dell'arma impugnata.
      if (event.code === bindings.repair && !event.repeat && onFoot) reloadFoot()
      if (event.code === bindings.bailout && !event.repeat) {
        if (field.foot.active) tryBoard(playerIntegrity() > EJECT_THRESHOLD)
        else startBailout()
      }
      // Solo i tasti numerici: la barra spaziatrice varrebbe 0 con Number(' ').
      const digit = event.code.startsWith('Digit') ? Number(event.code.slice(5)) : -1
      // Alla guida 1 e 2 scelgono l'arma del mezzo; a piedi i numeri scelgono armi e oggetti dello zaino.
      if (riding) {
        if (digit === 1 || digit === 2) fleet.second = digit === 2
      } else if (onFoot && digit >= 1 && !event.repeat) footSlot(digit)
      else if (digit >= 0 && digit <= 4) {
        const weapons = field.player.weapons
        field.selection = digit === 0 || !weapons[digit - 1] ? 'all' : weapons[digit - 1].mount
      }
      update()
    }
    const up = (event: KeyboardEvent) => {
      pressed.current.delete(event.code)
      update()
    }
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return
      const speed = LOOK_SENSITIVITY * useSettingsStore.getState().sensitivity
      turnLook(event.movementX * speed, event.movementY * speed)
    }
    const press = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) {
        // Dopo Esc il browser rifiuta un nuovo aggancio per circa un secondo: non è un errore, basta un altro clic.
        const chiesto = canvas.requestPointerLock() as unknown as Promise<void> | undefined
        chiesto?.catch(() => undefined)
        return
      }
      if (watching()) {
        watchNext(event.button === 2 ? -1 : 1)
        return
      }
      if (event.button === 0) {
        if (field.foot.active) field.foot.trigger = true
        else field.input.trigger = true
      }
      if (event.button === 2 && !field.foot.active) toggleLock(camera)
      // A piedi il tasto destro porta l'arma alla spalla, finché lo si tiene.
      if (event.button === 2 && field.foot.active) field.foot.aiming = true
    }
    const wheel = (event: WheelEvent) => {
      if (document.pointerLockElement !== canvas || !field.foot.active) return
      if (fleet.ride) {
        fleet.second = !fleet.second
        return
      }
      cycleFootWeapon(event.deltaY > 0 ? 1 : -1)
    }
    // Il tasto destro aggancia: niente menu del browser.
    const menu = (event: MouseEvent) => event.preventDefault()
    const release = (event: MouseEvent) => {
      if (event.button === 0) {
        field.input.trigger = false
        field.foot.trigger = false
      }
      if (event.button === 2) field.foot.aiming = false
    }
    const blur = () => {
      pressed.current.clear()
      field.input.trigger = false
      field.foot.trigger = false
      field.foot.aiming = false
      update()
    }
    window.addEventListener('keydown', down)
    canvas.addEventListener('wheel', wheel, { passive: true })
    window.addEventListener('keyup', up)
    window.addEventListener('mousemove', move)
    canvas.addEventListener('mousedown', press)
    canvas.addEventListener('contextmenu', menu)
    window.addEventListener('mouseup', release)
    window.addEventListener('blur', blur)
    // In pausa il rilascio dei tasti può andare perso: si riparte da fermi.
    const offPause = useSettingsStore.subscribe((state, before) => state.open && !before.open && blur())
    const offMenu = usePauseStore.subscribe((state, before) => state.view && !before.view && blur())
    return () => {
      window.removeEventListener('keydown', down)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousemove', move)
      canvas.removeEventListener('mousedown', press)
      canvas.removeEventListener('contextmenu', menu)
      window.removeEventListener('mouseup', release)
      window.removeEventListener('blur', blur)
      offPause()
      offMenu()
      blur()
    }
  }, [testing, gl, scene, activeBay, camera])

  /** Legge il gamepad. Scrive i comandi solo mentre lo si usa: altrimenti comanda la tastiera. */
  const readPad = (delta: number): void => {
    if (usePauseStore.getState().view) return
    const device = navigator.getGamepads().find((entry) => entry?.connected && entry.mapping === 'standard')
    if (!device) return
    const held = (button: number) => device.buttons[button]?.pressed ?? false
    const tapped = (button: number) => held(button) && !pad.current.held.has(button)
    if (tapped(PAD.view)) useFieldStore.getState().toggleView()
    if (tapped(PAD.smoke)) popSmoke()
    if (tapped(PAD.eject)) ejectSelected(scene, activeBay)
    if (tapped(PAD.previous)) cycleWeapon(-1)
    if (tapped(PAD.next)) cycleWeapon(1)
    if (tapped(PAD.options)) useSettingsStore.getState().setOpen(true)
    if (tapped(PAD.jump)) {
      if (field.foot.active) field.foot.jump = true
      else field.input.jump = true
    }
    if (tapped(PAD.lock)) toggleLock(camera)
    pad.current.held = new Set(device.buttons.flatMap((button, index) => (button.pressed ? [index] : [])))

    const look = STICK_LOOK * useSettingsStore.getState().sensitivity * delta
    turnLook(stick(device.axes[2]) * look, stick(device.axes[3]) * look)
    const forward = -stick(device.axes[1])
    // La levetta sinistra sposta: avanti e indietro, e di lato. Si gira con lo sguardo.
    const strafe = -stick(device.axes[0])
    const turn = 0
    if (field.eject.flight && (forward !== 0 || strafe !== 0 || held(PAD.jump) || pad.current.driving)) {
      field.eject.input = { steer: strafe, flare: held(PAD.jump) ? 1 : Math.max(0, -forward), dive: Math.max(0, forward) }
      pad.current.driving = forward !== 0 || strafe !== 0 || held(PAD.jump)
      return
    }
    const driving = forward !== 0 || strafe !== 0 || held(PAD.fire) || held(PAD.fireAll) || held(PAD.repair)
    if (fleet.ride) {
      if (driving || pad.current.driving || held(PAD.jump)) {
        Object.assign(walk.current, { forward, strafe, turn: 0, brake: held(PAD.jump) })
        field.foot.trigger = held(PAD.fire)
        field.foot.aiming = held(PAD.fireAll)
      }
      pad.current.driving = driving || held(PAD.jump)
      return
    }
    // Un fotogramma in più dopo il rilascio riporta tutto a zero.
    if (driving || pad.current.driving) field.input = { forward, strafe, turn, trigger: held(PAD.fire), fireAll: held(PAD.fireAll), repair: held(PAD.repair), jump: field.input.jump }
    pad.current.driving = driving
  }

  useFrame((_, delta) => {
    if (!testing) return
    readPad(Math.min(delta, 0.1))
    const phase = useFieldStore.getState().phase
    const { hull, look, euler, eye, forward, ray, pit, pivot } = scratch
    const rig = field.playerRig
    const layout = getBayLayout(activeBay)

    const dropping = phase === 'drop'
    field.cabin.active = false
    if (watching()) {
      if (Math.abs(camera.fov - cockpitFov()) > 0.05) {
        camera.fov = cockpitFov()
        camera.updateProjectionMatrix()
      }
      const mate = watched()
      // Rimasti senza compagni la camera resta dov'è.
      if (!mate) return
      if (!spectate.current.on) spectate.current = { on: true, at: mate.at.clone(), heading: mate.heading }
      const view = spectate.current
      const ease = 1 - Math.exp(-delta * SPECTATE_EASE)
      view.at.lerp(mate.at, ease)
      view.heading += Math.atan2(Math.sin(mate.heading - view.heading), Math.cos(mate.heading - view.heading)) * ease
      const back = mate.onFoot ? FOOT_CHASE.back * 2 : 15 * mate.scale
      euler.set(0, view.heading + field.look.yaw, 0)
      forward.set(0, 0, 1).applyEuler(euler)
      pivot.copy(view.at)
      eye.copy(pivot).addScaledVector(forward, -back * Math.cos(field.look.pitch * 0.6))
      eye.y = Math.max(mate.onFoot ? 0.4 : 1.2, eye.y + back * 0.28 - Math.sin(field.look.pitch) * back * 0.55)
      const reach = eye.distanceTo(pivot)
      ray.origin.x = pivot.x
      ray.origin.y = pivot.y
      ray.origin.z = pivot.z
      ray.dir.x = (eye.x - pivot.x) / reach
      ray.dir.y = (eye.y - pivot.y) / reach
      ray.dir.z = (eye.z - pivot.z) / reach
      const gap = mate.onFoot ? 0.15 : WALL_GAP
      const wall = world.castRay(ray, reach + gap, true, undefined, CAMERA_QUERY)
      if (wall) eye.lerpVectors(pivot, eye, Math.max(0.15, (wall.timeOfImpact - gap) / reach))
      camera.position.copy(eye)
      camera.lookAt(pivot)
      return
    }
    spectate.current.on = false
    if (fleet.ride && field.foot.active && field.foot.hp > 0) {
      const { forward: ahead, strafe, turn, brake } = walk.current
      shake.current = Math.max(0, shake.current - delta * 2.4)
      rideCamera(fleet.ride, { forward: ahead, steer: THREE.MathUtils.clamp(strafe + turn, -1, 1), brake }, camera, world, ray, cockpitFov(), shake.current, delta)
      out.current = 1
      return
    }
    // A piedi, dagli occhi, si vedono le proprie braccia: il piano vicino si accosta. Altrimenti torna al suo posto.
    const near = field.foot.active && field.view === 'cockpit' ? NEAR_FOOT : (saved.current?.near ?? camera.near)
    if (camera.near !== near) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
    if (field.foot.active) {
      // A piedi: occhi a un metro e sessantacinque, corsa nella direzione dello sguardo, i muri fermano.
      const { foot } = field
      const heading = foot.heading + field.look.yaw
      const sin = Math.sin(heading)
      const cos = Math.cos(heading)
      const along = walk.current.forward
      const across = walk.current.strafe
      // Ferito a terra, medicandosi o salendo su un mech non si cammina.
      const still = foot.hp <= 0 || foot.action.kind === 'climb' || foot.action.kind === 'heal' || foot.action.kind === 'plate'
      const length = still ? 0 : Math.hypot(along, across)
      const pace = footPace()
      foot.speed = length > 0 ? pace : 0
      foot.stride.along = length > 0 ? along / length : 0
      foot.stride.across = length > 0 ? across / length : 0
      // Salita su un mech: la quota la comanda l'arrampicata, non i piedi.
      if (foot.action.kind === 'climb') {
        foot.vy = 0
        foot.grounded = true
        foot.jump = false
      } else {
        // I palazzi, le auto, i tralicci, le casse: i solidi della mappa fermano il corpo e lo fanno scivolare lungo il bordo.
        // Il raggio fisico resta per ciò che non sta nell'elenco (la piattaforma, la pista).
        const walker = scratch.walker
        const step = Math.min(delta, 0.1)
        const cx = field.centre.x
        const cz = field.centre.z
        walker.x = foot.position.x - cx
        walker.z = foot.position.z - cz
        walker.y = foot.position.y
        walker.vy = foot.vy
        walker.grounded = foot.grounded
        const dx = length > 0 ? ((along * sin + across * cos) / length) * pace * step : 0
        const dz = length > 0 ? ((along * cos - across * sin) / length) * pace * step : 0
        const jumping = foot.jump && canJump(foot)
        foot.jump = false
        const event = stepWalker(walker, fieldSolids(fieldLayout()), dx, dz, jumping, step, useDestruction.getState().down)
        clearOfVehicles(walker)
        let nextX = walker.x + cx
        let nextZ = walker.z + cz
        const reach = Math.hypot(nextX - foot.position.x, nextZ - foot.position.z)
        if (reach > 1e-6) {
          ray.origin.x = foot.position.x
          ray.origin.y = foot.position.y + EYE_HEIGHT * 0.5
          ray.origin.z = foot.position.z
          ray.dir.x = (nextX - foot.position.x) / reach
          ray.dir.y = 0
          ray.dir.z = (nextZ - foot.position.z) / reach
          if (world.castRay(ray, reach + FOOT_GAP, true, undefined, CAMERA_QUERY)) {
            nextX = foot.position.x
            nextZ = foot.position.z
          }
        }
        foot.position.set(nextX, walker.y, nextZ)
        foot.vy = walker.vy
        foot.grounded = walker.grounded
        if (event === 'jump') {
          foot.stamina -= JUMP.stamina
          foot.jumpedAt = field.time
          sound.footstepFoot([foot.position.x, foot.position.y, foot.position.z], true)
        } else if (event === 'land') {
          foot.impact = walker.impact
          foot.landedAt = field.time
          sound.footstepFoot([foot.position.x, foot.position.y, foot.position.z], walker.impact > HARD_LANDING)
        }
      }
      const before = Math.floor(footStep.current / Math.PI)
      // In aria non si cammina: l'ondeggio e i passi si fermano.
      footStep.current += length > 0 && foot.grounded ? delta * FOOT_BOB.rate * (pace / FOOT_PACE.run) : 0
      // Ogni mezzo periodo dell'ondeggio è un passo: lo si sente.
      if (Math.floor(footStep.current / Math.PI) !== before) sound.footstepFoot([foot.position.x, foot.position.y, foot.position.z], foot.sprint)
      euler.set(field.look.pitch, heading + Math.PI, 0)
      camera.quaternion.setFromEuler(euler)
      // Occhi più bassi accucciati; sulla scaletta di un mech salgono con lui.
      const eyes = foot.position.y + EYE_HEIGHT * (foot.crouch ? 0.62 : 1) + (foot.hp <= 0 ? -EYE_HEIGHT * 0.75 : 0)
      if (field.view === 'cockpit') {
        camera.position.set(foot.position.x, eyes + (foot.grounded ? Math.abs(Math.sin(footStep.current)) * FOOT_BOB.size : 0), foot.position.z)
      } else {
        // Terza persona: alle spalle del pilota, un po' a destra e più in alto. Salendo su un mezzo si allontana, per vederlo intero.
        const { boarding } = fleet
        const wide = boarding ? BOARD_CHASE[boarding.vehicle.kind] * Math.min(1, (field.time - boarding.at) / 0.7, boarding.leaving ? (boarding.until - field.time) / 0.7 : 1) : 0
        const back = FOOT_CHASE.back + Math.max(0, wide)
        const side = FOOT_CHASE.side + Math.max(0, wide) * 0.5
        camera.position.set(foot.position.x - sin * back - cos * side, eyes + FOOT_CHASE.up + Math.max(0, wide) * 0.28, foot.position.z - cos * back + sin * side)
      }
      // Con l'arma alla spalla il campo si stringe.
      const fov = foot.aiming && foot.weapon !== 'knife' ? aimFov() : cockpitFov()
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * Math.min(1, delta * 14)
        camera.updateProjectionMatrix()
      }
      out.current = 1
      return
    }
    // Fuori dal pilota a piedi il campo torna quello di bordo, anche se si mirava.
    if (Math.abs(camera.fov - cockpitFov()) > 0.05) {
      camera.fov = cockpitFov()
      camera.updateProjectionMatrix()
    }
    if (field.eject.active) {
      // Espulsione: gli occhi sono quelli del pilota, sul seggiolino, sotto il paracadute, al verricello.
      const { eject } = field
      const { flight } = eject
      camera.position.copy(eject.pilot)
      euler.set(field.look.pitch, eject.heading + field.look.yaw + Math.PI, 0)
      camera.quaternion.setFromEuler(euler)
      if (flight && field.view !== 'cockpit') {
        // Da fuori: dietro al pilota, abbastanza lontano da vedere anche la vela.
        forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
        const back = CHUTE_CHASE.near + (CHUTE_CHASE.far - CHUTE_CHASE.near) * eject.chute
        camera.position.addScaledVector(forward, -back)
        camera.position.y = Math.max(0.4, camera.position.y + back * 0.16)
        out.current = 1
        return
      }
      // Dai suoi occhi: la testa pende con il corpo, ma il collo ne raddrizza più di metà.
      if (flight) camera.quaternion.premultiply(scratch.tilt.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, scratch.eye.copy(flight.up).lerp(THREE.Object3D.DEFAULT_UP, 0.6).normalize()))
      const t = field.time - eject.at
      // Il razzo scuote forte, il paracadute dondola, il verricello tira a strappi.
      const rattle = eject.stage === 'rocket' ? 0.05 * (1 - t / EJECTION.rocket) + 0.012 : eject.stage === 'winch' ? 0.006 : 0
      if (rattle > 0) {
        camera.rotateX((Math.random() - 0.5) * rattle)
        camera.rotateZ((Math.random() - 0.5) * rattle)
      }
      if (eject.stage === 'chute' && !flight) camera.rotateZ(Math.sin(t * 0.9) * 0.05)
      out.current = 1
      return
    }
    if (!rig || (dropping && (field.view !== 'cockpit' || field.drop.progress < DROP_INSIDE_FROM))) {
      // Sgancio: inquadratura esterna, di lato, sul mecha appeso e sull'elicottero.
      const pose = dropPose(field.drop.progress, layout.yaw, scratch.drop)
      const target = eye.set(layout.position[0] + pose.x, pose.y + 6, layout.position[2] + pose.z)
      camera.position.set(target.x + Math.cos(layout.yaw) * 34, Math.max(6, target.y + 4), target.z - Math.sin(layout.yaw) * 34 + 10)
      camera.lookAt(target.x, target.y + Math.min(8, DROP_ALTITUDE * 0.1), target.z)
      lastHeading.current = layout.yaw
      out.current = field.view === 'cockpit' ? 0 : 1
      return
    }
    // Appeso ai cavi: gli occhi scendono con il mech, che non è ancora un corpo fisico.
    const base = scratch.base.copy(field.player.position)
    if (dropping) {
      dropPose(field.drop.progress, layout.yaw, scratch.drop)
      base.set(layout.position[0] + scratch.drop.x, PLATFORM_TOP - (rig.suspension?.staticSag ?? 0) + scratch.drop.y, layout.position[2] + scratch.drop.z)
    }
    // Il corpo fisico avanza a passi di 1/60 s: a ogni fotogramma ne fa zero, uno o due. Dall'ultimo
    // passo si prolunga il moto con la sua velocità fino a questo istante, così l'avanzata è continua.
    const now = performance.now() / 1000
    const step = stepped.current
    if (!step.position.equals(field.player.position) || step.heading !== field.player.heading) {
      const turn = angleBetween(step.heading, field.player.heading)
      const since = now - step.at
      // Anche la virata: oltre i 60 fps la vista girerebbe a scatti, un fotogramma sì e uno no.
      step.turnRate = since > 0 && since < 0.1 ? THREE.MathUtils.clamp((turn * 60) / Math.max(1, Math.round(since * 60)), -MAX_TURN_RATE, MAX_TURN_RATE) : 0
      step.position.copy(field.player.position)
      step.heading = field.player.heading
      step.at = now
    }
    const facing = field.player.heading + (dropping ? 0 : step.turnRate * Math.min(now - step.at, MAX_EXTRAPOLATION))
    if (!dropping) base.addScaledVector(field.player.velocity, Math.min(now - step.at, MAX_EXTRAPOLATION))
    // In quota gli occhi seguono filtrati: i rimbalzi delle sospensioni non arrivano alla testa.
    const follow = smoothed.current
    if (dropping || !follow.primed || follow.at.distanceTo(base) > EYE_RESET) {
      follow.at.copy(base)
      follow.primed = !dropping
    } else {
      const across = 1 - Math.exp(-delta / EYE_FOLLOW.across)
      const up = 1 - Math.exp(-delta / EYE_FOLLOW.up)
      const lead = field.player.velocity
      // L'anticipo della velocità compensa il ritardo del filtro: a passo costante gli occhi non restano indietro.
      follow.at.x += (base.x + lead.x * EYE_FOLLOW.across - follow.at.x) * across
      follow.at.z += (base.z + lead.z * EYE_FOLLOW.across - follow.at.z) * across
      follow.at.y += (base.y - follow.at.y) * up
    }
    base.copy(follow.at)

    // Lo sguardo è fermo nel mondo mentre il mech si gira verso di lui: la rotazione dello scafo
    // si toglie dallo scarto. Con A/D invece la vista gira insieme al mech.
    const turned = angleBetween(lastHeading.current, facing)
    lastHeading.current = facing
    // Dopo una virata con A/D lo scafo gira ancora un po' per inerzia: la vista lo segue,
    // altrimenti quel residuo diventerebbe uno scarto e il mech virerebbe al contrario.
    if (field.input.turn !== 0) field.look.holdUntil = field.time + KEY_TURN_SETTLE
    const following = field.input.turn === 0 && field.time >= field.look.holdUntil
    if (following && Math.abs(turned) < 0.5) field.look.yaw = THREE.MathUtils.clamp(field.look.yaw - turned, -LOOK_YAW_LIMIT, LOOK_YAW_LIMIT)
    hull.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, facing)
    const ejecting = phase === 'ejecting' || phase === 'over'
    out.current = THREE.MathUtils.clamp(out.current + (field.view === 'cockpit' && !ejecting ? -1 : 1) * (delta / VIEW_SECONDS), 0, 1)
    const outside = THREE.MathUtils.smoothstep(out.current, 0, 1)
    // Posto di guida: sopra il muso, guardando avanti lungo lo scafo.
    const seat = cockpitFrame(rig.hull)
    pit.set(seat.position[0], seat.position[1] + seat.rise * 0.62, seat.position[2] + seat.length * 0.18).applyQuaternion(hull).add(base)
    /** Quanto sta indietro la camera rispetto al mech: il mirino comincia davanti a lui, non sui muri alle spalle. */
    let behind = 0
    if (outside === 0) {
      eye.copy(pit)
      field.cabin.active = true
      field.cabin.position.copy(eye)
      field.cabin.heading = facing
    } else {
      // Vista esterna: alle spalle, di lato e in alto, nella direzione dello sguardo. Guardando in basso sale.
      const scale = rig.scale
      const back = ejecting ? 24 : 13.5 * scale
      euler.set(0, facing + field.look.yaw, 0)
      forward.set(0, 0, 1).applyEuler(euler)
      pivot.copy(base).setY(base.y + rig.hull.centerY + 1.2 * scale)
      eye.copy(pivot).addScaledVector(forward, -back * Math.cos(field.look.pitch * 0.6))
      eye.x -= forward.z * (ejecting ? 0 : SHOULDER * scale)
      eye.z += forward.x * (ejecting ? 0 : SHOULDER * scale)
      eye.y = Math.max(1.2, eye.y + (ejecting ? 14 : 3.4) * scale - Math.sin(field.look.pitch) * back * 0.55)
      // Un palazzo dietro il mech spinge la camera avanti invece di finirle davanti.
      const reach = eye.distanceTo(pivot)
      ray.origin.x = pivot.x
      ray.origin.y = pivot.y
      ray.origin.z = pivot.z
      ray.dir.x = (eye.x - pivot.x) / reach
      ray.dir.y = (eye.y - pivot.y) / reach
      ray.dir.z = (eye.z - pivot.z) / reach
      const wall = world.castRay(ray, reach + WALL_GAP, true, undefined, CAMERA_QUERY)
      if (wall) eye.lerpVectors(pivot, eye, Math.max(0.15, (wall.timeOfImpact - WALL_GAP) / reach))
      eye.lerpVectors(pit, eye, outside)
      behind = Math.max(0, (base.x - eye.x) * forward.x + (base.z - eye.z) * forward.z)
    }
    // Sobbalzo del passo e ondeggiare della marcia, solo in cabina.
    const walking = Math.min(1, field.player.speed / 4)
    bob.current.phase += delta * (2.2 + walking * 3)
    // Molla smorzata, integrata a piccoli passi: anche un fotogramma lungo resta stabile.
    for (let left = Math.min(delta, 0.1); left > 1e-5; left -= 1 / 240) {
      const dt = Math.min(left, 1 / 240)
      const { omega, damping } = STEP_SPRING
      bob.current.rate += (-omega * omega * bob.current.dip - 2 * damping * omega * bob.current.rate) * dt
      bob.current.dip += bob.current.rate * dt
    }
    // Picco di 10-25 cm reali: si sente il peso del passo senza che la vista salti.
    if (field.view === 'cockpit' && !ejecting) eye.y += bob.current.dip * 1.5 * rig.scale
    camera.position.copy(eye)
    // Sotto l'elicottero la testa segue il dondolio del carico.
    const sway = field.view === 'cockpit' && !ejecting ? Math.sin(bob.current.phase) * (dropping ? 0.018 : 0.012 * walking) : 0
    euler.set(field.look.pitch + Math.abs(sway) * 0.4, facing + field.look.yaw + Math.PI, 0)
    look.setFromEuler(euler)
    camera.quaternion.copy(look)
    if (sway !== 0) camera.rotateZ(sway)
    if (outside > 0) camera.rotateX((ejecting ? -0.3 : -0.07) * outside)

    // Scossoni di colpi e passi.
    if (shake.current > 0) {
      shake.current = Math.max(0, shake.current - delta * 2.4)
      const amount = shake.current * shake.current * 0.05
      camera.rotateX((Math.random() - 0.5) * amount)
      camera.rotateY((Math.random() - 0.5) * amount)
    }

    // Col pilota automatico il punto mirato lo sceglie lui.
    if (field.autopilot) return
    // Mirino: dove tocca il raggio dal centro dello schermo.
    camera.getWorldDirection(forward)
    eye.addScaledVector(forward, behind)
    ray.origin.x = eye.x
    ray.origin.y = eye.y
    ray.origin.z = eye.z
    ray.dir.x = forward.x
    ray.dir.y = forward.y
    ray.dir.z = forward.z
    const hit = world.castRay(ray, MAX_AIM_RANGE, true, undefined, PROJECTILE_QUERY)
    const distance = hit ? hit.timeOfImpact : MAX_AIM_RANGE
    field.player.aimPoint.copy(eye).addScaledVector(forward, distance)
    field.player.range = hit ? distance : 0
    const seen = hit?.collider?.parent()?.userData as { kind?: string; id?: number } | undefined
    if (seen?.kind === 'enemy' && seen.id !== undefined) field.player.marked = { id: seen.id, at: field.time }
    if (trackLock(eye)) return
    if (field.time - rangeError.current.at > 0.4) {
      rangeError.current = { value: (Math.random() * 2 - 1) * field.player.sensors.rangingError, at: field.time }
    }
    field.player.rangeReading = hit ? distance * (1 + rangeError.current.value) : 0
  })

  /**
   * Ostile agganciato: il punto mirato diventa dove sarà quando arrivano i colpi,
   * dalla sua velocità e da quella dei colpi. Il telemetro legge la distanza vera.
   * @returns true se l'aggancio ha preso il posto del mirino.
   */
  const trackLock = (eye: THREE.Vector3): boolean => {
    const foe = lockedFoe()
    if (!foe) return false
    const centre = foe.at
    const distance = centre.distanceTo(eye)
    const track = velocityOf(foe)
    const flight = Math.min(12, leadTime(distance))
    field.player.aimPoint.set(centre.x + track.x * flight, centre.y, centre.z + track.z * flight)
    field.player.range = distance
    field.player.rangeReading = distance
    if (foe.kind === 'mech') field.player.marked = { id: foe.id, at: field.time }
    return true
  }

  return null
}

/**
 * Sgancio d'emergenza dell'arma selezionata: i bulloni esplosivi la staccano
 * dall'attacco e cade a terra. Serve a liberarsi di un'arma fusa o in fiamme,
 * e del suo peso. Con «tutte» selezionate non sgancia nulla.
 */
function ejectSelected(scene: THREE.Object3D, bayId: BayId): void {
  if (useFieldStore.getState().phase !== 'combat') return
  if (field.selection === 'all') {
    pushMessage("Seleziona con 1–4 l'arma da sganciare", 'warning')
    return
  }
  const state = field.player.weapons.find((entry) => entry.mount === field.selection)
  if (!state || state.ejected) return
  state.ejected = true
  state.health = 0
  state.ammo = 0
  field.player.ammoMass = ammoMassOf(field.player.weapons)
  field.player.massKg = Math.max(0, field.player.massKg - state.weapon.weight)
  const slot = scene.getObjectByName(weaponSlotName(bayId, state.mount))
  const position = new THREE.Vector3()
  if (slot) {
    slot.getWorldPosition(position)
    slot.visible = false
  }
  ejectBus.emit({ position: position.toArray() as [number, number, number], mass: state.weapon.weight, size: state.weapon.barrelLength })
  pushMessage(`${state.weapon.name} sganciata`, 'warning')
  field.selection = 'all'
}
