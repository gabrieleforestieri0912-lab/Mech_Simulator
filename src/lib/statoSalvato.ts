/* ============================================================================
 * Forma di ciò che gli store salvano: quali campi, di che tipo. Serve a due
 * cose: l'unione con i valori di partenza, che scarta i campi storti uno per
 * uno, e il controllo all'avvio, che mette da parte le chiavi rovinate.
 * Puro: niente store, così si controlla prima che nascano.
 * ========================================================================== */

export const CHIAVI = {
  hangar: 'aegis-hangar-state-v1',
  company: 'aegis.mechbay.company.v1',
  builds: 'aegis.mechbay.builds.v1',
  crew: 'aegis.mechbay.crew.v1',
  settings: 'mechsim.settings.v1',
  audio: 'mechsim.audio.v2',
  guida: 'mechsim.guida.v1',
  quality: 'aegis.mechbay.quality.v1'
} as const

/**
 * Versione di ogni store salvato. Alzarne una vuol dire scrivere in `migra` il
 * passaggio dalla precedente: senza, zustand butterebbe via lo stato.
 */
export const VERSIONI = { hangar: 1, company: 1, crew: 0, settings: 0 } as const

/** I campi nuovi li riempie l'unione di ogni store: per ora non c'è nulla da convertire, e nulla si scarta. */
export const migra = <S>(salvato: unknown): S => salvato as S

export type Oggetto = Record<string, unknown>

export const eOggetto = (valore: unknown): valore is Oggetto => typeof valore === 'object' && valore !== null && !Array.isArray(valore)
export const eNumero = (valore: unknown): valore is number => typeof valore === 'number' && Number.isFinite(valore)
export const eTesto = (valore: unknown): valore is string => typeof valore === 'string'

/** Le sole voci di una tabella che passano il controllo; ciò che non è una tabella è vuoto. */
export function voci<T>(valore: unknown, buona: (voce: unknown) => voce is T): Record<string, T> {
  return Object.fromEntries(Object.entries(eOggetto(valore) ? valore : {}).filter((coppia): coppia is [string, T] => buona(coppia[1])))
}

type Controllo = (valore: unknown) => boolean
/** Un campo semplice, o un elenco di cui ogni voce va controllata. */
type Campo = Controllo | { voce: Controllo }

const vero: Controllo = (valore) => typeof valore === 'boolean'
const loadout: Controllo = (valore) => eOggetto(valore) && eOggetto(valore.weapons)
const conLoadout: Controllo = (voce) => eOggetto(voce) && loadout(voce.loadout)

const CAMPI: Partial<Record<keyof typeof CHIAVI, { campi: Record<string, Campo>; richiesti: string[] }>> = {
  company: {
    campi: {
      clock: eNumero,
      credits: eNumero,
      reputation: eNumero,
      clearance: eNumero,
      certified: eNumero,
      nextId: eNumero,
      titanLicense: vero,
      certifiedBays: eOggetto,
      materials: eOggetto,
      stock: eOggetto,
      wear: eOggetto,
      blacklist: eOggetto,
      jobs: { voce: (voce) => eOggetto(voce) && eNumero(voce.end) },
      loans: { voce: (voce) => eOggetto(voce) && eNumero(voce.due) },
      tests: { voce: eOggetto },
      missions: { voce: eOggetto }
    },
    richiesti: ['clock', 'credits', 'jobs']
  },
  hangar: {
    campi: { activeBay: eNumero, bays: { voce: (voce) => eNumero((voce as Oggetto | null)?.id) && conLoadout(voce) } },
    richiesti: ['bays']
  },
  crew: {
    campi: { pilots: eOggetto, assignments: eOggetto, partLevels: eOggetto, droneStock: eOggetto, bayDrones: eOggetto, shipLevel: eNumero },
    richiesti: []
  }
}

/** Ciò che si è letto senza i campi di tipo sbagliato e senza le voci storte degli elenchi: al loro posto restano i valori di partenza. */
export function campiBuoni(store: keyof typeof CHIAVI, salvato: unknown): Oggetto {
  const buoni: Oggetto = eOggetto(salvato) ? { ...salvato } : {}
  for (const [nome, campo] of Object.entries(CAMPI[store]?.campi ?? {})) {
    if (!(nome in buoni)) continue
    const valore = buoni[nome]
    if (typeof campo === 'function') {
      if (!campo(valore)) delete buoni[nome]
    } else if (Array.isArray(valore)) buoni[nome] = valore.filter(campo.voce)
    else delete buoni[nome]
  }
  // Riparazioni e recuperi senza il mech di prima non si possono ricostruire.
  if (store === 'company' && buoni.wear) buoni.wear = voci(buoni.wear, (voce): voce is Oggetto => conLoadout(voce))
  return buoni
}

/** Vero se i campi che ci sono hanno il tipo giusto e quelli indispensabili non mancano. */
export function statoValido(store: keyof typeof CHIAVI, stato: unknown): boolean {
  const forma = CAMPI[store]
  if (!eOggetto(stato)) return false
  if (!forma) return true
  if (forma.richiesti.some((nome) => stato[nome] === undefined)) return false
  if (store === 'hangar' && !(Array.isArray(stato.bays) && stato.bays.length > 0)) return false
  if (store === 'company' && eOggetto(stato.wear) && !Object.values(stato.wear).every((voce) => !voce || conLoadout(voce))) return false
  return Object.entries(forma.campi).every(([nome, campo]) => {
    const valore = stato[nome]
    if (valore === undefined) return true
    return typeof campo === 'function' ? campo(valore) : Array.isArray(valore) && valore.every(campo.voce)
  })
}
