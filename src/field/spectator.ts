import * as THREE from 'three'
import { mates } from '@/net/mates'
import { inSquad } from '@/net/role'
import { field, onRuntimeReset, useFieldStore } from './fieldState'

/* In squadra chi è fuori combattimento segue i compagni con la camera, finché la missione è aperta. */

export interface Watched {
  seat: number
  name: string
  /** Punto da inquadrare, nel mondo: il centro dello scafo, o il pilota se è a piedi. */
  at: THREE.Vector3
  heading: number
  /** Scala del suo mech: decide quanto sta indietro la camera. */
  scale: number
  onFoot: boolean
  integrity: number
}

/** Posto del compagno scelto; zero finché non se ne sceglie uno. */
let chosen = 0

/** Una volta cominciato si resta sui compagni fino al rientro: il volo di recupero intanto è finito lontano. */
let following = false

onRuntimeReset(() => {
  chosen = 0
  following = false
})

export function watching(): boolean {
  if (useFieldStore.getState().phase !== 'over') following = false
  else if (inSquad() && field.outcome === null && !field.abandoned) following = true
  return following
}

export function watchable(): Watched[] {
  return [...mates.values()]
    .filter((mate) => mate.shown && mate.packets.at(-1)?.phase === 'combat')
    .sort((a, b) => a.seat - b.seat)
    .map(({ seat, name, rig, seen }) => {
      const foot = seen.foot && !seen.foot.down ? seen.foot : null
      const at = foot ? new THREE.Vector3(foot.at[0] + field.centre.x, foot.at[1] + 0.5, foot.at[2] + field.centre.z) : new THREE.Vector3(seen.position.x, seen.position.y + rig.hull.centerY, seen.position.z)
      return { seat, name, at, heading: foot ? foot.heading : seen.heading, scale: rig.scale, onFoot: foot !== null, integrity: seen.integrity }
    })
}

/** Il compagno da seguire: se quello scelto non combatte più, il primo dopo di lui. */
export function watched(): Watched | null {
  const list = watchable()
  const found = list.find((entry) => entry.seat >= chosen) ?? list[0] ?? null
  if (found) chosen = found.seat
  return found
}

export function watchNext(step: 1 | -1): void {
  const list = watchable()
  const current = list.findIndex((entry) => entry.seat === watched()?.seat)
  if (list.length > 0) chosen = list[(current + step + list.length) % list.length].seat
}
