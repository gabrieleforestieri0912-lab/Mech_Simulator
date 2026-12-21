/**
 * Parte di Stripe, senza Cloudflare: verifica della firma dei webhook e lettura di una sessione di pagamento.
 * Nessun dato di pagamento passa di qui: arrivano solo l'identificativo della sessione, lo stato e l'email del cliente.
 */

export const TOLLERANZA_FIRMA_SECONDI = 300

/** Esattamente `cs_test_...` o `cs_live_...`: si controlla prima di mettere il testo in un indirizzo. */
const ID_SESSIONE = /^cs_(test|live)_[A-Za-z0-9]{8,200}$/

export const idSessioneValido = (testo: unknown): testo is string => typeof testo === 'string' && ID_SESSIONE.test(testo)

const ESADECIMALE = /^(?:[0-9a-f]{2})+$/

function daEsadecimale(testo: string): Uint8Array {
  const byte = new Uint8Array(testo.length / 2)
  for (let i = 0; i < byte.length; i++) byte[i] = parseInt(testo.slice(i * 2, i * 2 + 2), 16)
  return byte
}

/**
 * Controlla l'intestazione `Stripe-Signature` (`t=<secondi>,v1=<hmac esadecimale>[,v1=...]`) sul corpo grezzo.
 * HMAC-SHA256 di `<t>.<corpo>` con il segreto del webhook; il confronto lo fa `crypto.subtle.verify`, a tempo costante.
 * Non lancia mai: qualsiasi anomalia è `false`.
 */
export async function verificaFirmaWebhook(corpo: string, intestazione: string | null, segreto: string, oraSecondi: number): Promise<boolean> {
  if (!intestazione || !segreto) return false
  let tempo: string | null = null
  const firme: string[] = []
  for (const parte of intestazione.split(',')) {
    const uguale = parte.indexOf('=')
    if (uguale < 0) continue
    const nome = parte.slice(0, uguale).trim()
    const valore = parte.slice(uguale + 1).trim()
    if (nome === 't') tempo = valore
    else if (nome === 'v1') firme.push(valore)
  }
  if (tempo === null || !/^\d{1,12}$/.test(tempo) || firme.length === 0) return false
  if (Math.abs(oraSecondi - Number(tempo)) > TOLLERANZA_FIRMA_SECONDI) return false
  try {
    const codifica = new TextEncoder()
    const chiave = await crypto.subtle.importKey('raw', codifica.encode(segreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    const dati = codifica.encode(`${tempo}.${corpo}`)
    for (const firma of firme) {
      if (!ESADECIMALE.test(firma)) continue
      if (await crypto.subtle.verify('HMAC', chiave, daEsadecimale(firma), dati)) return true
    }
  } catch {
    return false
  }
  return false
}

/** Ciò che serve di una sessione di Checkout. */
export interface SessioneAcquisto {
  id: string
  pagata: boolean
  /** Momento della creazione, in millisecondi. */
  creata: number
  email: string | null
  /** Identificativo del Payment Link da cui viene l'acquisto (`plink_...`), se c'è. */
  linkPagamento: string | null
}

const testoNonVuoto = (x: unknown): string | null => (typeof x === 'string' && x.trim() !== '' ? x.trim() : null)

/** Legge i campi che ci interessano da una sessione di Checkout (dalla API o dall'evento del webhook). `null` se non ha la forma attesa. */
export function leggiSessione(grezza: unknown): SessioneAcquisto | null {
  if (typeof grezza !== 'object' || grezza === null) return null
  const s = grezza as Record<string, unknown>
  if (typeof s.id !== 'string' || typeof s.created !== 'number' || !Number.isFinite(s.created)) return null
  const dettagli = typeof s.customer_details === 'object' && s.customer_details !== null ? (s.customer_details as Record<string, unknown>) : {}
  const collegamento = typeof s.payment_link === 'object' && s.payment_link !== null ? (s.payment_link as Record<string, unknown>).id : s.payment_link
  return {
    id: s.id,
    pagata: s.payment_status === 'paid',
    creata: Math.round(s.created * 1000),
    email: testoNonVuoto(dettagli.email) ?? testoNonVuoto(s.customer_email),
    linkPagamento: testoNonVuoto(collegamento),
  }
}

export type EsitoSessione = { tipo: 'trovata'; sessione: SessioneAcquisto } | { tipo: 'sconosciuta' } | { tipo: 'errore' }

/** Chiede a Stripe la sessione. `sconosciuta` = Stripe risponde che non esiste (o la risposta non è una sessione); `errore` = rete o Stripe non disponibili, da riprovare. */
export async function chiediSessione(id: string, chiaveSegreta: string, richiedi: typeof fetch): Promise<EsitoSessione> {
  let risposta: Response
  try {
    risposta = await richiedi(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${chiaveSegreta}`, Accept: 'application/json' },
    })
  } catch {
    return { tipo: 'errore' }
  }
  if (risposta.status === 404 || risposta.status === 400) return { tipo: 'sconosciuta' }
  if (!risposta.ok) return { tipo: 'errore' }
  let corpo: unknown
  try {
    corpo = await risposta.json()
  } catch {
    return { tipo: 'errore' }
  }
  const sessione = leggiSessione(corpo)
  // Una risposta che non è la sessione chiesta non vale come prova di pagamento.
  if (sessione === null || sessione.id !== id) return { tipo: 'sconosciuta' }
  return { tipo: 'trovata', sessione }
}
