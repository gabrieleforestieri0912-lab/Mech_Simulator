import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { elencaPartite, scriviPartita } from '../electron/fileSalvataggi'

/* Salvataggi: partita nuova, chiavi rovinate, migrazioni, file su disco e scritture raggruppate. `npm test`. */

const memoria = new Map<string, string>()
let scritture = 0
const localStorage = {
  getItem: (key: string) => memoria.get(key) ?? null,
  setItem: (key: string, value: string) => {
    scritture += 1
    memoria.set(key, value)
  },
  removeItem: (key: string) => void memoria.delete(key),
  key: (index: number) => [...memoria.keys()][index] ?? null,
  get length() {
    return memoria.size
  }
}
Object.assign(globalThis, { localStorage, window: { localStorage }, document: { pointerLockElement: null } })

/* Com'è la memoria all'avvio: partita buona, opzioni illeggibili. */
memoria.set('aegis.mechbay.company.v1', JSON.stringify({ state: { clock: 0, credits: 2_400_000, jobs: [] }, version: 1 }))
memoria.set('aegis-hangar-state-v1', JSON.stringify({ state: { bays: [{ id: 1, loadout: {} , }] }, version: 1 }).replace('"loadout":{}', '"loadout":{"weapons":{}}'))
memoria.set('mechsim.settings.v1', '{rotto')

