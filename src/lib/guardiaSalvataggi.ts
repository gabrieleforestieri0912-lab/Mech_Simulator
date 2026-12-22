import { CHIAVI, eOggetto, statoValido } from './statoSalvato'

/* ============================================================================
 * Controllo delle chiavi salvate, prima che gli store le leggano: senza, uno
 * store con la chiave rovinata parte dai valori iniziali e l'orologio li scrive
 * sopra i dati di chi usa il simulatore. La chiave rovinata si mette da parte;
 * se era della partita, le copie su disco restano ferme finché non è stata
 * ripresa da un file o chi usa il simulatore non fa qualcosa di esplicito.
 * Gli store lo importano: il controllo gira all'importazione, prima di loro.
 * ========================================================================== */

type Nome = keyof typeof CHIAVI

/** Le chiavi che fanno una partita; le altre sono scelte di chi usa il computer. */
const DELLA_PARTITA: Nome[] = ['company', 'hangar', 'crew', 'builds']
/** Chiavi rovinate che si tengono da parte, per ognuna. */
const TENUTE = 3

let rovinate: string[] = []

/** Le chiavi della partita trovate rovinate e non ancora riprese: finché ce ne sono, niente copie su disco. */
export const partiteRotte = (): string[] => [...rovinate]
export const copieBloccate = (): boolean => rovinate.length > 0
export function sbloccaCopie(): void {
  rovinate = []
}

export function chiaveValida(nome: Nome, testo: string): boolean {
  if (nome === 'quality') return testo === 'auto' || testo === 'high' || testo === 'low'
  try {
    const letto: unknown = JSON.parse(testo)
    if (!eOggetto(letto)) return false
    if (nome === 'audio' || nome === 'guida') return true
    if (nome === 'builds') return Object.values(letto).every((voce) => eOggetto(voce) && eOggetto(voce.loadout))
    return statoValido(nome, letto.state)
  } catch {
    return false
  }
}

/** Sposta il valore grezzo in `<chiave>.rotta.<momento>`. Se non c'è posto per la copia, il valore resta dov'è. */
export function mettiDaParte(chiave: string): void {
  const nome = (Object.keys(CHIAVI) as Nome[]).find((voce) => CHIAVI[voce] === chiave)
  if (nome && DELLA_PARTITA.includes(nome) && !rovinate.includes(chiave)) rovinate.push(chiave)
  try {
    const testo = localStorage.getItem(chiave)
    if (testo === null) return
    const prefisso = `${chiave}.rotta.`
    const vecchie = Array.from({ length: localStorage.length ?? 0 }, (_, i) => localStorage.key(i))
      .filter((voce): voce is string => voce?.startsWith(prefisso) === true)
      .sort((a, b) => Number(a.slice(prefisso.length)) - Number(b.slice(prefisso.length)))
    // Il momento cresce anche fra due rotture nello stesso millisecondo: la più vecchia resta riconoscibile.
    const ultimo = Number(vecchie.at(-1)?.slice(prefisso.length) ?? 0)
    localStorage.setItem(prefisso + Math.max(Date.now(), ultimo + 1), testo)
    for (const vecchia of vecchie.slice(0, Math.max(0, vecchie.length + 1 - TENUTE))) localStorage.removeItem(vecchia)
    localStorage.removeItem(chiave)
  } catch (errore) {
    console.error('Salvataggi: non riesco a mettere da parte la chiave rovinata', errore)
  }
}

/** @returns le chiavi della partita messe da parte in questo giro. */
export function controllaChiavi(): string[] {
  rovinate = []
  if (typeof localStorage === 'undefined') return []
  for (const nome of Object.keys(CHIAVI) as Nome[]) {
    const testo = localStorage.getItem(CHIAVI[nome])
    if (testo !== null && !chiaveValida(nome, testo)) mettiDaParte(CHIAVI[nome])
  }
  return partiteRotte()
}

controllaChiavi()
