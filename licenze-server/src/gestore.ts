import { EMAIL_RICHIESTE, emailRichiesta, leggiRichiesta } from '../../src/lib/richiesta'
import { firmaChiave } from './chiave'
import type { Dipendenze, Env } from './env'
import { indirizzoHttps, paginaChiave, paginaIniziale, paginaMessaggio, testoEmail } from './pagine'
import { chiediSessione, idSessioneValido, leggiSessione, verificaFirmaWebhook, type SessioneAcquisto } from './stripe'

/**
 * Le quattro rotte del servizio, senza dipendere da Cloudflare: `Request` e `Response` standard,
 * rete, orologio e registro arrivano da `Dipendenze`.
 */

const LIMITE_CORPO_WEBHOOK = 1_000_000
const LIMITE_CORPO_RICHIESTA = 8_000
const EVENTI_PAGAMENTO = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])

const impostato = (valore: string | undefined): string | null => (valore !== undefined && valore.trim() !== '' ? valore.trim() : null)

const INTESTAZIONI_PAGINA: Record<string, string> = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}

function pagina(html: string, stato: number, extra: Record<string, string> = {}, nonce?: string): Response {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; ${nonce ? `script-src 'nonce-${nonce}'; ` : ''}base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  return new Response(html, { status: stato, headers: { ...INTESTAZIONI_PAGINA, 'Content-Security-Policy': csp, ...extra } })
}

const testo = (corpo: string, stato: number, extra: Record<string, string> = {}): Response =>
  new Response(corpo, { status: stato, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } })

function creaNonce(): string {
  const byte = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...byte))
}

/** I dati della chiave per un acquisto: id = sessione, quindi la stessa sessione dà sempre la stessa chiave. */
const chiaveDellAcquisto = (sessione: SessioneAcquisto, chiavePrivata: string): Promise<string> =>
  firmaChiave(
    sessione.email === null
      ? { v: 1, id: sessione.id, rilasciata: sessione.creata }
      : { v: 1, id: sessione.id, rilasciata: sessione.creata, email: sessione.email },
    chiavePrivata,
  )

const daQuestoLink = (sessione: SessioneAcquisto, env: Env): boolean => {
  const atteso = impostato(env.STRIPE_PAYMENT_LINK_ID)
  return atteso === null || sessione.linkPagamento === atteso
}

async function ritira(richiesta: Request, env: Env, dip: Dipendenze): Promise<Response> {
  const assistenza = impostato(env.EMAIL_ASSISTENZA)
  const segretoStripe = impostato(env.STRIPE_SECRET_KEY)
  const chiavePrivata = impostato(env.LICENZA_CHIAVE_PRIVATA)
  if (segretoStripe === null || chiavePrivata === null) {
    dip.registra('ritiro: servizio non configurato')
    return pagina(paginaMessaggio('Servizio non disponibile', ['Il servizio non è ancora pronto. Riprova più tardi.'], assistenza), 500)
  }

  const idSessione = new URL(richiesta.url).searchParams.get('session_id')
  if (!idSessioneValido(idSessione)) {
    dip.registra('ritiro: indirizzo senza sessione valida')
    return pagina(paginaMessaggio('Acquisto non trovato', ["Questo indirizzo non corrisponde a nessun acquisto. Apri il collegamento che ti ha mostrato il pagamento, oppure controlla l'email di conferma."], assistenza), 404)
  }

  const esito = await chiediSessione(idSessione, segretoStripe, dip.richiedi)
  if (esito.tipo === 'errore') {
    dip.registra('ritiro: Stripe non raggiungibile')
    return pagina(
      paginaMessaggio('Riprova fra un momento', ["Non riesco a controllare il pagamento in questo istante. Non hai perso nulla: ricarica questa pagina fra qualche secondo."], assistenza),
      503,
      { 'Retry-After': '10' },
    )
  }
  if (esito.tipo === 'sconosciuta' || !daQuestoLink(esito.sessione, env)) {
    dip.registra('ritiro: acquisto sconosciuto')
    return pagina(paginaMessaggio('Acquisto non trovato', ["Questo indirizzo non corrisponde a nessun acquisto. Apri il collegamento che ti ha mostrato il pagamento, oppure controlla l'email di conferma."], assistenza), 404)
  }
  if (!esito.sessione.pagata) {
    dip.registra('ritiro: pagamento non completato')
    return pagina(
      paginaMessaggio('Pagamento non ancora completato', ['Non risulta ancora un pagamento riuscito per questo acquisto. Se hai appena pagato, attendi qualche istante e ricarica la pagina; se il pagamento è stato annullato, nessuna chiave viene rilasciata.'], assistenza),
      402,
    )
  }

  let chiave: string
  try {
    chiave = await chiaveDellAcquisto(esito.sessione, chiavePrivata)
  } catch {
    dip.registra('ritiro: firma non riuscita')
    return pagina(paginaMessaggio('Servizio non disponibile', ['Non riesco a preparare la chiave in questo momento. Il pagamento è registrato: riprova più tardi.'], assistenza), 500)
  }
  dip.registra('ritiro: chiave consegnata')
  const nonce = creaNonce()
  return pagina(paginaChiave({ chiave, scarica: indirizzoHttps(env.PAGINA_DOWNLOAD), assistenza, nonce }), 200, {}, nonce)
}

