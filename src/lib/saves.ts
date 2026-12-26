import { chiaveValida, conservata, contaQuarantene, copieBloccate, daConservare, mancavaPartita, partiteRotte, ripresaDiPrima, sbloccaCopie } from '@/lib/guardiaSalvataggi'
import { CHIAVI } from '@/lib/statoSalvato'
import { START_BAY } from '@/data/bays'
import { startingBays } from '@/data/defaultBays'
import { scritturaAzienda, startingWear, useCompanyStore } from '@/store/useCompanyStore'
import { useCrewStore } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'

/* ============================================================================
 * Partite salvate
 * Una partita è il contenuto delle chiavi qui sotto, in un solo file JSON.
 * I file stanno nella cartella dell'app, scritti dal processo principale:
 * sopravvivono a un localStorage perso e si possono copiare altrove. A ogni
 * avvio, e prima di caricarne una, si tiene una copia automatica. In più la
 * partita in corso si riscrive di continuo in un file a parte (`LIVE_ID`):
 * ogni due minuti, alla chiusura e prima di installare un aggiornamento. Se
 * all'avvio la memoria interna è vuota, si riparte dal file più recente.
 * ========================================================================== */

/** L'equipaggio (piloti, livelli dei pezzi, droni e nave appoggio) nei salvataggi più vecchi non c'è. */
const { hangar: HANGAR_KEY, company: COMPANY_KEY, builds: BUILDS_KEY, crew: CREW_KEY } = CHIAVI
const APP = 'mech-simulator'
/** Copie automatiche che si conservano: oltre, la più vecchia si elimina. */
const AUTO_KEEP = 5
/** Il file della partita in corso: si sovrascrive, non entra nella rotazione delle copie. */
export const LIVE_ID = 'ultima-sessione'

export interface SaveFile {
  app: typeof APP
  version: 1
  name: string
  savedAt: string
  hangar: string
  company: string
  builds: string | null
  crew?: string | null
}

export interface SaveEntry {
  id: string
  file: SaveFile
  auto: boolean
}

export function snapshot(name: string): SaveFile | null {
  scritturaAzienda.scrivi()
  const hangar = localStorage.getItem(HANGAR_KEY)
  const company = localStorage.getItem(COMPANY_KEY)
  if (!hangar || !company) return null
  return { app: APP, version: 1, name, savedAt: new Date().toISOString(), hangar, company, builds: localStorage.getItem(BUILDS_KEY), crew: localStorage.getItem(CREW_KEY) }
}

/** Legge un file di partita; lancia un errore leggibile se non lo è. */
export function parseSave(text: string): SaveFile {
  try {
    const file = JSON.parse(text) as SaveFile
    const valid =
      file.app === APP &&
      file.version === 1 &&
      typeof file.name === 'string' &&
      !Number.isNaN(Date.parse(file.savedAt)) &&
      chiaveValida('hangar', file.hangar) &&
      chiaveValida('company', file.company) &&
      (!file.crew || chiaveValida('crew', file.crew)) &&
      (!file.builds || chiaveValida('builds', file.builds))
    if (!valid) throw new Error()
    return file
  } catch {
    throw new Error('Il file non è una partita di Mech Simulator, o è danneggiato')
  }
}

/** Sostituisce la partita in corso. Gli store rileggono le chiavi e le convalidano come all'avvio. */
export function applySave(file: SaveFile): void {
  // L'equipaggio per primo: i mech che arrivano dopo si allineano ai suoi piloti. Una partita
  // di prima dei piloti riparte con il solo primo pilota e i pezzi al livello di fabbrica.
  if (file.crew) localStorage.setItem(CREW_KEY, file.crew)
  else localStorage.setItem(CREW_KEY, JSON.stringify({ state: { pilots: {}, assignments: {}, partLevels: {}, droneStock: {}, bayDrones: {}, shipLevel: 1 }, version: 0 }))
  void useCrewStore.persist.rehydrate()
  localStorage.setItem(HANGAR_KEY, file.hangar)
  void useHangarStore.persist.rehydrate()
  // L'azienda per ultima: il suo magazzino è quello del file, non quello ricavato dal cambio dei mech.
  localStorage.setItem(COMPANY_KEY, file.company)
  void useCompanyStore.persist.rehydrate()
  if (file.builds) localStorage.setItem(BUILDS_KEY, file.builds)
  else localStorage.removeItem(BUILDS_KEY)
  useHangarStore.setState({ booted: true, cameraMode: 'overview' })
}

const newId = (auto: boolean) => `${auto ? 'auto' : 'partita'}-${Date.now()}`

