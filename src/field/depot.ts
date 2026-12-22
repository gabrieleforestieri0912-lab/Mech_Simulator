import { SPARE_KIT, type FieldRuntime } from './fieldState'
import { SMOKE_CHARGES } from './smoke'

/* ============================================================================
 * Sosta al deposito
 * Si serve una volta per sosta: per un secondo rifornimento bisogna uscire
 * dall'area e rientrare. E un rifornimento che non rimetterebbe niente non si
 * consuma.
 * ========================================================================== */

export interface DepotStay {
  depot: number
  held: number
  /** In questa sosta si è già stati serviti. */
  served: boolean
}

export const FRESH_STAY = (): DepotStay => ({ depot: -1, held: 0, served: false })

/** Un passo della sosta: `near` è il deposito entro cui si sta (-1 nessuno), `still` se si è fermi e ha ancora scorte. */
export function stepDepot(stay: DepotStay, near: number, still: boolean, needed: boolean, delta: number, seconds: number): { stay: DepotStay; serve: boolean } {
  if (near < 0) return { stay: FRESH_STAY(), serve: false }
  const here = stay.depot === near ? stay : { depot: near, held: 0, served: false }
  if (here.served) return { stay: here, serve: false }
  if (!still || !needed) return { stay: { ...here, held: 0 }, serve: false }
  const held = here.held + delta
  if (held < seconds) return { stay: { ...here, held }, serve: false }
  return { stay: { depot: near, held: 0, served: true }, serve: true }
}

/** Sotto questa quota di serbatoio vale un pieno: al minimo il reattore ne consuma sempre un filo. */
const FULL_TANK = 0.95

/** Il deposito rimetterebbe qualcosa? Munizioni al carico scelto, scudo, carburante, ricambi, fumogeni. */
export function needsResupply(player: FieldRuntime['player'], ammoLoad: number, spareKits: number): boolean {
  if (player.fuel < FULL_TANK || player.smokeCharges < SMOKE_CHARGES) return true
  const kits = Math.max(1, spareKits)
  if (player.plates < kits * SPARE_KIT.plates || player.bolts < kits * SPARE_KIT.bolts) return true
  return player.weapons.some(
    (state) => !state.ejected && !state.melted && ((Number.isFinite(state.capacity) && state.ammo < Math.round(state.capacity * ammoLoad)) || state.shield < state.shieldMax)
  )
}
