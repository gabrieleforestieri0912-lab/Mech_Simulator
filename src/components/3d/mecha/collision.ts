import { interactionGroups } from '@react-three/rapier'

/* ============================================================================
 * Gruppi di collisione
 * Separano chi urta chi: le parti dello stesso mecha non si scontrano tra loro,
 * il recinto di sicurezza ferma il telaio ma lascia passare i colpi, e i raggi
 * di sospensioni e proiettili vedono solo ciò che li riguarda.
 * ========================================================================== */

const Layer = { world: 0, mech: 1, target: 2, fence: 3, projectile: 4, suspension: 5, mate: 6, prop: 7 } as const

/** Pavimento e piattaforme. */
export const WORLD_GROUPS = interactionGroups(Layer.world)
/**
 * Scafo, gambe e braccia del mecha in collaudo. Il filtro include i proiettili
 * perché i raggi dei colpi nemici lo devono trovare: Rapier controlla i gruppi
 * nei due sensi. I colpi del pilota non lo vedono comunque, perché il loro
 * filtro esclude il livello del mecha.
 */
export const MECH_GROUPS = interactionGroups(Layer.mech, [Layer.world, Layer.target, Layer.fence, Layer.projectile, Layer.mate, Layer.prop])
/**
 * Auto, chioschi, tralicci, casse e cisterne del campo: fermano il mech e nient'altro. I colpi e la
 * camera li attraversano come prima, e i raggi delle sospensioni non li vedono: il mech non ci sale
 * sopra come se fossero terreno. Il pilota a piedi urta contro gli stessi solidi con `solids.ts`.
 */
export const PROP_GROUPS = interactionGroups(Layer.prop, [Layer.mech])
export const TARGET_GROUPS = interactionGroups(Layer.target)
/**
 * Sagome del poligono in città: le vedono solo i colpi. Un pannello fisso fermerebbe di
 * colpo un mech di trenta tonnellate e lo butterebbe a terra; ci passa sopra e le abbatte.
 */
export const RANGE_TARGET_GROUPS = interactionGroups(Layer.target, [Layer.projectile])
/** Recinto invisibile attorno alla baia: esiste solo per il mecha. */
export const FENCE_GROUPS = interactionGroups(Layer.fence, [Layer.mech])

/** Mech dei compagni: fermano il mech del pilota e i colpi ostili, non quelli della squadra. */
export const MATE_GROUPS = interactionGroups(Layer.mate, [Layer.mech, Layer.projectile])

/** Filtri per i raggi (non sono collider: servono solo alle interrogazioni). */
export const PROJECTILE_QUERY = interactionGroups(Layer.projectile, [Layer.world, Layer.target])
/** Camera esterna: la fermano solo i muri, non gli ostili che passano. */
export const CAMERA_QUERY = interactionGroups(Layer.projectile, [Layer.world])
/** Colpi dei nemici: vedono il mondo e i mech della squadra, non gli altri nemici. */
export const ENEMY_PROJECTILE_QUERY = interactionGroups(Layer.projectile, [Layer.world, Layer.mech, Layer.mate])
export const SUSPENSION_QUERY = interactionGroups(Layer.suspension, [Layer.world, Layer.target])

/** Etichetta sul corpo rigido del bersaglio, letta quando un proiettile lo colpisce. */
export const TARGET_USER_DATA = { kind: 'target' } as const

export function isTargetBody(userData: unknown): boolean {
  return (userData as { kind?: string } | undefined)?.kind === TARGET_USER_DATA.kind
}
