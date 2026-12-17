import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { DROP_ALTITUDE, DROP_INSIDE_FROM, ammoMassOf, dropPose, field, pushMessage, useFieldStore } from '@/field/fieldState'
import { launchSmoke } from '@/field/smoke'
import { sound } from '@/audio/engine'
import { ejectBus, shakeBus, stepBus } from '@/lib/events'
import type { BayId } from '@/types/mecha'
import { weaponSlotName } from '../MechaModel'
import { useHangarStore } from '@/store/useHangarStore'
import { useSettingsStore, type PilotAction } from '@/store/useSettingsStore'
import { cockpitFrame } from '@/sim/rig'
import { CAMERA_QUERY, PROJECTILE_QUERY } from '../mecha/collision'

/* ============================================================================
 * Camera e comandi in missione
 * Prima persona dal posto di guida (V per la vista esterna), mouse catturato
 * per guardare e mirare, tastiera per la marcia. Il mirino è un raggio dal
 * centro dello schermo: il punto che tocca è dove le armi si orientano.
 * Nessuna correzione: caduta del colpo e vento li compensa il pilota.
 * ========================================================================== */

const COCKPIT_FOV = 68
const MAX_AIM_RANGE = 900
const LOOK_SENSITIVITY = 0.0022
const LOOK_YAW_LIMIT = 1.9
/** Secondi dopo il rilascio di A/D in cui la vista resta solidale allo scafo. */
const KEY_TURN_SETTLE = 1
/** Verso l'alto si arriva al vetro sul tetto: da lì si vede l'elicottero. */
const LOOK_PITCH: [number, number] = [-0.55, 0.95]
const MISSION_FAR = 900

