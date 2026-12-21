import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NOME_REGISTRO, scriviEventoPagina, scriviRegistro } from '../electron/registro'
import { FINESTRA_CRASH_MS, decidiRipresa } from '../electron/ripresa'
import {
  INTERVALLO_AVVISI_MS,
  INTERVALLO_DUPLICATI_MS,
  TRACCIA_MASSIMA,
  anonimizza,
  avvisoConsentito,
  buildErrorReport,
  eventoNuovo
} from '@/lib/errorReport'

/* Rapporto di errore, avvisi, registro su file e ripresa dopo un crash: `npm test`. */

const T0 = Date.parse('2026-12-22T10:00:00.000Z')

function rapporto(): void {
  const testo = buildErrorReport({ versione: '1.12.0', messaggio: 'Cannot read properties of undefined', traccia: 'at HangarScene (App.tsx:10:5)', pagina: 'file:///app/index.html' })
  assert.match(testo, /Versione: 1\.12\.0/)
  assert.match(testo, /Messaggio: Cannot read properties of undefined/)
  assert.match(testo, /Pagina: file:\/\/\/app\/index\.html/)
  assert.match(testo, /at HangarScene/)
  assert.ok(testo.includes('\n'), 'su più righe')
  console.log('ok  rapporto: versione, pagina, messaggio e traccia')
}

function percorsiPersonali(): void {
  // Windows, anche con il nome fra spazi, con barre diritte e doppie, e dentro un indirizzo file:.
  assert.equal(anonimizza('C:\\Users\\Mario\\AppData\\Local\\app\\main.js'), '~\\AppData\\Local\\app\\main.js')
  assert.equal(anonimizza('c:\\users\\Mario Rossi\\Documents\\x.js:3:4'), '~\\Documents\\x.js:3:4')
  assert.equal(anonimizza('C:\\\\Users\\\\Mario\\\\x.js'), '~\\\\x.js')
  assert.equal(anonimizza('file:///C:/Users/Mario/app/index.html'), 'file:///~/app/index.html')
  // Senza separatore finale il nome si ferma a fine riga o a un segno di punteggiatura, non al primo spazio: meglio nascondere di più.
  assert.equal(anonimizza('apertura di C:\\Users\\Mario non riuscita'), 'apertura di ~')
  for (const [entrata, atteso] of [
    ['C:\\Users\\Mario Rossi', '~'],
    ['C:\\Users\\Mario Rossi: errore', '~: errore'],
    ["scandir 'C:\\Users\\Mario Rossi'", "scandir '~'"],
    ['(C:\\Users\\Mario Rossi)', '(~)'],
    ['/Users/Mario Rossi', '~'],
    ['/Users/Mario Rossi: errore', '~: errore'],
    ['/home/mario rossi', '~'],
    ['/home/mario rossi: errore', '~: errore'],
    ["open '/home/mario rossi'", "open '~'"],
    ['riga\n/home/mario rossi\naltra', 'riga\n~\naltra']
  ] as const) {
    const risultato = anonimizza(entrata)
    assert.equal(risultato, atteso, entrata)
    assert.doesNotMatch(risultato, /Rossi/i, entrata)
  }
  // `file` non perde la «e» finale: la lettera di unità non può essere dentro una parola.
  assert.equal(anonimizza('file:///Users/mario/x.html'), 'file://~/x.html')
  assert.equal(anonimizza('file:///home/mario/x.html'), 'file://~/x.html')
  assert.equal(anonimizza('file:///C:/Users/Mario Rossi/x.html'), 'file:///~/x.html')
  // macOS e Linux.
  assert.equal(anonimizza('/Users/mario/Library/app.js'), '~/Library/app.js')
  assert.equal(anonimizza('/home/mario/.config/app/x.js'), '~/.config/app/x.js')
  // Niente nome, niente cambiamenti.
  assert.equal(anonimizza('at render (/app/out/renderer/assets/index-abc.js:1:2)'), 'at render (/app/out/renderer/assets/index-abc.js:1:2)')

  const testo = buildErrorReport({
    versione: '1.12.0',
    messaggio: 'Errore in C:\\Users\\Mario\\Desktop\\x.js',
    traccia: 'at a (C:\\Users\\Mario\\AppData\\Local\\Programs\\app\\resources\\app.asar\\x.js:1:1)\nat b (/home/mario/x.js:2:2)',
    pagina: 'file:///C:/Users/Mario/AppData/index.html'
  })
  assert.doesNotMatch(testo, /Mario/i)
  assert.match(testo, /~\\AppData\\Local/)
  console.log('ok  rapporto: il nome utente nei percorsi diventa ~')
}

