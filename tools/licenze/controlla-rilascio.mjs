// Controllo prima di una Release (usato anche da .github/workflows/release.yml): ferma una versione
// che metterebbe in mano agli utenti una licenza impossibile da comprare o da sbloccare.
//
//   node tools/licenze/controlla-rilascio.mjs [<chiavePubblica.ts> [<licenza.ts> [<LICENSE> [<guscio.ts> [<LicenzaScreen.tsx>]]]]]
//
// La chiave si compra dalla pagina di acquisto o si chiede con il modulo nella schermata di fine prova: ne basta uno.
// Senza argomenti legge electron/chiavePubblica.ts, src/lib/licenza.ts, LICENSE, electron/guscio.ts e LicenzaScreen.tsx. Esce con 0 se va tutto bene,
// con 1 e un messaggio per ogni problema altrimenti. Non apre la rete e non compila nulla: legge i file come testo.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Il valore (testo tra apici) della costante esportata `nome`, o `null` se la dichiarazione non c'è. */
function valoreCostante(testo, nome) {
  const trovata = new RegExp(`export const ${nome}\\s*(?::\\s*string)?\\s*=\\s*(['"\`])([\\s\\S]*?)\\1`).exec(testo)
  return trovata === null ? null : trovata[2]
}

/** I siti elencati in `HOST_ESTERNI`, letti come testo (i commenti non contano); vuoto se l'elenco non c'è. */
function hostAmmessi(testo) {
  const elenco = /export const HOST_ESTERNI[^=]*=\s*\[([\s\S]*?)\]/.exec(testo)?.[1] ?? ''
  return [...elenco.replace(/\/\/.*$/gm, '').matchAll(/['"]([^'"]+)['"]/g)].map((trovato) => trovato[1])
}

/** Le stesse condizioni di `indirizzoEsterno` in electron/guscio.ts. */
function siApre(pagina, host) {
  try {
    const indirizzo = new URL(pagina)
    return ['https:', 'http:'].includes(indirizzo.protocol) && !indirizzo.username && !indirizzo.password && !indirizzo.port && host.includes(indirizzo.hostname)
  } catch {
    return false
  }
}

/** I problemi che impediscono il rilascio, in italiano; lista vuota se si può pubblicare. */
export function controllaRilascio(testoChiave, testoLicenza, testoContratto, testoGuscio, testoSchermata = '') {
  const problemi = []
  const chiave = valoreCostante(testoChiave, 'CHIAVE_PUBBLICA_PEM')
  if (chiave === null) {
    problemi.push('non trovo CHIAVE_PUBBLICA_PEM in electron/chiavePubblica.ts.')
  } else if (chiave.trim() === '') {
    problemi.push(
      'CHIAVE_PUBBLICA_PEM in electron/chiavePubblica.ts è vuota: nessuna chiave di licenza risulterebbe valida. Genera la coppia con `node tools/licenze/emetti.mjs --genera` e registra il file nel repository.',
    )
  }
  const pagina = valoreCostante(testoLicenza, 'PAGINA_ACQUISTO')
  if (pagina === null) {
    problemi.push('non trovo PAGINA_ACQUISTO in src/lib/licenza.ts.')
  } else if (pagina.trim() === '') {
    if (!testoSchermata.includes('<RichiestaForm')) {
      problemi.push(
        'PAGINA_ACQUISTO in src/lib/licenza.ts è vuota e la schermata di fine prova non ha il modulo di richiesta: gli utenti non avrebbero come avere la chiave.',
      )
    }
  } else if (testoGuscio !== undefined && !siApre(pagina, hostAmmessi(testoGuscio))) {
    problemi.push(
      `PAGINA_ACQUISTO (${pagina}) non si aprirebbe: aggiungi il suo host a HOST_ESTERNI in electron/guscio.ts, altrimenti «Acquista» non fa nulla.`,
    )
  }
  if (testoContratto !== undefined && testoContratto.includes('[DA COMPILARE')) {
    problemi.push('LICENSE contiene ancora [DA COMPILARE]: scrivi il nome o la ragione sociale del titolare dei diritti.')
  }
  return problemi
}

function esegui() {
  const radice = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const argomenti = process.argv.slice(2)
  const [fileChiave = join(radice, 'electron', 'chiavePubblica.ts'), fileLicenza = join(radice, 'src', 'lib', 'licenza.ts'), fileArgomentoContratto, fileArgomentoGuscio, fileArgomentoSchermata] =
    argomenti
  // Senza argomenti si controllano i file veri, LICENSE compresa; con i file passati a mano solo quelli (per le prove).
  const fileContratto = argomenti.length === 0 ? join(radice, 'LICENSE') : fileArgomentoContratto
  const contratto = fileContratto !== undefined && existsSync(fileContratto) ? readFileSync(fileContratto, 'utf8') : undefined
  const fileGuscio = argomenti.length === 0 ? join(radice, 'electron', 'guscio.ts') : fileArgomentoGuscio
  const guscio = fileGuscio !== undefined ? readFileSync(fileGuscio, 'utf8') : undefined
  const fileSchermata = argomenti.length === 0 ? join(radice, 'src', 'components', 'ui', 'LicenzaScreen.tsx') : fileArgomentoSchermata
  const schermata = fileSchermata !== undefined ? readFileSync(fileSchermata, 'utf8') : undefined
  const problemi = controllaRilascio(readFileSync(fileChiave, 'utf8'), readFileSync(fileLicenza, 'utf8'), contratto, guscio, schermata)
  if (problemi.length > 0) {
    console.error('Rilascio fermato: la licenza non è pronta.')
    for (const problema of problemi) console.error(`  - ${problema}`)
    console.error('Sistema i punti sopra, registra le modifiche e ripubblica l\'etichetta (vedi docs/sviluppo.md, «Licenza»).')
    process.exit(1)
  }
  console.log('Licenza pronta per il rilascio: chiave pubblica impostata, la licenza si può chiedere o comprare.')
}

// Eseguito da riga di comando; importato (per provarlo) non fa nulla.
if (process.argv[1] !== undefined && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) esegui()
