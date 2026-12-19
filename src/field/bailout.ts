import * as THREE from 'three'
import { cockpitFrame } from '@/sim/rig'
import { EYE_HEIGHT, ejectionPose } from './ejection'
import { field, pushMessage, useFieldStore } from './fieldState'

/* ============================================================================
 * Lancio e ritorno a bordo
 * Il pilota lascia il mech al pilota automatico e si lancia: il seggiolino lo
 * porta in alto, il paracadute da assalto lo posa a terra in una decina di
 * secondi e lì resta, a piedi, mentre il mech continua a combattere. Vicino al
 * mech si risale con lo stesso tasto.
 * ========================================================================== */

/** Da quanto vicino al mech si risale a bordo, unità. */
export const BOARD_RANGE = 6

const seat = new THREE.Vector3()

/** Il seggiolino parte: il mech passa al pilota automatico. */
export function startBailout(): void {
  if (useFieldStore.getState().phase !== 'combat' || field.eject.active || field.foot.active) return
  const { player, eject } = field
  field.autopilot = true
  eject.active = true
  eject.bailout = true
  eject.at = field.time
  eject.heading = player.heading
  eject.origin.copy(player.position)
  const rig = field.playerRig
  if (rig) {
    const frame = cockpitFrame(rig.hull)
    eject.origin.add(seat.set(frame.position[0], frame.position[1] + frame.rise * 0.62, frame.position[2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, player.heading))
  } else eject.origin.y += 4
  ejectionPose(0, eject)
  field.look.yaw = 0
  field.look.pitch = 0
  pushMessage('Lancio! Il mech prosegue con il pilota automatico', 'warning')
}

/** Un passo del volo sotto il paracadute; a terra il pilota passa a piedi. */
export function stepBailout(): void {
  const { eject, foot } = field
  if (!eject.active || !eject.bailout) return
  const before = eject.stage
  ejectionPose(field.time - eject.at, eject)
  if (eject.stage !== before && eject.stage === 'chute') pushMessage('Paracadute aperto')
  if (eject.stage !== 'chute' || eject.pilot.y > EYE_HEIGHT + 1e-3) return
  eject.active = false
  eject.bailout = false
  foot.active = true
  foot.position.set(eject.pilot.x, 0, eject.pilot.z)
  foot.heading = eject.heading
  foot.speed = 0
  pushMessage(`A terra. Vicino al mech si risale a bordo`, 'info')
}

/** Si risale a bordo, se il mech è vicino ed è ancora in grado di combattere. */
export function tryBoard(canFight: boolean): void {
  const { foot, player } = field
  if (!foot.active) return
  const distance = Math.hypot(foot.position.x - player.position.x, foot.position.z - player.position.z)
  if (distance > BOARD_RANGE * (field.playerRig?.scale ?? 1)) {
    pushMessage('Troppo lontano dal mech per risalire', 'warning')
    return
  }
  if (!canFight) {
    pushMessage('Il mech è fuori combattimento: non si può risalire', 'warning')
    return
  }
  foot.active = false
  field.autopilot = false
  field.input = { forward: 0, strafe: 0, turn: 0, trigger: false, fireAll: false, repair: false, jump: false }
  field.player.lock = null
  field.look.yaw = 0
  field.look.pitch = 0
  pushMessage('A bordo: comandi di nuovo al pilota', 'info')
}
