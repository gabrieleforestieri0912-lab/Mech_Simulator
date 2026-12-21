// Simula una carriera con le regole vere dell'azienda e stampa missioni, giorni e ore per traguardo.
//
//   node tools/economia/carriera.mjs [--modalita range|skirmish|waves|raid] [--difficolta easy|normal|hard] [--minuti N]
//
// Senza argomenti stampa lo scenario di riferimento (scontro, difficoltà normale) e quello più redditizio
// (resistenza, difficoltà difficile). Il lavoro vero sta in `simulaCarriera.ts`, compilato qui con esbuild.
// Non scrive nel repository: il codice compilato va in `out/economia`.
import { build } from 'esbuild'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const radice = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const uscita = join(radice, 'out', 'economia', 'simulaCarriera.cjs')

await build({
  entryPoints: [join(radice, 'tools', 'economia', 'simulaCarriera.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  alias: { '@': join(radice, 'src') },
  outfile: uscita,
  define: { __APP_VERSION__: '0' },
  logLevel: 'warning',
  logOverride: { 'empty-import-meta': 'silent' }
})

const { simulaCarriera, DURATA_ASSUNTA } = (await import(pathToFileURL(uscita).href)).default

const argomento = (nome) => {
  const posizione = process.argv.indexOf(`--${nome}`)
  return posizione === -1 ? undefined : process.argv[posizione + 1]
}

const NOMI = { livello2: 'Livello 2 (accesso iniziale)', livello3: 'Livello 3', livello4: 'Livello 4', titan: 'Licenza Titan' }

function stampa(titolo, esito, minutiPerMissione) {
  console.log(`\n${titolo}`)
  console.log('traguardo                     missioni  giorni sim.  ore di gioco  crediti      reputazione')
  for (const tappa of esito.tappe) {
    const riga = [
      NOMI[tappa.traguardo].padEnd(29),
      String(tappa.missioni).padStart(8),
      tappa.giorni.toFixed(2).padStart(12),
      (tappa.minuti / 60).toFixed(2).padStart(13),
      tappa.crediti.toLocaleString('it-IT').padStart(12),
      String(tappa.reputazione).padStart(12)
    ]
    console.log(riga.join('  '))
  }
  console.log(`(durata assunta: ${minutiPerMissione} minuti per missione, sosta in hangar compresa)`)
  console.log(`acquisti: ${esito.acquisti.length === 0 ? 'nessuno' : esito.acquisti.join('; ')}`)
  const perMech = new Map()
  for (const missione of esito.missioni) perMech.set(missione.callsign, (perMech.get(missione.callsign) ?? 0) + 1)
  console.log(`missioni per mech: ${[...perMech].map(([nome, numero]) => `${nome} ${numero}`).join(', ')}`)
}

const modalita = argomento('modalita')
if (modalita) {
  const difficolta = argomento('difficolta') ?? 'normal'
  const minuti = argomento('minuti') ? Number(argomento('minuti')) : DURATA_ASSUNTA[modalita]
  stampa(`${modalita} / ${difficolta}`, await simulaCarriera({ modalita, difficolta, minutiPerMissione: minuti }), minuti)
} else {
  stampa('Scenario di riferimento: scontro, difficoltà normale', await simulaCarriera({ modalita: 'skirmish', difficolta: 'normal' }), DURATA_ASSUNTA.skirmish)
  stampa('Scenario più redditizio: resistenza, difficoltà difficile', await simulaCarriera({ modalita: 'waves', difficolta: 'hard' }), DURATA_ASSUNTA.waves)
}
process.exit(0)
