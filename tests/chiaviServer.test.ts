import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { firmaChiave as firmaChiaveNode, verificaChiave } from '../electron/licenza'
import type { DatiChiave } from '@/lib/licenza'
import { EMAIL_RICHIESTE, indirizzoPosta, leggiRichiesta } from '@/lib/richiesta'
import { firmaChiave } from '../licenze-server/src/chiave'
import type { Dipendenze, Env } from '../licenze-server/src/env'
import { gestisci } from '../licenze-server/src/gestore'
import { TOLLERANZA_FIRMA_SECONDI, verificaFirmaWebhook } from '../licenze-server/src/stripe'

/* Consegna automatica delle chiavi (Worker in licenze-server/): `npm test`. Chiavi di prova create al momento, in memoria. */

const coppia = generateKeyPairSync('ed25519')
const PRIVATA = coppia.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const PUBBLICA = coppia.publicKey.export({ type: 'spki', format: 'pem' }).toString()
const altra = generateKeyPairSync('ed25519')
const PUBBLICA_ALTRA = altra.publicKey.export({ type: 'spki', format: 'pem' }).toString()

const SESSIONE = 'cs_test_a1B2c3D4e5F6g7H8i9J0'
const T0 = 1_800_000_000_000
const CREATA_S = 1_799_999_000
const SEGRETO_WEBHOOK = 'whsec_prova_non_vera'
const CHIAVE_STRIPE = 'rk_test_prova_non_vera'
const EMAIL = 'marta.rossi@example.com'

const base64url = (testo: string): string => Buffer.from(testo, 'utf8').toString('base64url')

function intestazioneFirmata(corpo: string, segreto: string, secondi: number): string {
  return `t=${secondi},v1=${createHmac('sha256', segreto).update(`${secondi}.${corpo}`).digest('hex')}`
}

interface Prova {
  env: Env
  registro: string[]
  chiamate: Array<{ url: string; init?: RequestInit }>
  dip: Dipendenze
}

function ambiente(opzioni: { sessione?: Record<string, unknown> | 'assente' | 'errore'; env?: Partial<Env>; resend?: number } = {}): Prova {
  const registro: string[] = []
  const chiamate: Prova['chiamate'] = []
  const sessione =
    opzioni.sessione === undefined
      ? { id: SESSIONE, payment_status: 'paid', created: CREATA_S, payment_link: 'plink_123', customer_details: { email: EMAIL } }
      : opzioni.sessione
  const richiedi = (async (url: unknown, init?: RequestInit) => {
    chiamate.push({ url: String(url), init })
    if (String(url).startsWith('https://api.stripe.com/v1/checkout/sessions/')) {
      if (sessione === 'errore') throw new Error('rete assente')
      if (sessione === 'assente') return Response.json({ error: { code: 'resource_missing' } }, { status: 404 })
      return Response.json(sessione)
    }
    if (String(url) === 'https://api.resend.com/emails') return Response.json({ id: 'em_1' }, { status: opzioni.resend ?? 200 })
    throw new Error(`richiesta inattesa: ${String(url)}`)
  }) as typeof fetch
  return {
    env: {
      STRIPE_SECRET_KEY: CHIAVE_STRIPE,
      STRIPE_WEBHOOK_SECRET: SEGRETO_WEBHOOK,
      LICENZA_CHIAVE_PRIVATA: PRIVATA,
      PAGINA_DOWNLOAD: 'https://example.com/scarica',
      EMAIL_ASSISTENZA: 'assistenza@example.com',
      ...opzioni.env,
    },
    registro,
    chiamate,
    dip: { richiedi, ora: () => T0, registra: (riga) => registro.push(riga) },
  }
}

const ritiro = (p: Prova, id: string | null = SESSIONE): Promise<Response> =>
  gestisci(new Request(id === null ? 'https://licenze.example/ritira' : `https://licenze.example/ritira?session_id=${id}`), p.env, p.dip)

/** Estrae la chiave dalla pagina (nel riquadro) e la riporta com'era prima di proteggere i caratteri. */
function chiaveDallaPagina(html: string): string | null {
  const m = /<textarea[^>]*>([^<]*)<\/textarea>/.exec(html)
  return m === null ? null : m[1]
}

