import type { Env } from './env'
import { gestisci } from './gestore'

/* Servizio licenze di Mech Simulator: consegna la chiave dopo un acquisto con un Payment Link di Stripe. */

export default {
  fetch: (richiesta: Request, env: Env): Promise<Response> =>
    gestisci(richiesta, env, {
      richiedi: (...argomenti) => fetch(...argomenti),
      ora: () => Date.now(),
      registra: (riga) => console.log(riga),
    }),
}
