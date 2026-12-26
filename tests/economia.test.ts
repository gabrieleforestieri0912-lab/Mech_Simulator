import { createDefaultBays } from '@/data/defaultBays'
import assert from 'node:assert/strict'
import './localStorage'

/*
 * Curva economica: la carriera simulata con le regole vere (`tools/economia/simulaCarriera.ts`)
 * deve arrivare ai traguardi entro gli obiettivi di `src/lib/economy.ts`, con una tolleranza del 25%.
 * Missioni e giorni simulati sono misurati; le ore valgono 4 minuti a missione (`DURATA_ASSUNTA`).
 * Poi le regole del vincolo: missioni superate, livello per baia che non si dimentica, testi del blocco
 * e salvataggi vecchi.
 */

const TOLLERANZA = 0.25
/** Minuti reali per missione su cui sono tarate le soglie. */
const MINUTI_PER_MISSIONE = 4

async function main(): Promise<void> {
  const { simulaCarriera } = await import('../tools/economia/simulaCarriera')
  const economy = await import('@/lib/economy')
  const { OBIETTIVO_ORE_LIVELLO_3, OBIETTIVO_ORE_TITAN, MISSIONI_LIVELLO_3, MISSIONI_LIVELLO_4, MISSIONI_TITAN, clearanceFrom, earnsTitanLicense, missingForClearance, titanReason, START_CREDITS } = economy
  const { partCanBeProduced, certifiedBaysFrom, certifiedFrom, useCompanyStore: company } = await import('@/store/useCompanyStore')
  const { useHangarStore: hangar } = await import('@/store/useHangarStore')
  const { missionBus } = await import('@/field/fieldState')
  const { ALL_PARTS } = await import('@/data/partsCatalog')
  const { MECH_CATALOG } = await import('@/data/mechCatalog')

  const esito = await simulaCarriera({ modalita: 'skirmish', difficolta: 'normal', minutiPerMissione: MINUTI_PER_MISSIONE })
  const tappa = (traguardo: string) => {
    const trovata = esito.tappe.find((entry) => entry.traguardo === traguardo)
    assert.ok(trovata, `la carriera simulata non arriva a ${traguardo}`)
    return trovata
  }
  const dentro = (nome: string, misurato: number, obiettivo: number) => {
    const minimo = obiettivo * (1 - TOLLERANZA)
    const massimo = obiettivo * (1 + TOLLERANZA)
    assert.ok(misurato >= minimo && misurato <= massimo, `${nome}: ${misurato.toFixed(2)} ore, ma l'obiettivo è ${obiettivo} ore (da ${minimo} a ${massimo})`)
    console.log(`ok  ${nome}: ${misurato.toFixed(2)} ore (obiettivo ${obiettivo})`)
  }

  dentro('carriera: livello 3', tappa('livello3').minuti / 60, OBIETTIVO_ORE_LIVELLO_3)
  dentro('carriera: licenza Titan', tappa('titan').minuti / 60, OBIETTIVO_ORE_TITAN)
  assert.ok(tappa('livello3').minuti <= tappa('livello4').minuti && tappa('livello4').minuti <= tappa('titan').minuti, 'i traguardi arrivano in ordine')
  assert.ok(tappa('livello4').missioni >= MISSIONI_LIVELLO_4, 'il livello 4 chiede le sue missioni')
  console.log('ok  carriera: traguardi in ordine')

  // Il vincolo conta le missioni superate, senza togliere nulla a chi è già avanti.
  const baie = { 1: 4, 2: 4, 3: 4 }
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_3 - 1), 2, 'con una missione in meno il livello 3 non arriva')
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_3), 3)
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_4), 4)
  assert.equal(clearanceFrom({ 1: 4, 2: 4 }, 2, MISSIONI_LIVELLO_4), 3, 'senza la terza baia il livello 4 non arriva')
  assert.equal(clearanceFrom({}, 4, 0), 4, 'il livello già ottenuto non si perde')
  assert.ok(MISSIONI_LIVELLO_3 < MISSIONI_LIVELLO_4 && MISSIONI_LIVELLO_4 < MISSIONI_TITAN)
  console.log('ok  soglie: contano le missioni e il livello ottenuto resta')

  // La licenza Titan: livello 4, reputazione 60 e 180 missioni.
  assert.equal(earnsTitanLicense(4, 60, MISSIONI_TITAN - 1), false)
  assert.equal(earnsTitanLicense(4, 60, MISSIONI_TITAN), true)
  assert.equal(earnsTitanLicense(4, 59, MISSIONI_TITAN), false)
  assert.equal(earnsTitanLicense(3, 100, MISSIONI_TITAN), false)
  console.log('ok  licenza Titan: 179 missioni no, 180 sì')

  // Il testo del blocco dice solo ciò che manca davvero.
  assert.deepEqual(missingForClearance(3, { 1: 2, 2: 2 }, MISSIONI_LIVELLO_3), [])
  assert.deepEqual(missingForClearance(3, { 1: 2, 2: 2 }, 10), ['servono 30 missioni superate (finora 10)'])
  const entrambi = missingForClearance(3, { 1: 2 }, 10)
  assert.equal(entrambi.length, 2)
  assert.match(entrambi[0], /in baie diverse \(finora 1\)/)
  const soloBaie = missingForClearance(3, { 1: 2 }, 45)
  assert.equal(soloBaie.length, 1)
  assert.ok(!soloBaie[0].includes('finora 45'), 'le missioni bastano: non si mostrano')
  assert.equal(titanReason(4, 70, MISSIONI_TITAN), 'Serve la licenza Titan')
  assert.equal(titanReason(4, 70, 100), 'Serve la licenza Titan: 180 missioni superate (finora 100)')
  assert.equal(titanReason(2, 30, 180), 'Serve la licenza Titan: accesso di livello 4, reputazione 60 (finora 30)')
  const avanzato = ALL_PARTS.find((part) => part.mechClass !== 'titan' && economy.requiredClearance(part) === 3)
  assert.ok(avanzato, "nel catalogo c'è un modulo di livello 3")
  const accesso = partCanBeProduced(avanzato, 2, false, 7, { 1: 2 }, 20)
  assert.equal(accesso.ok, false)
  assert.match(accesso.reason ?? '', /servono 30 missioni superate \(finora 7\)/)
  const gigante = ALL_PARTS.find((part) => part.mechClass === 'titan')
  assert.ok(gigante, 'nel catalogo c\'è un modulo Titan')
  assert.equal(partCanBeProduced(gigante, 4, false, 12, {}, 80).reason, `Serve la licenza Titan: ${MISSIONI_TITAN} missioni superate (finora 12)`)
  console.log('ok  blocco: il testo mostra solo i requisiti che mancano')

  // Un salvataggio di prima, senza i campi nuovi, si ricostruisce dai registri e non mostra blocchi per ciò che ha già.
  const passato = (bayId: number, level: number) => ({ id: bayId, bayId, callsign: 'X', level, time: 0, passed: true, reason: '' })
  const vecchio = { clearance: 4, titanLicense: true, reputation: 90, tests: [passato(2, 3), passato(2, 2), passato(3, 4), { ...passato(5, 4), passed: false }] }
  const lungo = { missions: Array.from({ length: 7 }, (_, id) => ({ id, result: id < 5 ? 'won' : 'ejected' })) }
  assert.deepEqual(certifiedBaysFrom(vecchio as never), { 2: 3, 3: 4 })
  assert.equal(certifiedFrom(vecchio as never), 3)
  assert.equal(certifiedFrom({ ...vecchio, ...lungo } as never), 5, 'valgono le missioni vinte nel registro, se sono di più')
  assert.equal(certifiedFrom({ certified: Number.NaN, tests: [] } as never), 0)
  assert.equal(certifiedFrom({ certified: -4 } as never), 0)
  const fuso = company.persist.getOptions().merge?.(vecchio, company.getInitialState()) as ReturnType<typeof company.getState>
  assert.deepEqual([fuso.clearance, fuso.titanLicense, fuso.certified, fuso.certifiedBays], [4, true, 3, { 2: 3, 3: 4 }])
  assert.equal(partCanBeProduced(gigante, fuso.clearance, fuso.titanLicense, fuso.certified, fuso.certifiedBays, fuso.reputation).ok, true)
  assert.equal(partCanBeProduced(avanzato, fuso.clearance, fuso.titanLicense, fuso.certified, fuso.certifiedBays, fuso.reputation).ok, true)
  assert.ok(START_CREDITS >= 2_400_000 * 0.75 && START_CREDITS <= 2_400_000 * 1.25, 'i crediti iniziali non si spostano oltre il 25%')
  console.log('ok  salvataggi vecchi: si ricostruiscono dai registri e nessun blocco su ciò che c\'è già')

  // Con le regole vere: certify conta solo le missioni vinte senza avvisi critici.
  const riparti = () => {
    company.setState({ ...company.getInitialState(), wear: {} }, true)
    // Con i mech di fabbrica in tutte le baie: in quella al centro serve uno di livello 4.
    hangar.setState({ ...hangar.getInitialState(), bays: createDefaultBays() }, true)
  }
  const bay = (id: number) => hangar.getState().bays[id - 1]
  const missione = (bayId: 1 | 2 | 3 | 4 | 5 | 6, result: 'won' | 'ejected' = 'won') => {
    company.getState().requestMission(bayId)
    assert.ok(bay(bayId).testMode, `la missione in baia ${bayId} non parte`)
    missionBus.emit({
      bayId, result, mode: 'skirmish', map: 'district', difficulty: 'normal', zones: { core: 1, tank: 1, legs: 1, arms: 1, structure: 1 },
      integrity: 1, weaponHealth: {}, kills: 3, targetsDown: 0, duration: 240,
      stats: { shots: 10, hits: 5, damageDealt: 10, damageTaken: 0, distance: 10, topSpeed: 1, buildings: 0, repairs: 0, smoke: 0 }
    })
    if (bay(bayId).testMode) hangar.getState().toggleTestMode(bayId)
    // Un mech uscito malconcio non riparte: il registro dell'usura si azzera, qui non interessa.
    company.setState({ wear: {}, jobs: [] })
  }
  riparti()
  missione(3)
  assert.equal(company.getState().certified, 1, 'una vittoria senza avvisi critici conta')
  missione(1)
  assert.equal(company.getState().certified, 1, 'una vittoria con la build in avviso critico non conta')
  missione(2, 'ejected')
  assert.equal(company.getState().certified, 1, 'un pilota espulso non conta')
  assert.deepEqual(company.getState().certifiedBays, { 3: 4 })
  console.log('ok  certify: solo la missione vinta e senza avvisi critici conta')

  // Tre baie certificate, poi cento missioni sempre nella stessa: le baie restano (il registro, di 40, le dimenticherebbe).
  riparti()
  const ironclad = MECH_CATALOG.find((offer) => offer.id === 'ferrum-ironclad')
  assert.ok(ironclad)
  hangar.getState().installLoadout(2, { ...ironclad.loadout, weapons: { ...ironclad.loadout.weapons } })
  missione(3)
  missione(6)
  missione(2)
  assert.deepEqual(Object.keys(company.getState().certifiedBays).map(Number).sort(), [2, 3, 6])
  for (let k = 0; k < 100; k += 1) missione(6)
  assert.ok(company.getState().tests.length <= 40, 'il registro dei collaudi resta corto')
  assert.ok(!company.getState().tests.some((test) => test.bayId === 3), 'il collaudo della baia 3 è uscito dal registro')
  assert.deepEqual(Object.keys(company.getState().certifiedBays).map(Number).sort(), [2, 3, 6], 'le baie già certificate restano')
  assert.equal(company.getState().clearance, 4, 'il livello 4 arriva alle 90 missioni')
  console.log('ok  baie diverse: cento missioni in una baia non fanno dimenticare le altre')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
