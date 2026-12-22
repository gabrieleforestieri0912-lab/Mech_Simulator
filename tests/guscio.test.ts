import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { indirizzoEsterno, paginaDellApp, scorciatoiaBloccata } from '../electron/guscio'
import { PAGINA_ACQUISTO } from '@/lib/licenza'
import { CC_BY_3_URL, CC_BY_URL, CC0_URL, MODEL_CREDITS, SOUND_CREDITS } from '@/data/credits'

/* Il guscio Electron: collegamenti esterni, pagina ammessa, scorciatoie del pacchetto e politica dei contenuti. `npm test`. */

// Ogni collegamento dei crediti deve potersi aprire: un sito fuori elenco renderebbe muto il clic.
const crediti = [CC_BY_URL, CC_BY_3_URL, CC0_URL, ...SOUND_CREDITS.map((c) => c.url), ...MODEL_CREDITS.flatMap((m) => m.credits.flatMap((c) => [c.sourceUrl, c.authorUrl]))]
for (const url of crediti) assert.ok(indirizzoEsterno(url)?.startsWith('https://'), `collegamento non ammesso: ${url}`)
for (const url of ['https://example.com/', 'file:///C:/Windows/notepad.exe', 'javascript:alert(1)', 'https://github.com.example.com/', 'https://user@github.com/', 'non un indirizzo'])
  assert.equal(indirizzoEsterno(url), null, url)

// La pagina di acquisto deve potersi aprire, altrimenti «Acquista» resta muto; un sito fuori elenco no.
if (PAGINA_ACQUISTO) assert.ok(indirizzoEsterno(PAGINA_ACQUISTO), `pagina di acquisto fuori da HOST_ESTERNI: ${PAGINA_ACQUISTO}`)
assert.equal(indirizzoEsterno('https://acquisto.fuori-elenco.example/mech'), null)

const pagina = resolve('out prova/Mech Simulator/renderer/index.html')
assert.ok(paginaDellApp(pathToFileURL(pagina).href, pagina))
assert.ok(!paginaDellApp(pathToFileURL(resolve('altro.html')).href, pagina))
assert.ok(!paginaDellApp('data:text/html,ciao', pagina))
assert.ok(!paginaDellApp('https://github.com/', pagina))
assert.ok(paginaDellApp('http://localhost:5173/', pagina, 'http://localhost:5173'))

const tasto = (key: string, extra: Partial<Parameters<typeof scorciatoiaBloccata>[0]> = {}) => scorciatoiaBloccata({ type: 'keyDown', key, control: false, meta: false, alt: false, ...extra })
for (const key of ['r', 'R', '+', '-', '=', '0']) assert.ok(tasto(key, { control: true }) && tasto(key, { meta: true }), key)
assert.ok(tasto('F5'))
for (const key of ['r', 'F11', '0']) assert.ok(!tasto(key), key)
assert.ok(!tasto('v', { control: true }), 'incollare la chiave di licenza deve restare possibile')
assert.ok(!tasto('+', { control: true, alt: true }))

// La politica dei contenuti ammette il server delle stanze che il programma usa davvero.
const relay = /PUBLIC_RELAY = '(wss:\/\/[^']+)'/.exec(readFileSync('src/store/useRoomStore.ts', 'utf8'))?.[1]
const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(readFileSync('src/index.html', 'utf8'))?.[1] ?? ''
assert.ok(relay !== undefined && csp.includes(` ${relay}`), 'index.html: connect-src non contiene il server delle stanze')

console.log('ok  guscio: collegamenti esterni, pagina ammessa, scorciatoie bloccate, politica dei contenuti')
