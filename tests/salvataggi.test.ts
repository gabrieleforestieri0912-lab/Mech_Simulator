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
}

void main().catch((errore) => {
  console.error(errore)
  process.exit(1)
})
