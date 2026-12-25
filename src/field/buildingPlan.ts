/* ============================================================================
 * Com'è fatto un palazzo
 * La pianta che il generatore della mappa tiene da parte per ogni palazzo: i muri
 * a pannelli con le loro altezze, il portone, gli infissi e gli impianti. Da qui
 * nascono i vani veri delle finestre di quando lo si guarda da vicino
 * (`components/3d/field/Buildings.tsx`) e i posti delle armi (`emplacements.ts`).
 * ========================================================================== */

/** Un tratto di muro in piedi: dove sta la sua faccia esterna, com'è girato, quanto è largo e alto. */
export interface WallPanel {
  x: number
  z: number
  alongX: boolean
  side: number
  width: number
  h: number
  color: string
}

/** Un modulo di `palazzi.glb` al suo posto; le scale sono quelle dell'oggetto, 1 = misura vera. */
export interface Fitting {
  kind: string
  x: number
  y: number
  z: number
  yaw: number
  scale?: [number, number, number]
}

export interface BuildingPlan {
  x: number
  z: number
  w: number
  d: number
  /** Altezza da intero, e quota del solaio in cima a ciò che resta. */
  full: number
  lowest: number
  tone: string
  trim: string
  panels: WallPanel[]
  /** Quanti solidi sono i suoi muri, se non uno per pannello. */
  walls?: number
  /** Quanti solidi di allestimento (i primi del palazzo) i moduli sostituiscono. */
  dress: number
  /** Coordinata del portone lungo il suo muro. */
  door: { alongX: boolean; side: number; along: number } | null
  fittings: Fitting[]
}

/** Una facciata intera: i pannelli dello stesso lato, in fila. */
export interface Wall {
  alongX: boolean
  side: number
  /** Quota della faccia esterna sull'asse che le sta di traverso. */
  face: number
  from: number
  to: number
  yaw: number
  panels: Array<{ from: number; to: number; h: number; color: string }>
}

/** Un vano di finestra: la colonna (un'unità di muro) e il piano. */
export interface Opening {
  cell: number
  row: number
}

/** Il vano dentro il modulo di facciata, com'è nella texture: bordi lungo il muro e in altezza. */
export const OPENING_FROM = 0.25
export const OPENING_TO = 0.75
export const SILL = 0.328
export const LINTEL = 0.789
/** Spessore dei muri, unità. */
export const WALL = 0.35
/** Muro pieno che resta fra un vano e lo spigolo del palazzo o la cima spezzata. */
const MARGIN = 0.2

export const yawOf = (alongX: boolean, side: number): number => (alongX ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2)

export function wallsOf(plan: Pick<BuildingPlan, 'panels'>): Wall[] {
  const walls: Wall[] = []
  for (const alongX of [true, false]) {
    for (const side of [-1, 1]) {
      const mine = plan.panels.filter((panel) => panel.alongX === alongX && panel.side === side)
      if (mine.length === 0) continue
      const panels = mine
        .map((panel) => {
          const at = alongX ? panel.x : panel.z
          return { from: at - panel.width / 2, to: at + panel.width / 2, h: panel.h, color: panel.color }
        })
        .sort((a, b) => a.from - b.from)
      walls.push({ alongX, side, face: alongX ? mine[0].z : mine[0].x, from: panels[0].from, to: panels[panels.length - 1].to, yaw: yawOf(alongX, side), panels })
    }
  }
  return walls
}

/** I vani di una facciata: solo dove il muro li contiene interi, e non dietro il portone. */
export function openingsOf(plan: Pick<BuildingPlan, 'door'>, wall: Wall): Opening[] {
  const openings: Opening[] = []
  const { door } = plan
  for (let cell = Math.floor(wall.from); cell < wall.to; cell += 1) {
    const [a, b] = [cell + OPENING_FROM, cell + OPENING_TO]
    if (a < wall.from + MARGIN || b > wall.to - MARGIN) continue
    const height = Math.min(...wall.panels.filter((panel) => panel.to > a && panel.from < b).map((panel) => panel.h))
    for (let row = 0; row + LINTEL + MARGIN / 2 < height; row += 1) {
      if (row === 0 && door && door.alongX === wall.alongX && door.side === wall.side && Math.abs(door.along - cell - 0.5) < 0.6) continue
      openings.push({ cell, row })
    }
  }
  return openings
}

/** Il punto della facciata a `along` sull'asse del muro, `out` unità verso la strada. */
export function onWall(wall: Wall, along: number, out = 0): { x: number; z: number } {
  const across = wall.face + wall.side * out
  return wall.alongX ? { x: along, z: across } : { x: across, z: along }
}
