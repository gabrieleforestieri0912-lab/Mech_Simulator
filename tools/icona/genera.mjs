// Rigenera l'icona del programma a partire dal disegno vettoriale build/icon.svg.
//
// Uso (dalla radice del repository):
//   npx electron tools/icona/genera.mjs                 scrive build/icon.png e build/icon.ico
//   npx electron tools/icona/genera.mjs bozza.svg out/  rasterizza un'altra bozza in una cartella
//                                                       (icon.png, icon.ico e le singole misure)
//
// Non servono librerie in più: la rasterizzazione la fa Electron stesso, che è già fra le
// dipendenze di sviluppo. Il disegno è codice (SVG scritto a mano), nessuna immagine copiata.
// Il file .icns di macOS non si genera qui: electron-builder lo ricava da icon.png (1024 px).
import { app, BrowserWindow } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const radice = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [argSvg, argUscita] = process.argv.slice(process.defaultApp ? 2 : 1)
const sorgente = resolve(argSvg ?? join(radice, 'build', 'icon.svg'))
const cartella = resolve(argUscita ?? join(radice, 'build'))

/** Misure dentro il .ico: le stesse che Windows chiede per barra, Esplora risorse e installatore. */
const MISURE_ICO = [16, 24, 32, 48, 64, 128, 256]
/** Misura di icon.png: electron-builder ne ricava .icns (macOS) e le icone Linux. */
const MISURA_PNG = 1024
/** Misure salvate anche da sole quando si rasterizza una bozza, per confrontarle a occhio. */
const MISURE_EXTRA = [16, 32, 256]

const svg = readFileSync(sorgente, 'utf8')

let finestra
async function rasterizza(misura) {
  finestra ??= new BrowserWindow({
    width: misura,
    height: misura,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true, backgroundThrottling: false }
  })
  finestra.setContentSize(misura, misura)
  const pagina =
    '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}' +
    `svg{display:block;width:${misura}px;height:${misura}px}</style>` +
    svg.replace(/<\?xml[^>]*\?>/, '')
  await finestra.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pagina)}`)
  // Il primo fotogramma fuori schermo può uscire prima del disegno: si aspetta un attimo.
  await new Promise((fine) => setTimeout(fine, 250))
  const immagine = await finestra.webContents.capturePage()
  const { width, height } = immagine.getSize()
  const finale = width === misura && height === misura ? immagine : immagine.resize({ width: misura, height: misura, quality: 'best' })
  return finale.toPNG()
}

/** Un .ico con immagini PNG incorporate (le legge Windows da Vista in poi, 256 px compresi). */
function costruisciIco(immagini) {
  const intestazione = Buffer.alloc(6)
  intestazione.writeUInt16LE(0, 0)
  intestazione.writeUInt16LE(1, 2)
  intestazione.writeUInt16LE(immagini.length, 4)
  const voci = Buffer.alloc(16 * immagini.length)
  let offset = 6 + voci.length
  immagini.forEach(({ misura, png }, i) => {
    const b = i * 16
    voci.writeUInt8(misura >= 256 ? 0 : misura, b)
    voci.writeUInt8(misura >= 256 ? 0 : misura, b + 1)
    voci.writeUInt8(0, b + 2)
    voci.writeUInt8(0, b + 3)
    voci.writeUInt16LE(1, b + 4)
    voci.writeUInt16LE(32, b + 6)
    voci.writeUInt32LE(png.length, b + 8)
    voci.writeUInt32LE(offset, b + 12)
    offset += png.length
  })
  return Buffer.concat([intestazione, voci, ...immagini.map((x) => x.png)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  mkdirSync(cartella, { recursive: true })
  const tutte = [...new Set([...MISURE_ICO, ...MISURE_EXTRA, MISURA_PNG])]
  const png = new Map()
  for (const misura of tutte) png.set(misura, await rasterizza(misura))

  writeFileSync(join(cartella, 'icon.png'), png.get(MISURA_PNG))
  writeFileSync(join(cartella, 'icon.ico'), costruisciIco(MISURE_ICO.map((misura) => ({ misura, png: png.get(misura) }))))
  if (argSvg) for (const misura of MISURE_EXTRA) writeFileSync(join(cartella, `icon-${misura}.png`), png.get(misura))
  console.log(`Icona rigenerata da ${sorgente} in ${cartella}`)
  app.quit()
}).catch((errore) => {
  console.error(errore)
  app.exit(1)
})
