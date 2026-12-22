import { app, BrowserWindow, ipcMain, Notification, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { flushSaves } from './flush'

// Il repository dei soli pacchetti (stesso di build.publish in package.json: tools/rilascio/controlla-rilascio.mjs lo controlla).
// Il repository del codice non c'entra più: diventerà privato.
const DOWNLOAD_PAGE = 'https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest'
const CHECK_EVERY_MS = 4 * 3600 * 1000

/**
 * Chi può solo avvisare, senza sostituirsi: la versione portatile di Windows (un file solo,
 * senza installazione), macOS (l'aggiornamento automatico chiede un'app firmata da uno
 * sviluppatore Apple) e Linux quando non gira da AppImage.
 */
const portable =
  Boolean(process.env['PORTABLE_EXECUTABLE_FILE']) || process.platform === 'darwin' || (process.platform === 'linux' && !process.env['APPIMAGE'])

let update: { version: string; ready: boolean } | null = null

async function apply(): Promise<void> {
  if (!update) return
  if (!update.ready) return void shell.openExternal(DOWNLOAD_PAGE)
  // Prima la partita su file, poi l'installazione: l'installer chiude il simulatore senza aspettare.
  await flushSaves()
  // Installa in silenzio nella stessa cartella e riapre il simulatore.
  autoUpdater.quitAndInstall(true, true)
}

function announce(version: string, ready: boolean): void {
  // Il controllo si ripete: la stessa versione si annuncia una volta sola.
  if (update?.version === version) return
  update = { version, ready }
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:changed', update)
  const notification = new Notification({
    title: `Mech Simulator ${version} è disponibile`,
    body: ready ? 'Già scaricato: si installa quando chiudi il simulatore, o subito con «Aggiorna» in alto.' : 'Fai clic per aprire la pagina di download.',
    silent: true
  })
  // Il clic non riavvia mai: potrebbe esserci una missione in corso.
  notification.on('click', () => {
    if (!ready) return void apply()
    const [win] = BrowserWindow.getAllWindows()
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  notification.show()
}

export function startUpdates(registra: (evento: string) => void): void {
  ipcMain.handle('update:get', () => update)
  ipcMain.handle('update:apply', apply)
  if (!app.isPackaged) return

  // Senza questo nome, uguale all'appId dell'installer, Windows non mostra le notifiche.
  app.setAppUserModelId('com.mechsimulator.app')
  autoUpdater.logger = null
  autoUpdater.autoDownload = !portable
  autoUpdater.autoInstallOnAppQuit = !portable
  if (portable) autoUpdater.on('update-available', ({ version }) => announce(version, false))
  autoUpdater.on('update-downloaded', ({ version }) => announce(version, true))
  // Senza rete il simulatore funziona lo stesso: l'errore va nel registro e si riprova al controllo dopo.
  // `checkForUpdates` che fallisce passa anche da qui, quindi il suo `catch` non scrive una seconda riga.
  autoUpdater.on('error', (errore) => registra(`[aggiornamenti] ${String(errore?.message ?? errore).slice(0, 500)}`))

  const check = (): void => void autoUpdater.checkForUpdates().catch(() => undefined)
  check()
  setInterval(check, CHECK_EVERY_MS)
}
