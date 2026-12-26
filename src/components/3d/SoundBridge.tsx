import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sound, type EngineLevel } from '@/audio/engine'
import { PLATFORM_TOP, TARGET_CENTER_Y, bayLocalToWorld, getBayLayout, targetLocalOffset } from '@/data/bays'
import { blastBus, ejectBus, fallBus, fireBus, impactBus, stepBus } from '@/lib/events'
import { ALARM_PERIOD } from '@/field/alarm'
import { field, useFieldStore } from '@/field/fieldState'
import { fleet } from '@/field/fleet'
import { computeBuildStats } from '@/lib/stats'
import { weather } from '@/lib/weather'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, Vec3 } from '@/types/mecha'

/* ============================================================================
 * Ponte fra la simulazione e il motore audio
 * Ascolta gli stessi bus degli effetti visivi (colpi, impatti, passi,
 * cadute) e le modifiche dello store (moduli montati, bersaglio abbattuto,
 * motori), e tiene l'ascoltatore sulla camera. Non disegna nulla.
 * ========================================================================== */

/** Quantità di moto di un colpo che suona a piena potenza, N·s. */
const FULL_POWER_MOMENTUM = 16000

function mechCentre(id: BayId): Vec3 {
  const [x, , z] = getBayLayout(id).position
  return [x, PLATFORM_TOP + 3, z]
}

