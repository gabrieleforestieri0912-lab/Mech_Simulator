import assert from 'node:assert/strict'
import './localStorage'
import { sound } from '@/audio/engine'
import { DEFAULT_VIDEO_AUDIO, FOV_DEFAULT, FOV_MAX, FOV_MIN, clampSettings } from '@/lib/impostazioni'
import { useSettingsStore } from '@/store/useSettingsStore'

/* Impostazioni di video, audio e comandi: limiti, salvataggi vecchi, tre volumi indipendenti: `npm test`. */

/* Un contesto audio finto, abbastanza da far costruire al motore il suo grafo e da vedere dove si collegano i suoni. */
class FakeParam {
  value = 0
  setTargetAtTime(value: number): void {
    this.value = value
  }
  setValueAtTime(value: number): void {
    this.value = value
  }
  exponentialRampToValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  cancelScheduledValues(): void {}
}

const edges: Array<{ from: unknown; to: unknown }> = []

function fakeNode(): Record<string, unknown> {
  const own: Record<string, unknown> = {}
  const proxy: Record<string, unknown> = new Proxy(own, {
    get(target, key) {
      if (typeof key !== 'string') return undefined
      if (key === 'connect') return (to: unknown) => (edges.push({ from: proxy, to }), to)
      if (['disconnect', 'start', 'stop'].includes(key)) return () => undefined
      if (!(key in target)) target[key] = new FakeParam()
      return target[key]
    },
    set(target, key, value) {
      target[key as string] = value
      return true
    }
  })
  return proxy
}

