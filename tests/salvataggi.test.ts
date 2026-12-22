import assert from 'node:assert/strict'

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

async function main(): Promise<void> {
  const { useHangarStore: hangar } = await import('@/store/useHangarStore')
  const { useCompanyStore: company } = await import('@/store/useCompanyStore')
  const { useCrewStore: crew } = await import('@/store/useCrewStore')
  const saves = await import('@/lib/saves')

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
}

void main().catch((errore) => {
  console.error(errore)
  process.exit(1)
})
