import assert from 'node:assert/strict'
import type { BayId } from '@/types/mecha'

/* Regressioni dell'azienda: magazzino, officina, consegne e licenze. `npm test`. */

const saved = new Map<string, string>()
const localStorage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
  removeItem: (key: string) => void saved.delete(key)
}
Object.assign(globalThis, { localStorage, window: { localStorage } })

async function main(): Promise<void> {
  const { useHangarStore: hangar } = await import('@/store/useHangarStore')
  const { useCompanyStore: company } = await import('@/store/useCompanyStore')
  const { startingWear } = await import('@/store/useCompanyStore')
  const { MECH_CATALOG, buyerOffers, offerPrice } = await import('@/data/mechCatalog')
  const { planRepair } = await import('@/lib/repair')
  const { billValue } = await import('@/lib/production')
  const { LABOR_RATE } = await import('@/lib/economy')
  const { useLicenzaStore: licenza } = await import('@/store/useLicenzaStore')
  const { missionBus } = await import('@/field/fieldState')
  const { splashEnemies } = await import('@/field/damage')
  const { field } = await import('@/field/fieldState')
  const { applySave, parseSave, snapshot } = await import('@/lib/saves')
  const { buildFieldLayout } = await import('@/field/fieldMap')
  const { accuracy, careerOf } = await import('@/lib/missionLog')
  const { pickObjectives } = await import('@/field/missions')
  const { spawnEnemies } = await import('@/components/3d/field/enemyRoster')

  // Primo avvio vero, con la memoria vuota: gli store si sono appena caricati da soli.
  assert.deepEqual(Object.entries(company.getState().wear).map(([id, entry]) => `${id}${entry?.status}`), ['1empty', '2empty', '4empty', '5empty', '6empty'])

  const bay = (id: BayId) => hangar.getState().bays[id - 1]
  const eject = (bayId: BayId) =>
    missionBus.emit({ bayId, result: 'ejected', mode: 'range', map: 'district', difficulty: 'normal', zones: { core: 1, tank: 1, legs: 0.1, arms: 1, structure: 1 }, integrity: 0.1, weaponHealth: { leftShoulder: 0 }, kills: 0, targetsDown: 0, duration: 9, stats: { shots: 8, hits: 2, damageDealt: 10.123, damageTaken: 5, distance: 3, topSpeed: 1, buildings: 0, repairs: 0, smoke: 0 } })
  const skip = (times: number) => {
    for (let k = 0; k < times; k += 1) company.getState().skipToNextEvent()
  }
  const check = (name: string, run: () => void) => {
    company.setState(company.getInitialState(), true)
    hangar.setState(hangar.getInitialState(), true)
    // Le regressioni usano tutte le baie: qui l'officina ha già i suoi sei mech.
    company.setState({ stock: {}, credits: 9e7, wear: {} })
    run()
    console.log(`ok  ${name}`)
  }

  check('partenza: un solo mech, le altre baie si riempiono comprando', () => {
    company.setState({ ...company.getInitialState() }, true)
    assert.equal(hangar.getState().activeBay, 3)
    assert.equal(bay(3).loadout.callsign, 'SENTINEL')
    const pieni = ([1, 2, 3, 4, 5, 6] as BayId[]).filter((id) => company.getState().wear[id]?.status !== 'empty')
    assert.deepEqual(pieni, [3])
    company.getState().rebuildMech(1)
    assert.equal(company.getState().jobs.length, 0, 'un mech mai avuto non si ricostruisce')
    // Con la cassa di partenza si comprano almeno altri due mech.
    const poco = MECH_CATALOG.filter((offer) => offer.mechClass === 'standard').sort((a, b) => offerPrice(a) - offerPrice(b))[0]
    assert.ok(company.getState().credits >= offerPrice(poco) * 2)
    company.getState().orderMech(poco.id, 1)
    skip(3)
    assert.equal(company.getState().wear[1], undefined, 'il mech comprato è in baia')
    assert.equal(bay(1).loadout.chassisId, poco.loadout.chassisId)
  })

  check('vendita: si incassa, la baia si svuota e non si guadagna a comprare o ricostruire per rivendere', () => {
    company.setState({ reputation: 100 })
    const { callsign } = bay(2).loadout
    const [migliore, seconda] = buyerOffers(bay(2).loadout, 100)
    assert.ok(migliore.price >= seconda.price && migliore.company !== seconda.company)
    assert.ok(migliore.price > buyerOffers(bay(2).loadout, 0)[0].price, 'la reputazione alza le offerte')
    const credits = company.getState().credits
    company.getState().sellMech(2, 'Azienda inventata')
    assert.equal(company.getState().credits, credits, "compra solo chi ha fatto un'offerta")
    company.getState().sellMech(2, migliore.company)
    assert.equal(company.getState().credits, credits + migliore.price)
    assert.deepEqual([company.getState().wear[2]?.status, company.getState().wear[2]?.loadout.callsign], ['empty', callsign])
    company.getState().sellMech(2, migliore.company)
    assert.equal(company.getState().credits, credits + migliore.price, 'non si vende due volte')
    assert.deepEqual(company.getState().stock, {}, 'i pezzi venduti non finiscono in magazzino')
    for (const { loadout } of MECH_CATALOG) {
      const piano = planRepair(loadout, {}, {}, true)
      const ricostruire = billValue(piano.materials) + piano.hours * LABOR_RATE
      assert.ok(buyerOffers(loadout, 100)[0].price <= ricostruire, `${loadout.callsign}: ricostruire a ${ricostruire} e rivendere a ${buyerOffers(loadout, 100)[0].price} rende`)
    }
    company.setState({ wear: startingWear() })
    company.getState().sellMech(3, buyerOffers(bay(3).loadout, 100)[0].company)
    assert.equal(company.getState().wear[3], undefined, "l'ultimo mech non si vende")
  })

  const { useCrewStore: crew } = await import('@/store/useCrewStore')
  const { resolveLoadout, getPart } = await import('@/data/partsCatalog')
  const defaults = await import('@/data/defaultBays')
  const { UNSTABLE_PAIRS } = await import('@/data/partsCatalog')
  const { computeBuildStats } = await import('@/lib/stats')
  const { levelOf, upgradeQuote, xpForLevel } = await import('@/data/crew')
  const damageOf = (id: BayId, mount: 'leftShoulder' | 'rightShoulder' | 'leftHand' | 'rightHand', stock = false) =>
    resolveLoadout({ ...bay(id).loadout, stock }).weapons[mount]?.damage ?? 0

  check('piloti: ingaggio, assegnazione, vantaggi ed esperienza', () => {
    crew.setState(crew.getInitialState(), true)
    assert.equal(bay(1).loadout.pilotId ?? 'maran', 'maran', 'ogni mech parte con il pilota della casa')
    const mount = (Object.keys(bay(1).loadout.weapons) as Array<'leftShoulder'>).find((key) => (getPart(bay(1).loadout.weapons[key])?.category === 'weapon' && damageOf(1, key, true) > 0))!
    const base = damageOf(1, mount, true)
    const withMaran = damageOf(1, mount)
    assert.ok(withMaran > base && withMaran < base * 1.05, `Brace al livello 1 dà poco: ${base} → ${withMaran}`)
    const credits = company.getState().credits
    crew.getState().hirePilot('conti')
    assert.equal(company.getState().credits, credits - 380_000)
    assert.equal(levelOf(crew.getState().pilots.conti.xp), 5)
    crew.getState().assignPilot(1, 'conti')
    assert.equal(bay(1).loadout.pilotId, 'conti')
    const withConti = damageOf(1, mount)
    assert.ok(withConti > base * 1.12, `un pilota d'assalto di livello 5 si sente: ${base} → ${withConti}`)
    assert.equal(damageOf(1, mount, true), base, 'un mech di serie, come gli ostili, non cambia')
    // Un pilota segue un mech solo: assegnato a un altro, il primo torna a Brace.
    crew.getState().assignPilot(2, 'conti')
    assert.equal(bay(2).loadout.pilotId, 'conti')
    assert.equal(bay(1).loadout.pilotId ?? 'maran', 'maran')
    // In missione si fa esperienza, anche se va male.
    const before = crew.getState().pilots.conti.xp
    eject(2)
    assert.ok(crew.getState().pilots.conti.xp > before)
    // Il simulatore si ferma al livello 6.
    crew.setState({ pilots: { ...crew.getState().pilots, maran: { xp: xpForLevel(6) } } })
    const paid = company.getState().credits
    crew.getState().trainPilot('maran')
    assert.equal(company.getState().credits, paid)
  })
  check('tempo: «Avanti di 12 ore» corre come il tempo normale, senza moltiplicatori', () => {
    const state = () => company.getState()
    assert.ok(!('speed' in state()) && !('setSpeed' in state()), 'nessuna velocità del tempo nello store')
    // Il tempo normale: un secondo reale sono SIM_MINUTES_PER_SECOND minuti, sempre.
    const start = state().clock
    state().tick(10)
    assert.equal(state().clock - start, 120, '10 s reali = 120 minuti simulati')
    // Dodici ore, esatte, e due chiamate di fila ne fanno ventiquattro.
    const t0 = state().clock
    state().advanceHours(12)
    assert.equal(state().clock - t0, 12 * 60)
    state().advanceHours(12)
    assert.equal(state().clock - t0, 24 * 60)
    state().advanceHours(0)
    state().advanceHours(-3)
    assert.equal(state().clock - t0, 24 * 60, 'ore non positive non fanno nulla')
    // Le scadenze lungo il tragitto si compiono, quelle dopo no.
    const now = state().clock
    const materials = { steel: 7, titanium: 0, electronics: 0, actuators: 0, cells: 0 }
    const steel = state().materials.steel
    company.setState({
      jobs: [
        { id: 900, kind: 'delivery', label: 'entro 12 ore', start: now, end: now + 11 * 60, materials },
        { id: 901, kind: 'delivery', label: 'dopo 12 ore', start: now, end: now + 13 * 60, materials }
      ],
      loans: [
        { id: 902, lenderId: 'fornitore', taken: now - 600, due: now + 12 * 60, amountDue: 1000, status: 'open' },
        { id: 903, lenderId: 'altro', taken: now - 600, due: now + 13 * 60, amountDue: 2000, status: 'open' }
      ],
      credits: 50_000
    })
    state().advanceHours(12)
    assert.deepEqual(state().jobs.map((job) => job.id), [901], 'il lavoro che scade entro 12 ore è consegnato, l\'altro no')
    assert.equal(state().materials.steel, steel + 7)
    assert.equal(state().loans.find((loan) => loan.id === 902)?.status, 'paid', 'la scadenza dentro le 12 ore si salda')
    assert.equal(state().credits, 49_000, 'si paga solo il dovuto di quel prestito (gli interessi sono già nel dovuto)')
    assert.equal(state().loans.find((loan) => loan.id === 903)?.status, 'open', 'la scadenza dopo le 12 ore resta aperta')
    state().advanceHours(12)
    assert.equal(state().jobs.length, 0)
    assert.equal(state().loans.find((loan) => loan.id === 903)?.status, 'paid')
    assert.equal(state().credits, 47_000)
  })
  {
    company.setState(company.getInitialState(), true)
    for (const speed of [0, 10, 5, 'veloce']) {
      const old = { ...JSON.parse(JSON.stringify({ ...company.getInitialState(), view: null, debrief: null })), speed, clock: 5000 }
      saved.set('aegis.mechbay.company.v1', JSON.stringify({ state: old, version: 1 }))
      await company.persist.rehydrate()
      assert.equal(company.getState().clock, 5000)
      assert.ok(!('speed' in company.getState()), `velocità ${String(speed)} scartata`)
      const before = company.getState().clock
      company.getState().tick(2)
      assert.equal(company.getState().clock - before, 24, 'dopo il caricamento il tempo corre a velocità normale (anche da pausa)')
    }
    saved.delete('aegis.mechbay.company.v1')
    console.log('ok  tempo: un salvataggio con velocità salvata diversa da 1 si carica alla velocità normale')
  }
  check('potenziamenti: preventivo, ore di officina e livello per tutto il modello', () => {
    crew.setState(crew.getInitialState(), true)
    company.setState({ materials: { steel: 500, titanium: 50_000, electronics: 500, actuators: 500, cells: 500 } })
    const mount = (Object.keys(bay(1).loadout.weapons) as Array<'leftShoulder'>).find((key) => damageOf(1, key, true) > 0)!
    const partId = bay(1).loadout.weapons[mount]!
    const part = getPart(partId)!
    const quote = upgradeQuote(part, 1)
    assert.ok(quote.credits > 0 && quote.hours > 6)
    assert.ok(upgradeQuote(part, 4).credits > quote.credits * 3, 'ogni livello costa di più')
    const before = damageOf(1, mount)
    const credits = company.getState().credits
    company.getState().requestUpgrade(partId)
    assert.equal(company.getState().credits, credits - quote.credits)
    assert.equal(company.getState().jobs.filter((job) => job.kind === 'upgrade').length, 1)
    company.getState().requestUpgrade(partId)
    assert.equal(company.getState().jobs.filter((job) => job.kind === 'upgrade').length, 1, 'lo stesso pezzo non va due volte sul banco')
    assert.equal(damageOf(1, mount), before, 'finché è sul banco non cambia niente')
    skip(1)
    assert.equal(crew.getState().partLevels[partId], 2)
    const after = damageOf(1, mount)
    assert.ok(Math.abs(after / before - 1.06) < 0.01, `un livello vale il 6%: ${before} → ${after}`)
    // Il tetto è il livello 6.
    crew.setState({ partLevels: { [partId]: 6 } })
    company.getState().requestUpgrade(partId)
    assert.equal(company.getState().jobs.filter((job) => job.kind === 'upgrade').length, 0)
  })
  check('droni: uno per mech, e tornano liberi quando si smontano', () => {
    crew.setState(crew.getInitialState(), true)
    crew.getState().setBayDrone(1, 'gun')
    assert.equal(crew.getState().bayDrones[1], undefined, 'senza averlo comprato non si monta')
    crew.getState().buyDrone('gun')
    crew.getState().setBayDrone(1, 'gun')
    assert.deepEqual([crew.getState().bayDrones[1], crew.getState().droneStock.gun], ['gun', 0])
    crew.getState().setBayDrone(2, 'gun')
    assert.equal(crew.getState().bayDrones[2], undefined, "l'unico è già montato")
    crew.getState().setBayDrone(1, null)
    assert.equal(crew.getState().droneStock.gun, 1)
    const level = crew.getState().shipLevel
    crew.getState().upgradeShip()
    assert.equal(crew.getState().shipLevel, level + 1)
  })

  check("un mech in recupero non cede le sue armi al magazzino", () => {
    eject(1)
    company.getState().requestUnequip(1, 'leftShoulder')
    assert.deepEqual(company.getState().stock, {})
    assert.ok(bay(1).loadout.weapons.leftShoulder)
  })
  check('un mech in recupero non si ripristina', () => {
    hangar.getState().unequipPart(1, 'leftShoulder')
    eject(1)
    company.getState().requestRestore(1, 'factory')
    assert.equal(bay(1).loadout.weapons.leftShoulder, undefined)
  })
  check('il ripristino tiene la livrea', () => {
    hangar.getState().setPaint(1, 'crimson')
    company.getState().requestRestore(1, 'factory')
    assert.equal(bay(1).loadout.paint, 'crimson')
  })
  check('un modulo pronto per un mech danneggiato resta in magazzino', () => {
    company.getState().requestInstall(2, 'wpn-raffica-l12', 'leftShoulder')
    eject(2)
    skip(4)
    assert.equal(bay(2).loadout.weapons.leftShoulder, undefined)
    assert.equal(company.getState().stock['wpn-raffica-l12'], 1)
  })
  check('un modulo prodotto si monta nella sua baia', () => {
    company.getState().requestInstall(2, 'wpn-raffica-l12', 'leftShoulder')
    skip(1)
    assert.equal(bay(2).loadout.weapons.leftShoulder, 'wpn-raffica-l12')
    assert.equal(company.getState().stock['wpn-raffica-l12'], 0)
  })
  check('senza attacchi liberi o con il pezzo già montato non si paga', () => {
    company.getState().requestInstall(1, 'wpn-raffica-l12')
    company.getState().requestInstall(4, 'wpn-raffica-m24', 'leftShoulder')
    company.getState().requestInstall(4, 'legs-mk4-strider')
    assert.equal(company.getState().credits, 9e7)
    assert.equal(company.getState().jobs.length, 0)
  })
  check('una coppia di telaio e gambe che non sta in piedi non si monta né si paga', () => {
    const { DEFAULT_LOADOUTS } = defaults
    // Dopo la sostituzione dei modelli 3D tutte le coppie dell'arsenale reggono (vedi `tests/marcia.test.ts`) e
    // `UNSTABLE_PAIRS` è vuoto: il meccanismo si prova con un divieto messo qui per la durata della prova.
    const key = 'chassis-paladin-d1|legs-scout-biped'
    UNSTABLE_PAIRS[key] = 'il baricentro cade troppo avanti rispetto al piede di queste gambe: da fermo si ribalta in avanti'
    try {
      hangar.getState().installLoadout(1, { ...DEFAULT_LOADOUTS[1], chassisId: 'chassis-paladin-d1', legsId: 'legs-paladin-d1', weapons: { ...DEFAULT_LOADOUTS[1].weapons } })
      // Dal catalogo: nessuna produzione, nessun costo.
      company.getState().requestInstall(1, 'legs-scout-biped')
      assert.equal(company.getState().credits, 9e7)
      assert.equal(company.getState().jobs.length, 0)
      assert.equal(bay(1).loadout.legsId, 'legs-paladin-d1')
      assert.match(hangar.getState().toast?.message ?? '', /PALADIN.*SCOUT|ribalta/i)
      // Dal magazzino: il pezzo resta lì.
      company.setState({ stock: { 'legs-scout-biped': 1 } })
      company.getState().requestInstall(1, 'legs-scout-biped')
      assert.equal(bay(1).loadout.legsId, 'legs-paladin-d1')
      assert.equal(company.getState().stock['legs-scout-biped'], 1)
      // Un mech salvato con la coppia vietata riceve l'avviso critico.
      const banned = computeBuildStats({ ...DEFAULT_LOADOUTS[1], chassisId: 'chassis-paladin-d1', legsId: 'legs-scout-biped', weapons: { ...DEFAULT_LOADOUTS[1].weapons } })
      assert.ok(banned.warnings.some((warning) => warning.id === 'unstable-pair' && warning.severity === 'critical'))
    } finally {
      delete UNSTABLE_PAIRS[key]
    }
    // Una coppia che regge si monta.
    company.setState({ stock: { 'legs-ghost-biped': 1 } })
    company.getState().requestInstall(1, 'legs-ghost-biped')
    assert.equal(bay(1).loadout.legsId, 'legs-ghost-biped')
  })
  check('un mech nuovo aspetta la fine della verniciatura', () => {
    company.getState().orderMech('meridian-md9', 1)
    company.setState({ clock: 4 * 1440 - 60 })
    company.getState().requestPaint(1, 'crimson')
    skip(4)
    assert.equal(bay(1).loadout.callsign, 'SPETTRO')
    assert.equal(bay(1).loadout.paint, 'arctic')
    assert.equal(company.getState().stock['chassis-aegis-7'], 1)
  })
  check('alla consegna un mech danneggiato si rottama', () => {
    company.getState().orderMech('meridian-md9', 1)
    company.setState({ clock: 4 * 1440 - 60 })
    const steel = company.getState().materials.steel
    eject(1)
    skip(4)
    assert.equal(bay(1).loadout.callsign, 'SPETTRO')
    assert.deepEqual(company.getState().jobs, [])
    assert.equal(company.getState().wear[1], undefined)
    assert.ok(company.getState().materials.steel > steel)
  })
  check('la licenza Titan arriva anche rimborsando un prestito', () => {
    company.setState({ clearance: 4, reputation: 59, certified: 180, loans: [{ id: 99, lenderId: 'orbital', taken: 0, due: 1e6, amountDue: 1, status: 'open' }] })
    company.getState().repayLoan(99)
    assert.equal(company.getState().titanLicense, true)
  })
  check('a licenza bloccata la missione non parte, a prova in corso sì', () => {
    for (const stato of [{ tipo: 'scaduta' }, { tipo: 'da-verificare' }, { tipo: 'revocata' }] as const) {
      licenza.setState({ stato })
      company.getState().requestMission(1)
      assert.equal(bay(1).testMode, false)
    }
    licenza.setState({ stato: { tipo: 'prova', giorniRimasti: 3 } })
    company.getState().requestMission(1)
    assert.equal(bay(1).testMode, true)
    licenza.setState({ stato: null })
  })
  check('a licenza bloccata il rifiuto dice perché, anche per la partenza in squadra', () => {
    const MESSAGGIO = 'Serve la licenza per partire: inseriscila nella schermata.'
    for (const squad of [false, true]) {
      for (const stato of [{ tipo: 'scaduta' }, { tipo: 'da-verificare' }, { tipo: 'revocata' }] as const) {
        licenza.setState({ stato })
        hangar.setState({ toast: null })
        company.getState().requestMission(1, squad)
        assert.equal(bay(1).testMode, false)
        assert.equal(hangar.getState().toast?.message, MESSAGGIO)
        assert.equal(hangar.getState().toast?.level, 'warning')
      }
    }
    // Con licenza a posto nessun avviso di licenza; fuori dall'app (stato nullo) idem.
    for (const stato of [{ tipo: 'prova', giorniRimasti: 3 }, { tipo: 'attiva' }, null] as const) {
      licenza.setState({ stato })
      hangar.setState({ toast: null })
      company.getState().requestMission(1)
      assert.notEqual(hangar.getState().toast?.message, MESSAGGIO)
      assert.equal(bay(1).testMode, true)
      company.getState().requestMission(1)
      assert.equal(bay(1).testMode, false)
    }
    licenza.setState({ stato: null })
  })
  check('la missione chiude i pannelli aperti', () => {
    company.getState().setView('market')
    hangar.getState().toggleDossier()
    company.getState().requestMission(1)
    assert.equal(company.getState().view, null)
    assert.equal(hangar.getState().dossierOpen, false)
    assert.equal(bay(1).testMode, true)
  })
  check("un'esplosione ferisce l'ostile vicino e non quello lontano", () => {
    field.enemies = spawnEnemies([bay(1).loadout])
    const [near, far] = field.enemies
    const point = near.position.clone()
    point.x += (field.enemyRigs.get(near.id)?.hull.width ?? 0) / 2 + 2
    point.y = 1
    splashEnemies(point, 500, 4.5)
    assert.ok(near.hp < near.maxHp)
    assert.equal(far.hp, far.maxHp)
  })
  check('una partita esportata si ricarica identica, un file estraneo si rifiuta', () => {
    company.getState().requestInstall(2, 'wpn-raffica-l12', 'leftShoulder')
    skip(1)
    const file = parseSave(JSON.stringify(snapshot('prova')))
    const { credits, stock } = company.getState()
    hangar.getState().resetBay(2)
    company.setState({ credits: 1, stock: { 'arms-hydra': 3 } })
    applySave(file)
    assert.equal(bay(2).loadout.weapons.leftShoulder, 'wpn-raffica-l12')
    assert.equal(company.getState().credits, credits)
    assert.deepEqual(company.getState().stock, stock)
    assert.throws(() => parseSave('{"app":"altro"}'))
    assert.throws(() => parseSave('non json'))
  })
  {
    // La copia su disco: la firma con cui si decide se riscrivere deve vedere anche l'equipaggio.
    const files = new Map<string, string>()
    let writes = 0
    const aegis = {
      saves: {
        list: async () => [...files].map(([id, text]) => ({ id, text })),
        write: async (id: string, text: string) => void (writes += 1, files.set(id, text)),
        remove: async (id: string) => void files.delete(id)
      }
    }
    Object.assign((globalThis as unknown as { window: object }).window, { aegis })
    const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 4))
    const { saveLive, backup, restoreIfMissing } = await import('@/lib/saves')
    // Come all'avvio: l'elenco dei file è vuoto, quindi non c'è niente da proteggere.
    await restoreIfMissing()
    const reset = () => {
      company.setState(company.getInitialState(), true)
      hangar.setState(hangar.getInitialState(), true)
      crew.setState(crew.getInitialState(), true)
      files.clear()
      writes = 0
    }
    const fresh = async (run: () => Promise<void>) => {
      reset()
      await run()
    }
    const ritocchi: Array<[string, () => void]> = [
      ['un potenziamento', () => crew.setState({ partLevels: { 'wpn-raffica-l12': 3 } })],
      ['un pilota in più', () => crew.setState({ pilots: { ...crew.getState().pilots, conti: { xp: 7 } } })],
      ['un drone comprato', () => crew.setState({ droneStock: { ...crew.getState().droneStock, gun: 1 } })]
    ]

    await fresh(async () => {
      await saveLive()
      await saveLive()
      assert.equal(writes, 1, 'due chiamate identiche scrivono una volta sola')
      for (const [nome, cambia] of ritocchi) {
        const prima = writes
        cambia()
        await saveLive()
        assert.equal(writes, prima + 1, `saveLive: ${nome} riscrive la copia`)
        await saveLive()
        assert.equal(writes, prima + 1, `saveLive: dopo ${nome} una chiamata identica non riscrive`)
      }
    })
    console.log('ok  saveLive: l\'equipaggio entra nella firma')

    await fresh(async () => {
      await backup()
      await pause()
      await backup()
      assert.equal(writes, 1, 'due copie identiche scrivono una volta sola')
      for (const [nome, cambia] of ritocchi) {
        const prima = writes
        cambia()
        await pause()
        await backup()
        assert.equal(writes, prima + 1, `backup: ${nome} fa una copia nuova`)
        await pause()
        await backup()
        assert.equal(writes, prima + 1, `backup: dopo ${nome} una chiamata identica non scrive`)
      }
    })
    console.log("ok  backup: l'equipaggio entra nel confronto")
    reset()
    delete (globalThis as unknown as { window: { aegis?: unknown } }).window.aegis
  }
  for (const map of ['district', 'industrial'] as const) {
    check('lo storico delle missioni si salva, si ricarica e ha un tetto', () => {
    eject(2)
    const [log] = company.getState().missions
    assert.equal(log.callsign, bay(2).loadout.callsign)
    assert.equal(log.stats.damageDealt, 10.12)
    assert.equal(accuracy(log.stats), 0.25)
    assert.equal(accuracy({ shots: 0, hits: 0 }), null)
    assert.equal(company.getState().debrief, log.id)
    const file = parseSave(JSON.stringify(snapshot('prova')))
    assert.ok(!('debrief' in JSON.parse(file.company).state), 'il rapporto aperto non si salva')
    company.setState({ missions: [], debrief: null })
    applySave(file)
    assert.equal(company.getState().missions.length, 1)
    assert.equal(careerOf(company.getState().missions).shots, 8)
    // Un salvataggio di prima, senza storico, si apre lo stesso.
    const old = JSON.parse(file.company)
    delete old.state.missions
    applySave({ ...file, company: JSON.stringify(old) })
    assert.ok(Array.isArray(company.getState().missions))
    company.setState({ missions: Array.from({ length: 200 }, (_, id) => ({ ...log, id })) })
    eject(3)
    assert.equal(company.getState().missions.length, 200)
  })

  check(`mappa ${map}: partenze libere e tre obiettivi distinti`, () => {
      const layout = buildFieldLayout(map)
      const inside = ([x, z]: [number, number]) => layout.footprints.some((print) => Math.abs(x - print.x) < print.w / 2 + 2 && Math.abs(z - print.z) < print.d / 2 + 2)
      assert.ok(![[0, 0] as [number, number], ...layout.spawns].some(inside))
      for (let k = 0; k < 50; k += 1) assert.equal(new Set(pickObjectives(layout)).size, 3)
    })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
