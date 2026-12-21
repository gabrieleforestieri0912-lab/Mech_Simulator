// Strumento del proprietario per le chiavi di licenza (non entra nel programma distribuito).
//
//   node tools/licenze/emetti.mjs --genera [--cartella <dir>] [--forza]
//       crea la coppia di chiavi Ed25519: la privata in <dir>/privata.pem, la pubblica in electron/chiavePubblica.ts
//   node tools/licenze/emetti.mjs --id <id> [--email <email>] [--cartella <dir>] [--forza]
//       stampa una chiave di licenza firmata con la privata; se la pubblica in electron/chiavePubblica.ts
//       non è quella della privata, avverte, non stampa nulla ed esce con errore (--forza la stampa lo stesso)
//
// <dir> è `.licenze-segrete` (nella radice del progetto, ignorata da git) se non indicata; se è dentro il repository
// e git non la ignora, lo strumento avverte.
// La chiave privata non va mai nel repository né condivisa: chi la ha può emettere licenze.
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const radice = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const fileChiavePubblica = join(radice, 'electron', 'chiavePubblica.ts')

function errore(messaggio) {
  console.error(`Errore: ${messaggio}`)
  process.exit(1)
}

function leggiArgomenti(argv) {
  const opzioni = { genera: false, forza: false, id: null, email: null, cartella: join(radice, '.licenze-segrete') }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const valore = () => {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) errore(`manca il valore dopo ${a}`)
      return v
    }
    if (a === '--genera') opzioni.genera = true
    else if (a === '--forza') opzioni.forza = true
    else if (a === '--id') opzioni.id = valore()
    else if (a === '--email') opzioni.email = valore()
    else if (a === '--cartella') opzioni.cartella = resolve(valore())
    else errore(`opzione sconosciuta: ${a}`)
  }
  return opzioni
}

/**
 * Avvisa (senza fermarsi) se la cartella della chiave privata sta dentro il repository e git non la ignora:
 * un `git add .` la metterebbe nella storia, e da lì non si toglie più. Fuori dal repository non dice nulla.
 */
function avvisaSeNelRepository(cartella) {
  const dentro = relative(radice, cartella)
  if (dentro === '' || dentro.startsWith('..') || isAbsolute(dentro)) return
  const file = join(cartella, 'privata.pem')
  const esito = spawnSync('git', ['check-ignore', '-q', '--', file], { cwd: radice, stdio: 'ignore' })
  if (esito.status === 0) return
  const motivo = esito.status === 1 ? 'git non la ignora' : 'non riesco a controllare se git la ignora'
  console.error(
    `Attenzione: ${cartella} sta dentro il repository e ${motivo}: la chiave privata finirebbe nella storia con un \`git add\`. Usa una cartella fuori dal repository o aggiungila a .gitignore.`,
  )
}

/** Compila `electron/licenza.ts` al volo (come `npm run compagni`) e ne carica le funzioni. */
async function caricaFirma() {
  const cartellaTemp = mkdtempSync(join(tmpdir(), 'mech-licenze-'))
  try {
    const uscita = join(cartellaTemp, 'licenza.mjs')
    await build({
      entryPoints: [join(radice, 'electron', 'licenza.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: uscita,
      logLevel: 'warning',
    })
    return await import(pathToFileURL(uscita).href)
  } finally {
    rmSync(cartellaTemp, { recursive: true, force: true })
  }
}

function genera(opzioni) {
  avvisaSeNelRepository(opzioni.cartella)
  const fileChiave = join(opzioni.cartella, 'privata.pem')
  if (existsSync(fileChiave) && !opzioni.forza) {
    errore(
      `esiste già ${fileChiave}. Sovrascriverla rende non più valide tutte le chiavi già emesse: usa --forza solo se è proprio quello che vuoi.`,
    )
  }
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  mkdirSync(opzioni.cartella, { recursive: true })
  writeFileSync(fileChiave, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  const pubblicaPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
  writeFileSync(
    fileChiavePubblica,
    [
      '/**',
      ' * Chiave pubblica con cui il programma verifica le chiavi di licenza.',
      ' * Scritta da `node tools/licenze/emetti.mjs --genera`; la privata corrispondente non è nel repository.',
      ' */',
      `export const CHIAVE_PUBBLICA_PEM = \`${pubblicaPem}\``,
      '',
    ].join('\n'),
  )
  console.log(`Chiave privata: ${fileChiave} (custodiscila, non metterla nel repository)`)
  console.log(`Chiave pubblica scritta in: ${fileChiavePubblica}`)
}

async function emetti(opzioni) {
  avvisaSeNelRepository(opzioni.cartella)
  const fileChiave = join(opzioni.cartella, 'privata.pem')
  if (!existsSync(fileChiave)) errore(`manca ${fileChiave}: crea prima la coppia con --genera`)
  const privataPem = readFileSync(fileChiave, 'utf8')
  const pubblicaPem = createPublicKey(createPrivateKey(privataPem)).export({ type: 'spki', format: 'pem' }).toString()

  const { firmaChiave, verificaChiave } = await caricaFirma()
  const dati = { v: 1, id: opzioni.id, rilasciata: Date.now() }
  if (opzioni.email !== null) dati.email = opzioni.email
  const testo = firmaChiave(dati, privataPem)
  if (!verificaChiave(testo, pubblicaPem).ok) errore('la chiave appena firmata non si verifica: non va consegnata')

  // Una chiave valida per la privata ma non per la pubblica incorporata nel programma bloccherebbe l'acquirente.
  const incorporata = /CHIAVE_PUBBLICA_PEM = `([^`]*)`/.exec(readFileSync(fileChiavePubblica, 'utf8'))?.[1] ?? ''
  if (incorporata.trim() !== pubblicaPem.trim()) {
    console.error(
      'Attenzione: la chiave pubblica in electron/chiavePubblica.ts non corrisponde a questa privata: il programma rifiuterà la chiave.',
    )
    if (!opzioni.forza) {
      console.error('La chiave non è stata stampata. Usa --forza solo se sai di volerla emettere lo stesso.')
      process.exit(1)
    }
  }
  console.log(testo)
}

const opzioni = leggiArgomenti(process.argv.slice(2))
if (opzioni.genera) {
  if (opzioni.id !== null) errore('--genera e --id non si usano insieme')
  genera(opzioni)
} else if (opzioni.id !== null) {
  if (opzioni.id.trim() === '') errore('--id non può essere vuoto')
  await emetti(opzioni)
} else {
  console.error(
    'Uso:\n  node tools/licenze/emetti.mjs --genera [--cartella <dir>] [--forza]\n  node tools/licenze/emetti.mjs --id <id> [--email <email>] [--cartella <dir>] [--forza]',
  )
  process.exit(1)
}
