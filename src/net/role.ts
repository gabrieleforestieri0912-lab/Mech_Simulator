import { useRoomStore } from '@/store/useRoomStore'

/* Il proprio posto nella squadra: chi conduce la battaglia e chi la segue. */

export function inSquad(): boolean {
  return useRoomStore.getState().room !== null
}

/** Il proprio posto; da soli, il primo. */
export function ownSeat(): number {
  return useRoomStore.getState().room?.you ?? 1
}

/** Questo computer conduce la battaglia: è da solo, oppure ospita la stanza. */
export function leading(): boolean {
  const { room } = useRoomStore.getState()
  return !room || room.pilots.some((pilot) => pilot.seat === room.you && pilot.host)
}

export function pilotName(seat: number): string {
  return useRoomStore.getState().room?.pilots.find((pilot) => pilot.seat === seat)?.name ?? 'Un compagno'
}
