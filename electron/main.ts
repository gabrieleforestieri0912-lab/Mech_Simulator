import { app, BrowserWindow, ipcMain, Menu, net, screen, session, shell, type IpcMainInvokeEvent } from 'electron'
import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { elencaPartite, scriviPartita } from './fileSalvataggi'
import { flushSaves } from './flush'
import { indirizzoEsterno, PERMESSI_AMMESSI, scorciatoiaBloccata } from './guscio'
import { mittenteAmmesso } from './mittente'
import { GIORNI_PROVA, testoChiaveAccettabile, type StatoLicenza } from '../src/lib/licenza'
import { SERVER_RICHIESTE, indirizzoPosta, leggiRichiesta, type EsitoRichiesta } from '../src/lib/richiesta'
import { attivaChiave, statoCorrente } from './licenza'
import { scriviEventoPagina, scriviRegistro } from './registro'
import { decidiRipresa } from './ripresa'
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
/*
 * Ogni canale, compresi quelli registrati più sotto e in updates.ts, risponde solo alla pagina dell'app:
 * il controllo del mittente sta qui una volta sola, così un canale nuovo non può dimenticarlo.
 */
const registraCanale = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (canale: string, gestore: Parameters<typeof ipcMain.handle>[1]): void =>
  registraCanale(canale, (event: IpcMainInvokeEvent, ...args) => {
    if (!mittenteAmmesso(event)) throw new Error(`Canale ${canale}: mittente non ammesso`)
    return gestore(event, ...args)
  })

ipcMain.handle('display:get', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  const display = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()
  // Alcuni driver rispondono zero: meglio la frequenza più comune che nessuna.
  return { hz: Math.round(display.displayFrequency) || 60, unlocked }
})
ipcMain.handle('display:unlock', (_event, on: unknown) => (on === true ? writeFile(unlockPath, '') : rm(unlockPath, { force: true })))

/*
 * Schermo intero: `F11` e l'interruttore delle opzioni mandano lo stesso messaggio, che alterna.
 * Risponde con lo stato che la finestra avrà; i cambi veri (anche quelli fatti dal sistema) arrivano come evento.
 */
ipcMain.handle('finestra:schermo-intero', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win || win.isDestroyed()) return false
  const next = !win.isFullScreen()
  win.setFullScreen(next)
  return next
})
ipcMain.handle('finestra:schermo-intero-stato', (event) => BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false)

/* Partite salvate: un file JSON per partita nella cartella dati dell'app. */
const savesDir = (): string => join(app.getPath('userData'), 'partite')

function savePath(id: unknown): string {
  // L'id arriva dalla pagina: niente percorsi, solo un nome.
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new Error('Nome di partita non valido')
  return join(savesDir(), `${id}.json`)
}

ipcMain.handle('saves:list', () => elencaPartite(savesDir(), (evento) => registra(evento)))
ipcMain.handle('saves:write', async (_event, id: unknown, text: unknown) => {
  savePath(id)
  try {
    await scriviPartita(savesDir(), String(id), String(text))
  } catch (errore) {
    // Alla chiusura della finestra non c'è più nessuno che legga l'avviso: resta nel registro.
    registra(`Partita non salvata (${String(id)}): ${String(errore)}`)
    throw errore
  }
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

/** Richiesta di licenza: la manda il server, se c'è e risponde; altrimenti si apre il programma di posta con l'email già scritta. */
ipcMain.handle('licenza:richiedi', async (_event, dati: unknown): Promise<EsitoRichiesta> => {
  const richiesta = leggiRichiesta(dati)
  if (!richiesta) return 'errore'
  if (SERVER_RICHIESTE !== '') {
    try {
      const risposta = await net.fetch(SERVER_RICHIESTE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...richiesta, versione: app.getVersion() }),
        signal: AbortSignal.timeout(10_000)
      })
      if (risposta.ok) return 'inviata'
    } catch {
      // Senza rete o con il server fermo resta la posta.
    }
  }
  try {
    await shell.openExternal(indirizzoPosta(richiesta, app.getVersion()))
    return 'posta'
  } catch {
    return 'errore'
  }
})

/* Registro degli errori: `errori.log` nella cartella dati. Un errore nel registro stesso non deve mai fermare l'app. */
const registra = (evento: string): void => void scriviRegistro(app.getPath('userData'), evento, Date.now()).catch((errore) => console.error('Registro: scrittura non riuscita', errore))
ipcMain.handle('errori:scrivi', async (_event, testo: unknown) => {
  try {
    await scriviEventoPagina(app.getPath('userData'), testo, Date.now())
  } catch (errore) {
    console.error('Registro: scrittura non riuscita', errore)
  }
})

