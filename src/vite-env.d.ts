/// <reference types="vite/client" />

/** Versione nuova: `ready` se è già scaricata e pronta da installare. */
export interface AppUpdate {
  version: string
  ready: boolean
}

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
  /** Partite salvate come file nella cartella dell'app. */
  saves: {
    list: () => Promise<Array<{ id: string; text: string }>>
    write: (id: string, text: string) => Promise<void>
    remove: (id: string) => Promise<void>
    /** L'app sta per chiudersi o installare un aggiornamento: scrivere la partita e rispondere. */
    onFlush: (flush: () => Promise<void>) => () => void
  }
  display: {
    /** Frequenza dello schermo su cui sta la finestra, e se l'app è partita senza aspettarlo. */
    get: () => Promise<{ hz: number; unlocked: boolean }>
    /** Al prossimo avvio l'app aspetta o no lo schermo. */
    unlock: (on: boolean) => Promise<void>
  }
  update: {
    get: () => Promise<AppUpdate | null>
    apply: () => Promise<void>
    onChange: (listener: (update: AppUpdate) => void) => () => void
  }
}

declare global {
  /** Versione dell'app, dal package.json: i collaboratori devono avere la stessa. */
  const __APP_VERSION__: string
  interface Window {
    aegis?: AegisHostInfo
  }
}
