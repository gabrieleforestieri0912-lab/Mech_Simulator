import type { Claim, ClaimBody } from './packet'

/* ============================================================================
 * Richieste a chi ospita
 * Chi spara sa che cosa ha colpito, ma il danno lo applica chi conduce la
 * battaglia. Ogni richiesta ha un numero e si ripete in ogni pacchetto finché
 * non è confermata: un vuoto di rete non ne perde e non ne conta due volte.
 * ========================================================================== */

export const CLAIM_LIMIT = 200

let queue: Claim[] = []
let next = 1
/** Ultima richiesta applicata per posto. */
const heard = new Map<number, number>()

export function claim(body: ClaimBody): void {
  if (queue.length >= CLAIM_LIMIT) return
  queue.push({ ...body, n: next } as Claim)
  next += 1
}

export function pendingClaims(): Claim[] {
  return queue
}

export function confirmClaims(n: number): void {
  if (queue.length > 0 && queue[0].n <= n) queue = queue.filter((entry) => entry.n > n)
}

export function acceptClaims(seat: number, claims: Claim[], apply: (claim: Claim, seat: number) => void): void {
  for (const entry of claims) {
    if (entry.n <= (heard.get(seat) ?? 0)) continue
    heard.set(seat, entry.n)
    apply(entry, seat)
  }
}

export function acknowledged(): Array<[seat: number, n: number]> {
  return [...heard]
}

export function resetClaims(): void {
  queue = []
  next = 1
  heard.clear()
}
