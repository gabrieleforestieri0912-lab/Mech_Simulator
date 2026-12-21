// Genera THIRD-PARTY-NOTICES.txt: l'elenco delle librerie, dei caratteri, dei modelli 3D e dei suoni
// di terzi che finiscono dentro il simulatore, con la loro licenza.
//
//   node tools/licenze-terze/genera.mjs [<file di uscita>]
//
// Legge solo ciò che c'è già sul disco (package.json e node_modules, src/assets/*/CREDITS.md): niente rete.
// Parte dalle dipendenze di produzione di package.json, più quelle che stanno fra le devDependencies ma
// finiscono comunque nel pacchetto (EXTRA_NEL_PACCHETTO), e segue le dipendenze in profondità.
// L'uscita è ordinata e senza date: lanciato due volte dà lo stesso file, quindi si può registrare nel repository.
// Serve `npm install` (o `npm ci`) prima; senza node_modules lo strumento si ferma con un messaggio.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * Pacchetti dichiarati fra le devDependencies che il bundler mette comunque dentro `out/` (e quindi
 * nell'installatore): vanno nell'elenco come quelli di produzione. `electron-updater` finisce in `out/main`.
 */
const EXTRA_NEL_PACCHETTO = ['electron-updater']

const CREDITI = [
  { titolo: 'Modelli 3D', file: 'src/assets/models/CREDITS.md' },
  { titolo: 'Suoni', file: 'src/assets/sounds/CREDITS.md' },
]

/**
 * Licenze che il pacchetto non dichiara né include, e che non si ricavano dai file sul disco: vanno scritte a mano
 * dopo averle controllate nel repository del progetto. Un pacchetto qui dentro finisce nel file con la nota «da verificare».
 */
const LICENZE_A_MANO = {
  // package.json senza campo `license` e nessun file LICENSE nel pacchetto; il repository pmndrs/react-three-rapier è MIT.
  '@react-three/rapier': 'MIT',
}

/** Il file dei file di licenza che accompagnano un pacchetto: LICENSE, LICENCE, COPYING, NOTICE (con qualunque estensione). */
const NOME_LICENZA = /^(licen[cs]e|copying|notice)([-._].*)?$/i

function leggiJson(percorso) {
  return JSON.parse(readFileSync(percorso, 'utf8'))
}

/** La cartella del pacchetto `nome` come la troverebbe Node partendo da `daCartella`, o `null`. */
function trovaPacchetto(nome, daCartella) {
  for (let cartella = daCartella; ; cartella = dirname(cartella)) {
    const candidata = join(cartella, 'node_modules', nome)
    if (existsSync(join(candidata, 'package.json'))) return candidata
    if (dirname(cartella) === cartella) return null
  }
}

/** La licenza dichiarata in package.json, in una riga («MIT», «MIT OR Apache-2.0», ...). */
function licenzaDichiarata(meta) {
  const una = (voce) => (typeof voce === 'string' ? voce : voce && typeof voce.type === 'string' ? voce.type : '')
  if (Array.isArray(meta.licenses)) {
    const elenco = meta.licenses.map(una).filter(Boolean)
    if (elenco.length > 0) return elenco.join(' OR ')
  }
  return una(meta.license) || 'NON DICHIARATA'
}

/** Se il pacchetto non dichiara la licenza: la riconosce dalla prima riga del file («MIT License»), altrimenti usa l'elenco a mano. */
function licenzaDedotta(meta, testi) {
  const dichiarata = licenzaDichiarata(meta)
  if (dichiarata !== 'NON DICHIARATA') return dichiarata
  if (/^MIT License/i.test(testi[0]?.testo ?? '')) return 'MIT (dal file di licenza)'
  const amano = LICENZE_A_MANO[meta.name]
  return amano === undefined ? dichiarata : `${amano} (non dichiarata nel pacchetto: da verificare nel repository del progetto)`
}

function indirizzo(meta) {
  const repo = typeof meta.repository === 'string' ? meta.repository : meta.repository?.url
  const grezzo = repo ?? meta.homepage ?? ''
  return grezzo.replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://')
}

/** I testi dei file di licenza nella cartella del pacchetto (solo file, non cartelle), in ordine di nome. */
function testiDiLicenza(cartella) {
  return readdirSync(cartella)
    .filter((nome) => NOME_LICENZA.test(nome) && statSync(join(cartella, nome)).isFile())
    .sort()
    .map((nome) => ({ nome, testo: readFileSync(join(cartella, nome), 'utf8').replace(/\r\n/g, '\n').trim() }))
    .filter(({ testo }) => testo !== '')
}

