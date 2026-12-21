import assert from 'node:assert/strict'
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { firmaChiave, verificaChiave } from '../electron/licenza'
import {
  CONTROLLO_ONLINE_ATTIVO,
  GIORNI_PROVA,
  GIORNI_SENZA_RETE,
  PAGINA_ACQUISTO,
  bloccato,
  normalizzaChiave,
  valutaLicenza,
  type DatiChiave,
  type InputLicenza,
} from '@/lib/licenza'

/* Stato della licenza, prova di 7 giorni e chiavi firmate: `npm test`. */

const GIORNO = 86_400_000
const T0 = 1_700_000_000_000

const CHIAVE: DatiChiave = { v: 1, id: 'abc123', rilasciata: T0 }

/** Input di partenza: nessuna chiave, prova mai iniziata. */
function input(parziale: Partial<InputLicenza> = {}): InputLicenza {
  return {
    ora: T0,
    ultimoVisto: T0,
    primoAvvio: null,
    chiave: null,
    ultimoControllo: null,
    revocata: false,
    controlloAttivo: false,
    ...parziale,
  }
}

function main(): void {
  // Costanti
  assert.equal(GIORNI_PROVA, 7)
  assert.equal(GIORNI_SENZA_RETE, 30)
  assert.equal(CONTROLLO_ONLINE_ATTIVO, false)
  assert.equal(PAGINA_ACQUISTO, '')
  console.log('ok  costanti della licenza')

  // Prova
  assert.deepEqual(valutaLicenza(input()), { tipo: 'prova', giorniRimasti: 7 })
  console.log('ok  primo avvio: 7 giorni di prova')

  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 3 * GIORNO, ultimoVisto: T0 + 3 * GIORNO })), {
    tipo: 'prova',
    giorniRimasti: 4,
  })
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 6.5 * GIORNO, ultimoVisto: T0 + 6.5 * GIORNO })), {
    tipo: 'prova',
    giorniRimasti: 1,
  })
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 7 * GIORNO - 1, ultimoVisto: T0 + 7 * GIORNO - 1 })), {
    tipo: 'prova',
    giorniRimasti: 1,
  })
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 7 * GIORNO, ultimoVisto: T0 + 7 * GIORNO })), {
    tipo: 'scaduta',
  })
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 30 * GIORNO, ultimoVisto: T0 + 30 * GIORNO })), {
    tipo: 'scaduta',
  })
  console.log('ok  giorni rimasti, arrotondati per eccesso; scaduta a 7 giorni esatti')

  // Un primo avvio nel futuro non allunga la prova oltre i 7 giorni.
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0 + 30 * GIORNO, ora: T0, ultimoVisto: T0 })), {
    tipo: 'prova',
    giorniRimasti: 7,
  })
  console.log('ok  primo avvio nel futuro: mai più di 7 giorni')

  // Orologio portato indietro
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 1 * GIORNO, ultimoVisto: T0 + 10 * GIORNO })), {
    tipo: 'scaduta',
  })
  assert.deepEqual(valutaLicenza(input({ primoAvvio: T0, ora: T0 + 1 * GIORNO, ultimoVisto: T0 + 5 * GIORNO })), {
    tipo: 'prova',
    giorniRimasti: 2,
  })
  console.log('ok  orologio indietro: vale il più recente fra ora e ultimo visto')

  // Con chiave
  assert.deepEqual(
    valutaLicenza(input({ chiave: CHIAVE, primoAvvio: T0, ora: T0 + 400 * GIORNO, ultimoVisto: T0 + 400 * GIORNO })),
    { tipo: 'attiva' },
  )
  console.log('ok  chiave con controllo spento: attiva anche dopo 400 giorni')

  const controllo = { chiave: CHIAVE, controlloAttivo: true, ultimoControllo: T0 }
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 30 * GIORNO, ultimoVisto: T0 + 30 * GIORNO })), {
    tipo: 'attiva',
  })
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 30 * GIORNO + 1, ultimoVisto: T0 + 30 * GIORNO + 1 })), {
    tipo: 'da-verificare',
  })
  console.log('ok  controllo acceso: attiva a 30 giorni, da verificare a 30 giorni e 1 ms')

  assert.deepEqual(
    valutaLicenza(input({ ...controllo, ultimoControllo: null, ora: T0 + 100 * GIORNO, ultimoVisto: T0 + 100 * GIORNO })),
    { tipo: 'attiva' },
  )
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 31 * GIORNO, ultimoVisto: T0 + 31 * GIORNO, revocata: true })), {
    tipo: 'revocata',
  })
  assert.deepEqual(valutaLicenza(input({ chiave: CHIAVE, revocata: true })), { tipo: 'revocata' })
  // L'orologio indietro non nasconde i 30 giorni senza rete.
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 1 * GIORNO, ultimoVisto: T0 + 40 * GIORNO })), {
    tipo: 'da-verificare',
  })
  console.log('ok  chiave revocata, controllo mai fatto, orologio indietro')

  // Normalizzazione
  assert.equal(normalizzaChiave(' MECH-aB_c.dE-f \n\u200b'), 'MECH-aB_c.dE-f')
  assert.equal(normalizzaChiave('MECH-ab\t cd\r\n-ef\u200c\u200d\u2060\ufeff'), 'MECH-abcd-ef')
  assert.equal(normalizzaChiave('AbCdEf'), 'AbCdEf')
  assert.equal(normalizzaChiave('MECH-\u00ADab\u200E\u200Fcd\u202A\u202B\u202C\u202D\u202E-ef'), 'MECH-abcd-ef')
  console.log('ok  normalizzaChiave toglie spazi e caratteri invisibili, non tocca le lettere')

  // Chiavi firmate
  const coppia = generateKeyPairSync('ed25519')
  const privata = coppia.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const pubblica = coppia.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const altra = generateKeyPairSync('ed25519')
  const altraPrivata = altra.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const dati: DatiChiave = { v: 1, id: 'cliente-42', rilasciata: T0, email: 'a@b.it' }

  const testo = firmaChiave(dati, privata)
  assert.match(testo, /^MECH-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
  assert.deepEqual(verificaChiave(testo, pubblica), { ok: true, dati })
  console.log('ok  chiave firmata: si verifica e restituisce gli stessi dati')

  // Dati cambiati: un carattere diverso nella parte dei dati.
  const [parteDati, parteFirma] = testo.slice('MECH-'.length).split('.')
  const cambiato = parteDati[0] === 'A' ? 'B' : 'A'
  assert.deepEqual(verificaChiave(`MECH-${cambiato}${parteDati.slice(1)}.${parteFirma}`, pubblica), { ok: false, motivo: 'firma' })
  // Dati sostituiti con altri dati validi ma firma vecchia.
  const altriDati = Buffer.from(JSON.stringify({ ...dati, id: 'altro' })).toString('base64url')
  assert.deepEqual(verificaChiave(`MECH-${altriDati}.${parteFirma}`, pubblica), { ok: false, motivo: 'firma' })
  // Firmata da un'altra coppia.
  assert.deepEqual(verificaChiave(firmaChiave(dati, altraPrivata), pubblica), { ok: false, motivo: 'firma' })
  console.log('ok  chiave alterata o di un\'altra coppia: firma rifiutata')

  assert.deepEqual(verificaChiave('abc.def', pubblica), { ok: false, motivo: 'formato' })
  assert.deepEqual(verificaChiave('MECH-senzapunto', pubblica), { ok: false, motivo: 'formato' })
  assert.deepEqual(verificaChiave('MECH-.', pubblica), { ok: false, motivo: 'formato' })
  assert.deepEqual(verificaChiave('', pubblica), { ok: false, motivo: 'formato' })
  console.log('ok  testo senza MECH- o senza punto: formato')

  const v2 = firmaChiave({ ...dati, v: 2 } as unknown as DatiChiave, privata)
  assert.deepEqual(verificaChiave(v2, pubblica), { ok: false, motivo: 'versione' })
  console.log('ok  versione sconosciuta: versione')

  // Contenuto firmato con la chiave giusta ma di forma sbagliata: formato, mai un'eccezione.
  const firmaByte = (byte: Buffer): string =>
    `MECH-${byte.toString('base64url')}.${sign(null, byte, createPrivateKey(privata)).toString('base64url')}`
  const firmaForma = (x: unknown): string => firmaChiave(x as DatiChiave, privata)
  // Controllo positivo: la stessa strada di firma, con la forma giusta, si verifica.
  assert.deepEqual(verificaChiave(firmaForma({ v: 1, id: 'a', rilasciata: 1 }), pubblica), {
    ok: true,
    dati: { v: 1, id: 'a', rilasciata: 1 },
  })
  const formato = { ok: false, motivo: 'formato' }
  assert.deepEqual(verificaChiave(firmaByte(Buffer.from('non json')), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma(null), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma(5), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma([]), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma({ v: 1, id: 5, rilasciata: 1 }), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma({ v: 1, id: 'a' }), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma({ v: 1, id: 'a', rilasciata: '1' }), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma({ id: 'a', rilasciata: 1 }), pubblica), formato)
  assert.deepEqual(verificaChiave(firmaForma({ v: '1', id: 'a', rilasciata: 1 }), pubblica), formato)
  console.log('ok  contenuto firmato ma di forma sbagliata: formato')

  const incollata = `  ${testo.slice(0, 20)}\n ${testo.slice(20, 45)}\r\n\u200b${testo.slice(45)} \n`
  assert.deepEqual(verificaChiave(normalizzaChiave(incollata), pubblica), { ok: true, dati })
  assert.deepEqual(verificaChiave(incollata, pubblica), { ok: true, dati })
  console.log('ok  chiave incollata con spazi e a capo: si verifica')

  // Chiave pubblica vuota o rovinata: mai un'eccezione.
  assert.deepEqual(verificaChiave(testo, ''), { ok: false, motivo: 'firma' })
  assert.deepEqual(verificaChiave(testo, 'non è una chiave'), { ok: false, motivo: 'firma' })
  console.log('ok  chiave pubblica vuota o rovinata: firma, senza eccezioni')

  // Blocco
  assert.equal(bloccato({ tipo: 'scaduta' }), true)
  assert.equal(bloccato({ tipo: 'da-verificare' }), true)
  assert.equal(bloccato({ tipo: 'revocata' }), true)
  assert.equal(bloccato({ tipo: 'prova', giorniRimasti: 3 }), false)
  assert.equal(bloccato({ tipo: 'attiva' }), false)
  console.log('ok  bloccato: scaduta, da verificare e revocata')
}

main()