/** Le frecce valgono sempre, oltre ai tasti scelti nelle opzioni. */
const ARROWS: Partial<Record<PilotAction, string>> = { forward: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

/* Gamepad con la disposizione standard del browser (Xbox, PlayStation). */
const PAD = { repair: 0, eject: 1, smoke: 2, view: 3, previous: 4, next: 5, fireAll: 6, fire: 7, options: 9 } as const
const STICK_DEADZONE = 0.16
/** Velocità dello sguardo con la levetta a fondo corsa, rad/s. */
const STICK_LOOK = 2.2

function stick(value = 0): number {
  const size = Math.abs(value)
  return size < STICK_DEADZONE ? 0 : (Math.sign(value) * (size - STICK_DEADZONE)) / (1 - STICK_DEADZONE)
}

function turnLook(yaw: number, pitch: number): void {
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
  launchSmoke(field.smoke, player.position, player.heading + field.look.yaw, field.time)
  sound.smoke([player.position.x, 4, player.position.z])
}

/** Secondi per passare dal posto di guida alle spalle del mech, e ritorno. */
const VIEW_SECONDS = 0.45
/** Vista esterna: spostata sulla destra, così il mech non copre il mirino. */
const SHOULDER = 2.6
/** Aria fra la camera e il muro che ha dietro, metri. */
const WALL_GAP = 0.8

/** Arma successiva o precedente: tutte, poi una per volta. */
function cycleWeapon(step: number): void {
  const choices = ['all' as const, ...field.player.weapons.filter((state) => !state.ejected).map((state) => state.mount)]
  field.selection = choices[(Math.max(0, choices.indexOf(field.selection)) + step + choices.length) % choices.length]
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
  const saved = useRef<{ fov: number; far: number } | null>(null)
  const shake = useRef(0)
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
      pivot: new THREE.Vector3()
    }),
    [rapier]
  )

  // Ottica di bordo: campo largo e lontananza della mappa, ripristinati all'uscita.
  useEffect(() => {
    if (!testing) return
    rangeError.current = { value: 0, at: -Infinity }
    saved.current = { fov: camera.fov, far: camera.far }
    camera.fov = COCKPIT_FOV
    camera.far = MISSION_FAR
    camera.updateProjectionMatrix()
    return () => {
      field.cabin.active = false
      if (saved.current) {
        camera.fov = saved.current.fov
        camera.far = saved.current.far
        camera.updateProjectionMatrix()
      }
      if (document.pointerLockElement) document.exitPointerLock()
    }
  }, [testing, camera])

  useEffect(() => shakeBus.on((amount) => (shake.current = Math.max(shake.current, amount))), [])
  // Ogni passo scuote la cabina: un colpo verso il basso, più forte per un mech pesante.
  const bob = useRef({ dip: 0, phase: 0 })
  const lastHeading = useRef(0)
  /** Quanto la camera è uscita dalla cabina, 0-1. */
  const out = useRef(0)
  useEffect(() => stepBus.on((step) => (bob.current.dip = Math.min(1.4, 0.55 + step.tons / 60))), [])

  // Comandi: tastiera per la marcia, mouse catturato per lo sguardo e il grilletto.
  useEffect(() => {
    if (!testing) return
    const canvas = gl.domElement
    const update = () => {
      const { bindings } = useSettingsStore.getState()
      const has = (action: PilotAction) => pressed.current.has(bindings[action]) || pressed.current.has(ARROWS[action] ?? '')
      field.input.forward = (has('forward') ? 1 : 0) - (has('back') ? 1 : 0)
      field.input.turn = (has('left') ? 1 : 0) - (has('right') ? 1 : 0)
      field.input.fireAll = has('fireAll')
      field.input.repair = has('repair')
    }
    const down = (event: KeyboardEvent) => {
      const { open, bindings } = useSettingsStore.getState()
      if (event.target instanceof HTMLInputElement || open) return
      pressed.current.add(event.code)
      if (event.code === bindings.view && !event.repeat) useFieldStore.getState().toggleView()
      if (event.code === bindings.smoke && !event.repeat) popSmoke()
      if (event.code === bindings.eject && !event.repeat) ejectSelected(scene, activeBay)
      // Solo i tasti numerici: la barra spaziatrice varrebbe 0 con Number(' ').
      const digit = event.code.startsWith('Digit') ? Number(event.code.slice(5)) : -1
      if (digit >= 0 && digit <= 4) {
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
        void canvas.requestPointerLock()
        return
      }
      if (event.button === 0) field.input.trigger = true
    }
    const release = (event: MouseEvent) => {
      if (event.button === 0) field.input.trigger = false
    }
    const blur = () => {
      pressed.current.clear()
      field.input.trigger = false
      update()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('mousemove', move)
    canvas.addEventListener('mousedown', press)
    window.addEventListener('mouseup', release)
    window.addEventListener('blur', blur)
    // In pausa il rilascio dei tasti può andare perso: si riparte da fermi.
    const offPause = useSettingsStore.subscribe((state, before) => state.open && !before.open && blur())
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousemove', move)
      canvas.removeEventListener('mousedown', press)
      window.removeEventListener('mouseup', release)
      window.removeEventListener('blur', blur)
      offPause()
      blur()
    }
  }, [testing, gl, scene, activeBay])

  /** Legge il gamepad. Scrive i comandi solo mentre lo si usa: altrimenti comanda la tastiera. */
  const readPad = (delta: number): void => {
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
    pad.current.held = new Set(device.buttons.flatMap((button, index) => (button.pressed ? [index] : [])))

    const look = STICK_LOOK * useSettingsStore.getState().sensitivity * delta
    turnLook(stick(device.axes[2]) * look, stick(device.axes[3]) * look)
    const forward = -stick(device.axes[1])
    const turn = -stick(device.axes[0])
    const driving = forward !== 0 || turn !== 0 || held(PAD.fire) || held(PAD.fireAll) || held(PAD.repair)
    // Un fotogramma in più dopo il rilascio riporta tutto a zero.
    if (driving || pad.current.driving) field.input = { forward, turn, trigger: held(PAD.fire), fireAll: held(PAD.fireAll), repair: held(PAD.repair) }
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

    // Lo sguardo è fermo nel mondo mentre il mech si gira verso di lui: la rotazione dello scafo
    // si toglie dallo scarto. Con A/D invece la vista gira insieme al mech.
    const turned = Math.atan2(Math.sin(field.player.heading - lastHeading.current), Math.cos(field.player.heading - lastHeading.current))
    lastHeading.current = field.player.heading
    // Dopo una virata con A/D lo scafo gira ancora un po' per inerzia: la vista lo segue,
    // altrimenti quel residuo diventerebbe uno scarto e il mech virerebbe al contrario.
    if (field.input.turn !== 0) field.look.holdUntil = field.time + KEY_TURN_SETTLE
    const following = field.input.turn === 0 && field.time >= field.look.holdUntil
    if (following && Math.abs(turned) < 0.5) field.look.yaw = THREE.MathUtils.clamp(field.look.yaw - turned, -LOOK_YAW_LIMIT, LOOK_YAW_LIMIT)
    hull.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, field.player.heading)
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
      field.cabin.heading = field.player.heading
    } else {
      // Vista esterna: alle spalle, di lato e in alto, nella direzione dello sguardo. Guardando in basso sale.
      const scale = rig.scale
      const back = ejecting ? 24 : 13.5 * scale
      euler.set(0, field.player.heading + field.look.yaw, 0)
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
    bob.current.dip = Math.max(0, bob.current.dip - delta * 6)
    if (field.view === 'cockpit' && !ejecting) eye.y -= bob.current.dip * bob.current.dip * 0.08 * rig.scale
    camera.position.copy(eye)
    // Sotto l'elicottero la testa segue il dondolio del carico.
    const sway = field.view === 'cockpit' && !ejecting ? Math.sin(bob.current.phase) * (dropping ? 0.018 : 0.012 * walking) : 0
    euler.set(field.look.pitch + Math.abs(sway) * 0.4, field.player.heading + field.look.yaw + Math.PI, 0)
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
    if (field.time - rangeError.current.at > 0.4) {
      rangeError.current = { value: (Math.random() * 2 - 1) * field.player.sensors.rangingError, at: field.time }
    }
    field.player.rangeReading = hit ? distance * (1 + rangeError.current.value) : 0
  })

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
