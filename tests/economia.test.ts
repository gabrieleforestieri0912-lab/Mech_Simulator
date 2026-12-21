import assert from 'node:assert/strict'

/*
 * Curva economica: la carriera simulata con le regole vere (`tools/economia/simulaCarriera.ts`)
 * deve arrivare ai traguardi entro gli obiettivi scritti qui, con una tolleranza del 25%.
 * Le ore dipendono dalla durata assunta di una missione (`DURATA_ASSUNTA`); missioni e giorni
 * simulati sono misurati. Non è ancora nella catena di `npm test`: oggi i traguardi escono
 * dalla tolleranza di un ordine di grandezza (vedi `docs/dati-e-catalogo.md`).
 */

/** Ore di gioco per arrivare al livello d'accesso 3. */
export const OBIETTIVO_ORE_LIVELLO_3 = 2
/** Ore di gioco per ottenere la licenza Titan. */
export const OBIETTIVO_ORE_TITAN = 12
const TOLLERANZA = 0.25

async function main(): Promise<void> {
  const { simulaCarriera } = await import('../tools/economia/simulaCarriera')
  const esito = await simulaCarriera()
  const ore = (traguardo: string) => {
    const tappa = esito.tappe.find((entry) => entry.traguardo === traguardo)
    assert.ok(tappa, `la carriera simulata non arriva a ${traguardo}`)
    return tappa.minuti / 60
  }
  const dentro = (nome: string, misurato: number, obiettivo: number) => {
    const minimo = obiettivo * (1 - TOLLERANZA)
    const massimo = obiettivo * (1 + TOLLERANZA)
    assert.ok(misurato >= minimo && misurato <= massimo, `${nome}: ${misurato.toFixed(2)} ore, ma l'obiettivo è ${obiettivo} ore (da ${minimo} a ${massimo})`)
    console.log(`ok  ${nome}: ${misurato.toFixed(2)} ore (obiettivo ${obiettivo})`)
  }
  dentro('livello 3', ore('livello3'), OBIETTIVO_ORE_LIVELLO_3)
  dentro('licenza Titan', ore('titan'), OBIETTIVO_ORE_TITAN)
  assert.ok(ore('livello3') <= ore('livello4') && ore('livello4') <= ore('titan'), 'i traguardi arrivano in ordine')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