const idEventoPerRegistro = (evento: unknown): string => {
  const id = typeof evento === 'object' && evento !== null ? (evento as { id?: unknown }).id : undefined
  return typeof id === 'string' && /^evt_[A-Za-z0-9_]{1,100}$/.test(id) ? id : 'evento-sconosciuto'
}

async function webhook(richiesta: Request, env: Env, dip: Dipendenze): Promise<Response> {
  const segreto = impostato(env.STRIPE_WEBHOOK_SECRET)
  if (segreto === null) {
    dip.registra('webhook: servizio non configurato')
    return testo('non configurato', 500)
  }
  const dichiarata = Number(richiesta.headers.get('Content-Length') ?? 0)
  if (dichiarata > LIMITE_CORPO_WEBHOOK) return testo('corpo troppo grande', 413)
  const corpo = await richiesta.text()
  if (corpo.length > LIMITE_CORPO_WEBHOOK) return testo('corpo troppo grande', 413)

  if (!(await verificaFirmaWebhook(corpo, richiesta.headers.get('Stripe-Signature'), segreto, Math.floor(dip.ora() / 1000)))) {
    dip.registra('webhook: firma non valida')
    return testo('firma non valida', 400)
  }

  let evento: unknown
  try {
    evento = JSON.parse(corpo)
  } catch {
    dip.registra('webhook: corpo non valido')
    return testo('corpo non valido', 400)
  }
  const id = idEventoPerRegistro(evento)
  const { type, data } = (typeof evento === 'object' && evento !== null ? evento : {}) as { type?: unknown; data?: { object?: unknown } }
  if (typeof type !== 'string' || !EVENTI_PAGAMENTO.has(type)) {
    dip.registra(`webhook ${id}: evento ignorato`)
    return testo('ignorato', 200)
  }
  const sessione = leggiSessione(data?.object)
  if (sessione === null || !daQuestoLink(sessione, env)) {
    dip.registra(`webhook ${id}: sessione ignorata`)
    return testo('ignorato', 200)
  }
  if (!sessione.pagata) {
    dip.registra(`webhook ${id}: pagamento non ancora completato`)
    return testo('in attesa', 200)
  }

  const chiaveResend = impostato(env.RESEND_API_KEY)
  const mittente = impostato(env.EMAIL_MITTENTE)
  if (chiaveResend === null || mittente === null) {
    dip.registra(`webhook ${id}: ricevuto, nessuna email configurata`)
    return testo('ricevuto', 200)
  }
  if (sessione.email === null) {
    dip.registra(`webhook ${id}: ricevuto, il cliente non ha lasciato un'email`)
    return testo('ricevuto', 200)
  }
  const chiavePrivata = impostato(env.LICENZA_CHIAVE_PRIVATA)
  if (chiavePrivata === null) {
    dip.registra(`webhook ${id}: servizio non configurato`)
    return testo('non configurato', 500)
  }

  let chiave: string
  try {
    chiave = await chiaveDellAcquisto(sessione, chiavePrivata)
  } catch {
    dip.registra(`webhook ${id}: firma non riuscita`)
    return testo('firma non riuscita', 500)
  }
  let risposta: Response
  try {
    risposta = await dip.richiedi('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chiaveResend}`,
        'Content-Type': 'application/json',
        // Stripe può rimandare lo stesso evento: Resend non manda due volte la stessa email.
        'Idempotency-Key': `chiave-${sessione.id}`,
      },
      body: JSON.stringify({
        from: mittente,
        to: [sessione.email],
        subject: 'La tua chiave di licenza di Mech Simulator',
        text: testoEmail(chiave, indirizzoHttps(env.PAGINA_DOWNLOAD), impostato(env.EMAIL_ASSISTENZA)),
      }),
    })
  } catch {
    dip.registra(`webhook ${id}: invio email non riuscito (rete)`)
    return testo('email non inviata', 502)
  }
  if (!risposta.ok) {
    // Stripe riprova più volte nei giorni seguenti: la copia arriverà appena Resend risponde.
    dip.registra(`webhook ${id}: invio email non riuscito (stato ${risposta.status})`)
    return testo('email non inviata', 502)
  }
  dip.registra(`webhook ${id}: email inviata`)
  return testo('ok', 200)
}

