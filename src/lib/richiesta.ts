/**
 * Richiesta di licenza scritta nel modulo del programma: controlli e testo dell'email.
 * Lo stesso file serve al processo principale (`electron/main.ts`) e al server delle licenze (`licenze-server/`):
 * niente import, così gira ovunque.
 */

/** Dove arrivano le richieste. */
export const EMAIL_RICHIESTE = 'gabriele.forestieri0912@gmail.com'
/**
 * Indirizzo `https://…/richiesta` del server delle licenze pubblicato (`licenze-server/LEGGIMI.md`).
 * Vuoto finché non c'è: il modulo prepara l'email nel programma di posta di chi la manda.
 */
export const SERVER_RICHIESTE = ''

export interface RichiestaLicenza {
  nome: string
  azienda: string
  email: string
  /** Su quanti computer si userà. */
  postazioni: number
  messaggio: string
}

/** Caratteri al massimo per campo. Il messaggio resta corto perché Windows taglia gli indirizzi `mailto:` lunghi. */
export const LIMITI = { nome: 80, azienda: 80, email: 120, messaggio: 400 } as const
export const POSTAZIONI_MASSIME = 999

/** `inviata`: l'email è partita dal server. `posta`: è pronta nel programma di posta, va premuto Invia. */
export type EsitoRichiesta = 'inviata' | 'posta' | 'errore'

/** Un'emoji tagliata a metà farebbe fallire `encodeURIComponent`. */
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

export function emailRichiesta(richiesta: RichiestaLicenza, versione?: string): { oggetto: string; testo: string } {
  const { nome, azienda, email, postazioni, messaggio } = richiesta
  const righe = [`Nome: ${nome}`, `Azienda: ${azienda || '-'}`, `Email: ${email}`, `Postazioni: ${postazioni}`]
  if (versione) righe.push(`Versione: ${versione}`)
  if (messaggio) righe.push('', messaggio)
  return { oggetto: `Richiesta di licenza Mech Simulator: ${azienda || nome}`, testo: righe.join('\n') }
}

export function indirizzoPosta(richiesta: RichiestaLicenza, versione?: string): string {
  const { oggetto, testo } = emailRichiesta(richiesta, versione)
  const indirizzo = `mailto:${EMAIL_RICHIESTE}?subject=${encodeURIComponent(oggetto)}&body=${encodeURIComponent(testo.replace(/\n/g, '\r\n'))}`
  // Accenti ed emoji pesano fino a dodici caratteri l'uno: se non ci sta, si accorcia il messaggio, mai i dati.
  if (indirizzo.length <= 2000 || richiesta.messaggio === '') return indirizzo
  return indirizzoPosta({ ...richiesta, messaggio: intero(richiesta.messaggio.slice(0, -20)) }, versione)
}
