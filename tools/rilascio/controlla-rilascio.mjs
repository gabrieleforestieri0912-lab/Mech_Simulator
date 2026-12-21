// Controllo prima di una Release, in aggiunta a tools/licenze/controlla-rilascio.mjs (usato da .github/workflows/release.yml):
//
//   node tools/rilascio/controlla-rilascio.mjs
//
// Ferma una versione che andrebbe in giro con il segnaposto «[DA COMPILARE]» nella licenza, oppure con gli
// aggiornamenti automatici puntati al posto sbagliato. Legge i file come testo, non apre la rete.
// Esce con 0 se va bene, con 1 e un messaggio per ogni problema altrimenti.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Dove il simulatore installato va a cercare gli aggiornamenti (deve coincidere con electron/updates.ts). */
const REPOSITORY_AGGIORNAMENTI = { owner: 'gabrieleforestieri0912-lab', repo: 'mech-simulator-releases' }

const problemi = []
const licenza = readFileSync(join(RADICE, 'LICENSE'), 'utf8')
if (licenza.includes('[DA COMPILARE]')) {
  problemi.push('LICENSE contiene ancora «[DA COMPILARE]»: scrivi il nome del titolare del copyright prima di pubblicare.')
}

const pacchetto = JSON.parse(readFileSync(join(RADICE, 'package.json'), 'utf8'))
const publish = pacchetto.build?.publish
if (publish?.provider !== 'github' || publish.owner !== REPOSITORY_AGGIORNAMENTI.owner || publish.repo !== REPOSITORY_AGGIORNAMENTI.repo) {
  problemi.push(
    `package.json: build.publish deve puntare a github ${REPOSITORY_AGGIORNAMENTI.owner}/${REPOSITORY_AGGIORNAMENTI.repo}: i simulatori installati cercherebbero gli aggiornamenti altrove.`,
  )
}

const aggiornamenti = readFileSync(join(RADICE, 'electron', 'updates.ts'), 'utf8')
if (!aggiornamenti.includes(`github.com/${REPOSITORY_AGGIORNAMENTI.owner}/${REPOSITORY_AGGIORNAMENTI.repo}/releases/latest`)) {
  problemi.push(`electron/updates.ts: DOWNLOAD_PAGE deve essere la pagina github.com/${REPOSITORY_AGGIORNAMENTI.owner}/${REPOSITORY_AGGIORNAMENTI.repo}/releases/latest.`)
}

if (problemi.length > 0) {
  console.error('Rilascio fermato:')
  for (const problema of problemi) console.error(`  - ${problema}`)
  process.exit(1)
}
console.log('Rilascio: licenza compilata e aggiornamenti puntati al repository dei pacchetti.')
