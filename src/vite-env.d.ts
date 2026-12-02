/// <reference types="vite/client" />

/**
 * Minimal bridge exposed by electron/preload.ts. In browser preview the object
 * is simply undefined, so every consumer must treat it as optional.
 */
export interface AegisHostInfo {
  platform: string
  versions: {
    electron: string
    chrome: string
    node: string
  }
}

declare global {
  interface Window {
    aegis?: AegisHostInfo
  }
}
