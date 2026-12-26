/// <reference types="vite/client" />

import type { StatoLicenza } from '@/lib/licenza'
import type { EsitoRichiesta, RichiestaLicenza } from '@/lib/richiesta'

/** Versione nuova: `ready` se è già scaricata e pronta da installare. */
export interface AppUpdate {
  version: string
  ready: boolean
}

/** Perché una chiave non è stata accettata: `scrittura` se è valida ma la licenza non si è potuta salvare. */
export type MotivoRifiuto = 'formato' | 'firma' | 'versione' | 'scrittura'

/** Risposta di `licenza.attiva`: lo stato nuovo, o il motivo del rifiuto. */
export type EsitoAttivazione = { ok: true; stato: StatoLicenza } | { ok: false; motivo: MotivoRifiuto }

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
    list: () => Promise<Array<{ id: string; text: string; illeggibile?: boolean }>>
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
  /** Schermo intero della finestra (`F11` e interruttore delle opzioni). */
  finestra: {
    /** Alterna lo schermo intero e risponde con lo stato che la finestra avrà. */
    schermoIntero: () => Promise<boolean>
    statoSchermoIntero: () => Promise<boolean>
    /** Avvisa a ogni cambio, anche quelli fatti dal sistema; restituisce la funzione che smette di ascoltare. */
    onSchermoIntero: (listener: (attivo: boolean) => void) => () => void
  }
  licenza: {
    stato: () => Promise<StatoLicenza>
    attiva: (testo: string) => Promise<EsitoAttivazione>
    richiedi: (richiesta: RichiestaLicenza) => Promise<EsitoRichiesta>
  }
  /** Registro degli errori `errori.log` nella cartella dati: la finestra manda una riga per evento. */
  errori: {
    scrivi: (testo: string) => Promise<void>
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