function tracciaLunga(): void {
  const lunga = 'x'.repeat(TRACCIA_MASSIMA * 3)
  const testo = buildErrorReport({ versione: '1', messaggio: 'm', traccia: lunga })
  assert.ok(!testo.includes('x'.repeat(TRACCIA_MASSIMA + 1)))
  assert.ok(testo.includes('x'.repeat(TRACCIA_MASSIMA)))
  assert.match(testo, /traccia tagliata/)
  // Una traccia che ci sta resta intera e senza il segno del taglio.
  assert.doesNotMatch(buildErrorReport({ versione: '1', messaggio: 'm', traccia: 'x'.repeat(TRACCIA_MASSIMA) }), /traccia tagliata/)
  console.log('ok  rapporto: la traccia lunga è tagliata a 4000 caratteri')
}

function ingressoVuoto(): void {
  assert.doesNotThrow(() => buildErrorReport({ versione: '', messaggio: '' }))
  const vuoto = buildErrorReport({ versione: '', messaggio: '' })
  assert.match(vuoto, /Versione: sconosciuta/)
  assert.match(vuoto, /Messaggio: nessun messaggio/)
  // Anche con quello che una pagina rotta potrebbe passare davvero.
  assert.doesNotThrow(() => buildErrorReport(undefined as never))
  assert.doesNotThrow(() => buildErrorReport({ versione: 3, messaggio: { a: 1 }, traccia: 5, pagina: null } as never))
  console.log('ok  rapporto: l\'ingresso vuoto o sbagliato non lancia')
}

function avvisi(): void {
  // Un avviso ogni 10 secondi, non uno di più.
  assert.equal(avvisoConsentito(null, T0), true)
  assert.equal(avvisoConsentito(T0, T0 + 1), false)
  assert.equal(avvisoConsentito(T0, T0 + INTERVALLO_AVVISI_MS - 1), false)
  assert.equal(avvisoConsentito(T0, T0 + INTERVALLO_AVVISI_MS), true)
  // L'orologio che torna indietro non deve zittire gli avvisi per sempre.
  assert.equal(avvisoConsentito(T0, T0 - 5000), true)
  assert.equal(INTERVALLO_AVVISI_MS, 10_000)
  // Il registro non si riempie dello stesso errore ripetuto.
  assert.equal(eventoNuovo(null, 'a', T0), true)
  assert.equal(eventoNuovo({ chiave: 'a', ora: T0 }, 'a', T0 + 10), false)
  assert.equal(eventoNuovo({ chiave: 'a', ora: T0 }, 'b', T0 + 10), true)
  assert.equal(eventoNuovo({ chiave: 'a', ora: T0 }, 'a', T0 + INTERVALLO_DUPLICATI_MS), true)
  console.log('ok  avvisi: uno ogni 10 secondi, i duplicati ravvicinati non si registrano')
}

function ripresa(): void {
  // Primo crash: si ricarica.
  assert.equal(decidiRipresa([], T0), 'ricarica')
  // Un altro crash meno di 60 secondi dopo: niente ciclo, pagina di errore.
  assert.equal(decidiRipresa([T0], T0 + 1000), 'pagina-errore')
  assert.equal(decidiRipresa([T0], T0 + FINESTRA_CRASH_MS - 1), 'pagina-errore')
  // Dopo più di 60 secondi si può riprovare.
  assert.equal(decidiRipresa([T0], T0 + FINESTRA_CRASH_MS), 'ricarica')
  assert.equal(decidiRipresa([T0 - 10 * FINESTRA_CRASH_MS, T0], T0 + 1000), 'pagina-errore')
  assert.equal(decidiRipresa([T0 - 10 * FINESTRA_CRASH_MS], T0), 'ricarica')
  console.log('ok  ripresa: un solo ricaricamento, il secondo crash entro 60 s mostra la pagina di errore')
}

