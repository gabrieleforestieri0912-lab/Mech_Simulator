import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { normalizzaChiave, type DatiChiave } from '../src/lib/licenza'

/**
 * Firma e verifica delle chiavi di licenza (Ed25519, `node:crypto`).
 * Formato del testo: `MECH-<dati JSON in base64url>.<firma in base64url>`; la firma copre
 * esattamente i byte dei dati così come sono nel testo, quindi non serve alcuna canonicalizzazione.
 */

const PREFISSO = 'MECH-'
const BASE64URL = /^[A-Za-z0-9_-]+$/

export type EsitoVerifica = { ok: true; dati: DatiChiave } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }

/** Usata solo dallo strumento per emettere le chiavi (chiave privata in formato PEM). */
export function firmaChiave(dati: DatiChiave, chiavePrivataPem: string): string {
  const byteDati = Buffer.from(JSON.stringify(dati), 'utf8')
  const firma = sign(null, byteDati, createPrivateKey(chiavePrivataPem))
  return `${PREFISSO}${byteDati.toString('base64url')}.${firma.toString('base64url')}`
}

/** Non lancia mai: ogni errore diventa un motivo. Normalizza il testo, quindi spazi e a capo incollati non contano. */
export function verificaChiave(testo: string, chiavePubblicaPem: string): EsitoVerifica {
  const pulito = normalizzaChiave(testo)
  if (!pulito.startsWith(PREFISSO)) return { ok: false, motivo: 'formato' }
  const parti = pulito.slice(PREFISSO.length).split('.')
  if (parti.length !== 2) return { ok: false, motivo: 'formato' }
  const [parteDati, parteFirma] = parti
  if (!BASE64URL.test(parteDati) || !BASE64URL.test(parteFirma)) return { ok: false, motivo: 'formato' }

  const byteDati = Buffer.from(parteDati, 'base64url')
  let firmaValida = false
  try {
    firmaValida = verify(null, byteDati, createPublicKey(chiavePubblicaPem), Buffer.from(parteFirma, 'base64url'))
  } catch {
    // Chiave pubblica vuota o rovinata: nessuna chiave si verifica.
    firmaValida = false
  }
  if (!firmaValida) return { ok: false, motivo: 'firma' }

  let letti: unknown
  try {
    letti = JSON.parse(byteDati.toString('utf8'))
  } catch {
    return { ok: false, motivo: 'formato' }
  }
  if (typeof letti !== 'object' || letti === null) return { ok: false, motivo: 'formato' }
  const { v, id, rilasciata, email } = letti as Record<string, unknown>
  if (v !== 1) return { ok: false, motivo: typeof v === 'number' ? 'versione' : 'formato' }
  if (typeof id !== 'string' || typeof rilasciata !== 'number') return { ok: false, motivo: 'formato' }
  const dati: DatiChiave = { v: 1, id, rilasciata }
  if (typeof email === 'string') dati.email = email
  return { ok: true, dati }
}