function eventoWebhook(tipo: string, sessione: Record<string, unknown>, id = 'evt_1Abc'): string {
  return JSON.stringify({ id, type: tipo, data: { object: sessione } })
}

const webhook = (p: Prova, corpo: string, intestazione: string | null): Promise<Response> =>
  gestisci(
    new Request('https://licenze.example/stripe-webhook', { method: 'POST', body: corpo, headers: intestazione === null ? {} : { 'Stripe-Signature': intestazione } }),
    p.env,
    p.dip,
  )

async function main(): Promise<void> {
  // (a) Compatibilità byte per byte con la firma del programma e con la verifica reale.
  const casi: DatiChiave[] = [
    { v: 1, id: SESSIONE, rilasciata: T0 },
    { v: 1, id: SESSIONE, rilasciata: T0, email: EMAIL },
    { v: 1, id: 'cs_live_é€✓', rilasciata: 1, email: 'zoë+prova@esempio.it' },
  ]
  for (const dati of casi) {
    const mia = await firmaChiave(dati, PRIVATA)
    assert.equal(mia, firmaChiaveNode(dati, PRIVATA), 'stesso testo di firmaChiave di electron/licenza.ts')
    assert.equal(await firmaChiave(dati, PRIVATA), mia, 'deterministica')
    const esito = verificaChiave(mia, PUBBLICA)
    assert.ok(esito.ok)
    assert.deepEqual(esito.dati, dati)
    assert.deepEqual(verificaChiave(mia, PUBBLICA_ALTRA), { ok: false, motivo: 'firma' })
  }
  console.log('ok  la chiave del Worker è identica a quella del programma e si verifica con verificaChiave')

  const buona = await firmaChiave({ v: 1, id: SESSIONE, rilasciata: T0, email: EMAIL }, PRIVATA)
  const [parteDati, parteFirma] = buona.slice('MECH-'.length).split('.')
  const dati = JSON.parse(Buffer.from(parteDati, 'base64url').toString('utf8')) as DatiChiave
  const altriDati = base64url(JSON.stringify({ ...dati, id: 'cs_test_altro' }))
  assert.deepEqual(verificaChiave(`MECH-${altriDati}.${parteFirma}`, PUBBLICA), { ok: false, motivo: 'firma' })
  const firmaMutata = Buffer.from(parteFirma, 'base64url')
  firmaMutata[0] ^= 1
  assert.deepEqual(verificaChiave(`MECH-${parteDati}.${firmaMutata.toString('base64url')}`, PUBBLICA), { ok: false, motivo: 'firma' })
  assert.deepEqual(verificaChiave(`MECH-${parteDati}.`, PUBBLICA).ok, false)
  await assert.rejects(firmaChiave({ v: 1, id: 'x', rilasciata: 1 }, ''))
  await assert.rejects(firmaChiave({ v: 1, id: 'x', rilasciata: 1 }, 'non è un PEM'))
  console.log('ok  id o firma alterati, altra chiave pubblica o PEM rovinato: rifiutati')

  // (b) Firma del webhook.
  const corpo = '{"id":"evt_1","type":"checkout.session.completed"}'
  const adesso = Math.floor(T0 / 1000)
  assert.equal(await verificaFirmaWebhook(corpo, intestazioneFirmata(corpo, SEGRETO_WEBHOOK, adesso), SEGRETO_WEBHOOK, adesso), true)
  assert.equal(await verificaFirmaWebhook(corpo, intestazioneFirmata(corpo, 'whsec_altro', adesso), SEGRETO_WEBHOOK, adesso), false)
  assert.equal(await verificaFirmaWebhook(corpo + ' ', intestazioneFirmata(corpo, SEGRETO_WEBHOOK, adesso), SEGRETO_WEBHOOK, adesso), false)
  // Tolleranza di 5 minuti, in entrambi i sensi.
  const vecchio = adesso - TOLLERANZA_FIRMA_SECONDI
  assert.equal(await verificaFirmaWebhook(corpo, intestazioneFirmata(corpo, SEGRETO_WEBHOOK, vecchio), SEGRETO_WEBHOOK, adesso), true)
  assert.equal(await verificaFirmaWebhook(corpo, intestazioneFirmata(corpo, SEGRETO_WEBHOOK, vecchio - 1), SEGRETO_WEBHOOK, adesso), false)
  assert.equal(await verificaFirmaWebhook(corpo, intestazioneFirmata(corpo, SEGRETO_WEBHOOK, adesso + TOLLERANZA_FIRMA_SECONDI + 1), SEGRETO_WEBHOOK, adesso), false)
  // Intestazione mancante o malformata.
  const valida = intestazioneFirmata(corpo, SEGRETO_WEBHOOK, adesso)
  const hex = valida.split('v1=')[1]
  for (const rotta of [null, '', 'xxx', `t=${adesso}`, `v1=${hex}`, `t=abc,v1=${hex}`, `t=${adesso},v1=`, `t=${adesso},v1=zz${hex.slice(2)}`, `t=${adesso},v1=${hex.slice(1)}`, `t=${adesso};v1=${hex}`, `t=-5,v1=${hex}`]) {
    assert.equal(await verificaFirmaWebhook(corpo, rotta, SEGRETO_WEBHOOK, adesso), false, `malformata: ${String(rotta)}`)
  }
  assert.equal(await verificaFirmaWebhook(corpo, valida, '', adesso), false)
  // Più firme v1 (rotazione del segreto): basta una buona.
  assert.equal(await verificaFirmaWebhook(corpo, `t=${adesso},v1=${'0'.repeat(64)},v1=${hex}`, SEGRETO_WEBHOOK, adesso), true)
  assert.equal(await verificaFirmaWebhook(corpo, `t=${adesso},v0=${hex}`, SEGRETO_WEBHOOK, adesso), false)
  console.log('ok  firma del webhook: valida, segreto sbagliato, troppo vecchia, intestazione malformata')

  // (c) /ritira
  {
    const p = ambiente()
    const r = await ritiro(p)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('Content-Type') ?? '', /text\/html/)
    assert.equal(r.headers.get('Cache-Control'), 'no-store')
    const html = await r.text()
    const chiave = chiaveDallaPagina(html)
    assert.ok(chiave !== null)
    const esito = verificaChiave(chiave, PUBBLICA)
    assert.ok(esito.ok)
    assert.deepEqual(esito.dati, { v: 1, id: SESSIONE, rilasciata: CREATA_S * 1000, email: EMAIL })
    assert.match(html, /Opzioni/)
    assert.match(html, /Licenza/)
    assert.match(html, /href="https:\/\/example\.com\/scarica"/)
    assert.match(html, /assistenza@example\.com/)
    assert.match(html, /Conserva/)
    assert.doesNotMatch(html, /https?:\/\/(?!example\.com|licenze\.example)/, 'nessuna risorsa esterna')
    const stripe = p.chiamate[0]
    assert.equal(stripe.url, `https://api.stripe.com/v1/checkout/sessions/${SESSIONE}`)
    assert.equal((stripe.init?.headers as Record<string, string>).Authorization, `Bearer ${CHIAVE_STRIPE}`)
    // Ricaricare la pagina dà la stessa chiave.
    assert.equal(chiaveDallaPagina(await (await ritiro(p)).text()), chiave)
    // Mai la chiave né l'email nel registro.
    const tutto = p.registro.join('\n')
    assert.doesNotMatch(tutto, /MECH-/)
    assert.ok(!tutto.includes(EMAIL) && !tutto.includes(parteDati) && !tutto.includes(SESSIONE) && !tutto.includes(CHIAVE_STRIPE) && !tutto.includes('PRIVATE KEY'))
  }
  {
    // Senza email nella sessione: la chiave non ha il campo email.
    const p = ambiente({ sessione: { id: SESSIONE, payment_status: 'paid', created: CREATA_S, payment_link: null, customer_details: null } })
    const r = await ritiro(p)
    assert.equal(r.status, 200)
    const esito = verificaChiave(chiaveDallaPagina(await r.text()), PUBBLICA)
    assert.ok(esito.ok)
    assert.deepEqual(esito.dati, { v: 1, id: SESSIONE, rilasciata: CREATA_S * 1000 })
  }
  console.log('ok  ritiro: pagamento riuscito, chiave valida e sempre la stessa')

  for (const [nome, p, id, stato] of [
    ['non pagata', ambiente({ sessione: { id: SESSIONE, payment_status: 'unpaid', created: CREATA_S } }), SESSIONE, 402],
    ['nessun pagamento richiesto', ambiente({ sessione: { id: SESSIONE, payment_status: 'no_payment_required', created: CREATA_S } }), SESSIONE, 402],
    ['sessione sconosciuta', ambiente({ sessione: 'assente' }), SESSIONE, 404],
    ['risposta di un\'altra sessione', ambiente({ sessione: { id: 'cs_test_zzzzzzzzzz', payment_status: 'paid', created: CREATA_S } }), SESSIONE, 404],
    ['altro Payment Link', ambiente({ env: { STRIPE_PAYMENT_LINK_ID: 'plink_ATTESO' } }), SESSIONE, 404],
    ['senza session_id', ambiente(), null, 404],
    ['session_id non valido', ambiente(), 'abc', 404],
    ['session_id con caratteri strani', ambiente(), '..%2Fx', 404],
    ['Stripe non raggiungibile', ambiente({ sessione: 'errore' }), SESSIONE, 503],
    ['segreto Stripe mancante', ambiente({ env: { STRIPE_SECRET_KEY: '' } }), SESSIONE, 500],
    ['chiave privata mancante', ambiente({ env: { LICENZA_CHIAVE_PRIVATA: '' } }), SESSIONE, 500],
    ['chiave privata rovinata', ambiente({ env: { LICENZA_CHIAVE_PRIVATA: 'rovinata' } }), SESSIONE, 500],
  ] as const) {
    const r = await ritiro(p, id)
    assert.equal(r.status, stato, nome)
    const html = await r.text()
    assert.doesNotMatch(html, /MECH-/, `${nome}: nessuna chiave`)
    assert.doesNotMatch(html, /<textarea/, `${nome}: nessun riquadro`)
    assert.doesNotMatch(p.registro.join('\n'), /MECH-/)
    if (id === null || id === 'abc' || id === '..%2Fx') assert.equal(p.chiamate.length, 0, `${nome}: Stripe non interpellato`)
  }
  {
    // Il Payment Link giusto passa; il valore del download non https non diventa un link.
    const p = ambiente({ env: { STRIPE_PAYMENT_LINK_ID: 'plink_123', PAGINA_DOWNLOAD: 'javascript:alert(1)' } })
    const html = await (await ritiro(p)).text()
    assert.ok(chiaveDallaPagina(html) !== null)
    assert.doesNotMatch(html, /javascript:/)
    assert.doesNotMatch(html, /Scarica Mech Simulator/)
  }
  {
    // Un'email con caratteri speciali non rompe la pagina (ma resta nella chiave, firmata).
    const p = ambiente({ sessione: { id: SESSIONE, payment_status: 'paid', created: CREATA_S, customer_details: { email: '"><script>x</script>@e.it' } } })
    const html = await (await ritiro(p)).text()
    assert.doesNotMatch(html, /<script>x/)
  }
  console.log('ok  ritiro: non pagato, sconosciuto, altro link, errori: mai una chiave e mai nel registro')

  // Rotte e metodi
  {
    const p = ambiente()
    const casa = await gestisci(new Request('https://licenze.example/'), p.env, p.dip)
    assert.equal(casa.status, 200)
    assert.match(await casa.text(), /Servizio licenze di Mech Simulator/)
    assert.equal((await gestisci(new Request('https://licenze.example/ritira', { method: 'POST' }), p.env, p.dip)).status, 405)
    assert.equal((await gestisci(new Request('https://licenze.example/stripe-webhook'), p.env, p.dip)).status, 405)
    assert.equal((await gestisci(new Request('https://licenze.example/altro'), p.env, p.dip)).status, 404)
    assert.equal(p.chiamate.length, 0)
  }
  console.log('ok  pagina iniziale, metodi e rotte sconosciute')

  // Richieste di licenza dal modulo del programma
  {
    const dati = { nome: ' Marta\nRossi ', azienda: 'Officine Rossi', email: EMAIL, postazioni: 3, messaggio: 'Ci serve entro lunedì.', versione: '1.13.0' }
    const manda = (p: Prova, corpo: string) => gestisci(new Request('https://licenze.example/richiesta', { method: 'POST', body: corpo }), p.env, p.dip)
    const p = ambiente({ env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: '' } })
    assert.equal((await manda(p, JSON.stringify(dati))).status, 200)
    const email = JSON.parse(String(p.chiamate[0].init?.body)) as Record<string, unknown>
    assert.deepEqual([email.to, email.reply_to, email.subject], [[EMAIL_RICHIESTE], EMAIL, 'Richiesta di licenza Mech Simulator: Officine Rossi'])
    assert.equal(email.text, `Nome: Marta Rossi\nAzienda: Officine Rossi\nEmail: ${EMAIL}\nPostazioni: 3\nVersione: 1.13.0\n\nCi serve entro lunedì.`)
    assert.ok(!p.registro.join().includes(EMAIL), 'nel registro non finiscono dati di chi scrive')
    for (const cattivo of ['{', 'null', JSON.stringify({ ...dati, nome: '' }), JSON.stringify({ ...dati, email: 'a@b.it, altri@c.it' })]) assert.equal((await manda(p, cattivo)).status, 400)
    assert.equal((await manda(p, 'x'.repeat(9000))).status, 413)
    assert.equal(p.chiamate.length, 1, 'una richiesta storta non manda nulla')
    assert.equal((await manda(ambiente({ env: { RESEND_API_KEY: 're_prova', LIMITE_RICHIESTE: { limit: async () => ({ success: false }) } } }), JSON.stringify(dati))).status, 429)
    assert.equal((await manda(ambiente({ env: { RESEND_API_KEY: '' } }), JSON.stringify(dati))).status, 500)
    assert.equal((await manda(ambiente({ env: { RESEND_API_KEY: 're_prova' }, resend: 500 }), JSON.stringify(dati))).status, 502)
    const posta = new URL(indirizzoPosta(leggiRichiesta(dati)!))
    assert.equal(posta.pathname, EMAIL_RICHIESTE)
    assert.match(posta.searchParams.get('body') ?? '', /Postazioni: 3/)
    const lungo = indirizzoPosta(leggiRichiesta({ ...dati, nome: 'à'.repeat(500), azienda: 'è'.repeat(500), messaggio: 'x'.repeat(5000) })!)
    assert.ok(lungo.length < 2000, 'Windows taglia gli indirizzi lunghi')
  }
  console.log('ok  richiesta di licenza: email al titolare, dati storti e troppe richieste rifiutati')

  // Webhook
  const sessionePagata = { id: SESSIONE, payment_status: 'paid', created: CREATA_S, payment_link: 'plink_123', customer_details: { email: EMAIL } }
  {
    const p = ambiente({ env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: 'Mech Simulator <licenze@example.com>' } })
    const c = eventoWebhook('checkout.session.completed', sessionePagata)
    const r = await webhook(p, c, intestazioneFirmata(c, SEGRETO_WEBHOOK, adesso))
    assert.equal(r.status, 200)
    const invio = p.chiamate.find((x) => x.url === 'https://api.resend.com/emails')
    assert.ok(invio)
    const intest = invio.init?.headers as Record<string, string>
    assert.equal(intest.Authorization, 'Bearer re_prova')
    assert.equal(intest['Idempotency-Key'], `chiave-${SESSIONE}`)
    const messaggio = JSON.parse(String(invio.init?.body)) as { from: string; to: string[]; text: string }
    assert.equal(messaggio.from, 'Mech Simulator <licenze@example.com>')
    assert.deepEqual(messaggio.to, [EMAIL])
    const nelTesto = /MECH-[A-Za-z0-9_.-]+/.exec(messaggio.text)
    assert.ok(nelTesto)
    assert.ok(verificaChiave(nelTesto[0], PUBBLICA).ok)
    // È la stessa chiave che consegna la pagina di ritiro.
    assert.equal(nelTesto[0], chiaveDallaPagina(await (await ritiro(p)).text()))
    const tutto = p.registro.join('\n')
    assert.match(tutto, /evt_1Abc/)
    assert.ok(!tutto.includes('MECH-') && !tutto.includes(EMAIL))
    // Stesso evento due volte: stessa email, stessa chiave di idempotenza.
    await webhook(p, c, intestazioneFirmata(c, SEGRETO_WEBHOOK, adesso))
    const invii = p.chiamate.filter((x) => x.url === 'https://api.resend.com/emails')
    assert.equal(invii.length, 2)
    assert.equal(invii[0].init?.body, invii[1].init?.body)
  }
  {
    const p = ambiente({ env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: 'a@example.com' } })
    const c = eventoWebhook('checkout.session.completed', sessionePagata)
    assert.equal((await webhook(p, c, intestazioneFirmata(c, 'whsec_altro', adesso))).status, 400)
    assert.equal((await webhook(p, c, `t=${adesso - 3600},v1=${createHmac('sha256', SEGRETO_WEBHOOK).update(`${adesso - 3600}.${c}`).digest('hex')}`)).status, 400)
    assert.equal((await webhook(p, c, null)).status, 400)
    assert.equal((await webhook(p, '{non json', intestazioneFirmata('{non json', SEGRETO_WEBHOOK, adesso))).status, 400)
    assert.equal(p.chiamate.length, 0, 'nessuna email con firma non valida')
    // Altri eventi, pagamento non completato, altro Payment Link: confermati ma senza email.
    const altroEvento = eventoWebhook('charge.refunded', sessionePagata)
    assert.equal((await webhook(p, altroEvento, intestazioneFirmata(altroEvento, SEGRETO_WEBHOOK, adesso))).status, 200)
    const nonPagata = eventoWebhook('checkout.session.completed', { ...sessionePagata, payment_status: 'unpaid' })
    assert.equal((await webhook(p, nonPagata, intestazioneFirmata(nonPagata, SEGRETO_WEBHOOK, adesso))).status, 200)
    const altroLink = eventoWebhook('checkout.session.completed', { ...sessionePagata, payment_link: 'plink_altro' })
    const p2 = ambiente({ env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: 'a@example.com', STRIPE_PAYMENT_LINK_ID: 'plink_123' } })
    assert.equal((await webhook(p2, altroLink, intestazioneFirmata(altroLink, SEGRETO_WEBHOOK, adesso))).status, 200)
    assert.equal(p.chiamate.length, 0)
    assert.equal(p2.chiamate.length, 0)
    // Pagamento asincrono riuscito.
    const asincrono = eventoWebhook('checkout.session.async_payment_succeeded', sessionePagata, 'evt_2')
    assert.equal((await webhook(p, asincrono, intestazioneFirmata(asincrono, SEGRETO_WEBHOOK, adesso))).status, 200)
    assert.equal(p.chiamate.length, 1)
  }
  {
    // Senza Resend: solo conferma. Resend che fallisce: 502 perché Stripe riprovi. Cliente senza email: conferma.
    const senza = ambiente()
    const c = eventoWebhook('checkout.session.completed', sessionePagata)
    assert.equal((await webhook(senza, c, intestazioneFirmata(c, SEGRETO_WEBHOOK, adesso))).status, 200)
    assert.equal(senza.chiamate.length, 0)
    const guasto = ambiente({ resend: 500, env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: 'a@example.com' } })
    assert.equal((await webhook(guasto, c, intestazioneFirmata(c, SEGRETO_WEBHOOK, adesso))).status, 502)
    assert.ok(!guasto.registro.join('\n').includes(EMAIL))
    const senzaEmail = eventoWebhook('checkout.session.completed', { ...sessionePagata, customer_details: {} })
    const p = ambiente({ env: { RESEND_API_KEY: 're_prova', EMAIL_MITTENTE: 'a@example.com' } })
    assert.equal((await webhook(p, senzaEmail, intestazioneFirmata(senzaEmail, SEGRETO_WEBHOOK, adesso))).status, 200)
    assert.equal(p.chiamate.length, 0)
  }
  console.log('ok  webhook: firma, eventi, copia per email idempotente, nessun dato nel registro')
}

main().catch((errore: unknown) => {
  console.error(errore)
  process.exit(1)
})
