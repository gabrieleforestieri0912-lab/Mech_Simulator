import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { CC_BY_NAME, CC_BY_URL, MODEL_CREDITS } from '@/data/credits'

/* Crediti dei modelli 3D: ogni .glb della cartella ha la sua sezione in CREDITS.md e la sua voce nei crediti dell'app. `npm test`. */

const DIR = 'src/assets/models'
const files = readdirSync(DIR).filter((name) => name.endsWith('.glb')).sort()
const credits = readFileSync(`${DIR}/CREDITS.md`, 'utf8')
const sections = credits.split(/^## /m).slice(1)

function everyModelIsCredited(): void {
  assert.ok(files.length >= 18, 'la cartella dei modelli è vuota o cambiata')
  for (const file of files) {
    const entry = MODEL_CREDITS.find((item) => item.file === file)
    assert.ok(entry, `${file}: manca in src/data/credits.ts, quindi nei crediti dell'app: un modello non si distribuisce senza credito`)
    assert.ok(entry.credits.length > 0, `${file}: nessun credito`)
    const section = sections.find((text) => text.split('\n', 1)[0].split(',').map((name) => name.trim()).includes(file))
    assert.ok(section, `${file}: manca la sua sezione «## ${file}» in CREDITS.md`)
  }
  for (const entry of MODEL_CREDITS) assert.ok(files.includes(entry.file), `${entry.file}: nei crediti ma non nella cartella (tolto il modello, togli il credito)`)
  assert.equal(new Set(MODEL_CREDITS.map((item) => item.file)).size, MODEL_CREDITS.length, 'file duplicati nei crediti')
  console.log(`ok  ${files.length} modelli, tutti con la sezione in CREDITS.md e la voce nei crediti dell'app`)
}

function creditsAreComplete(): void {
  assert.equal(CC_BY_URL, 'http://creativecommons.org/licenses/by/4.0/')
  assert.equal(CC_BY_NAME, 'CC BY 4.0')
  for (const entry of MODEL_CREDITS) {
    const section = sections.find((text) => text.split('\n', 1)[0].split(',').map((name) => name.trim()).includes(entry.file)) ?? ''
    assert.ok(section.includes(CC_BY_URL), `${entry.file}: CREDITS.md non cita la licenza CC BY 4.0`)
    for (const credit of entry.credits) {
      const where = `${entry.file} «${credit.title}»`
      assert.ok(credit.title && credit.author && credit.use, `${where}: titolo, autore e uso`)
      assert.match(credit.sourceUrl, /^https:\/\/sketchfab\.com\/3d-models\/[a-z0-9-]+-[0-9a-f]{32}$/, `${where}: pagina del modello`)
      assert.match(credit.authorUrl, /^https:\/\/sketchfab\.com\/[A-Za-z0-9_.-]+$/, `${where}: profilo dell'autore`)
      // Il testo completo e quello dell'app dicono le stesse cose: titolo, autore, profilo e pagina.
      for (const text of [credit.title, credit.author, credit.authorUrl, credit.sourceUrl]) assert.ok(section.includes(text), `${where}: «${text}» non è in CREDITS.md`)
    }
  }
  assert.ok(!/da verificare/i.test(credits), 'CREDITS.md ha ancora un autore o una licenza «da verificare»')
  console.log('ok  ogni credito ha titolo, autore, profilo, pagina e licenza CC BY 4.0, uguali in CREDITS.md')
}

everyModelIsCredited()
creditsAreComplete()