async function main(): Promise<void> {
  const { useHangarStore: hangar } = await import('@/store/useHangarStore')
  const { useCompanyStore: company } = await import('@/store/useCompanyStore')
  const { useCrewStore: crew } = await import('@/store/useCrewStore')
  const saves = await import('@/lib/saves')
  const guardia = await import('@/lib/guardiaSalvataggi')
  const daParte = (key: string) => [...memoria.keys()].filter((k) => k.startsWith(`${key}.rotta.`))
  assert.equal(daParte('mechsim.settings.v1').length, 1, 'il controllo gira prima che gli store nascano')
  assert.equal(memoria.get(daParte('mechsim.settings.v1')[0]), '{rotto')
  assert.equal(guardia.copieBloccate(), false, 'le opzioni rovinate non fermano le copie della partita')

  /** Le parti salvate di uno store, come finiscono nel file (le funzioni e la vista restano fuori). */
  const salvato = (store: { persist: { getOptions: () => { partialize?: (state: never) => unknown } } }, stato: unknown) =>
    JSON.parse(JSON.stringify(store.persist.getOptions().partialize!(stato as never)))
  /** La squadra d'officina scrive su ogni mech pilota e revisione: non sono scelte di chi usa il simulatore. */
  const senzaAllineamento = (stato: { bays: Array<{ loadout: Record<string, unknown> }> }) => ({
    ...stato,
    bays: stato.bays.map((bay) => {
      const { pilotId: _p, tune: _t, ...loadout } = bay.loadout
      return { ...bay, loadout }
    })
  })

  {
    crew.getState().hirePilot('conti')
    crew.getState().assignPilot(1, 'conti')
    crew.setState({ partLevels: { 'wpn-falco-m40': 3 }, droneStock: { repair: 2, gun: 1, shield: 0 }, bayDrones: { 2: 'gun' }, shipLevel: 3, pilots: { maran: { xp: 900 }, conti: { xp: 5000 } } })
    company.setState({ credits: 123, clock: 9000, certified: 4 })
    hangar.setState({ activeBay: 3 })
    const scritti: string[] = []
    Object.assign(window, { aegis: { saves: { list: async () => [], write: async (_id: string, text: string) => void scritti.push(text), remove: async () => undefined } } })
    await saves.newGame()
    assert.ok(scritti.some((text) => JSON.parse(text).crew.includes('conti')), 'prima si tiene la copia della partita di prima')
    assert.deepEqual(salvato(crew, crew.getState()), salvato(crew, crew.getInitialState()), 'equipaggio come nuovo')
    assert.deepEqual(salvato(company, company.getState()), salvato(company, company.getInitialState()), 'azienda come nuova')
    assert.deepEqual(senzaAllineamento(salvato(hangar, hangar.getState())), senzaAllineamento(salvato(hangar, hangar.getInitialState())), 'hangar come nuovo')
    assert.ok(hangar.getState().bays.every((bay) => (bay.loadout.pilotId ?? 'maran') === 'maran'))
    console.log('ok  partita nuova: equipaggio, azienda e hangar ripartono da capo')
  }

  const { useSettingsStore: opzioni } = await import('@/store/useSettingsStore')
  const { START_MATERIALS } = await import('@/lib/economy')
  delete (window as { aegis?: unknown }).aegis
  /** Uno stato di oggi senza i campi più nuovi, scritto come da una versione di prima. */
  const diPrima = (store: { persist: { getOptions: () => { partialize?: (state: never) => unknown } }; getInitialState: () => unknown }, versione: number, cambi: object, senza: string[]) => {
    const state = { ...salvato(store, store.getInitialState()), ...cambi }
    for (const campo of senza) delete state[campo]
    return JSON.stringify({ state, version: versione })
  }
  const ricarica = async (store: { persist: { getOptions: () => { name?: string }; rehydrate: () => unknown }; setState: (state: never, replace: true) => void; getInitialState: () => unknown }, raw: string) => {
    store.setState(store.getInitialState() as never, true)
    memoria.set(store.persist.getOptions().name!, raw)
    await store.persist.rehydrate()
  }

  for (const versione of [0, 1]) {
    const materials = { steel: 1, titanium: 2, electronics: 3, actuators: 4 }
    await ricarica(company, diPrima(company, versione, { credits: 777, clock: 50, materials, stock: { 'arms-bulwark': 2 } }, ['certified', 'certifiedBays', 'missions', 'wear', 'blacklist', 'titanLicense']))
    const azienda = company.getState()
    assert.deepEqual([azienda.credits, azienda.clock, azienda.stock], [777, 50, { 'arms-bulwark': 2 }], `azienda versione ${versione}: nulla si perde`)
    assert.deepEqual(azienda.materials, { ...materials, cells: START_MATERIALS.cells }, 'il materiale nuovo parte dalla dotazione iniziale')
    assert.deepEqual([azienda.certified, azienda.certifiedBays, azienda.missions, azienda.wear, azienda.blacklist, azienda.titanLicense], [0, {}, [], {}, {}, false])

    await ricarica(crew, diPrima(crew, versione, { pilots: { maran: { xp: 40 }, conti: { xp: 90 } }, partLevels: { 'wpn-falco-m40': 2 } }, ['droneStock', 'bayDrones', 'shipLevel']))
    const squadra = crew.getState()
    assert.deepEqual([squadra.pilots, squadra.partLevels], [{ maran: { xp: 40 }, conti: { xp: 90 } }, { 'wpn-falco-m40': 2 }], `equipaggio versione ${versione}`)
    assert.deepEqual([squadra.droneStock, squadra.bayDrones, squadra.shipLevel], [{ repair: 0, gun: 0, shield: 0 }, {}, 1])

    const bays = salvato(hangar, hangar.getInitialState()).bays
    bays[1].loadout.callsign = 'VECCHIO'
    delete bays[1].loadout.electronicsId
    await ricarica(hangar, diPrima(hangar, versione, { bays }, ['activeBay']))
    assert.equal(hangar.getState().bays[1].loadout.callsign, 'VECCHIO', `hangar versione ${versione}`)
    assert.ok(hangar.getState().bays[1].loadout.electronicsId, 'l’elettronica mancante si riempie')

    await ricarica(opzioni, diPrima(opzioni, versione, { sensitivity: 2, pilotName: 'Ada' }, ['fov', 'volumes', 'shadows', 'invertY']))
    const scelte = opzioni.getState()
    assert.deepEqual([scelte.sensitivity, scelte.pilotName, scelte.fov, scelte.shadows], [2, 'Ada', 68, true], `opzioni versione ${versione}`)
  }
  console.log('ok  salvataggi delle versioni 0 e 1: campi nuovi ai valori di partenza, nulla si perde')

  {
    await ricarica(company, diPrima(company, 1, { credits: 'tanti', materials: { steel: 'molto', titanium: null, cells: 7 }, jobs: {}, loans: [null], stock: { a: 'due', b: 3 } }, []))
    const azienda = company.getState()
    const iniziale = company.getInitialState()
    assert.equal(azienda.credits, iniziale.credits)
    assert.deepEqual(azienda.materials, { ...START_MATERIALS, cells: 7 })
    assert.deepEqual([azienda.jobs, azienda.loans, azienda.stock], [[], [], { b: 3 }])
    await ricarica(crew, diPrima(crew, 0, { pilots: { conti: { xp: 'molta' } }, partLevels: 5, droneStock: { gun: null }, shipLevel: 'tre' }, []))
    assert.deepEqual([crew.getState().pilots, crew.getState().partLevels, crew.getState().droneStock, crew.getState().shipLevel], [{ maran: { xp: 0 } }, {}, { repair: 0, gun: 0, shield: 0 }, 1])
    await ricarica(opzioni, diPrima(opzioni, 0, { sensitivity: 'alta', pilotName: 7 }, []))
    assert.deepEqual([opzioni.getState().sensitivity, opzioni.getState().pilotName], [1, ''])
    console.log('ok  tipi sbagliati: al loro posto i valori di partenza, mai NaN')
  }

  const AZIENDA = 'aegis.mechbay.company.v1'
  const EQUIPAGGIO = 'aegis.mechbay.crew.v1'
  const disco = new Map<string, string>()
  Object.assign(window, {
    aegis: {
      saves: {
        list: async () => [...disco].map(([id, text]) => ({ id, text })),
        write: async (id: string, text: string) => void disco.set(id, text),
        remove: async (id: string) => void disco.delete(id)
      }
    }
  })
  /** Una partita buona in memoria, da cui partire. */
  const partitaBuona = (crediti: number) => {
    company.setState({ ...company.getInitialState(), credits: crediti }, true)
    hangar.setState({ ...hangar.getInitialState() }, true)
    crew.setState({ ...crew.getInitialState(), shipLevel: 2 }, true)
  }

  {
    partitaBuona(4242)
    const prima = new Map(memoria)
    assert.deepEqual(guardia.controllaChiavi(), [])
    assert.deepEqual(memoria, prima)
    console.log('ok  dati buoni: il controllo non tocca nulla')
  }

  const rovine: Array<[string, (buono: string) => string]> = [
    ['JSON illeggibile', (buono) => buono.slice(0, 40)],
    ['credits null', (buono) => buono.replace(/"credits":\d+/, '"credits":null')],
    ['campi mancanti', () => JSON.stringify({ state: { reputation: 3 }, version: 1 })]
  ]
  for (const [caso, rovina] of rovine) {
    partitaBuona(4242)
    disco.clear()
    await saves.writeSave('Buona', saves.LIVE_ID)
    const copia = disco.get(saves.LIVE_ID)!
    const rotto = rovina(memoria.get(AZIENDA)!)
    memoria.set(AZIENDA, rotto)
    assert.throws(() => saves.parseSave(JSON.stringify({ ...JSON.parse(copia), company: rotto })), /danneggiato/, caso)
    assert.deepEqual(guardia.controllaChiavi(), [AZIENDA], caso)
    assert.equal(memoria.has(AZIENDA), false, 'la chiave rotta si toglie')
    assert.ok(daParte(AZIENDA).some((k) => memoria.get(k) === rotto), 'e si mette da parte')
    // Lo store riparte dai valori iniziali e l'orologio li scrive: sul disco non deve arrivare nulla.
    company.setState(company.getInitialState(), true)
    await saves.saveLive()
    await saves.backup()
    assert.deepEqual([...disco], [[saves.LIVE_ID, copia]], 'le copie su disco restano com’erano')
    const ripristinata = await saves.restoreIfMissing()
    assert.equal(company.getState().credits, 4242, caso)
    assert.match(saves.avvisoRipristino([AZIENDA], ripristinata)!, /^La partita salvata era rovinata: ho ripristinato la copia del /)
    assert.equal(guardia.copieBloccate(), false)
  }
  console.log('ok  partita rovinata: messa da parte e ripresa dalla copia su disco')

  {
    partitaBuona(4242)
    disco.clear()
    await saves.writeSave('Buona', saves.LIVE_ID)
    memoria.set(EQUIPAGGIO, '[')
    guardia.controllaChiavi()
    crew.setState(crew.getInitialState(), true)
    company.setState({ credits: 99 })
    await saves.restoreIfMissing()
    assert.deepEqual([crew.getState().shipLevel, company.getState().credits], [2, 99], 'torna solo la parte rovinata')
    console.log('ok  equipaggio rovinato: torna dalla copia senza toccare il resto')
  }

  for (const sblocca of ['newGame', 'loadSave', 'writeSave'] as const) {
    partitaBuona(4242)
    disco.clear()
    const buona = saves.snapshot('di prima')!
    memoria.set(AZIENDA, 'null')
    guardia.controllaChiavi()
    company.setState(company.getInitialState(), true)
    const ripristinata = await saves.restoreIfMissing()
    assert.equal(ripristinata, null)
    assert.match(saves.avvisoRipristino([AZIENDA], ripristinata)!, /non c'era una copia: riparti da una partita nuova; il file rovinato è stato messo da parte/)
    await saves.saveLive()
    await saves.backup()
    assert.equal(disco.size, 0, 'finché non si fa qualcosa, nessuna copia')
    if (sblocca === 'newGame') await saves.newGame()
    else if (sblocca === 'loadSave') await saves.loadSave(buona)
    else await saves.writeSave('mia')
    await saves.saveLive()
    assert.ok(disco.has(saves.LIVE_ID), `dopo ${sblocca} si torna a salvare`)
  }
  assert.equal(daParte(AZIENDA).length, 3, 'se ne tengono al massimo tre')
  console.log('ok  senza copia: disco fermo finché chi usa il simulatore non agisce')

  {
    const cartella = await mkdtemp(join(tmpdir(), 'partite-'))
    try {
      const errori: string[] = []
      const registra = (evento: string) => void errori.push(evento)
      assert.deepEqual(await elencaPartite(join(cartella, 'nessuna'), registra), [], 'senza cartella non ci sono partite, e non è un errore')

      // L'antivirus tiene il file per un attimo: la rinomina si ritenta, e ogni scrittura ha il suo file provvisorio.
      const provvisori: string[] = []
      let rifiuti = 2
      const rinomina: typeof rename = async (da, a) => {
        provvisori.push(String(da))
        if (rifiuti > 0) {
          rifiuti -= 1
          throw Object.assign(new Error('occupato'), { code: 'EPERM' })
        }
        await rename(da, a)
      }
      await scriviPartita(cartella, 'una', 'primo', rinomina)
      await scriviPartita(cartella, 'una', 'secondo', rinomina)
      assert.equal(await readFile(join(cartella, 'una.json'), 'utf8'), 'secondo')
      assert.equal(new Set(provvisori).size, 2, 'nomi provvisori sempre diversi')
      await Promise.all([scriviPartita(cartella, 'una', 'terzo'), scriviPartita(cartella, 'una', 'quarto')])
      assert.deepEqual(await readdir(cartella), ['una.json'], 'nessun file provvisorio resta')

      // Un errore vero arriva a chi chiama, e non lascia rifiuti.
      const piena: typeof rename = async () => {
        throw Object.assign(new Error('disco pieno'), { code: 'ENOSPC' })
      }
      await assert.rejects(scriviPartita(cartella, 'una', 'quinto', piena), /disco pieno/)
      assert.deepEqual(await readdir(cartella), ['una.json'])

      // Un file illeggibile (qui una cartella con quel nome) si salta e si annota: gli altri si leggono.
      await mkdir(join(cartella, 'guasta.json'))
      await writeFile(join(cartella, 'due.json'), 'b')
      const elenco = await elencaPartite(cartella, registra)
      assert.deepEqual(elenco.map((voce) => voce.id).sort(), ['due', 'una'])
      assert.equal(errori.length, 1)
      assert.match(errori[0], /guasta\.json/)
      console.log('ok  file delle partite: riprova, nomi provvisori unici, un file guasto non ferma l’elenco')
    } finally {
      await rm(cartella, { recursive: true, force: true })
    }
  }

  {
    const avvisi: string[] = []
    const notify = hangar.getState().notify
    hangar.setState({ notify: (_level, message) => void avvisi.push(message) })
    const errore = new Error("Error invoking remote method 'saves:write': Error: ENOSPC: no space left on device")
    saves.segnalaErroreSalvataggio(errore, 1_000_000)
    saves.segnalaErroreSalvataggio(errore, 1_059_000)
    saves.segnalaErroreSalvataggio(errore, 1_060_000)
    assert.deepEqual(avvisi, Array(2).fill('Non riesco a salvare su disco: ENOSPC: no space left on device'))
    hangar.setState({ notify })
    console.log('ok  errore di salvataggio: avviso al massimo una volta al minuto')
  }

  {
    const { depositoRaggruppato } = await import('@/lib/depositoRaggruppato')
    let ora = 0
    let attesa: { fn: () => void; a: number } | null = null
    const scritti: string[] = []
    const finto = { getItem: () => scritti.at(-1) ?? null, setItem: (_k: string, value: string) => void scritti.push(value), removeItem: () => void scritti.splice(0) }
    const deposito = depositoRaggruppato<{ clock: number; credits: number; jobs: number[] }>({
      deposito: () => finto,
      ora: () => ora,
      dopo: (fn, ms) => (attesa = { fn, a: ora + ms }),
      annulla: () => (attesa = null)
    })
    const scorri = (ms: number) => {
      ora += ms
      if (attesa && ora >= attesa.a) {
        const { fn } = attesa
        attesa = null
        fn()
      }
    }
    const jobs: number[] = []
    const stato = (clock: number, credits = 100) => ({ state: { clock, credits, jobs }, version: 1 })
    const ultimo = () => JSON.parse(scritti.at(-1)!).state
    deposito.setItem('k', stato(0))
    assert.equal(scritti.length, 1, 'la prima scrittura è subito')
    // Venti secondi di solo orologio, quattro giri al secondo.
    for (let giro = 1; giro <= 80; giro += 1) {
      scorri(250)
      deposito.setItem('k', stato(giro))
    }
    assert.equal(scritti.length, 5, 'una scrittura ogni cinque secondi')
    scorri(250)
    deposito.setItem('k', stato(81))
    deposito.setItem('k', stato(81, 40))
    assert.deepEqual([scritti.length, ultimo().credits, ultimo().clock], [6, 40, 81], 'una spesa si scrive subito')
    scorri(250)
    deposito.setItem('k', stato(82, 40))
    deposito.scrivi()
    assert.deepEqual([scritti.length, ultimo().clock], [7, 82], 'alla chiusura si scrive ciò che aspetta')
    deposito.scrivi()
    assert.equal(scritti.length, 7)
    scorri(250)
    deposito.setItem('k', stato(83, 40))
    scorri(10_000)
    assert.deepEqual([scritti.length, ultimo().clock], [8, 83], 'anche senza altri giri l’ora arriva su disco')
    scorri(250)
    deposito.setItem('k', stato(84, 40))
    deposito.getItem('k')
    deposito.scrivi()
    scorri(10_000)
    assert.equal(scritti.length, 8, 'dopo una rilettura (partita caricata) ciò che aspettava si butta')
    console.log('ok  orologio: scritture raggruppate, le spese subito, nulla si perde alla chiusura')
  }

  {
    delete (window as { aegis?: unknown }).aegis
    company.setState({ ...company.getInitialState(), credits: 5_000_000 }, true)
    const scritto = () => JSON.parse(memoria.get(AZIENDA)!).state
    scritture = 0
    for (let giro = 0; giro < 40; giro += 1) company.getState().tick(0.25)
    assert.ok(scritture <= 1, `quaranta giri d'orologio, ${scritture} scritture`)
    company.getState().buyLot('steel-10')
    const { credits, clock } = company.getState()
    assert.ok(credits < 5_000_000, 'l’acquisto è andato')
    assert.deepEqual([scritto().credits, scritto().clock], [credits, clock], 'e sta già in memoria')
    company.getState().tick(0.25)
    saves.snapshot('adesso')
    assert.equal(scritto().clock, company.getState().clock, 'un salvataggio prende l’ora di adesso')
    await company.persist.rehydrate()
    assert.equal(company.getState().credits, credits, 'dopo una ricarica non manca nulla')
    console.log('ok  azienda: un acquisto è subito in memoria, l’orologio aspetta')
  }
}

void main().catch((errore) => {
  console.error(errore)
  process.exit(1)
})