export function SoundBridge() {
  // Il contesto audio nasce al primo gesto dell'utente, come chiedono i browser.
  useEffect(() => {
    const unlock = () => sound.unlock()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  useEffect(() => {
    let lastPellet = -1
    const off = [
      fireBus.on((shot) => {
        if (shot.bomblet || shot.infantry === 'grenade' || shot.infantry === 'knife') return
        // Le armi da fanteria hanno il loro sparo: un pallettone per colpo, non uno per pallino.
        if (shot.infantry) {
          if (shot.infantry === 'shotgun') {
            const now = performance.now()
            if (now - lastPellet < 20) return
            lastPellet = now
          }
          sound.infantryShot(shot.infantry, shot.origin)
          return
        }
        // I soldati sparano colpi da fanteria anche se non lo dicono: la quantità di moto li tradisce.
        if (shot.kind === 'ballistic' && shot.momentum < 100 && !shot.blast) {
          sound.infantryShot('carbine', shot.origin)
          return
        }
        if (shot.flame) sound.flame(shot.origin)
        else sound.shot(shot.kind, shot.origin, shot.momentum / FULL_POWER_MOMENTUM)
      }),
      impactBus.on((impact) => {
        const surface = impact.surface ?? 'floor'
        if (surface === 'blade') sound.swing(impact.position)
        sound.impact(surface, impact.position, impact.scale ?? 1)
      }),
      stepBus.on((step) => sound.footstep(step.position, step.tons)),
      fallBus.on((fall) => sound.fall(fall.position, fall.tons)),
      ejectBus.on((event) => sound.clank(event.position)),
      blastBus.on((blast) => (blast.sound === 'collapse' ? sound.collapse(blast.position, blast.power) : blast.sound === 'crush' ? sound.crush(blast.position, blast.power) : sound.explosion(blast.position, blast.power)))
    ]
    return () => {
      for (const unsubscribe of off) unsubscribe()
    }
  }, [])

  // Moduli montati e bersagli abbattuti si leggono dalle differenze dello store.
  useEffect(
    () =>
      useHangarStore.subscribe((state, previous) => {
        state.bays.forEach((bay, index) => {
          const before = previous.bays[index]
          if (!before) return
          if (bay.lastEquip && bay.lastEquip.tick !== before.lastEquip?.tick) sound.equip(mechCentre(bay.id))
          if (bay.testMode && bay.targetHp <= 0 && before.targetHp > 0) {
            const [x, , z] = bayLocalToWorld(bay.id, targetLocalOffset(bay.id))
            sound.targetDown([x, TARGET_CENTER_Y, z])
          }
        })
      }),
    []
  )

  const scratch = useMemo(() => ({ right: new THREE.Vector3() }), [])
  const activeBay = useHangarStore((state) => state.activeBay)
  const testMode = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  const engineOn = useHangarStore((state) => state.bays[state.activeBay - 1]?.engineOn ?? false)
  const loadout = useHangarStore((state) => state.bays[state.activeBay - 1]?.loadout)
  const tons = useMemo(() => (loadout ? computeBuildStats(loadout).totalWeight / 1000 : 20), [loadout])
  // In baia il mech è acceso, quindi il generatore si sente: al minimo, e solo da vicino.
  const opened = useHangarStore((state) => state.cameraMode === 'bay')
  const level: EngineLevel = testMode ? (engineOn ? 'running' : 'idle') : opened ? 'idle' : 'off'

  const busyAt = useRef(-100)
  const alarmed = useRef(0)
  /** Quando la cicala dell'allarme suona di nuovo. */
  const ringAt = useRef(0)
  const confirmed = useRef(-100)
  const engineMission = useRef<EngineLevel>('idle')

  useFrame(({ camera }) => {
    scratch.right.setFromMatrixColumn(camera.matrixWorld, 0)
    sound.setListener([camera.position.x, camera.position.y, camera.position.z], [scratch.right.x, scratch.right.y, scratch.right.z])
    sound.setRain(weather.rain)
    // In missione generatore e motori delle gambe stanno sul mech, non sulla piattaforma.
    const mission = testMode && useFieldStore.getState().phase !== 'idle'
    const at: Vec3 = mission ? [field.player.position.x, field.player.position.y + 3, field.player.position.z] : mechCentre(activeBay)
    // Alla guida di un'auto o di un carro il motore è il suo, con i giri che salgono con velocità e gas.
    const ride = mission && fleet.ride?.kind !== 'jet' ? fleet.ride : null
    if (ride) {
      sound.setEnginePosition([field.foot.position.x, 1, field.foot.position.z])
      sound.setEngine('running', ride.kind === 'tank' ? 90 : 25)
      sound.revEngine(Math.min(1, (ride.body.velocity.length() / (ride.kind === 'tank' ? 19 : 36)) * 0.75 + Math.abs(fleet.helm.drive) * 0.25))
      sound.setGait(0, at, tons)
      sound.setOutdoor(testMode)
      return
    }
    sound.setEnginePosition(at)
    // Il generatore va a regime quando si marcia o si spara e torna al minimo dopo due secondi di quiete:
    // senza l'isteresi a ogni colpo ripartirebbe l'avviamento.
    if (mission) {
      // L'orologio riparte da zero a ogni missione: un istante «nel futuro» è di quella prima.
      if (field.time < busyAt.current) busyAt.current = -100
      if (field.player.speed > 0.6 || field.input.trigger || field.input.fireAll) busyAt.current = field.time
      engineMission.current = field.time - busyAt.current < 2 ? 'running' : 'idle'
    }
    sound.setEngine(mission ? engineMission.current : level, tons)
    sound.setGait(mission ? field.player.speed : 0, at, tons)
    sound.setOutdoor(testMode)
    // Ogni avviso critico ha la sua cicala, ma solo per chi sta in cabina.
    const { strike } = field.player
    if (strike.at !== confirmed.current) {
      confirmed.current = strike.at
      if (mission && field.time - strike.at < 0.5) sound.confirm(strike.kill)
    }
    const latest = field.messages[0]
    if (mission && latest && latest.id !== alarmed.current) {
      alarmed.current = latest.id
      if (latest.level === 'critical' && field.cabin.active) {
        sound.alarm()
        ringAt.current = field.time + ALARM_PERIOD
      }
    }
    // Mech vicino alla fine: la cicala si ripete finché dura, al passo delle luci rosse.
    if (mission && field.cabin.alarm && (field.time >= ringAt.current || ringAt.current - field.time > ALARM_PERIOD)) {
      sound.alarm()
      ringAt.current = field.time + ALARM_PERIOD
    }
  })

  return null
}
