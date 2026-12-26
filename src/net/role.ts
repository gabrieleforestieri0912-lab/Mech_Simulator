import { seeded } from '@/components/3d/city/cityGeometry'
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

/**
 * Caso condiviso: da soli è il caso vero, in squadra la stessa sequenza per tutti, senza mandare nulla in rete.
 * shortcut: due missioni uguali nella stessa stanza danno la stessa sequenza; per cambiarla serve un seme nel messaggio di partenza.
 */
export function squadRandom(): () => number {
  const { room } = useRoomStore.getState()
  if (!room) return Math.random
  let seed = 0
  for (const letter of room.code + JSON.stringify(room.setup)) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) | 0
  return seeded(seed)
}