/** Le partite leggibili, dalla più recente. */
function ordinate(files: Array<{ id: string; text: string }>): SaveEntry[] {
  return files
    .flatMap(({ id, text }) => {
      try {
        return [{ id, file: parseSave(text), auto: id.startsWith('auto-') || id === LIVE_ID }]
      } catch {
        return []
      }
    })
    .sort((a, b) => b.file.savedAt.localeCompare(a.file.savedAt))
}

export async function listSaves(): Promise<SaveEntry[]> {
  return ordinate((await window.aegis?.saves.list()) ?? [])
}

export async function writeSave(name: string, id = newId(false)): Promise<void> {
  const file = snapshot(name)
  if (!file || !window.aegis) throw new Error('Salvataggio non disponibile')
  await window.aegis.saves.write(id, JSON.stringify(file))
  sbloccaCopie()
}

/** Copia automatica della partita in corso, se è cambiata dall'ultima. */
export async function backup(): Promise<void> {
  const file = snapshot('Copia automatica')
  // Dopo una chiave rovinata la partita in memoria è quella di partenza: non deve scalzare le copie buone.
  if (!file || !window.aegis || copieBloccate()) return
  const autos = (await listSaves()).filter((entry) => entry.auto && entry.id !== LIVE_ID)
  const last = autos[0]?.file
  // Anche l'equipaggio (piloti, potenziamenti, droni): una copia più vecchia senza equipaggio vale come vuota.
  if (last && last.company === file.company && last.hangar === file.hangar && (last.crew ?? null) === (file.crew ?? null)) return
  await window.aegis.saves.write(newId(true), JSON.stringify(file))
  for (const old of autos.slice(AUTO_KEEP - 1)) await window.aegis.saves.remove(old.id)
}

let lastLive = ''

/**
 * Dopo un ripristino fallito o parziale il file dell'ultima sessione può essere l'unico con la
 * partita buona: prima di riscriverlo se ne fa una copia datata, che la rotazione non tocca.
 * Se non si riesce a leggerlo, non si riscrive.
 */
async function conservaUltimaSessione(): Promise<void> {
  if (!daConservare() || !window.aegis) return
  const ultima = (await window.aegis.saves.list()).find((file) => file.id === LIVE_ID)
  if (ultima?.illeggibile) throw new Error("l'ultima sessione su disco non si legge: non la sovrascrivo")
  if (ultima) {
    let testo = ultima.text
    try {
      const file = parseSave(testo)
      testo = JSON.stringify({ ...file, name: `Ultima sessione conservata del ${new Date(file.savedAt).toLocaleString('it-IT')}` })
    } catch {
      /* Non è una partita leggibile: si tiene com'è. */
    }
    await window.aegis.saves.write(newId(false), testo)
  }
  conservata()
}

/** Riscrive il file della partita in corso, se è cambiata dall'ultima volta. */
export async function saveLive(): Promise<void> {
  const file = snapshot('Ultima sessione')
  if (!file || !window.aegis || copieBloccate()) return
  const signature = file.hangar + file.company + (file.builds ?? '') + (file.crew ?? '')
  if (signature === lastLive && !daConservare()) return
  await conservaUltimaSessione()
  await window.aegis.saves.write(LIVE_ID, JSON.stringify(file))
  lastLive = signature
}

let ultimoAvviso = -Infinity

/** Un salvataggio su disco non riuscito si dice, ma non a ogni giro: al massimo una volta al minuto. */
export function segnalaErroreSalvataggio(errore: unknown, ora = Date.now()): void {
  if (ora - ultimoAvviso < 60_000) return
  ultimoAvviso = ora
  // Electron premette il nome del canale: a chi legge serve solo il motivo.
  const motivo = (errore instanceof Error ? errore.message : String(errore)).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')
  useHangarStore.getState().notify('critical', `Non riesco a salvare su disco: ${motivo}`)
}

/** Quanto si aspetta prima di rileggere un elenco fallito o con file saltati. */
const ATTESE_RIPRISTINO = [2000, 5000, 10_000]

/**
 * L'esito del ripristino: la partita ripresa; `null` se non serviva o sul disco non c'è
 * nulla; `illeggibile` se le copie ci sono (o non si sa) e non si è potuto riprenderle;
 * `annullato` se nel frattempo chi usa il simulatore ha fatto da sé.
 */
export type Ripristino = SaveFile | null | 'illeggibile' | 'annullato'

/**
 * Se all'avvio la memoria interna non aveva la partita (profilo nuovo, cartella
 * spostata, aggiornamento finito male) o era rovinata, si riprende dal file più
 * recente. Rovinati solo equipaggio o build, torna solo quella parte. Finché non
 * riesce, o il disco non risulta vuoto, le copie restano ferme.
 */
