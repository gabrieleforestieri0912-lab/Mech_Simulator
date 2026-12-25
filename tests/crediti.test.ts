import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { CC_BY_NAME, CC_BY_URL, MODEL_CREDITS, SOUND_CREDITS } from '@/data/credits'
import { partsFor } from '@/data/partsCatalog'
import type { WeaponPart } from '@/types/mecha'

/* Provenienza dei modelli 3D e crediti dei suoni. `npm test`. */

const DIR = 'src/assets/models'
const files = readdirSync(DIR).filter((name) => name.endsWith('.glb')).sort()
const credits = readFileSync(`${DIR}/CREDITS.md`, 'utf8')
const sections = credits.split(/^## /m).slice(1)

/** Ogni file è fra gli originali o è uno storico di terzi con il suo credito: altrimenti non si distribuisce. */
function everyModelIsAccounted(): void {
  const originals = [...credits.matchAll(/^- `(.+\.glb)`$/gm)].map((match) => match[1])
  const credited = MODEL_CREDITS.map((entry) => entry.file)
  assert.deepEqual([...originals, ...credited].sort(), files, 'la cartella dei modelli non coincide con gli originali e i crediti')
  assert.ok(credited.every((file) => file.endsWith('-storico.glb')), 'un modello di terzi è fuori dalla serie storica')
  console.log(`ok  ${originals.length} modelli originali e ${credited.length} storici con il loro credito`)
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

function everySoundIsCredited(): void {
  const dir = 'src/assets/sounds'
  const sounds = readdirSync(dir).filter((name) => name.endsWith('.ogg')).sort()
  const text = readFileSync(`${dir}/CREDITS.md`, 'utf8')
  assert.ok(sounds.length >= 70, 'la cartella dei suoni è vuota o cambiata')
  const credited = SOUND_CREDITS.flatMap((credit) => credit.files)
  for (const sound of sounds) assert.ok(credited.includes(sound), `${sound}: manca in SOUND_CREDITS (src/data/credits.ts), quindi nei crediti dell'app`)
  for (const file of credited) assert.ok(sounds.includes(file), `${file}: nei crediti ma non nella cartella`)
  assert.equal(new Set(credited).size, credited.length, 'un suono è in due gruppi')
  for (const credit of SOUND_CREDITS) {
    const where = `${credit.files[0]} «${credit.title}»`
    assert.ok(credit.title && credit.author && credit.files.length > 0, `${where}: titolo, autore e file`)
    assert.match(credit.url, /^https:\/\//, `${where}: pagina d'origine`)
    assert.ok(credit.license === 'CC0' || credit.license === 'CC BY 3.0', `${where}: licenza non commerciale o non ammessa`)
    // I file del gruppo sono quelli del testo completo: stessa sezione, stessa pagina, stessa licenza.
    const section = text.split(/^## /m).slice(1).find((part) => part.includes(`<${credit.url}>`) && credit.files.every((file) => part.split('\n', 1)[0].includes(file)))
    assert.ok(section, `${where}: in CREDITS.md non c'è una sezione con questi file e questa pagina`)
    assert.ok(section.includes(credit.license === 'CC0' ? 'licenza [CC0]' : 'licenza [CC BY 3.0]') || /doppia/.test(section), `${where}: la licenza non coincide con CREDITS.md`)
  }
  assert.ok(!/\bBY-NC|\bBY-ND|NonCommercial|NoDerivatives|\bCC BY-N/i.test(text), 'CREDITS.md dei suoni cita una licenza NC o ND: non si vende')
  console.log(`ok  ${sounds.length} suoni, tutti nei crediti dell'app, solo CC0 e CC BY 3.0`)
}

/** Ogni arma del catalogo si monta con pezzi che esistono in `weapons.glb`. */
function weaponKitsAreComplete(): void {
  const weapons = [...partsFor('weapon', 'standard'), ...partsFor('weapon', 'titan')] as WeaponPart[]
  const bytes = readFileSync(`${DIR}/weapons.glb`)
  const names = new Set((JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as { nodes: Array<{ name: string }> }).nodes.map((node) => node.name))
  for (const { name, kit } of weapons) {
    if (kit === 'shield') assert.ok(names.has('shield'), `${name}: manca lo scudo`)
    else
      for (const [slot, piece] of Object.entries(kit)) {
        assert.ok(names.has(`${slot}-${piece}`) || (slot === 'barrel' && names.has(`launcher-${piece}`)), `${name}: il pezzo «${slot}-${piece}» non è in weapons.glb`)
      }
  }
  console.log(`ok  ${weapons.length} armi montate con i pezzi del kit (${names.size} nodi)`)
}

everyModelIsAccounted()
creditsAreComplete()
weaponKitsAreComplete()
everySoundIsCredited()
