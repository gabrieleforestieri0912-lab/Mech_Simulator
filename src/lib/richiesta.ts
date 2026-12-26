/**
 * Richiesta di licenza scritta nel modulo del programma: controlli e invio.
 * La usano la finestra e il processo principale (`electron/main.ts`): niente import, così gira in entrambi.
 */

/** Dove arrivano le richieste. */
export const EMAIL_RICHIESTE = 'gabriele.forestieri0912@gmail.com'
/** FormSubmit gira la richiesta per email a chi ha confermato quell'indirizzo, senza account né chiavi. */
export const SERVER_RICHIESTE = `https://formsubmit.co/ajax/${EMAIL_RICHIESTE}`
/** FormSubmit vuole sapere da quale sito arriva il modulo: un programma non ne ha, si indica la pagina del progetto. */
const ORIGINE = 'https://github.com/gabrieleforestieri0912-lab/Mech_Simulator'

export interface RichiestaLicenza {
  nome: string
  azienda: string
  email: string
  /** Su quanti computer si userà. */
  postazioni: number
  messaggio: string
}

/** Caratteri al massimo per campo. */
export const LIMITI = { nome: 80, azienda: 80, email: 120, messaggio: 2000 } as const
export const POSTAZIONI_MASSIME = 999

/** `incerta`: il servizio ha preso la richiesta ma non ha risposto in tempo, di solito arriva lo stesso. */
export type EsitoRichiesta = 'inviata' | 'incerta' | 'errore'

/** Un'emoji tagliata a metà arriverebbe illeggibile. */
const intero = (testo: string): string => testo.replace(/\p{Cs}/gu, '')

const riga = (valore: unknown, limite: number): string =>
  typeof valore === 'string' ? intero(valore.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, limite)) : ''

export const emailValida = (testo: string): boolean => /^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]{2,}$/.test(testo)

/** I dati arrivano dalla finestra o dalla rete: si ricostruiscono campo per campo, `null` se manca l'indispensabile. */
export function leggiRichiesta(valore: unknown): RichiestaLicenza | null {
  if (typeof valore !== 'object' || valore === null) return null
  const dati = valore as Record<string, unknown>
  const nome = riga(dati.nome, LIMITI.nome)
  const email = riga(dati.email, LIMITI.email)
  if (nome === '' || !emailValida(email)) return null
  const postazioni = Number(dati.postazioni)
  const messaggio = typeof dati.messaggio === 'string' ? intero(dati.messaggio.replace(/[^\P{C}\n]+/gu, '').trim().slice(0, LIMITI.messaggio)) : ''
  return {
    nome,
    azienda: riga(dati.azienda, LIMITI.azienda),
    email,
    postazioni: Number.isInteger(postazioni) ? Math.min(POSTAZIONI_MASSIME, Math.max(1, postazioni)) : 1,
    messaggio
  }
}

/** Manda la richiesta. Un errore porta il motivo: finisce nel registro del programma. */
export async function mandaRichiesta(richiesta: RichiestaLicenza, versione: string, rete: typeof fetch): Promise<void> {
  const { nome, azienda, email, postazioni, messaggio } = richiesta
  const risposta = await rete(SERVER_RICHIESTE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: new URL(ORIGINE).origin, Referer: ORIGINE },
    // Senza, Chromium ferma una provenienza completa verso un altro sito (ERR_BLOCKED_BY_CLIENT).
    referrerPolicy: 'unsafe-url',
    // `email` è il nome che FormSubmit usa per «Rispondi»; quelli con il trattino basso sono suoi.
    body: JSON.stringify({
      _subject: `Richiesta di licenza Mech Simulator: ${azienda || nome}`,
      _template: 'table',
      Nome: nome,
      Azienda: azienda || '-',
      email,
      Postazioni: postazioni,
      Versione: versione,
      Messaggio: messaggio || '-'
    }),
    // FormSubmit nei momenti lenti ci mette più di un minuto.
    signal: AbortSignal.timeout(120_000)
  })
  const corpo = (await risposta.json().catch(() => null)) as { success?: unknown; message?: unknown } | null
  // Anche un rifiuto torna con stato 200: vale solo il campo `success`, che è un testo.
  if (!risposta.ok || String(corpo?.success) !== 'true') throw new Error(`Richiesta di licenza non inviata (${risposta.status}): ${String(corpo?.message ?? 'nessun motivo').slice(0, 300)}`)
}
