/**
 * Costruisce il testo di una chiave di licenza: `MECH-<dati JSON in base64url>.<firma Ed25519 in base64url>`.
 * Identico, byte per byte, a `firmaChiave` di `electron/licenza.ts` (che usa `node:crypto`): qui serve WebCrypto,
 * l'unico disponibile in un Worker. Ed25519 è deterministico: gli stessi dati e la stessa chiave danno sempre lo stesso testo.
 * Non dipende da nulla di Cloudflare, così i test lo importano così com'è.
 */

export interface DatiChiave {
  v: 1
  id: string
  /** Momento del rilascio, in millisecondi. */
  rilasciata: number
  email?: string
}

const PREFISSO = 'MECH-'

export function inBase64Url(byte: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < byte.length; i += 0x8000) binario += String.fromCharCode(...byte.subarray(i, i + 0x8000))
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Contenuto di un file PEM (le righe fra BEGIN e END) come byte. Lancia se non c'è nulla di leggibile. */
export function daPem(pem: string): Uint8Array {
  const corpo = pem
    .replace(/-----[A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '')
  if (corpo === '') throw new Error('chiave privata vuota')
  const binario = atob(corpo)
  const byte = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) byte[i] = binario.charCodeAt(i)
  return byte
}

/** Importa una chiave privata Ed25519 in formato PKCS8 PEM (quella di `.licenze-segrete/privata.pem`). */
export function importaChiavePrivata(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', daPem(pem), { name: 'Ed25519' }, false, ['sign'])
}

export async function firmaChiave(dati: DatiChiave, chiavePrivataPem: string): Promise<string> {
  // Ordine dei campi fisso, come in `DatiChiave`: la firma copre i byte del JSON così come sono.
  const ordinati: DatiChiave = { v: 1, id: dati.id, rilasciata: dati.rilasciata }
  if (dati.email !== undefined) ordinati.email = dati.email
  const byteDati = new TextEncoder().encode(JSON.stringify(ordinati))
  const chiave = await importaChiavePrivata(chiavePrivataPem)
  const firma = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, chiave, byteDati))
  return `${PREFISSO}${inBase64Url(byteDati)}.${inBase64Url(firma)}`
}
