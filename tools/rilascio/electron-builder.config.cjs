// Configurazione di electron-builder usata da `npm run dist` (electron-builder --config <questo file>).
//
// Parte dal campo `build` di package.json, che resta la fonte della configurazione (appId, file, destinazioni,
// repository degli aggiornamenti), e aggiunge soltanto la firma che i segreti presenti nell'ambiente permettono.
// Una configurazione statica non può dire «solo se il segreto esiste», per questo c'è questo file.
// Nessun segreto mancante rompe la costruzione: senza segreti il risultato è quello di sempre
// (Windows non firmato, macOS con firma ad hoc, Linux senza firma).
//
//   Windows, certificato in un file   CSC_LINK (.pfx in base64 o percorso) + CSC_KEY_PASSWORD: lo gestisce electron-builder.
//   Windows, Azure Artifact Signing   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET (accesso) e
//                                     AZURE_SIGNING_ENDPOINT, AZURE_SIGNING_ACCOUNT, AZURE_SIGNING_PROFILE,
//                                     AZURE_SIGNING_PUBLISHER (il nome dell'editore, come nel certificato).
//   macOS, firma Developer ID         CSC_LINK (.p12 in base64) + CSC_KEY_PASSWORD, con il hardened runtime e i permessi
//                                     di build/entitlements.mac*.plist.
//   macOS, notarizzazione             in più APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD e APPLE_TEAM_ID
//                                     (oppure APPLE_API_KEY, APPLE_API_KEY_ID e APPLE_API_ISSUER).
//
// Prova degli aggiornamenti in locale (docs/sviluppo.md, «Provare gli aggiornamenti»): con PROVA_AGGIORNAMENTI_URL
// (es. http://localhost:8080/) il simulatore costruito cerca gli aggiornamenti a quell'indirizzo invece che su GitHub.
// Non si usa mai per un rilascio vero: il flusso di rilascio non imposta questa variabile.
//
// Per vedere cosa sceglierebbe con l'ambiente di adesso, senza costruire nulla:  node tools/rilascio/electron-builder.config.cjs
'use strict'

const path = require('node:path')

/** Variabili che, vuote, vanno considerate assenti: un segreto di GitHub mancante arriva come stringa vuota. */
const VARIABILI_DI_FIRMA = [
  'CSC_LINK',
  'CSC_KEY_PASSWORD',
  'CSC_NAME',
  'APPLE_ID',
  'APPLE_APP_SPECIFIC_PASSWORD',
  'APPLE_TEAM_ID',
  'APPLE_API_KEY',
  'APPLE_API_KEY_ID',
  'APPLE_API_ISSUER',
  'APPLE_KEYCHAIN',
  'APPLE_KEYCHAIN_PROFILE',
  'AZURE_TENANT_ID',
  'AZURE_CLIENT_ID',
  'AZURE_CLIENT_SECRET',
  'AZURE_SIGNING_ENDPOINT',
  'AZURE_SIGNING_ACCOUNT',
  'AZURE_SIGNING_PROFILE',
  'AZURE_SIGNING_PUBLISHER',
]

function presente(env, nome) {
  return typeof env[nome] === 'string' && env[nome].trim() !== ''
}

/** La notarizzazione ha tutti i dati? Una delle tre strade complete: ID Apple, chiave API o profilo del portachiavi. */
function notarizzazioneCompleta(env) {
  const conId = presente(env, 'APPLE_ID') && presente(env, 'APPLE_APP_SPECIFIC_PASSWORD') && presente(env, 'APPLE_TEAM_ID')
  const conChiave = presente(env, 'APPLE_API_KEY') && presente(env, 'APPLE_API_KEY_ID') && presente(env, 'APPLE_API_ISSUER')
  return conId || conChiave || presente(env, 'APPLE_KEYCHAIN_PROFILE')
}

function notarizzazioneParziale(env) {
  const nomi = ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID', 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER']
  return nomi.some((nome) => presente(env, nome)) && !notarizzazioneCompleta(env)
}

function azureCompleto(env) {
  return ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SIGNING_ENDPOINT', 'AZURE_SIGNING_ACCOUNT', 'AZURE_SIGNING_PROFILE', 'AZURE_SIGNING_PUBLISHER'].every(
    (nome) => presente(env, nome),
  )
}

