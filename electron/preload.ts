import { contextBridge, ipcRenderer } from 'electron'

/**
 * Minimal, safe bridge. The simulation is fully client-side: the renderer only
 * needs diagnostic metadata and the saved-game files from the host process.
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
    remove: (id: string) => ipcRenderer.invoke('saves:remove', id)
  }
})
