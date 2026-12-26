/** Segreti e valori di configurazione del Worker (vedi LEGGIMI.md). Le stringhe vuote contano come "non impostato". */
export interface Env {
  /** Segreto: chiave Stripe con permesso di sola lettura sulle sessioni di Checkout. */
  STRIPE_SECRET_KEY: string
  /** Segreto: firma dei webhook di Stripe (whsec_...). */
  STRIPE_WEBHOOK_SECRET: string
  /** Segreto: contenuto di `.licenze-segrete/privata.pem` (PKCS8 PEM). */
  LICENZA_CHIAVE_PRIVATA: string
  /** Segreto, facoltativo: se c'è, la chiave viene mandata anche per email tramite Resend. */
  RESEND_API_KEY?: string
  EMAIL_MITTENTE?: string
  EMAIL_ASSISTENZA?: string
  /** Richieste di licenza per indirizzo, al minuto (`ratelimits` in wrangler.jsonc). */
  LIMITE_RICHIESTE?: { limit: (chiave: { key: string }) => Promise<{ success: boolean }> }
  PAGINA_DOWNLOAD?: string
  /** `plink_...`: se impostato, solo gli acquisti fatti da quel Payment Link ricevono la chiave. */
  STRIPE_PAYMENT_LINK_ID?: string
}

/** Ciò che dipende dall'ambiente, passato dall'esterno per poterlo sostituire nei test. */
export interface Dipendenze {
  richiedi: typeof fetch
  /** Millisecondi dall'epoca. */
  ora: () => number
  /** Una riga di registro: solo identificativi di evento ed esiti, mai chiavi né email. */
  registra: (riga: string) => void
}