/**
 * La configurazione per questo ambiente. `env` viene ripulito dalle variabili di firma vuote e, se serve,
 * riceve CSC_IDENTITY_AUTO_DISCOVERY=false (un portachiavi con altre identità non deve firmare la build ad hoc).
 * Le scelte fatte sono nell'elenco `scelte` (non fa parte della configurazione: lo toglie `leggi`).
 */
function costruisci(env, piattaforma, base) {
  const configurazione = JSON.parse(JSON.stringify(base))
  const scelte = []
  if (presente(env, 'PROVA_AGGIORNAMENTI_URL')) {
    configurazione.publish = { provider: 'generic', url: env.PROVA_AGGIORNAMENTI_URL }
    scelte.push(`PROVA: gli aggiornamenti si cercano a ${env.PROVA_AGGIORNAMENTI_URL} (non per un rilascio)`)
  }
  for (const nome of VARIABILI_DI_FIRMA) if (nome in env && !presente(env, nome)) delete env[nome]

  if (piattaforma === 'darwin') {
    configurazione.mac = configurazione.mac ?? {}
    const firmato = presente(env, 'CSC_LINK') || presente(env, 'CSC_NAME')
    if (firmato) {
      // Senza `identity` electron-builder cerca da solo il certificato «Developer ID Application» nel file di CSC_LINK.
      delete configurazione.mac.identity
      configurazione.mac.hardenedRuntime = true
      configurazione.mac.entitlements = 'build/entitlements.mac.plist'
      configurazione.mac.entitlementsInherit = 'build/entitlements.mac.inherit.plist'
      if (notarizzazioneCompleta(env)) {
        scelte.push('macOS: firma Developer ID e notarizzazione')
      } else {
        // Con una notarizzazione a metà electron-builder si fermerebbe con un errore: meglio una build firmata e non notarizzata.
        configurazione.mac.notarize = false
        scelte.push(
          notarizzazioneParziale(env)
            ? 'macOS: firma Developer ID, SENZA notarizzazione (i dati di Apple sono incompleti)'
            : 'macOS: firma Developer ID, SENZA notarizzazione (mancano i dati di Apple)',
        )
      }
    } else {
      // Firma ad hoc come prima. Il hardened runtime con la firma ad hoc rifiuterebbe i framework di Electron
      // (identificatore di team diverso), e la notarizzazione non ha senso senza un certificato.
      configurazione.mac.identity = '-'
      configurazione.mac.hardenedRuntime = false
      configurazione.mac.notarize = false
      env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'
      scelte.push('macOS: firma ad hoc (nessun certificato Developer ID)')
    }
  }

  if (piattaforma === 'win32') {
    configurazione.win = configurazione.win ?? {}
    if (azureCompleto(env)) {
      configurazione.win.azureSignOptions = {
        endpoint: env.AZURE_SIGNING_ENDPOINT,
        codeSigningAccountName: env.AZURE_SIGNING_ACCOUNT,
        certificateProfileName: env.AZURE_SIGNING_PROFILE,
        publisherName: env.AZURE_SIGNING_PUBLISHER,
      }
      // Le due strade non si mescolano: il certificato in un file lascerebbe electron-builder nel dubbio.
      delete env.CSC_LINK
      delete env.CSC_KEY_PASSWORD
      scelte.push('Windows: firma con Azure Artifact Signing')
    } else if (presente(env, 'CSC_LINK')) {
      scelte.push('Windows: firma con il certificato di CSC_LINK')
    } else {
      scelte.push('Windows: nessuna firma (nessun certificato)')
    }
  }

  return { configurazione, scelte }
}

function leggi() {
  const base = require(path.join(__dirname, '..', '..', 'package.json')).build
  const { configurazione, scelte } = costruisci(process.env, process.platform, base)
  for (const scelta of scelte) console.log(`  • ${scelta}`)
  return configurazione
}

module.exports = leggi
module.exports.costruisci = costruisci

if (require.main === module) {
  const base = require(path.join(__dirname, '..', '..', 'package.json')).build
  const { configurazione, scelte } = costruisci({ ...process.env }, process.platform, base)
  console.log(scelte.join('\n') || `(nessuna scelta di firma per ${process.platform})`)
  console.log(JSON.stringify({ mac: configurazione.mac, win: configurazione.win }, null, 2))
}