function raccogli() {
  if (!existsSync(join(RADICE, 'node_modules'))) {
    throw new Error('manca node_modules: lancia prima `npm install`.')
  }
  const radice = leggiJson(join(RADICE, 'package.json'))
  const partenze = [...Object.keys(radice.dependencies ?? {}), ...EXTRA_NEL_PACCHETTO]
  /** @type {Map<string, {nome: string, versione: string, licenza: string, indirizzo: string, testi: {nome: string, testo: string}[]}>} */
  const trovati = new Map()
  const mancanti = []
  const coda = partenze.map((nome) => ({ nome, da: RADICE }))
  while (coda.length > 0) {
    const { nome, da } = coda.shift()
    const cartella = trovaPacchetto(nome, da)
    if (cartella === null) {
      // Le dipendenze opzionali di altre piattaforme (esbuild, fsevents, ...) possono non esserci: non è un errore.
      mancanti.push(nome)
      continue
    }
    const meta = leggiJson(join(cartella, 'package.json'))
    const chiave = `${meta.name}@${meta.version}`
    if (trovati.has(chiave)) continue
    const testi = testiDiLicenza(cartella)
    trovati.set(chiave, {
      nome: meta.name,
      versione: meta.version,
      licenza: licenzaDedotta(meta, testi),
      indirizzo: indirizzo(meta),
      testi,
    })
    for (const dipendenza of Object.keys(meta.dependencies ?? {})) coda.push({ nome: dipendenza, da: cartella })
  }
  const pacchetti = [...trovati.values()].sort((a, b) => a.nome.localeCompare(b.nome) || a.versione.localeCompare(b.versione))
  return { pacchetti, mancanti: [...new Set(mancanti)].sort() }
}

const RIGA = '='.repeat(78)
const SOTTORIGA = '-'.repeat(78)

function componi({ pacchetti }) {
  const parti = []
  parti.push(
    'Mech Simulator: avvisi sui componenti di terzi',
    '',
    'Mech Simulator contiene o usa i componenti elencati qui sotto, ciascuno con la propria licenza.',
    'Quanto segue non cambia i diritti che quelle licenze concedono. Questo file è generato da',
    'tools/licenze-terze/genera.mjs a partire dai file presenti nel progetto.',
    '',
    'Electron e Chromium: le loro licenze sono nei file LICENSE e LICENSES.chromium.html, accanto',
    "all'eseguibile del simulatore.",
    '',
  )

  parti.push(RIGA, 'MODELLI 3D E SUONI', RIGA, '')
  for (const { titolo, file } of CREDITI) {
    const percorso = join(RADICE, file)
    if (!existsSync(percorso)) continue
    parti.push(`${titolo} (${file})`, SOTTORIGA, readFileSync(percorso, 'utf8').replace(/\r\n/g, '\n').trim(), '')
  }

  parti.push(RIGA, `LIBRERIE E CARATTERI (${pacchetti.length} pacchetti)`, RIGA, '')
  parti.push(
    'I caratteri (IBM Plex Mono, IBM Plex Sans, Saira Stencil One) vengono dai pacchetti @fontsource',
    "e sono sotto licenza SIL Open Font License 1.1: il testo è riportato con ciascun pacchetto.",
    '',
  )
  for (const p of pacchetti) {
    parti.push(SOTTORIGA, `${p.nome} ${p.versione}`, `Licenza: ${p.licenza}`)
    if (p.indirizzo !== '') parti.push(`Indirizzo: ${p.indirizzo}`)
    parti.push('')
    if (p.testi.length === 0) parti.push('(il pacchetto non include un file di licenza; vale la licenza dichiarata sopra)', '')
    for (const { nome, testo } of p.testi) parti.push(`[${nome}]`, testo, '')
  }
  return `${parti.join('\n').trimEnd()}\n`
}

try {
  const uscita = resolve(process.argv[2] ?? join(RADICE, 'THIRD-PARTY-NOTICES.txt'))
  const raccolta = raccogli()
  writeFileSync(uscita, componi(raccolta), 'utf8')
  const senzaTesto = raccolta.pacchetti.filter((p) => p.testi.length === 0).map((p) => `${p.nome}@${p.versione} (${p.licenza})`)
  const nonDichiarate = raccolta.pacchetti.filter((p) => p.licenza.startsWith('NON DICHIARATA')).map((p) => `${p.nome}@${p.versione}`)
  console.log(`Scritto ${uscita}: ${raccolta.pacchetti.length} pacchetti.`)
  if (senzaTesto.length > 0) console.warn(`Senza file di licenza (vale quella dichiarata): ${senzaTesto.join(', ')}`)
  if (nonDichiarate.length > 0) {
    console.error(`Licenza non dichiarata, da controllare a mano: ${nonDichiarate.join(', ')}`)
    process.exitCode = 1
  }
  if (raccolta.mancanti.length > 0) console.warn(`Non installati (dipendenze opzionali di altri sistemi?): ${raccolta.mancanti.join(', ')}`)
} catch (errore) {
  console.error(`Impossibile generare THIRD-PARTY-NOTICES.txt: ${errore instanceof Error ? errore.message : errore}`)
  process.exitCode = 1
}
