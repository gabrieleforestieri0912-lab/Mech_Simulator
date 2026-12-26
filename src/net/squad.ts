import { useEffect } from 'react'
import { loadoutDiSerie } from '@/data/progetti'
import { useFieldStore } from '@/field/fieldState'
import { bayBlock, useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { normalizeCode, type Profile, type RoomPilot, type RoomSnapshot } from './protocol'

/* ============================================================================
 * Squadra: lega la stanza al resto dell'app
 * Chi ospita sceglie la missione, gli altri la ricevono; un mech cambiato o in
 * officina toglie il pronto; quando la stanza parte, partono tutti.
 * ========================================================================== */

const activeBay = () => {
  const { bays, activeBay: id } = useHangarStore.getState()
  return bays[id - 1]
}

function blocked(): boolean {
  const { wear, jobs, clock } = useCompanyStore.getState()
  const { id } = activeBay()
  return bayBlock(id, wear[id], jobs, clock) !== null
}

export function ownProfile(ready: boolean): Profile {
  const busy = blocked()
  const { chassisId, legsId, armsId, reactorId, electronicsId, weapons, paint, callsign } = loadoutDiSerie(activeBay().loadout)
  return { name: useSettingsStore.getState().pilotName.trim() || 'Pilota', callsign, ready: ready && !busy, busy, loadout: { chassisId, legsId, armsId, reactorId, electronicsId, weapons, paint, callsign } }
}

export function ownPilot(room: RoomSnapshot): RoomPilot | undefined {
  return room.pilots.find((pilot) => pilot.seat === room.you)
}

export function canStart(room: RoomSnapshot): boolean {
  return !room.started && room.setup !== null && room.pilots.length > 1 && room.pilots.every((pilot) => pilot.ready)
}

export function host(): void {
  useRoomStore.getState().open('host', __APP_VERSION__, ownProfile(false))
}

/** Entra con il codice scritto a mano; restituisce l'errore se non può essere un codice. */
export function join(text: string): string | null {
  const code = normalizeCode(text)
  if (!code) return 'Il codice ha sei caratteri, come K7M-4QX'
  useRoomStore.getState().open({ code }, __APP_VERSION__, ownProfile(false))
  return null
}

export function setReady(ready: boolean): void {
  useRoomStore.getState().send({ t: 'profile', profile: ownProfile(ready) })
}

/** Allinea la missione scelta: chi ospita la manda, gli altri tengono quella ricevuta. */
function syncSetup(): void {
  const { room, send } = useRoomStore.getState()
  // Chi è in campo tiene la sua missione: mappa e regole si leggono dal vivo.
  if (!room || room.started || activeBay().testMode) return
  const { mode, map, difficulty } = useFieldStore.getState()
  const { setup } = room
  if (setup && setup.mode === mode && setup.map === map && setup.difficulty === difficulty) return
  if (ownPilot(room)?.host) send({ t: 'setup', setup: { mode, map, difficulty } })
  else if (setup) useFieldStore.setState(setup)
}

/** Chi ospita ha finito, o non è partito: la stanza torna in attesa. */
function closeMission(): void {
  const { room, send } = useRoomStore.getState()
  if (room?.started && ownPilot(room)?.host) send({ t: 'end' })
}

export function linkSquad(): () => void {
  let mech = { bay: activeBay().id, loadout: activeBay().loadout, busy: blocked() }
  const checkMech = () => {
    const next = { bay: activeBay().id, loadout: activeBay().loadout, busy: blocked() }
    if (next.bay === mech.bay && next.loadout === mech.loadout && next.busy === mech.busy) return
    mech = next
    if (useRoomStore.getState().room) setReady(false)
  }
  const stops = [
    useRoomStore.subscribe((state, before) => {
      if (state.error && state.error !== before.error) useHangarStore.getState().notify('warning', state.error)
      if (!state.room || state.room === before.room) return
      syncSetup()
      if (!state.room.started || before.room?.started) return
      const { id, testMode } = activeBay()
      // Guida e opzioni aperte coprirebbero una missione che non si ferma.
      if (useHangarStore.getState().helpOpen) useHangarStore.getState().toggleHelp()
      useSettingsStore.getState().setOpen(false)
      useFieldStore.setState({ pad: state.room.you - 1 })
      if (!testMode) useCompanyStore.getState().requestMission(id, true)
      if (activeBay().testMode) return
      useFieldStore.setState({ pad: 0 })
      closeMission()
    }),
    useFieldStore.subscribe(syncSetup),
    useCompanyStore.subscribe(checkMech),
    useHangarStore.subscribe((state, before) => {
      checkMech()
      const flying = (bays: typeof state.bays) => bays.some((bay) => bay.testMode)
      if (state.bays === before.bays || !flying(before.bays) || flying(state.bays)) return
      useFieldStore.setState({ pad: 0 })
      closeMission()
      syncSetup()
    })
  ]
  return () => stops.forEach((stop) => stop())
}

export function useSquad(): void {
  useEffect(linkSquad, [])
}
