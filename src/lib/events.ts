import type { ImpactEvent, ProjectileEvent, Vec3, WeaponPart } from '@/types/mecha'

/* ============================================================================
 * Bus di eventi della simulazione
 * Collegano chi produce eventi (armi, impatti) a chi li consuma (proiettili,
 * effetti, camera) senza passare dallo store a ogni frame.
 * ========================================================================== */

type Listener<T> = (payload: T) => void

export function createEmitter<T>() {
  const listeners = new Set<Listener<T>>()
  return {
    on(listener: Listener<T>): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit(payload: T): void {
      for (const listener of listeners) listener(payload)
    }
  }
}

/** Un proiettile lascia la volata. */
export const fireBus = createEmitter<ProjectileEvent>()
/** Qualcosa ha colpito qualcos'altro: scintille ed eventuale onda d'urto. */
export const impactBus = createEmitter<ImpactEvent>()
/** Intensità 0-1 dello scuotimento da trasmettere alla regia. */
export const shakeBus = createEmitter<number>()
/** Nome della volata che ha appena sparato: l'arma anima vampa e rinculo della canna. */
export const shotBus = createEmitter<string>()
/** Un piede tocca terra: posizione del telaio e massa del mecha in tonnellate. */
export const stepBus = createEmitter<{ position: Vec3; tons: number }>()
/** Il telaio è crollato a terra. */
export const fallBus = createEmitter<{ position: Vec3; tons: number }>()
/** Un'arma si è staccata da un mech: dove, quale, a che scala, dove guardava lui e il nome del suo gruppo nel modello. */
export const ejectBus = createEmitter<{ position: Vec3; weapon: WeaponPart; scale: number; heading: number; slot: string }>()
/** Un'esplosione o un crollo: punto, energia (0-1+) e se lancia macerie di cemento. */
export const blastBus = createEmitter<{ position: Vec3; power: number; rubble: boolean; sound: 'explosion' | 'crush' | 'collapse' }>()

/** Scintille di un circuito che scarica: piccole, bianco-azzurre, senza danno. */
export const sparkBus = createEmitter<{ position: Vec3; color: string; size: number }>()
