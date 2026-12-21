import assert from 'node:assert/strict'
import './localStorage'
import { PASSI_GUIDA, numeroPasso, prossimoPasso, type StatoGuida } from '@/lib/guida'
import { CHIAVE_GUIDA, GUIDA_INIZIALE, leggiArchivio, useGuidaStore } from '@/store/useGuidaStore'

/* Percorso guidato del primo avvio: ordine dei passi, quando sono fatti, archivio sul computer. `npm test`. */

const ID = ['baia', 'arma', 'avviso', 'missione', 'poligono', 'rientro']
const fermo: StatoGuida = { vistaBaia: false, armi: 'a', armiIniziali: 'a', scheda: null, inCampo: false }
const passo = (id: string) => {
  const trovato = PASSI_GUIDA.find((voce) => voce.id === id)
  assert.ok(trovato, `passo ${id}`)
  return trovato
}
const archiviato = () => JSON.parse(localStorage.getItem(CHIAVE_GUIDA) ?? 'null')

function ordine(): void {
  assert.deepEqual(
    PASSI_GUIDA.map((voce) => voce.id),
    ID
  )
  assert.equal(new Set(PASSI_GUIDA.map((voce) => voce.bersaglio)).size, ID.length, 'un bersaglio per passo')
  for (const voce of PASSI_GUIDA) {
    assert.ok(voce.titolo && voce.testo, `${voce.id}: titolo e testo`)
    assert.match(voce.bersaglio, /^\[data-guida="[a-z-]+"\]$/, `${voce.id}: selettore data-guida`)
  }
  assert.deepEqual(numeroPasso(passo('avviso')), { numero: 3, totale: 6 })
  console.log('ok  sei passi nell\'ordine voluto, ciascuno con il suo bersaglio')
}

function prossimo(): void {
  assert.equal(prossimoPasso([])?.id, 'baia')
  assert.equal(prossimoPasso(['baia'])?.id, 'arma')
  assert.equal(prossimoPasso(['baia', 'arma', 'avviso'])?.id, 'missione')
  // Fuori ordine: conta il primo che manca.
  assert.equal(prossimoPasso(['arma', 'poligono'])?.id, 'baia')
  assert.equal(prossimoPasso(ID), null)
  assert.equal(prossimoPasso(['sconosciuto'])?.id, 'baia')
  console.log('ok  prossimoPasso salta quelli fatti e finisce con null')
}

function completamento(): void {
  assert.equal(passo('baia').completatoQuando(fermo), false)
  assert.equal(passo('baia').completatoQuando({ ...fermo, vistaBaia: true }), true)
  assert.equal(passo('arma').completatoQuando(fermo), false)
  assert.equal(passo('arma').completatoQuando({ ...fermo, armi: 'b' }), true)
  assert.equal(passo('avviso').completatoQuando({ ...fermo, scheda: 'loadout' }), false)
  assert.equal(passo('avviso').completatoQuando({ ...fermo, scheda: 'build' }), true)
  assert.equal(passo('missione').completatoQuando({ ...fermo, scheda: 'build' }), false)
  assert.equal(passo('missione').completatoQuando({ ...fermo, scheda: 'mission' }), true)
  assert.equal(passo('poligono').completatoQuando(fermo), false)
  assert.equal(passo('poligono').completatoQuando({ ...fermo, inCampo: true }), true)
  assert.equal(passo('rientro').completatoQuando({ ...fermo, inCampo: true }), false)
  assert.equal(passo('rientro').completatoQuando(fermo), true)
  console.log('ok  ogni passo si completa solo con la sua azione')
}

function archivioRovinato(): void {
  const iniziale = { fatti: [], saltata: false, completata: false }
  assert.deepEqual(GUIDA_INIZIALE, iniziale)
  for (const rovinato of [null, '', 'non è json', '{"fatti":', 'null', '42', '[]', '"testo"', '{}', '{"fatti":"baia"}', '{"fatti":{"0":"baia"}}', '{"saltata":"sì","completata":1}']) {
    assert.deepEqual(leggiArchivio(rovinato), iniziale, `archivio: ${rovinato}`)
  }
  // Voci sconosciute o ripetute si scartano, le buone si tengono nell'ordine dei passi.
  assert.deepEqual(leggiArchivio('{"fatti":["arma",7,"x","baia","baia",null],"saltata":true}'), { fatti: ['baia', 'arma'], saltata: true, completata: false })
  // Tutti i passi fatti vale come completato, anche se il campo manca.
  assert.equal(leggiArchivio(JSON.stringify({ fatti: ID })).completata, true)
  console.log('ok  archivio rovinato o di altra forma: stato di partenza, senza errori')
}

function archivioNelloStore(): void {
  localStorage.removeItem(CHIAVE_GUIDA)
  const guida = useGuidaStore.getState()
  assert.deepEqual([guida.fatti, guida.saltata, guida.completata], [[], false, false], 'senza archivio parte da capo')

  // Un passo fatto si ricorda; uno sconosciuto o ripetuto no.
  guida.segna('baia')
  guida.segna('baia')
  guida.segna('inventato')
  assert.deepEqual(useGuidaStore.getState().fatti, ['baia'])
  assert.deepEqual(leggiArchivio(localStorage.getItem(CHIAVE_GUIDA)).fatti, ['baia'])

  // Saltato: dopo un ricaricamento (rilettura dell'archivio) non riparte.
  useGuidaStore.getState().salta()
  assert.equal(useGuidaStore.getState().saltata, true)
  assert.equal(leggiArchivio(localStorage.getItem(CHIAVE_GUIDA)).saltata, true)
  assert.deepEqual(archiviato().fatti, ['baia'], 'saltare non cancella i passi fatti')

  // «Rivedi»: azzera tutto, anche l'archivio.
  useGuidaStore.getState().riavvia()
  assert.deepEqual([useGuidaStore.getState().fatti, useGuidaStore.getState().saltata, useGuidaStore.getState().completata], [[], false, false])
  assert.deepEqual(leggiArchivio(localStorage.getItem(CHIAVE_GUIDA)), GUIDA_INIZIALE)

  // Finito: l'ultimo passo chiude il percorso, e dopo un ricaricamento non riparte.
  for (const id of ID) useGuidaStore.getState().segna(id)
  assert.equal(useGuidaStore.getState().completata, true)
  assert.equal(prossimoPasso(useGuidaStore.getState().fatti), null)
  const riletto = leggiArchivio(localStorage.getItem(CHIAVE_GUIDA))
  assert.equal(riletto.completata, true)
  assert.equal(riletto.saltata, false)

  useGuidaStore.getState().riavvia()
  console.log('ok  salta e completata restano dopo il ricaricamento, riavvia azzera')
}

ordine()
prossimo()
completamento()
archivioRovinato()
archivioNelloStore()