/** Pagina mostrata se la finestra si ferma due volte di fila: spiega, e «Riavvia il simulatore» lo chiede cambiando il titolo della pagina. La pagina è statica, senza script se non quel gesto, e il motivo passa da `escapeHtml`: il preload della finestra c'è, ma non viene usato. */
const TITOLO_RIAVVIO = 'mech-riavvia'
const escapeHtml = (testo: string): string => testo.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
function paginaErrore(motivo: string): string {
  const html = `<!doctype html><html lang="it"><meta charset="utf-8"><title>Mech Simulator</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0f0f10;color:#e8e8ea;font:15px/1.5 system-ui,sans-serif">
<main style="max-width:560px;padding:32px"><h1 style="font-size:22px;margin:0 0 12px">La finestra del simulatore si è fermata due volte</h1>
<p>Non riesco a rimetterla in piedi da solo. I tuoi salvataggi non sono stati toccati.</p>
<p style="color:#a1a1a6">Motivo: ${escapeHtml(motivo)}. Il dettaglio è nel file <b>errori.log</b> nella cartella dati dell'app.</p>
<p><button onclick="document.title='${TITOLO_RIAVVIO}'" style="padding:8px 16px;border:0;border-radius:6px;background:#e8e8ea;color:#0f0f10;font:600 15px system-ui,sans-serif;cursor:pointer">Riavvia il simulatore</button></p>
<p style="color:#85858b;font-size:13px">Se si ripete, chiudi tutto e riapri: poi leggi la sezione «Errori e registro» della guida alla risoluzione dei problemi.</p></main></body></html>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}

/**
 * Misura di partenza e minimo, mai più grandi dell'area di lavoro: a 1920 × 1080 con scala 150% restano circa 1280 × 672.
 * La larghezza minima è 1280 perché sotto l'interfaccia taglia la barra delle risorse e spezza i nomi dei mech.
 */
function misureFinestra(): { width: number; height: number; minWidth: number; minHeight: number } {
  const area = screen.getPrimaryDisplay().workAreaSize
  return {
    width: Math.min(1680, area.width),
    height: Math.min(960, area.height),
    minWidth: Math.min(1280, area.width),
    minHeight: Math.min(640, area.height)
  }
}

// Chiusura chiesta da «Esci» (Cmd+Q su macOS): il salvataggio la rimanda, poi va completata.
let inUscita = false
app.on('before-quit', () => {
  inUscita = true
})

function createWindow(): void {
  const win = new BrowserWindow({
    ...misureFinestra(),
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
      sandbox: true,
      // Strumenti di sviluppo solo con `npm run dev` e `npm start`.
      devTools: !app.isPackaged,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // I suoni partono anche prima del primo clic: è un'app locale, non una pagina web.
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  // Nell'app impacchettata una ricarica o uno zoom per sbaglio costerebbero la missione. F11 passa dalla pagina.
  if (app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (scorciatoiaBloccata(input)) event.preventDefault()
    })
  }

  win.once('ready-to-show', () => {
    win.show()
  })

  // L'interruttore delle opzioni segue la finestra, comunque sia entrata o uscita dallo schermo intero.
  const avvisaSchermoIntero = (attivo: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send('finestra:schermo-intero-cambiato', attivo)
  }
  win.on('enter-full-screen', () => avvisaSchermoIntero(true))
  win.on('leave-full-screen', () => avvisaSchermoIntero(false))

  // Prima di chiudere, la partita va su file: una volta sola, poi la finestra si chiude davvero.
  let flushed = false
  // Con la pagina di errore del crash non c'è nessuna partita da scrivere e nessuno risponderebbe: si chiude senza aspettare i 10 secondi.
  let paginaErroreAttiva = false
  win.on('close', (event) => {
    if (flushed || paginaErroreAttiva || win.webContents.isCrashed()) return
    event.preventDefault()
    flushed = true
    // Mentre carica una scena la pagina risponde anche dopo secondi: la finestra sparisce subito, il salvataggio finisce dietro.
    win.hide()
    // `close()` non riprenderebbe l'uscita annullata: su macOS il programma resterebbe nel Dock.
    void flushSaves().finally(() => (inUscita ? app.quit() : win.close()))
  })

  // Keep external links outside of the app shell.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const esterno = indirizzoEsterno(url)
    if (esterno) void shell.openExternal(esterno)
    return { action: 'deny' }
  })
  // Un file lasciato cadere sulla finestra la porterebbe via dall'app: si accetta solo la ricarica.
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })
  // Un caricamento riuscito che non è la pagina di errore (ricarica dopo un crash, avvio) la toglie.
  win.webContents.on('did-finish-load', () => {
    if (!win.webContents.getURL().startsWith('data:')) paginaErroreAttiva = false
  })
  // Il pulsante della pagina di errore: la pagina non parla con il processo principale, cambia solo il titolo.
  win.webContents.on('page-title-updated', (_event, titolo) => {
    if (titolo !== TITOLO_RIAVVIO) return
    app.relaunch()
    app.exit(0)
  })

  // La pagina si è fermata (memoria, driver grafico, errore interno): si scrive il motivo e si ricarica una volta;
  // se succede ancora entro un minuto, ricaricare di nuovo sarebbe un ciclo, e si mostra la spiegazione.
  const crash: number[] = []
  win.webContents.on('render-process-gone', (_event, dettagli) => {
    // Chiusura voluta (la pagina è uscita da sola): niente da riparare.
    if (dettagli.reason === 'clean-exit') return
    const ora = Date.now()
    const decisione = decidiRipresa(crash, ora)
    crash.push(ora)
    registra(`[principale] la pagina si è fermata: ${dettagli.reason} (codice ${dettagli.exitCode}); ${decisione === 'ricarica' ? 'ricarico la finestra' : 'secondo crash entro un minuto: mostro la pagina di errore'}`)
    if (win.isDestroyed()) return
    if (decisione === 'ricarica') win.webContents.reload()
    else {
      paginaErroreAttiva = true
      void win.loadURL(paginaErrore(dettagli.reason))
    }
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
  // Ogni permesso web è negato, tranne quelli che il programma usa.
  session.defaultSession.setPermissionRequestHandler((_contents, permesso, rispondi) => rispondi(PERMESSI_AMMESSI.has(permesso)))
  session.defaultSession.setPermissionCheckHandler((_contents, permesso) => PERMESSI_AMMESSI.has(permesso))
  // Senza menu non restano le sue scorciatoie (ricarica, zoom, strumenti). Su macOS servono «Esci», «Copia» e «Incolla».
  if (app.isPackaged) Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null)
  startUpdates(registra)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