export async function restoreIfMissing({ attese = ATTESE_RIPRISTINO, avvisa = () => {} }: { attese?: number[]; avvisa?: () => void } = {}): Promise<Ripristino> {
  if (!copieBloccate()) return null
  let files: Array<{ id: string; text: string; illeggibile?: boolean }> | null = null
  let saltati = true
  for (let giro = 0; ; giro += 1) {
    files = await Promise.resolve(window.aegis ? window.aegis.saves.list() : []).catch(() => null)
    saltati = files?.some((file) => file.illeggibile) ?? true
    if (!saltati || giro >= attese.length) break
    if (giro === 0) avvisa()
    await new Promise((risolvi) => setTimeout(risolvi, attese[giro]))
    if (!copieBloccate()) return 'annullato'
  }
  if (!files) return 'illeggibile'
  // Le quarantene finite su disco non sono partite da riprendere.
  const copie = files.filter((file) => !file.id.startsWith('rotta-'))
  if (copie.length === 0) {
    sbloccaCopie(true)
    return null
  }
  const rotte = partiteRotte()
  const parti = { [CREW_KEY]: 'crew', [BUILDS_KEY]: 'builds' } as Record<string, 'crew' | 'builds'>
  const soloParti = !mancavaPartita() && rotte.every((key) => key in parti)
  const entry = ordinate(copie).find((save) => !soloParti || rotte.every((key) => save.file[parti[key]]))
  if (!entry) return 'illeggibile'
  // Rimasto in sospeso da un altro avvio: ciò che si è giocato nel frattempo si tiene da parte.
  const nelFrattempo = ripresaDiPrima() ? snapshot(`Prima del ripristino del ${new Date().toLocaleString('it-IT')}`) : null
  if (nelFrattempo) await window.aegis?.saves.write(newId(false), JSON.stringify(nelFrattempo))
  // Si ripristina sotto la schermata d'avvio, senza saltarla.
  const { booted } = useHangarStore.getState()
  const prima = contaQuarantene()
  if (soloParti) {
    for (const key of rotte) localStorage.setItem(key, entry.file[parti[key]]!)
    if (rotte.includes(CREW_KEY)) {
      await useCrewStore.persist.rehydrate()
      // I mech si ricalcolano con i livelli tornati.
      useCrewStore.setState((state) => ({ revision: state.revision + 1 }))
    }
  } else applySave(entry.file)
  useHangarStore.setState({ booted })
  if (contaQuarantene() !== prima) return 'illeggibile'
  // Con un file saltato la copia ripresa può non essere la più recente: l'ultima sessione va conservata.
  sbloccaCopie(!saltati)
  return entry.file
}

/**
 * La riga da mostrare dopo l'avvio.
 * @param rotte le chiavi rovinate trovate all'avvio, lette prima del ripristino.
 */
export function avvisoRipristino(rotte: string[], esito: Ripristino): string | null {
  if (esito === 'annullato') return null
  const inizio = rotte.length === 0 ? '' : 'La partita salvata era rovinata. '
  if (esito === 'illeggibile') return `${inizio}Non riesco a leggere le copie su disco: non le sovrascrivo e riprovo al prossimo avvio`
  const data = esito && new Date(esito.savedAt).toLocaleString('it-IT')
  if (rotte.length === 0) return data ? `Partita ripristinata dal file del ${data}` : null
  if (data) return `La partita salvata era rovinata: ho ripristinato la copia del ${data}`
  if (rotte.every((key) => key === CREW_KEY || key === BUILDS_KEY)) return "Una parte della partita salvata era rovinata e non c'era una copia: quella parte riparte da capo; il file rovinato è stato messo da parte"
  return "La partita salvata era rovinata e non c'era una copia: riparti da una partita nuova; il file rovinato è stato messo da parte"
}

export async function loadSave(file: SaveFile): Promise<void> {
  sbloccaCopie()
  await backup()
  applySave(file)
}

export async function newGame(): Promise<void> {
  sbloccaCopie()
  await backup()
  // L'equipaggio per primo: i mech di fabbrica si allineano ai suoi piloti.
  useCrewStore.setState(useCrewStore.getInitialState())
  useHangarStore.setState({ bays: startingBays(), activeBay: START_BAY, cameraMode: 'overview' })
  useCompanyStore.setState({ ...useCompanyStore.getInitialState(), stock: {}, wear: startingWear() })
  localStorage.removeItem(BUILDS_KEY)
}

/** Scarica la partita in corso come file: Electron chiede dove metterlo. */
export function exportSave(name: string): void {
  const file = snapshot(name)
  if (!file) throw new Error('Nessuna partita da esportare')
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'partita'}.mechsim.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