async function registro(): Promise<void> {
  const cartella = await mkdtemp(join(tmpdir(), 'mech-registro-'))
  try {
    const file = join(cartella, NOME_REGISTRO)
    // Una riga per evento, con la data ISO; gli a capo della traccia non spezzano la riga; i percorsi personali non entrano.
    await scriviRegistro(cartella, 'primo errore', T0)
    await scriviRegistro(cartella, 'secondo\nin C:\\Users\\Mario\\x.js\nsu tre righe', T0 + 1000)
    const righe = (await readFile(file, 'utf8')).split('\n')
    assert.equal(righe.length, 3)
    assert.equal(righe[2], '')
    assert.equal(righe[0], '2026-12-22T10:00:00.000Z primo errore')
    assert.equal(righe[1], '2026-12-22T10:00:01.000Z secondo | in ~\\x.js | su tre righe')

    // Con la cartella che non esiste ancora la crea.
    const nuova = join(cartella, 'dati', 'app')
    await scriviRegistro(nuova, 'e', T0)
    assert.equal((await readFile(join(nuova, NOME_REGISTRO), 'utf8')).trim(), '2026-12-22T10:00:00.000Z e')

    // Tetto: oltre, si riparte da un file nuovo che tiene l'ultima parte.
    const tetto = 4000
    const piccola = await mkdtemp(join(tmpdir(), 'mech-registro-'))
    try {
      for (let i = 0; i < 200; i++) await scriviRegistro(piccola, `evento numero ${String(i).padStart(3, '0')} ${'.'.repeat(40)}`, T0 + i, tetto)
      const testo = await readFile(join(piccola, NOME_REGISTRO), 'utf8')
      assert.ok((await stat(join(piccola, NOME_REGISTRO))).size <= tetto, 'il file resta sotto il tetto')
      const tenute = testo.trim().split('\n')
      assert.ok(tenute.length > 1, 'qualcosa del vecchio resta')
      assert.match(tenute.at(-1) ?? '', /evento numero 199/, 'l\'ultimo evento c\'è')
      // Solo righe intere, e le più recenti.
      assert.ok(tenute.every((riga) => /^\d{4}-\d\d-\d\dT[\d:.]+Z evento numero \d{3} \.{40}$/.test(riga)))
      assert.doesNotMatch(testo, /evento numero 000/)
      // Scritture lanciate insieme: nessuna si perde e il tetto regge.
      const insieme = await mkdtemp(join(tmpdir(), 'mech-registro-'))
      try {
        await Promise.all(Array.from({ length: 60 }, (_, i) => scriviRegistro(insieme, `parallelo ${i} ${'.'.repeat(60)}`, T0 + i, tetto)))
        assert.ok((await stat(join(insieme, NOME_REGISTRO))).size <= tetto)
        assert.match(await readFile(join(insieme, NOME_REGISTRO), 'utf8'), /parallelo 59 /)
      } finally {
        await rm(insieme, { recursive: true, force: true })
      }
    } finally {
      await rm(piccola, { recursive: true, force: true })
    }

    // Con il tetto vero (512 KB): un file già pieno non lo supera.
    const pieno = await mkdtemp(join(tmpdir(), 'mech-registro-'))
    try {
      await writeFile(join(pieno, NOME_REGISTRO), `${'riga vecchia\n'.repeat(60000)}`)
      assert.ok((await stat(join(pieno, NOME_REGISTRO))).size > 512 * 1024)
      await scriviRegistro(pieno, 'nuovo', T0)
      const dopo = await stat(join(pieno, NOME_REGISTRO))
      assert.ok(dopo.size < 512 * 1024)
      assert.match(await readFile(join(pieno, NOME_REGISTRO), 'utf8'), /nuovo\n$/)
    } finally {
      await rm(pieno, { recursive: true, force: true })
    }
    console.log('ok  registro: una riga per evento con data ISO, tetto di 512 KB, scritture in coda')

    // Dalla pagina: solo stringhe non vuote, al massimo 5000 caratteri.
    const dalla = await mkdtemp(join(tmpdir(), 'mech-registro-'))
    try {
      assert.equal(await scriviEventoPagina(dalla, 42, T0), false)
      assert.equal(await scriviEventoPagina(dalla, { a: 1 }, T0), false)
      assert.equal(await scriviEventoPagina(dalla, '   ', T0), false)
      await assert.rejects(stat(join(dalla, NOME_REGISTRO)), 'niente file se non c\'è niente da scrivere')
      assert.equal(await scriviEventoPagina(dalla, 'x'.repeat(100_000), T0), true)
      const scritto = (await readFile(join(dalla, NOME_REGISTRO), 'utf8')).trim()
      assert.ok(scritto.length < 5200, `riga troppo lunga: ${scritto.length}`)
      assert.match(scritto, /^2026-12-22T10:00:00\.000Z \[finestra\] x+$/)
    } finally {
      await rm(dalla, { recursive: true, force: true })
    }
    console.log('ok  registro: dalla pagina entrano solo stringhe, tagliate')
  } finally {
    await rm(cartella, { recursive: true, force: true })
  }
}

async function main(): Promise<void> {
  rapporto()
  percorsiPersonali()
  tracciaLunga()
  ingressoVuoto()
  avvisi()
  ripresa()
  await registro()
}

main().catch((errore: unknown) => {
  console.error(errore)
  process.exit(1)
})
