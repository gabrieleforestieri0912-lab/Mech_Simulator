import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'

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

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1680,
    height: 960,
    minWidth: 1280,
    minHeight: 760,
    show: false,
    backgroundColor: '#05080a',
    title: 'AEGIS FOUNDRY // MECHBAY CONTROL',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  // Keep external links outside of the app shell.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
