import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { mittenteAmmesso } from './mittente'

/** Quanto si aspetta la pagina prima di chiudere comunque: il caricamento di una missione la blocca per diversi secondi. */
const FLUSH_TIMEOUT_MS = 10_000
let flushTicket = 0

/**
 * Chiede alla pagina di scrivere la partita in corso nel suo file e aspetta la
 * risposta: si usa prima di chiudere la finestra e prima di installare un
 * aggiornamento, così i dati sono su disco anche se la chiusura viene troncata.
 */
export function flushSaves(): Promise<void> {
  const windows = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed())
  return Promise.all(
    windows.map(
      (win) =>
        new Promise<void>((resolve) => {
          const ticket = (flushTicket += 1)
          const done = (event: IpcMainEvent, answered: unknown): void => {
            if (answered !== ticket || !mittenteAmmesso(event)) return
            ipcMain.off('saves:flushed', done)
            clearTimeout(timer)
            resolve()
          }
          const timer = setTimeout(() => {
            ipcMain.off('saves:flushed', done)
            resolve()
          }, FLUSH_TIMEOUT_MS)
          ipcMain.on('saves:flushed', done)
          win.webContents.send('saves:flush', ticket)
        })
    )
  ).then(() => undefined)
}
