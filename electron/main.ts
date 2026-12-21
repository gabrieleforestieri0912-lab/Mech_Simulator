import { app, BrowserWindow, ipcMain, screen, shell } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { flushSaves } from './flush'
import { GIORNI_PROVA, testoChiaveAccettabile, type StatoLicenza } from '../src/lib/licenza'
import { attivaChiave, statoCorrente } from './licenza'
import { startUpdates } from './updates'

const isDev = !app.isPackaged

/**
 * L'hangar è un'esperienza 3D continua: la simulazione non deve fermarsi
 * quando la finestra viene coperta da un altro programma, altrimenti tornando
 * in primo piano si troverebbe lo stato congelato a metà collaudo.
 */
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// Chromium sospende rAF a 1 Hz quando la finestra è coperta: con una
// simulazione fisica a schermo non è accettabile, quindi il throttling viene
// disattivato esplicitamente (la finestra continua a girare in background).
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
// Sui portatili con due schede video Chromium sceglie l'integrata, e `powerPreference` sul canvas non basta:
// la scena restava al 65% della risoluzione. Con questa va sulla dedicata; dove non c'è non cambia nulla.
app.commandLine.appendSwitch('force_high_performance_gpu')

/*
 * «Nessun limite» di fps: Chromium decide se aspettare lo schermo quando parte, quindi
 * la scelta sta in un file vuoto nella cartella dati, letto qui prima di tutto il resto.
 */
const unlockPath = join(app.getPath('userData'), 'fps-senza-limite')
const unlocked = existsSync(unlockPath)
if (unlocked) {
  app.commandLine.appendSwitch('disable-frame-rate-limit')
  app.commandLine.appendSwitch('disable-gpu-vsync')
}
ipcMain.handle('display:get', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  const display = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()
  // Alcuni driver rispondono zero: meglio la frequenza più comune che nessuna.
  return { hz: Math.round(display.displayFrequency) || 60, unlocked }
})
ipcMain.handle('display:unlock', (_event, on: unknown) => (on === true ? writeFile(unlockPath, '') : rm(unlockPath, { force: true })))

/* Partite salvate: un file JSON per partita nella cartella dati dell'app. */
const savesDir = (): string => join(app.getPath('userData'), 'partite')

function savePath(id: unknown): string {
  // L'id arriva dalla pagina: niente percorsi, solo un nome.
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new Error('Nome di partita non valido')
  return join(savesDir(), `${id}.json`)
}

ipcMain.handle('saves:list', async () => {
  const names = await readdir(savesDir()).catch(() => [] as string[])
  return Promise.all(names.filter((name) => name.endsWith('.json')).map(async (name) => ({ id: name.slice(0, -5), text: await readFile(join(savesDir(), name), 'utf8') })))
})
ipcMain.handle('saves:write', async (_event, id: unknown, text: unknown) => {
  const path = savePath(id)
  await mkdir(savesDir(), { recursive: true })
  // Prima accanto, poi al suo posto: un'interruzione a metà non rovina il file che c'era.
  await writeFile(`${path}.tmp`, String(text), 'utf8')
  await rename(`${path}.tmp`, path)
})
ipcMain.handle('saves:remove', (_event, id: unknown) => rm(savePath(id), { force: true }))

/* Licenza: la finestra chiede lo stato e manda la chiave incollata; file, firma e coda stanno in ./licenza. */
const PROVA_SEMPRE: StatoLicenza = { tipo: 'prova', giorniRimasti: GIORNI_PROVA }
/*
 * Con `npm run dev` la licenza non tocca il file e non blocca mai, così lo sviluppo non si chiude fuori dopo 7 giorni.
 * Per provare la licenza vera da sviluppo: MECH_LICENZA=1. Nelle build impacchettate vale sempre la logica vera.
 */
const licenzaVera = app.isPackaged || process.env['MECH_LICENZA'] === '1'
ipcMain.handle('licenza:stato', () => (licenzaVera ? statoCorrente(app.getPath('userData'), Date.now()) : PROVA_SEMPRE))
ipcMain.handle('licenza:attiva', async (_event, testo: unknown) => {
  // Il testo arriva dalla pagina: se non è una stringa (o è assurdamente lungo) è una chiave sbagliata, non un errore del programma.
  if (!testoChiaveAccettabile(testo)) return { ok: false, motivo: 'formato' } as const
  try {
    return await attivaChiave(app.getPath('userData'), testo, Date.now())
  } catch (errore) {
    // Chiave valida ma file non scrivibile: attivaChiave rifiuta, e la finestra deve saperlo.
    console.error('Licenza: scrittura non riuscita', errore)
    return { ok: false, motivo: 'scrittura' } as const
  }
})

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1680,
    height: 960,
    minWidth: 1280,
    minHeight: 760,
    show: false,
    backgroundColor: '#0f0f10',
    title: 'Mech Simulator',
    autoHideMenuBar: true,
    // Niente barra del titolo di sistema: la barra superiore dell'app ne fa le veci.
    // Su Windows e Linux i pulsanti della finestra vengono disegnati sopra, a destra, nei colori
    // dell'interfaccia; su macOS restano i tre pallini a sinistra, centrati nella barra.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 18, y: 20 } }
      : { titleBarOverlay: { color: '#0f0f10', symbolColor: '#a1a1a6', height: 56 } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // I suoni partono anche prima del primo clic: è un'app locale, non una pagina web.
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  // Prima di chiudere, la partita va su file: una volta sola, poi la finestra si chiude davvero.
  let flushed = false
  win.on('close', (event) => {
    if (flushed || win.webContents.isCrashed()) return
    event.preventDefault()
    flushed = true
    // Mentre carica una scena la pagina risponde anche dopo secondi: la finestra sparisce subito, il salvataggio finisce dietro.
    win.hide()
    void flushSaves().finally(() => win.close())
  })

  // Keep external links outside of the app shell.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // Un file lasciato cadere sulla finestra la porterebbe via dall'app: si accetta solo la ricarica.
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    // Vite serve alcuni pezzi come immutabili: dopo una nuova ottimizzazione quelli in cache
    // punterebbero alla versione di prima, e Rapier verrebbe caricato due volte.
    const url = process.env['ELECTRON_RENDERER_URL']
    void win.webContents.session.clearCache().then(() => win.loadURL(url))
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Due copie aperte si sovrascriverebbero i salvataggi: la seconda riporta in primo piano la prima.
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows()
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return
  startUpdates()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
