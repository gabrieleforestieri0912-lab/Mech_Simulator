import { app, BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { paginaDellApp } from './guscio'

/** Il messaggio viene dalla pagina dell'app: il riquadro principale di una nostra finestra, al suo indirizzo. */
export function mittenteAmmesso(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const riquadro = event.senderFrame
  if (!riquadro || riquadro.parent !== null || !BrowserWindow.fromWebContents(event.sender)) return false
  const sviluppo = process.env['ELECTRON_RENDERER_URL']
  // Il server di sviluppo vale solo per l'app non impacchettata: la variabile d'ambiente nel pacchetto non conta.
  return paginaDellApp(riquadro.url, join(__dirname, '../renderer/index.html'), app.isPackaged ? undefined : sviluppo)
}
