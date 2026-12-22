import { CHIAVI, eOggetto, statoValido } from './statoSalvato'

/* ============================================================================
 * Controllo delle chiavi salvate, prima che gli store le leggano: senza, uno
 * store con la chiave rovinata parte dai valori iniziali e l'orologio li scrive
 * sopra i dati di chi usa il simulatore. La chiave rovinata si mette da parte.
 * Quando la partita va ripresa da un file (chiave rovinata o mancante) le copie
 * su disco restano ferme, anche dopo un riavvio, finché il ripristino riesce,
 * l'elenco risulta davvero vuoto o chi usa il simulatore fa qualcosa di esplicito.
 * Gli store lo importano: il controllo gira all'importazione, prima di loro.
 * ========================================================================== */

type Nome = keyof typeof CHIAVI

/** Le chiavi che fanno una partita; le altre sono scelte di chi usa il computer. */
const DELLA_PARTITA: Nome[] = ['company', 'hangar', 'crew', 'builds']
/** Chiavi rovinate che si tengono da parte, per ognuna. */
const TENUTE = 3

/** Il ripristino ancora da fare: si scrive in memoria, così vale anche al prossimo avvio. */
const DA_RIPRENDERE = 'aegis.mechbay.ripristino.v1'
/** C'è un file «ultima sessione» che potrebbe valere più di quello che si sta per scrivere. */
const DA_CONSERVARE = 'aegis.mechbay.conserva.v1'

interface Ripresa {
  rotte: string[]
  /** La partita mancava del tutto: si riprende un file intero, non solo una parte. */
  mancava: boolean
}

let daRiprendere: Ripresa | null = null
/** Vero se il ripristino era rimasto in sospeso da un avvio precedente. */
let ereditato = false
let quarantene = 0
/** Chiavi rovinate che non si sono potute mettere da parte: finché restano lì, non si sovrascrivono. */
const bloccate = new Set<string>()

/** Le chiavi della partita trovate rovinate e non ancora riprese. */
export const partiteRotte = (): string[] => [...(daRiprendere?.rotte ?? [])]
export const copieBloccate = (): boolean => daRiprendere !== null
export const mancavaPartita = (): boolean => daRiprendere?.mancava ?? false
export const ripresaDiPrima = (): boolean => ereditato
/** Sale a ogni chiave della partita messa da parte: dice se una rilettura è andata storta. */
export const contaQuarantene = (): number => quarantene

const prova = (azione: () => void): void => {
  try {
    azione()
  } catch (errore) {
    console.error('Salvataggi: memoria non scrivibile', errore)
  }
}
const annota = (): void => prova(() => globalThis.localStorage?.setItem(DA_RIPRENDERE, JSON.stringify(daRiprendere)))

/** @param pulito falso se il file dell'ultima sessione non è stato ripreso: prima di riscriverlo va conservato. */
export function sbloccaCopie(pulito = false): void {
  if (daRiprendere && !pulito) prova(() => globalThis.localStorage?.setItem(DA_CONSERVARE, '1'))
  daRiprendere = null
  ereditato = false
  bloccate.clear()
  prova(() => globalThis.localStorage?.removeItem(DA_RIPRENDERE))
}

export const daConservare = (): boolean => Boolean(globalThis.localStorage?.getItem(DA_CONSERVARE))
export const conservata = (): void => prova(() => globalThis.localStorage?.removeItem(DA_CONSERVARE))

/** La memoria per gli store: non scrive sopra una chiave rovinata rimasta al suo posto, e non lancia se non c'è. */
export const memoriaProtetta = {
  getItem: (chiave: string): string | null => globalThis.localStorage?.getItem(chiave) ?? null,
  setItem: (chiave: string, testo: string): void => {
    if (!bloccate.has(chiave)) globalThis.localStorage?.setItem(chiave, testo)
  },
  removeItem: (chiave: string): void => {
    if (!bloccate.has(chiave)) globalThis.localStorage?.removeItem(chiave)
  }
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

/**
 * Sposta il valore grezzo in `<chiave>.rotta.<momento>`. Se non c'è posto per la copia, il valore
 * resta dov'è, gli store non lo sovrascrivono e il testo va in un file fra le partite.
 */
export function mettiDaParte(chiave: string): void {
  const nome = (Object.keys(CHIAVI) as Nome[]).find((voce) => CHIAVI[voce] === chiave)
  if (nome && DELLA_PARTITA.includes(nome)) {
    quarantene += 1
    daRiprendere ??= { rotte: [], mancava: false }
    if (!daRiprendere.rotte.includes(chiave)) daRiprendere.rotte.push(chiave)
    annota()
  }
  let testo: string | null = null
  try {
    testo = localStorage.getItem(chiave)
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
    if (testo === null || bloccate.has(chiave)) return
    bloccate.add(chiave)
    void globalThis.window?.aegis?.saves.write(`rotta-${nome ?? 'chiave'}-${Date.now()}`, testo).catch((guasto) => console.error('Salvataggi: nemmeno su disco', guasto))
  }
}

function leggiRipresa(): Ripresa | null {
  try {
    const letto: unknown = JSON.parse(localStorage.getItem(DA_RIPRENDERE) ?? 'null')
    if (!eOggetto(letto) || !Array.isArray(letto.rotte)) return null
    return { rotte: letto.rotte.filter((chiave): chiave is string => typeof chiave === 'string'), mancava: letto.mancava === true }
  } catch {
    return null
  }
}

/** @returns le chiavi della partita da riprendere. */
export function controllaChiavi(): string[] {
  daRiprendere = null
  ereditato = false
  bloccate.clear()
  if (typeof localStorage === 'undefined') return []
  daRiprendere = leggiRipresa()
  ereditato = daRiprendere !== null
  // Prima di mettere da parte: una chiave mai scritta, o sparita, è un'altra cosa da una rovinata.
  const mancava = !localStorage.getItem(CHIAVI.hangar) || !localStorage.getItem(CHIAVI.company)
  if (mancava) {
    daRiprendere = { rotte: daRiprendere?.rotte ?? [], mancava: true }
    annota()
  }
  for (const nome of Object.keys(CHIAVI) as Nome[]) {
    const testo = localStorage.getItem(CHIAVI[nome])
    if (testo !== null && !chiaveValida(nome, testo)) mettiDaParte(CHIAVI[nome])
  }
  return partiteRotte()
}

controllaChiavi()
