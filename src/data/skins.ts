import type { SkinId, Vec3 } from '@/types/mecha'
import type { LegKinematics } from '@/sim/legKinematics'
import generated from './skinRigs.json'

/* ============================================================================
 * Mech importati
 * Un modello 3D intero, tagliato nei pezzi rigidi del rig: scafo, cosce,
 * stinchi, garretti, piedi, spalle, armi da braccio e armi dorsali (vedi
 * `assets/models/CREDITS.md`). Qui stanno, in unità di progetto, le
 * articolazioni lette dal modello: il rig le usa al posto delle proporzioni
 * dei pezzi disegnati in codice, così le gambe si piegano dove si piega il
 * modello e i colpi partono dalle sue canne. Il lato destro del modello (+X)
 * è quello scritto; l'altro è il suo specchio.
 * ========================================================================== */

export interface SkinRig {
  /** Quota del fondo dello scafo, sulle gambe del modello: con altre gambe lo scafo sale o scende di conseguenza. */
  bottomY: number
  legs: {
    hipX: number
    kinematics: LegKinematics
    /** Caviglia a riposo davanti all'anca, punta e tallone della suola, z. */
    ankleZ: number
    toeZ: number
    heelZ: number
  }
  /**
   * Quattro zampe: per ogni gamba, nell'ordine del rig (0 davanti-sinistra, 1 davanti-destra, 2 dietro-sinistra,
   * 3 dietro-destra), dove sta l'anca e dove appoggia il piede (x, z) e le misure della sua catena. Ogni gamba ha i
   * suoi pezzi `thigh-q0`, `shin-q0`, `foot-q0`...: non hanno lato, perché davanti e dietro sono diverse.
   */
  quad?: Array<{ hip: [number, number]; foot: [number, number]; kinematics: LegKinematics }>
  quadFoot?: { length: number; width: number; toe: number; heel: number }
  /** Perno della spalla, nel sistema del mech. */
  shoulder: Vec3
  /**
   * Perno dell'arma da braccio rispetto alla spalla. Se il modello ha la sua arma (`gunMuzzle`, lunghezza
   * fino alla volata) è il pezzo `gun`; altrimenti l'arma montata è disegnata in codice su questo perno.
   */
  gun: Vec3
  gunMuzzle?: number
  /** Perno dell'arma dorsale e, se il modello ha il suo lanciatore, la volata rispetto al perno (pezzo `pod`). */
  pod: Vec3
  podMuzzle?: Vec3
}

/** I modelli tagliati da `tools/modelli` (`npm run install-skin`) scrivono le loro misure in `skinRigs.json`. */
const CUT = generated as unknown as Partial<Record<SkinId, SkinRig>>

export const SKINS = {
  ...CUT,
  // «Mech gameready» di Dmitriev Nikita (CC BY 4.0), ridotto a 0,354 unità per unità del modello.
  ironclad: {
    bottomY: 2.6,
    legs: {
      hipX: 0.936,
      kinematics: { thigh: 1.086, shin: 0.668, meta: 0.847, metaPitch: 0.931, ankleHeight: 0.471 },
      // Nel modello la caviglia sta 0,52 davanti all'anca: lì la gamba arriverebbe al limite a ogni
      // passo. Il piede si porta più sotto l'anca, con punta e tallone che lo seguono.
      ankleZ: 0.15,
      toeZ: 1.018,
      heelZ: -0.61
    },
    shoulder: [1.201, 3.451, 0.322],
    gun: [0.498, -0.432, 0.166],
    gunMuzzle: 1.982,
    pod: [1.112, 3.894, 0.312],
    podMuzzle: [0, 0.124, 1.274]
  }
} as Record<SkinId, SkinRig>

/** Il lato del modello su cui sta un pezzo: `p` per +X, `n` per −X. */
export function skinSide(side: number): 'p' | 'n' {
  return side > 0 ? 'p' : 'n'
}

/** Un punto del lato +X portato sul lato `side`. */
export function onSide([x, y, z]: Vec3, side: number): Vec3 {
  return [side * x, y, z]
}
