import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

/**
 * Minimal, safe bridge. The simulation is fully client-side: the renderer only
 * needs diagnostic metadata, the save files and app updates from the host process.
 */
contextBridge.exposeInMainWorld('aegis', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  },
  saves: {
    list: () => ipcRenderer.invoke('saves:list'),
    write: (id: string, text: string) => ipcRenderer.invoke('saves:write', id, text),
    remove: (id: string) => ipcRenderer.invoke('saves:remove', id),
    onFlush: (flush: () => Promise<void>) => {
      const handler = (_event: IpcRendererEvent, ticket: number): void => {
        void flush().finally(() => ipcRenderer.send('saves:flushed', ticket))
      }
      ipcRenderer.on('saves:flush', handler)
      return () => void ipcRenderer.off('saves:flush', handler)
    }
  },
  display: {
    get: () => ipcRenderer.invoke('display:get'),
    unlock: (on: boolean) => ipcRenderer.invoke('display:unlock', on)
  },
  finestra: {
    schermoIntero: () => ipcRenderer.invoke('finestra:schermo-intero'),
    statoSchermoIntero: () => ipcRenderer.invoke('finestra:schermo-intero-stato'),
    onSchermoIntero: (listener: (attivo: boolean) => void) => {
      const handler = (_event: IpcRendererEvent, attivo: boolean): void => listener(attivo)
      ipcRenderer.on('finestra:schermo-intero-cambiato', handler)
      return () => void ipcRenderer.off('finestra:schermo-intero-cambiato', handler)
    }
  },
  licenza: {
    stato: () => ipcRenderer.invoke('licenza:stato'),
    attiva: (testo: string) => ipcRenderer.invoke('licenza:attiva', testo),
    richiedi: (richiesta: unknown) => ipcRenderer.invoke('licenza:richiedi', richiesta)
  },
  errori: {
    scrivi: (testo: string) => ipcRenderer.invoke('errori:scrivi', testo)
  },
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    apply: () => ipcRenderer.invoke('update:apply'),
    onChange: (listener: (update: unknown) => void) => {
      const handler = (_event: IpcRendererEvent, update: unknown): void => listener(update)
      ipcRenderer.on('update:changed', handler)
      return () => void ipcRenderer.off('update:changed', handler)
    }
  }
})
