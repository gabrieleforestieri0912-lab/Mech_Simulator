import assert from 'node:assert/strict'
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

/* Stato della licenza e prova di 7 giorni (logica pura): `npm test`. */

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
  console.log('ok  normalizzaChiave toglie spazi e caratteri invisibili, non tocca le lettere')

  // Blocco
  assert.equal(bloccato({ tipo: 'scaduta' }), true)
  assert.equal(bloccato({ tipo: 'da-verificare' }), true)
  assert.equal(bloccato({ tipo: 'revocata' }), true)
  assert.equal(bloccato({ tipo: 'prova', giorniRimasti: 3 }), false)
  assert.equal(bloccato({ tipo: 'attiva' }), false)
  console.log('ok  bloccato: scaduta, da verificare e revocata')
}

main()
