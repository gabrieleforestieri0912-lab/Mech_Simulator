import assert from 'node:assert/strict'
import './localStorage'

/*
 * Curva economica: la carriera simulata con le regole vere (`tools/economia/simulaCarriera.ts`)
 * deve arrivare ai traguardi entro gli obiettivi di `src/lib/economy.ts`, con una tolleranza del 25%.
 * Missioni e giorni simulati sono misurati; le ore valgono 4 minuti a missione (`DURATA_ASSUNTA`).
 */

const TOLLERANZA = 0.25
/** Minuti reali per missione su cui sono tarate le soglie. */
const MINUTI_PER_MISSIONE = 4

async function main(): Promise<void> {
  const { simulaCarriera } = await import('../tools/economia/simulaCarriera')
  const { OBIETTIVO_ORE_LIVELLO_3, OBIETTIVO_ORE_TITAN, MISSIONI_LIVELLO_3, MISSIONI_LIVELLO_4, MISSIONI_TITAN, clearanceFrom, START_CREDITS } = await import('@/lib/economy')
  const { partCanBeProduced, useCompanyStore: company } = await import('@/store/useCompanyStore')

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
  const baie = [{ bayId: 1, level: 4 }, { bayId: 2, level: 4 }, { bayId: 3, level: 4 }]
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_3 - 1), 2, 'con una missione in meno il livello 3 non arriva')
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_3), 3)
  assert.equal(clearanceFrom(baie, 2, MISSIONI_LIVELLO_4), 4)
  assert.equal(clearanceFrom([], 4, 0), 4, 'il livello già ottenuto non si perde')
  assert.ok(MISSIONI_LIVELLO_3 < MISSIONI_LIVELLO_4 && MISSIONI_LIVELLO_4 < MISSIONI_TITAN)
  console.log('ok  soglie: contano le missioni e il livello ottenuto resta')

  // Il motivo del blocco dice quante missioni servono e quante ce ne sono.
  const { ALL_PARTS } = await import('@/data/partsCatalog')
  const { requiredClearance } = await import('@/lib/economy')
  const avanzato = ALL_PARTS.find((part) => part.mechClass !== 'titan' && requiredClearance(part) === 3)
  assert.ok(avanzato, 'nel catalogo c\'è un modulo di livello 3')
  const accesso = partCanBeProduced(avanzato, 2, false, 7)
  assert.equal(accesso.ok, false)
  assert.match(accesso.reason ?? '', /Servono 30 missioni superate \(finora 7\)/)
  const gigante = ALL_PARTS.find((part) => part.mechClass === 'titan')
  assert.ok(gigante, 'nel catalogo c\'è un modulo Titan')
  assert.match(partCanBeProduced(gigante, 4, false, 12).reason ?? '', new RegExp(`${MISSIONI_TITAN} missioni superate \\(finora 12\\)`))
  console.log('ok  blocco: il testo mostra le missioni superate')

  // Un salvataggio di prima, senza il contatore, riparte dalle missioni ancora nel registro e dal suo livello.
  const prova = company.persist.getOptions()
  const vecchio = { clearance: 4, titanLicense: true, tests: [{ passed: true }, { passed: false }, { passed: true }] }
  const fuso = prova.merge?.(vecchio, company.getInitialState()) as { certified: number; clearance: number; titanLicense: boolean }
  assert.deepEqual([fuso.certified, fuso.clearance, fuso.titanLicense], [2, 4, true])
  assert.ok(START_CREDITS >= 2_400_000 * 0.75 && START_CREDITS <= 2_400_000 * 1.25, 'i crediti iniziali non si spostano oltre il 25%')
  console.log('ok  salvataggi: chi ha già il livello lo tiene')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
