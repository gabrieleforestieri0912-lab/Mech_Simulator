import assert from 'node:assert/strict'
import { EMAIL_RICHIESTE, leggiRichiesta, mandaRichiesta } from '@/lib/richiesta'
import { spawnSync } from 'node:child_process'
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attivaChiave, firmaChiave, leggiFile, rinominaConRiprova, scriviFile, statoCorrente, verificaChiave } from '../electron/licenza'
import {
  CONTROLLO_ONLINE_ATTIVO,
  GIORNI_PROVA,
  GIORNI_SENZA_RETE,
  LUNGHEZZA_MASSIMA_CHIAVE,
  PAGINA_ACQUISTO,
  bloccato,
  normalizzaChiave,
  testoChiaveAccettabile,
  valutaLicenza,
  type DatiChiave,
  type InputLicenza,
  type StatoLicenza,
} from '@/lib/licenza'
import { licenzaBloccata, useLicenzaStore } from '@/store/useLicenzaStore'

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

async function main(): Promise<void> {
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
  console.log('ok  chiave revocata, controllo mai fatto')

  // I 30 giorni senza rete si contano con l'ora vera del computer, non con la più alta mai vista:
  // un solo avvio con l'orologio molto avanti non deve bloccare per sempre chi ha pagato.
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 1 * GIORNO, ultimoVisto: T0 + 40 * GIORNO })), {
    tipo: 'attiva',
  })
  assert.deepEqual(valutaLicenza(input({ ...controllo, ora: T0 + 31 * GIORNO, ultimoVisto: T0 + 40 * GIORNO })), {
    tipo: 'da-verificare',
  })
  console.log('ok  controllo acceso: i 30 giorni si contano con l\'ora vera, non con ultimoVisto')
  // Chiave con controllo acceso, ultimo controllo a +10 giorni; un solo avvio con l'orologio a +400 giorni, poi l'ora giusta.
  const pagante = { chiave: CHIAVE, controlloAttivo: true, ultimoControllo: T0 + 10 * GIORNO }
  assert.deepEqual(valutaLicenza(input({ ...pagante, ora: T0 + 11 * GIORNO, ultimoVisto: T0 + 11 * GIORNO })), { tipo: 'attiva' })
  assert.deepEqual(valutaLicenza(input({ ...pagante, ora: T0 + 400 * GIORNO, ultimoVisto: T0 + 11 * GIORNO })), {
    tipo: 'da-verificare',
  })
  // Tornato l'orologio giusto, anche con ultimoVisto rimasto a +400 giorni, la licenza è di nuovo attiva.
  assert.deepEqual(valutaLicenza(input({ ...pagante, ora: T0 + 12 * GIORNO, ultimoVisto: T0 + 400 * GIORNO })), { tipo: 'attiva' })
  assert.deepEqual(valutaLicenza(input({ ...pagante, ora: T0 + 12 * GIORNO, ultimoVisto: T0 + 400 * GIORNO, revocata: true })), {
    tipo: 'revocata',
  })
  console.log('ok  orologio molto avanti una volta sola: poi di nuovo attiva (controllo acceso)')

  // Normalizzazione
  assert.equal(normalizzaChiave(' MECH-aB_c.dE-f \n\u200b'), 'MECH-aB_c.dE-f')
  assert.equal(normalizzaChiave('MECH-ab\t cd\r\n-ef\u200c\u200d\u2060\ufeff'), 'MECH-abcd-ef')
  assert.equal(normalizzaChiave('AbCdEf'), 'AbCdEf')
  assert.equal(normalizzaChiave('MECH-\u00ADab\u200E\u200Fcd\u202A\u202B\u202C\u202D\u202E-ef'), 'MECH-abcd-ef')
  // Altri caratteri invisibili: isolamenti bidirezionali, separatore mongolo, segno arabo.
  assert.equal(normalizzaChiave('MECH-\u2066ab\u2067cd\u2068\u2069-\u180Eef\u061C'), 'MECH-abcd-ef')
  // Il prefisso vale in maiuscolo o minuscolo e viene riportato in maiuscolo; il resto non si tocca.
  assert.equal(normalizzaChiave('mech-AbC.dEf'), 'MECH-AbC.dEf')
  assert.equal(normalizzaChiave('  Mech-AbC.dEf\n'), 'MECH-AbC.dEf')
  assert.equal(normalizzaChiave('MECH-AbC.dEf'), 'MECH-AbC.dEf')
  assert.equal(normalizzaChiave('mechanical'), 'mechanical')
  console.log('ok  normalizzaChiave toglie spazi e caratteri invisibili, prefisso in maiuscolo, non tocca le lettere')

  // Limite di lunghezza del testo che arriva dalla finestra.
  assert.equal(LUNGHEZZA_MASSIMA_CHIAVE, 4096)
  assert.equal(testoChiaveAccettabile('x'.repeat(4096)), true)
  assert.equal(testoChiaveAccettabile('x'.repeat(4097)), false)
  assert.equal(testoChiaveAccettabile(''), true)
  for (const strano of [undefined, null, 42, {}, ['MECH-x'], true]) assert.equal(testoChiaveAccettabile(strano), false)
  console.log('ok  testoChiaveAccettabile: solo stringhe fino a 4096 caratteri')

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

  // Due punti, firma ritoccata, giro completo senza email, testo non stringa.
  assert.deepEqual(verificaChiave(`MECH-${parteDati}.${parteFirma}.${parteFirma}`, pubblica), { ok: false, motivo: 'formato' })
  assert.deepEqual(verificaChiave(`MECH-${parteDati}..`, pubblica), { ok: false, motivo: 'formato' })
  const firmaRitoccata = `${parteFirma[0] === 'A' ? 'B' : 'A'}${parteFirma.slice(1)}`
  assert.deepEqual(verificaChiave(`MECH-${parteDati}.${firmaRitoccata}`, pubblica), { ok: false, motivo: 'firma' })
  const senzaEmail: DatiChiave = { v: 1, id: 'senza-email', rilasciata: T0 }
  const esitoSenzaEmail = verificaChiave(firmaChiave(senzaEmail, privata), pubblica)
  assert.deepEqual(esitoSenzaEmail, { ok: true, dati: senzaEmail })
  assert.equal(esitoSenzaEmail.ok && 'email' in esitoSenzaEmail.dati, false)
  for (const strano of [undefined, null, 42, {}, ['MECH-x.y']]) {
    assert.deepEqual(verificaChiave(strano as unknown as string, pubblica), { ok: false, motivo: 'formato' })
  }
  // Il prefisso in minuscolo, dopo normalizzaChiave, si verifica come l'originale.
  assert.deepEqual(verificaChiave(`mech-${testo.slice('MECH-'.length)}`, pubblica), { ok: true, dati })
  console.log('ok  due punti, firma ritoccata, chiave senza email, testo non stringa, prefisso minuscolo')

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
  // Una chiave pubblica valida ma di un altro tipo (RSA, EC): niente eccezioni, firma rifiutata.
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ type: 'spki', format: 'pem' }).toString()
  assert.deepEqual(verificaChiave(testo, rsa), { ok: false, motivo: 'firma' })
  assert.deepEqual(verificaChiave(testo, ec), { ok: false, motivo: 'firma' })
  console.log('ok  chiave pubblica RSA o EC: firma, senza eccezioni')

  // Blocco
  assert.equal(bloccato({ tipo: 'scaduta' }), true)
  assert.equal(bloccato({ tipo: 'da-verificare' }), true)
  assert.equal(bloccato({ tipo: 'revocata' }), true)
  assert.equal(bloccato({ tipo: 'prova', giorniRimasti: 3 }), false)
  assert.equal(bloccato({ tipo: 'attiva' }), false)
  console.log('ok  bloccato: scaduta, da verificare e revocata')

  // File di stato e attivazione
  const iniziale = { primoAvvio: null, ultimoVisto: 0, chiave: null, ultimoControllo: null, revocata: false }
  const provaInCartella = async (prova: (cartella: string) => Promise<void>): Promise<void> => {
    const cartella = await mkdtemp(join(tmpdir(), 'licenza-test-'))
    try {
      await prova(cartella)
    } finally {
      await rm(cartella, { recursive: true, force: true })
    }
  }
  const percorso = (cartella: string): string => join(cartella, 'licenza.json')

  await provaInCartella(async (cartella) => {
    assert.deepEqual(await leggiFile(cartella), iniziale)
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(await leggiFile(cartella), { ...iniziale, primoAvvio: T0, ultimoVisto: T0 })
    // Il primo avvio resta quello di prima, anche se si riavvia più tardi.
    assert.deepEqual(await statoCorrente(cartella, T0 + 3 * GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 4 })
    assert.deepEqual(await leggiFile(cartella), { ...iniziale, primoAvvio: T0, ultimoVisto: T0 + 3 * GIORNO })
    assert.deepEqual(await statoCorrente(cartella, T0 + 8 * GIORNO, pubblica), { tipo: 'scaduta' })

    const esito = await attivaChiave(cartella, ` ${testo.slice(0, 30)}\n ${testo.slice(30)} `, T0 + 8 * GIORNO, pubblica)
    assert.deepEqual(esito, { ok: true, stato: { tipo: 'attiva' } })
    // Salvata la chiave normalizzata; la prova già cominciata resta registrata.
    assert.deepEqual(await leggiFile(cartella), {
      primoAvvio: T0,
      ultimoVisto: T0 + 8 * GIORNO,
      chiave: testo,
      ultimoControllo: T0 + 8 * GIORNO,
      revocata: false,
    })
    assert.deepEqual(await statoCorrente(cartella, T0 + 9 * GIORNO, pubblica), { tipo: 'attiva' })
    assert.deepEqual(await statoCorrente(cartella, T0 + 400 * GIORNO, pubblica), { tipo: 'attiva' })
    // Nessun file temporaneo lasciato in giro.
    assert.deepEqual(await readdir(cartella), ['licenza.json'])
  })
  console.log('ok  primo avvio, prova scaduta, attivazione e nuova lettura dello stato')

  await provaInCartella(async (cartella) => {
    // Chiave rifiutata con il file ancora inesistente: il file non viene nemmeno creato.
    assert.deepEqual(await attivaChiave(cartella, 'MECH-non-valida', T0, pubblica), { ok: false, motivo: 'formato' })
    assert.deepEqual(await readdir(cartella), [])

    await statoCorrente(cartella, T0, pubblica)
    const prima = await readFile(percorso(cartella))
    const alterata = `MECH-${cambiato}${parteDati.slice(1)}.${parteFirma}`
    assert.deepEqual(await attivaChiave(cartella, alterata, T0 + GIORNO, pubblica), { ok: false, motivo: 'firma' })
    assert.deepEqual(await attivaChiave(cartella, firmaChiave(dati, altraPrivata), T0 + GIORNO, pubblica), {
      ok: false,
      motivo: 'firma',
    })
    assert.deepEqual(await attivaChiave(cartella, v2, T0 + GIORNO, pubblica), { ok: false, motivo: 'versione' })
    assert.ok((await readFile(percorso(cartella))).equals(prima))
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
  })
  console.log('ok  chiave rifiutata: il file non cambia byte per byte')

  await provaInCartella(async (cartella) => {
    // Il testo arriva dalla finestra: se non è una stringa si rifiuta senza toccare il file.
    for (const strano of [undefined, null, 42, {}, ['MECH-x.y'], testo.length]) {
      assert.deepEqual(await attivaChiave(cartella, strano as unknown as string, T0, pubblica), { ok: false, motivo: 'formato' })
    }
    assert.deepEqual(await readdir(cartella), [])
  })
  console.log('ok  testo non stringa: formato, nessun file')

  await provaInCartella(async (cartella) => {
    await writeFile(percorso(cartella), 'questo non è JSON {{{', 'utf8')
    assert.deepEqual(await leggiFile(cartella), iniziale)
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(await leggiFile(cartella), { ...iniziale, primoAvvio: T0, ultimoVisto: T0 })

    // JSON valido ma di forma sbagliata: valori iniziali, mai un'eccezione.
    const giusto = { primoAvvio: T0, ultimoVisto: T0, chiave: null, ultimoControllo: null, revocata: false }
    const sbagliati: unknown[] = [
      null,
      5,
      'testo',
      [],
      {},
      { ...giusto, primoAvvio: '1700000000000' },
      { ...giusto, ultimoVisto: null },
      { ...giusto, chiave: 5 },
      { ...giusto, ultimoControllo: 'ieri' },
      { ...giusto, revocata: 'no' },
      { primoAvvio: T0, ultimoVisto: T0 },
    ]
    for (const contenuto of sbagliati) {
      await writeFile(percorso(cartella), JSON.stringify(contenuto), 'utf8')
      assert.deepEqual(await leggiFile(cartella), iniziale)
    }
    // Un file della forma giusta si legge così com'è.
    await writeFile(percorso(cartella), JSON.stringify(giusto), 'utf8')
    assert.deepEqual(await leggiFile(cartella), giusto)
  })
  console.log('ok  file corrotto o di forma sbagliata: valori iniziali, prova da capo')

  await provaInCartella(async (cartella) => {
    const nuovaCartella = join(cartella, 'sotto', 'cartella')
    const file = { primoAvvio: T0, ultimoVisto: T0 + GIORNO, chiave: testo, ultimoControllo: T0, revocata: true }
    await scriviFile(nuovaCartella, file)
    assert.deepEqual(await leggiFile(nuovaCartella), file)
    await scriviFile(nuovaCartella, { ...file, revocata: false })
    assert.deepEqual(await leggiFile(nuovaCartella), { ...file, revocata: false })
    assert.deepEqual(await readdir(nuovaCartella), ['licenza.json'])
  })
  console.log('ok  scriviFile crea la cartella, sovrascrive e non lascia file temporanei')

  await provaInCartella(async (cartella) => {
    // Orologio portato indietro di 3 giorni dopo 5 di prova: restano 2 giorni, non 5.
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(await statoCorrente(cartella, T0 + 5 * GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 2 })
    assert.deepEqual(await statoCorrente(cartella, T0 + 2 * GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 2 })
    assert.equal((await leggiFile(cartella)).ultimoVisto, T0 + 5 * GIORNO)
    assert.deepEqual(await statoCorrente(cartella, T0 + 6 * GIORNO + GIORNO / 2, pubblica), { tipo: 'prova', giorniRimasti: 1 })
    assert.deepEqual(await statoCorrente(cartella, T0 + 3 * GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 1 })
    assert.deepEqual(await statoCorrente(cartella, T0 + 7 * GIORNO, pubblica), { tipo: 'scaduta' })
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'scaduta' })
  })
  console.log('ok  orologio indietro: il tempo non torna mai indietro')

  await provaInCartella(async (cartella) => {
    // Una chiave salvata che non si verifica più (altra chiave pubblica) conta come nessuna chiave.
    await statoCorrente(cartella, T0, pubblica)
    assert.deepEqual(await attivaChiave(cartella, testo, T0 + GIORNO, pubblica), { ok: true, stato: { tipo: 'attiva' } })
    assert.deepEqual(await statoCorrente(cartella, T0 + 2 * GIORNO, altra.publicKey.export({ type: 'spki', format: 'pem' }).toString()), {
      tipo: 'prova',
      giorniRimasti: 5,
    })
    assert.deepEqual(await statoCorrente(cartella, T0 + 8 * GIORNO, ''), { tipo: 'scaduta' })
    // Con la chiave pubblica giusta la chiave salvata torna a valere.
    assert.deepEqual(await statoCorrente(cartella, T0 + 9 * GIORNO, pubblica), { tipo: 'attiva' })
    // Il segnaposto vuoto incorporato nel programma non verifica nessuna chiave.
    assert.deepEqual(await statoCorrente(cartella, T0 + 10 * GIORNO), { tipo: 'scaduta' })
  })
  console.log('ok  chiave salvata non più verificabile: come senza chiave')

  await provaInCartella(async (cartella) => {
    // Chiave revocata nel file: lo stato lo riporta.
    await statoCorrente(cartella, T0, pubblica)
    await attivaChiave(cartella, testo, T0, pubblica)
    await scriviFile(cartella, { ...(await leggiFile(cartella)), revocata: true })
    assert.deepEqual(await statoCorrente(cartella, T0 + GIORNO, pubblica), { tipo: 'revocata' })
    // Riattivare la chiave azzera la revoca.
    assert.deepEqual(await attivaChiave(cartella, testo, T0 + 2 * GIORNO, pubblica), { ok: true, stato: { tipo: 'attiva' } })
    assert.equal((await leggiFile(cartella)).revocata, false)
  })
  console.log('ok  revoca nel file e riattivazione')

  // Scrittura impossibile: la cartella sta "sotto" un file normale, quindi non si può creare.
  await provaInCartella(async (cartella) => {
    const fileNormale = join(cartella, 'file-normale')
    await writeFile(fileNormale, 'x', 'utf8')
    const bloccata = join(fileNormale, 'userData')
    assert.deepEqual(await statoCorrente(bloccata, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(await statoCorrente(bloccata, T0 + 2 * GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    // La chiave valida non salvata non diventa mai ok:true.
    await assert.rejects(attivaChiave(bloccata, testo, T0, pubblica))
    // Chiave rifiutata: nessuna scrittura da tentare, risposta normale.
    assert.deepEqual(await attivaChiave(bloccata, 'MECH-x', T0, pubblica), { ok: false, motivo: 'formato' })
    // Dopo un rifiuto la coda funziona ancora.
    assert.deepEqual(await statoCorrente(bloccata, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.equal(await readFile(fileNormale, 'utf8'), 'x')
  })
  console.log('ok  scrittura impossibile: statoCorrente risponde, attivaChiave rifiuta la promessa')

  // Nessuna scrittura inutile quando nulla è cambiato: la data di modifica del file non si muove.
  await provaInCartella(async (cartella) => {
    await statoCorrente(cartella, T0, pubblica)
    const passato = new Date('2001-02-03T04:05:06Z')
    await utimes(percorso(cartella), passato, passato)
    const prima = await readFile(percorso(cartella))
    assert.deepEqual(await statoCorrente(cartella, T0, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(await statoCorrente(cartella, T0 - GIORNO, pubblica), { tipo: 'prova', giorniRimasti: 7 })
    assert.equal((await stat(percorso(cartella))).mtimeMs, passato.getTime())
    assert.ok((await readFile(percorso(cartella))).equals(prima))
    // Controprova: quando qualcosa cambia davvero, il file viene riscritto e la data si muove.
    await statoCorrente(cartella, T0 + GIORNO, pubblica)
    assert.notEqual((await stat(percorso(cartella))).mtimeMs, passato.getTime())
    assert.equal((await leggiFile(cartella)).ultimoVisto, T0 + GIORNO)
  })
  console.log('ok  stato invariato: il file non viene riscritto (data di modifica), cambiato sì')

  // Attivazione con la chiave giusta e nessun file: lo crea, la prova non è mai cominciata.
  await provaInCartella(async (cartella) => {
    assert.deepEqual(await attivaChiave(cartella, testo, T0, pubblica), { ok: true, stato: { tipo: 'attiva' } })
    assert.deepEqual(await leggiFile(cartella), { primoAvvio: null, ultimoVisto: T0, chiave: testo, ultimoControllo: T0, revocata: false })
    assert.deepEqual(await readdir(cartella), ['licenza.json'])
  })
  console.log('ok  attivaChiave senza file: lo crea con la chiave')

  // Una chiave data con l'orologio molto avanti una volta sola non deve restare «da verificare» quando l'ora torna normale.
  await provaInCartella(async (cartella) => {
    assert.deepEqual(await attivaChiave(cartella, testo, T0, pubblica), { ok: true, stato: { tipo: 'attiva' } })
    // Un avvio con l'orologio a +400 giorni: il file ricorda l'ora alta (il caso con il controllo acceso è nel test puro sopra).
    assert.deepEqual(await statoCorrente(cartella, T0 + 400 * GIORNO, pubblica), { tipo: 'attiva' })
    assert.equal((await leggiFile(cartella)).ultimoVisto, T0 + 400 * GIORNO)
    // Tornato l'orologio normale, resta attiva.
    assert.deepEqual(await statoCorrente(cartella, T0 + 2 * GIORNO, pubblica), { tipo: 'attiva' })
  })
  console.log('ok  chiave attiva dopo un avvio con l\'orologio molto avanti')

  // La rinomina si ritenta solo per gli errori passeggeri di Windows.
  {
    const chiamate: string[] = []
    const guasto = (codice: string, volte: number) => async (da: string, a: string): Promise<void> => {
      chiamate.push(`${da}>${a}`)
      if (chiamate.length <= volte) throw Object.assign(new Error(codice), { code: codice })
    }
    await rinominaConRiprova('a', 'b', guasto('EBUSY', 2))
    assert.equal(chiamate.length, 3)
    chiamate.length = 0
    await rinominaConRiprova('a', 'b', guasto('EPERM', 1))
    assert.equal(chiamate.length, 2)
    chiamate.length = 0
    await assert.rejects(rinominaConRiprova('a', 'b', guasto('ENOENT', 99)), { code: 'ENOENT' })
    assert.equal(chiamate.length, 1)
    chiamate.length = 0
    await assert.rejects(rinominaConRiprova('a', 'b', guasto('EACCES', 99)), { code: 'EACCES' })
    assert.equal(chiamate.length, 8)
  }
  console.log('ok  rinomina: ritenta EBUSY/EPERM/EACCES fino a 8 volte, ENOENT subito')

  // Chiamate sovrapposte: in coda, nessuna si perde.
  await provaInCartella(async (cartella) => {
    const [stato, attivazione, dopo] = await Promise.all([
      statoCorrente(cartella, T0, pubblica),
      attivaChiave(cartella, testo, T0 + 1000, pubblica),
      statoCorrente(cartella, T0 + 2000, pubblica),
    ])
    assert.deepEqual(stato, { tipo: 'prova', giorniRimasti: 7 })
    assert.deepEqual(attivazione, { ok: true, stato: { tipo: 'attiva' } })
    assert.deepEqual(dopo, { tipo: 'attiva' })
    const file = await leggiFile(cartella)
    assert.equal(file.chiave, testo)
    assert.equal(file.primoAvvio, T0)
    assert.deepEqual(await readdir(cartella), ['licenza.json'])
  })
  await provaInCartella(async (cartella) => {
    // Attivazione per prima, poi lo stato: la lettura non sovrascrive la chiave appena salvata.
    const [attivazione, stato] = await Promise.all([
      attivaChiave(cartella, testo, T0, pubblica),
      statoCorrente(cartella, T0 + GIORNO, pubblica),
    ])
    assert.deepEqual(attivazione, { ok: true, stato: { tipo: 'attiva' } })
    assert.deepEqual(stato, { tipo: 'attiva' })
    assert.equal((await leggiFile(cartella)).chiave, testo)
  })
  console.log('ok  chiamate sovrapposte: messe in coda, la chiave resta salvata')

  await provaNegozio()
  await provaControlloRilascio()
  await provaAvvisoCartella()
}

/** Il negozio della finestra con un `window.aegis.licenza` finto, come lo darebbe Electron. */
async function provaNegozio(): Promise<void> {
  const globale = globalThis as { window?: unknown }
  const riparti = (): void => useLicenzaStore.setState({ stato: null, caricata: false })

  // Anteprima nel browser: nessun `window` o nessun `aegis`, quindi niente stato e niente blocco.
  riparti()
  delete globale.window
  await useLicenzaStore.getState().carica()
  assert.equal(useLicenzaStore.getState().stato, null)
  assert.equal(licenzaBloccata(), false)
  assert.equal(await useLicenzaStore.getState().attiva('qualsiasi'), 'Non riesco a controllare la chiave.')
  globale.window = {}
  await useLicenzaStore.getState().carica()
  assert.equal(useLicenzaStore.getState().stato, null)
  assert.equal(licenzaBloccata(), false)
  console.log('ok  negozio: senza window.aegis lo stato resta nullo e nulla blocca')

  // carica() copia lo stato del processo principale; bloccato solo quando la licenza lo è.
  let statoFinto: StatoLicenza = { tipo: 'scaduta' }
  let risposta: unknown = { ok: false, motivo: 'firma' }
  const viste: string[] = []
  globale.window = {
    aegis: {
      licenza: {
        stato: async () => statoFinto,
        attiva: async (testo: string) => {
          viste.push(testo)
          if (risposta instanceof Error) throw risposta
          return risposta
        },
      },
    },
  }
  riparti()
  await useLicenzaStore.getState().carica()
  assert.deepEqual(useLicenzaStore.getState().stato, { tipo: 'scaduta' })
  assert.equal(licenzaBloccata(), true)
  for (const tipo of ['da-verificare', 'revocata'] as const) {
    statoFinto = { tipo }
    await useLicenzaStore.getState().carica()
    assert.equal(licenzaBloccata(), true)
  }
  for (const libero of [{ tipo: 'prova', giorniRimasti: 5 }, { tipo: 'attiva' }] as const) {
    statoFinto = libero
    await useLicenzaStore.getState().carica()
    assert.deepEqual(useLicenzaStore.getState().stato, libero)
    assert.equal(licenzaBloccata(), false)
  }
  console.log('ok  negozio: carica() mette lo stato e licenzaBloccata() lo segue')

  // Lettura fallita: lo stato resta nullo e non blocca, ma la finestra sa che il tentativo è finito (niente «Controllo in corso» per sempre).
  const statoPrima = statoFinto
  riparti()
  assert.equal(useLicenzaStore.getState().caricata, false)
  const finta = globale.window as { aegis: { licenza: { stato: () => Promise<StatoLicenza> } } }
  const statoVero = finta.aegis.licenza.stato
  finta.aegis.licenza.stato = async () => {
    throw new Error('ipc caduto')
  }
  await useLicenzaStore.getState().carica()
  assert.equal(useLicenzaStore.getState().stato, null)
  assert.equal(useLicenzaStore.getState().caricata, true)
  assert.equal(licenzaBloccata(), false)
  finta.aegis.licenza.stato = statoVero
  statoFinto = statoPrima
  console.log('ok  negozio: carica() fallita, caricata vera, stato nullo e nessun blocco')

  // Chiave rifiutata: messaggio per il campo, stato invariato. Ogni motivo ha il suo testo.
  statoFinto = { tipo: 'scaduta' }
  await useLicenzaStore.getState().carica()
  const messaggi = new Set<string>()
  for (const motivo of ['formato', 'firma', 'versione', 'scrittura'] as const) {
    risposta = { ok: false, motivo }
    const messaggio = await useLicenzaStore.getState().attiva('  chiave incollata  ')
    assert.equal(typeof messaggio, 'string')
    assert.match(messaggio as string, motivo === 'scrittura' ? /licenza/ : /chiave/)
    messaggi.add(messaggio as string)
    assert.deepEqual(useLicenzaStore.getState().stato, { tipo: 'scaduta' })
    assert.equal(licenzaBloccata(), true)
  }
  assert.equal(messaggi.size, 4)
  assert.equal(viste[0], '  chiave incollata  ')

  // Il processo principale che lancia un errore: messaggio generico, stato invariato.
  risposta = new Error('ipc caduto')
  assert.equal(await useLicenzaStore.getState().attiva('x'), 'Non riesco a controllare la chiave.')
  assert.deepEqual(useLicenzaStore.getState().stato, { tipo: 'scaduta' })
  console.log('ok  negozio: chiave rifiutata, messaggio in italiano e stato invariato')

  // Chiave accettata: nessun messaggio, lo stato diventa quello restituito e il blocco cade.
  risposta = { ok: true, stato: { tipo: 'attiva' } }
  assert.equal(await useLicenzaStore.getState().attiva('chiave-buona'), null)
  assert.deepEqual(useLicenzaStore.getState().stato, { tipo: 'attiva' })
  assert.equal(licenzaBloccata(), false)
  console.log('ok  negozio: chiave accettata, stato attiva e nessun blocco')

  delete globale.window
}

/** `tools/licenze/controlla-rilascio.mjs` lanciato come dal flusso di rilascio, su file finti. */
async function provaControlloRilascio(): Promise<void> {
  const cartella = await mkdtemp(join(tmpdir(), 'mech-rilascio-'))
  try {
    const chiave = (valore: string): string => `/** commento */\nexport const CHIAVE_PUBBLICA_PEM = \`${valore}\`\n`
    const licenza = (valore: string): string =>
      `export const CONTROLLO_ONLINE_ATTIVO: boolean = false\nexport const PAGINA_ACQUISTO = '${valore}'\n`
    const lancia = async (testoChiave: string, testoLicenza: string) => {
      const fileChiave = join(cartella, 'chiavePubblica.ts')
      const fileLicenza = join(cartella, 'licenza.ts')
      await writeFile(fileChiave, testoChiave)
      await writeFile(fileLicenza, testoLicenza)
      return spawnSync(process.execPath, [join(process.cwd(), 'tools', 'licenze', 'controlla-rilascio.mjs'), fileChiave, fileLicenza], {
        encoding: 'utf8',
      })
    }
    const pem = '-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----\n'

    const pronto = await lancia(chiave(pem), licenza('https://esempio.it/acquista'))
    assert.equal(pronto.status, 0)
    assert.match(pronto.stdout, /pronta/)

    const senzaChiave = await lancia(chiave(''), licenza('https://esempio.it/acquista'))
    assert.equal(senzaChiave.status, 1)
    assert.match(senzaChiave.stderr, /CHIAVE_PUBBLICA_PEM/)
    assert.doesNotMatch(senzaChiave.stderr, /PAGINA_ACQUISTO/)

    const senzaPagina = await lancia(chiave(pem), licenza(''))
    assert.equal(senzaPagina.status, 1)
    assert.match(senzaPagina.stderr, /PAGINA_ACQUISTO/)
    assert.doesNotMatch(senzaPagina.stderr, /CHIAVE_PUBBLICA_PEM/)

    const tutteDue = await lancia(chiave(''), licenza(''))
    assert.equal(tutteDue.status, 1)
    assert.match(tutteDue.stderr, /CHIAVE_PUBBLICA_PEM/)
    assert.match(tutteDue.stderr, /PAGINA_ACQUISTO/)

    // Senza pagina di acquisto basta il modulo di richiesta nella schermata di fine prova.
    const conSchermata = async (schermata: string) => {
      const fileSchermata = join(cartella, 'LicenzaScreen.tsx')
      await writeFile(fileSchermata, schermata)
      await writeFile(join(cartella, 'guscio.ts'), '')
      await lancia(chiave(pem), licenza(''))
      return spawnSync(process.execPath, [join(process.cwd(), 'tools', 'licenze', 'controlla-rilascio.mjs'), join(cartella, 'chiavePubblica.ts'), join(cartella, 'licenza.ts'), join(cartella, 'nessun-contratto'), join(cartella, 'guscio.ts'), fileSchermata], { encoding: 'utf8' }).status
    }
    assert.equal(await conSchermata('<RichiestaForm />'), 0)
    assert.equal(await conSchermata('<p>niente modulo</p>'), 1)

    // La pagina di acquisto deve stare su un sito che il programma apre: l'elenco si legge da guscio.ts.
    const conGuscio = async (pagina: string) => {
      const fileGuscio = join(cartella, 'guscio.ts')
      await writeFile(fileGuscio, "export const HOST_ESTERNI: readonly string[] = [\n  // 'commento.it'\n  'github.com',\n  'buy.stripe.com'\n]\n")
      await lancia(chiave(pem), licenza(pagina))
      return spawnSync(process.execPath, [join(process.cwd(), 'tools', 'licenze', 'controlla-rilascio.mjs'), join(cartella, 'chiavePubblica.ts'), join(cartella, 'licenza.ts'), join(cartella, 'nessun-contratto'), fileGuscio], { encoding: 'utf8' })
    }
    assert.equal((await conGuscio('https://buy.stripe.com/abc')).status, 0)
    for (const pagina of ['https://esempio.it/acquista', 'https://commento.it/x', 'non un indirizzo']) {
      const fuori = await conGuscio(pagina)
      assert.equal(fuori.status, 1, pagina)
      assert.match(fuori.stderr, /HOST_ESTERNI/)
    }

    // Una costante che non si trova è un problema, non un via libera.
    const illeggibile = await lancia('// niente\n', licenza('https://esempio.it/acquista'))
    assert.equal(illeggibile.status, 1)
    assert.match(illeggibile.stderr, /non trovo CHIAVE_PUBBLICA_PEM/)
  } finally {
    await rm(cartella, { recursive: true, force: true })
  }
  console.log('ok  controlla-rilascio: ferma chiave pubblica vuota e pagina di acquisto vuota')
}

/** `emetti.mjs` avverte se la cartella della chiave privata sta nel repository e git non la ignora. Senza `privata.pem` esce prima di scrivere qualsiasi cosa. */
async function provaAvvisoCartella(): Promise<void> {
  const lancia = (cartella?: string) =>
    spawnSync(
      process.execPath,
      [join(process.cwd(), 'tools', 'licenze', 'emetti.mjs'), '--id', 'prova', ...(cartella ? ['--cartella', cartella] : [])],
      { encoding: 'utf8' },
    )
  // Dentro il repository e non ignorata: avviso, poi l'errore normale di chi non ha ancora la coppia.
  const dentro = lancia(join(process.cwd(), 'cartella-non-ignorata-di-prova'))
  assert.equal(dentro.status, 1)
  assert.match(dentro.stderr, /sta dentro il repository/)
  assert.match(dentro.stderr, /manca .*privata\.pem/)
  // La cartella predefinita è ignorata da git: nessun avviso.
  const predefinita = lancia()
  assert.doesNotMatch(predefinita.stderr, /sta dentro il repository/)
  // Fuori dal repository: nessun avviso.
  const fuori = await mkdtemp(join(tmpdir(), 'mech-fuori-'))
  try {
    const esterna = lancia(fuori)
    assert.doesNotMatch(esterna.stderr, /sta dentro il repository/)
    assert.match(esterna.stderr, /manca .*privata\.pem/)
  } finally {
    await rm(fuori, { recursive: true, force: true })
  }
  console.log('ok  emetti: avvisa se la cartella della chiave è nel repository e non ignorata')

  // Il modulo di richiesta: dati ripuliti, destinatario fisso, e «inviata» solo se il servizio lo conferma.
  const dati = { nome: ' Marta\nRossi ', azienda: 'Officine Rossi', email: 'marta@example.com', postazioni: 3, messaggio: 'Ci serve entro lunedì.' }
  for (const storto of [null, 'x', { ...dati, nome: '' }, { ...dati, email: 'a@b.it, altri@c.it' }]) assert.equal(leggiRichiesta(storto), null)
  const richiesta = leggiRichiesta(dati)
  assert.ok(richiesta)
  let inviato: Record<string, unknown> = {}
  const servizio = (stato: number, corpo: string): typeof fetch => async (indirizzo, init) => {
    assert.equal(indirizzo, `https://formsubmit.co/ajax/${EMAIL_RICHIESTE}`)
    inviato = JSON.parse(String(init?.body)) as Record<string, unknown>
    return new Response(corpo, { status: stato })
  }
  await mandaRichiesta(richiesta, '1.13.0', servizio(200, '{"success":"true"}'))
  assert.deepEqual([inviato.Nome, inviato.email, inviato.Postazioni, inviato.Versione], ['Marta Rossi', 'marta@example.com', 3, '1.13.0'])
  await assert.rejects(mandaRichiesta(richiesta, '1.13.0', servizio(200, '{"success":"false","message":"da attivare"}')), /da attivare/)
  await assert.rejects(mandaRichiesta(richiesta, '1.13.0', servizio(500, 'guasto')), /500/)
  console.log('ok  richiesta di licenza: dati ripuliti, riuscita solo se il servizio la conferma')
}

main().catch((errore: unknown) => {
  console.error(errore)
  process.exit(1)
})