/** Il modulo del programma: la richiesta diventa un'email al titolare, con «Rispondi» diretto a chi l'ha scritta. */
async function richiestaLicenza(richiesta: Request, env: Env, dip: Dipendenze): Promise<Response> {
  const chiaveResend = impostato(env.RESEND_API_KEY)
  if (chiaveResend === null) {
    dip.registra('richiesta: servizio non configurato')
    return testo('non configurato', 500)
  }
  const limite = await env.LIMITE_RICHIESTE?.limit({ key: richiesta.headers.get('CF-Connecting-IP') ?? 'locale' })
  if (limite && !limite.success) return testo('troppe richieste', 429)
  const corpo = await richiesta.text()
  if (corpo.length > LIMITE_CORPO_RICHIESTA) return testo('corpo troppo grande', 413)
  let dati: unknown
  try {
    dati = JSON.parse(corpo)
  } catch {
    return testo('corpo non valido', 400)
  }
  const letta = leggiRichiesta(dati)
  if (letta === null) return testo('dati non validi', 400)
  const { versione } = dati as { versione?: unknown }
  const { oggetto, testo: scritto } = emailRichiesta(letta, typeof versione === 'string' && /^[\w.-]{1,20}$/.test(versione) ? versione : undefined)
  try {
    const risposta = await dip.richiedi('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chiaveResend}`, 'Content-Type': 'application/json' },
      // Senza un dominio verificato Resend spedisce da questo indirizzo, ma solo alla casella del proprio account: basta.
      body: JSON.stringify({ from: impostato(env.EMAIL_MITTENTE) ?? 'Mech Simulator <onboarding@resend.dev>', to: [EMAIL_RICHIESTE], reply_to: letta.email, subject: oggetto, text: scritto }),
    })
    if (risposta.ok) {
      dip.registra('richiesta: inviata')
      return testo('ok', 200)
    }
    dip.registra(`richiesta: invio non riuscito (stato ${risposta.status})`)
  } catch {
    dip.registra('richiesta: invio non riuscito (rete)')
  }
  return testo('email non inviata', 502)
}

export async function gestisci(richiesta: Request, env: Env, dip: Dipendenze): Promise<Response> {
  const { pathname } = new URL(richiesta.url)
  const consentiti = (metodi: string): Response => testo('metodo non consentito', 405, { Allow: metodi })
  if (pathname === '/') {
    return richiesta.method === 'GET' || richiesta.method === 'HEAD' ? pagina(paginaIniziale(), 200) : consentiti('GET, HEAD')
  }
  if (pathname === '/ritira') return richiesta.method === 'GET' ? ritira(richiesta, env, dip) : consentiti('GET')
  if (pathname === '/stripe-webhook') return richiesta.method === 'POST' ? webhook(richiesta, env, dip) : consentiti('POST')
  if (pathname === '/richiesta') return richiesta.method === 'POST' ? richiestaLicenza(richiesta, env, dip) : consentiti('POST')
  return pagina(paginaMessaggio('Pagina non trovata', ['Questo indirizzo non esiste.'], null), 404)
}