function fakeContext(): unknown {
  const own: Record<string, unknown> = { currentTime: 0, sampleRate: 8000, state: 'running', destination: fakeNode() }
  return new Proxy(own, {
    get(target, key) {
      if (typeof key !== 'string') return undefined
      if (key in target) return target[key]
      if (key === 'createBuffer') return (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
      if (key === 'resume' || key === 'suspend') return () => Promise.resolve()
      if (key.startsWith('create')) return () => fakeNode()
      return undefined
    }
  })
}

Object.assign((globalThis as unknown as { window: Record<string, unknown> }).window, {
  AudioContext: function AudioContext() {
    return fakeContext()
  },
  setTimeout: () => 0,
  clearTimeout: () => undefined
})

const KEY = 'mechsim.settings.v1'

function limiti(): void {
  // Fuori scala: il limite più vicino.
  const alto = clampSettings({ fov: 400, volumes: { effects: 7, ambient: 1.5, alarms: 2 } })
  assert.equal(alto.fov, FOV_MAX)
  assert.deepEqual(alto.volumes, { effects: 1, ambient: 1, alarms: 1 })
  const basso = clampSettings({ fov: -5, volumes: { effects: -1, ambient: -0.001, alarms: -300 } })
  assert.equal(basso.fov, FOV_MIN)
  assert.deepEqual(basso.volumes, { effects: 0, ambient: 0, alarms: 0 })
  // Dentro i limiti: invariato.
  const dentro = clampSettings({ fov: 90, shadows: false, invertY: true, volumes: { effects: 0.25, ambient: 0.5, alarms: 0.75 } })
  assert.deepEqual(dentro, { fov: 90, shadows: false, invertY: true, volumes: { effects: 0.25, ambient: 0.5, alarms: 0.75 } })
  assert.equal(clampSettings({ fov: FOV_MIN }).fov, FOV_MIN)
  assert.equal(clampSettings({ fov: FOV_MAX }).fov, FOV_MAX)
  // Valori che non sono numeri o booleani: il valore di partenza, non un errore.
  const sporco = clampSettings({ fov: 'largo', shadows: 'si', invertY: 1, volumes: { effects: NaN, ambient: null, alarms: '0.3' } })
  assert.deepEqual(sporco, DEFAULT_VIDEO_AUDIO)
  assert.equal(clampSettings({ fov: Infinity }).fov, FOV_DEFAULT, 'un numero non finito non è un campo visivo')
  console.log('ok  limiti: i numeri fuori scala arrivano al limite, il resto ai valori di partenza')
}

function mancanti(): void {
  // Un salvataggio vecchio: nessuno dei campi nuovi.
  assert.deepEqual(clampSettings({ sensitivity: 1.5, fpsLimit: 60 }), DEFAULT_VIDEO_AUDIO)
  assert.deepEqual(clampSettings({}), DEFAULT_VIDEO_AUDIO)
  // Ne manca una parte: il resto si tiene.
  assert.deepEqual(clampSettings({ fov: 100 }), { ...DEFAULT_VIDEO_AUDIO, fov: 100 })
  assert.deepEqual(clampSettings({ volumes: { ambient: 0.1 } }).volumes, { effects: 1, ambient: 0.1, alarms: 1 })
  assert.deepEqual(clampSettings({ volumes: 'forte' }).volumes, DEFAULT_VIDEO_AUDIO.volumes)
  // Non un oggetto: tutti i valori di partenza.
  for (const raw of [null, undefined, 42, 'testo', true, [1, 2, 3], () => 0]) assert.deepEqual(clampSettings(raw), DEFAULT_VIDEO_AUDIO)
  // I valori di partenza sono quelli di prima: campo visivo di bordo 68, ombre accese, volumi che non cambiano il suono.
  assert.deepEqual(DEFAULT_VIDEO_AUDIO, { fov: 68, shadows: true, invertY: false, volumes: { effects: 1, ambient: 1, alarms: 1 } })
  // Il risultato non è condiviso: scriverci sopra non cambia i valori di partenza.
  clampSettings(null).volumes.effects = 0
  assert.equal(DEFAULT_VIDEO_AUDIO.volumes.effects, 1)
  console.log('ok  mancanti: salvataggio vecchio, oggetto vuoto e valori non oggetto danno i valori di partenza')
}

function indipendenti(): void {
  const { volumes } = clampSettings({ volumes: { effects: 0.2, ambient: 0.6, alarms: 0.9 } })
  assert.deepEqual(volumes, { effects: 0.2, ambient: 0.6, alarms: 0.9 })
  // Il campo di uno non trascina gli altri, nemmeno fuori scala.
  assert.deepEqual(clampSettings({ volumes: { effects: 9, ambient: 0.4, alarms: -9 } }).volumes, { effects: 1, ambient: 0.4, alarms: 0 })
  console.log('ok  indipendenti: ogni volume si porta nei limiti per conto suo')
}

async function archivio(): Promise<void> {
  const store = useSettingsStore
  // Salvataggio di prima di questo compito: niente campo visivo, ombre, asse, volumi.
  localStorage.setItem(KEY, JSON.stringify({ state: { sensitivity: 2, pilotName: 'Rossi', fpsLimit: 60, bindings: { jump: 'KeyJ' } }, version: 0 }))
  await store.persist.rehydrate()
  let state = store.getState()
  assert.equal(state.fov, 68)
  assert.equal(state.shadows, true)
  assert.equal(state.invertY, false)
  assert.deepEqual(state.volumes, { effects: 1, ambient: 1, alarms: 1 })
  assert.equal(state.sensitivity, 2, 'le opzioni di prima restano')
  assert.equal(state.pilotName, 'Rossi')
  assert.equal(state.fpsLimit, 60)
  assert.equal(state.bindings.jump, 'KeyJ')

  // File con numeri fuori scala o di un altro tipo.
  localStorage.setItem(KEY, JSON.stringify({ state: { fov: 999, shadows: false, invertY: true, volumes: { effects: -4, ambient: 0.5, alarms: 'x' } }, version: 0 }))
  await store.persist.rehydrate()
  state = store.getState()
  assert.equal(state.fov, 110)
  assert.equal(state.shadows, false)
  assert.equal(state.invertY, true)
  assert.deepEqual(state.volumes, { effects: 0, ambient: 0.5, alarms: 1 })

  // File illeggibile o con lo stato che non è un oggetto: tutto di partenza, senza errori.
  for (const text of ['{ non json', JSON.stringify({ state: null, version: 0 }), JSON.stringify({ state: 'x', version: 0 }), 'null']) {
    store.setState({ ...DEFAULT_VIDEO_AUDIO, sensitivity: 1 })
    localStorage.setItem(KEY, text)
    await store.persist.rehydrate()
    state = store.getState()
    assert.equal(state.fov, 68)
    assert.deepEqual(state.volumes, { effects: 1, ambient: 1, alarms: 1 })
    assert.equal(state.sensitivity, 1)
  }

  // I setter tengono i limiti e scrivono nella stessa chiave.
  state.setFov(500)
  assert.equal(store.getState().fov, 110)
  state.setFov(10)
  assert.equal(store.getState().fov, 60)
  state.setFov(85)
  state.setGroupVolume('alarms', 3)
  state.setGroupVolume('effects', 0.3)
  state.setShadows(false)
  state.setInvertY(true)
  assert.deepEqual(store.getState().volumes, { effects: 0.3, ambient: 1, alarms: 1 })
  const scritto = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { state: Record<string, unknown> }
  assert.equal(scritto.state.fov, 85)
  assert.equal(scritto.state.shadows, false)
  assert.equal(scritto.state.invertY, true)
  assert.deepEqual(scritto.state.volumes, { effects: 0.3, ambient: 1, alarms: 1 })
  // E rileggendolo si ritrova lo stesso.
  state.setFov(70)
  await store.persist.rehydrate()
  assert.equal(store.getState().fov, 70)
  assert.equal(store.getState().invertY, true)
  assert.deepEqual(store.getState().volumes, { effects: 0.3, ambient: 1, alarms: 1 })
  console.log('ok  archivio: salvataggio vecchio e file sporco si caricano, i setter tengono i limiti e salvano')
}

function suoni(): void {
  const engine = sound as unknown as { buses: Record<string, Record<'dry' | 'send' | 'direct', { gain: FakeParam }>> }
  sound.unlock()
  assert.ok(engine.buses, 'il motore costruisce i tre gruppi')
  const level = (group: string) => (['dry', 'send', 'direct'] as const).map((node) => engine.buses[group][node].gain.value)
  // Partenza: ogni gruppo al livello di prima.
  for (const group of ['effects', 'ambient', 'alarms']) assert.deepEqual(level(group), [1, 1, 1], `${group} parte a 1`)
  sound.setGroupVolumes({ effects: 0.2, ambient: 0.5, alarms: 0.9 })
  assert.deepEqual(level('effects'), [0.2, 0.2, 0.2])
  assert.deepEqual(level('ambient'), [0.5, 0.5, 0.5])
  assert.deepEqual(level('alarms'), [0.9, 0.9, 0.9])
  // Cambiarne uno lascia fermi gli altri; fuori scala si porta nei limiti.
  sound.setGroupVolumes({ effects: 0.2, ambient: 7, alarms: 0.9 })
  assert.deepEqual(level('ambient'), [1, 1, 1])
  assert.deepEqual(level('effects'), [0.2, 0.2, 0.2])
  assert.deepEqual(level('alarms'), [0.9, 0.9, 0.9])

  // Dove si collegano i suoni: l'allarme sul suo gruppo, il colpo di conferma sugli effetti, il rotore sull'ambiente.
  const towards = (target: unknown) => edges.filter((edge) => edge.to === target).length
  const alarms = engine.buses['alarms']
  const effects = engine.buses['effects']
  const ambient = engine.buses['ambient']
  const before = { alarms: towards(alarms.direct), effects: towards(effects.direct), effectsDry: towards(effects.dry), ambientDry: towards(ambient.dry) }
  sound.alarm()
  assert.ok(towards(alarms.direct) > before.alarms, "la cicala passa dal gruppo degli allarmi")
  assert.equal(towards(effects.direct), before.effects, 'la cicala non passa dagli effetti')
  sound.confirm(true)
  assert.ok(towards(effects.direct) > before.effects, 'il colpo a segno passa dagli effetti')
  sound.footstep([0, 0, 0], 40)
  assert.ok(towards(effects.dry) > before.effectsDry, 'un passo passa dagli effetti, con la sua acustica')
  sound.setRotor([0, 20, 0])
  assert.ok(towards(ambient.dry) > before.ambientDry, "il rotore in volo passa dall'ambiente")
  console.log('ok  suoni: tre gruppi con il loro volume, allarmi, effetti e ambiente sui propri ingressi')
}

async function main(): Promise<void> {
  limiti()
  mancanti()
  indipendenti()
  await archivio()
  suoni()
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

{
  const { merge, partialize } = useSettingsStore.persist.getOptions()
  const letto = (saved: unknown) => merge!(saved, useSettingsStore.getInitialState()).hangarName
  assert.equal(letto({ sensitivity: 1 }), null, 'chi aggiorna riceve la domanda')
  assert.equal(letto({ hangarName: 7 }), null)
  assert.equal(letto({ hangarName: '' }), '', '«Senza nome» è una risposta')
  useSettingsStore.getState().setHangarName('  Hangar Vega con un nome lungo ')
  assert.equal(useSettingsStore.getState().hangarName, 'Hangar Vega con un n')
  assert.equal((partialize!(useSettingsStore.getState()) as { hangarName?: string }).hangarName, 'Hangar Vega con un n')
  console.log("ok  nome dell'hangar: si chiede una volta sola, si accorcia, e un file vecchio o rovinato lo fa richiedere")
}
