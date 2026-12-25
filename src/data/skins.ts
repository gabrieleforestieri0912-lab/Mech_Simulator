import type { SkinId, Vec3 } from '@/types/mecha'
import type { LegKinematics } from '@/sim/legKinematics'
import generated from './skinRigs.json'
import storici from './skinRigsStorici.json'

/* ============================================================================
 * Modelli dei mech
 * Originali del progetto (`tools/modelli/blender/`), divisi nei pezzi rigidi del
 * rig: scafo, cosce, stinchi, garretti, piedi e spalle. Le armi sono quelle
 * montate, appese ai perni. I modelli `-storico` sono quelli di terzi usati fino alla
 * 1.12.0, venduti solo nel catalogo dei mech: hanno le loro armi, `gun` e `pod`. Qui stanno, in unità di progetto, le
 * articolazioni lette dal modello: il rig le usa al posto delle proporzioni
 * dei pezzi disegnati in codice, così le gambe si piegano dove si piega il
 * modello. Il lato destro del modello (+X)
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
  /** Perno dell'arma da braccio rispetto alla spalla. `gunMuzzle`: il modello ha la sua arma (pezzo `gun`), lunga tanto fino alla volata. */
  gun: Vec3
  gunMuzzle?: number
  /** Perno dell'arma dorsale. `podMuzzle`: il modello ha il suo lanciatore (pezzo `pod`), con la volata lì. */
  pod: Vec3
  podMuzzle?: Vec3
}

export const SKINS = { ...generated, ...storici } as unknown as Record<SkinId, SkinRig>

/** Il lato del modello su cui sta un pezzo: `p` per +X, `n` per −X. */
export function skinSide(side: number): 'p' | 'n' {
  return side > 0 ? 'p' : 'n'
}

/** Un punto del lato +X portato sul lato `side`. */
export function onSide([x, y, z]: Vec3, side: number): Vec3 {
  return [side * x, y, z]
}
