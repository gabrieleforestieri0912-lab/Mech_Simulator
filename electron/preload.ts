import { contextBridge } from 'electron'

/**
 * Minimal, safe bridge. The simulation is fully client-side, so the renderer
 * only needs diagnostic metadata from the host process.
 */
contextBridge.exposeInMainWorld('aegis', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  }
})
