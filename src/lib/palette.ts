import type { PaintDefinition, PaintScheme } from '@/types/mecha'

/**
 * Palette industriali. Ogni livrea ricalcola i materiali PBR dei pezzi:
 * non ci sono texture esterne, quindi la coerenza cromatica nasce da qui.
 */
export const PAINT_SCHEMES: Record<PaintScheme, PaintDefinition> = {
  gunmetal: {
    id: 'gunmetal',
    name: 'GUNMETAL / TACTICAL',
    primary: '#46505a',
    secondary: '#232a31',
    dark: '#10151a',
    accent: '#f2a33c',
    glow: '#67e8f9',
    roughness: 0.34,
    metalness: 0.88
  },
  arctic: {
    id: 'arctic',
    name: 'ARCTIC / WHITEOUT',
    primary: '#9aa9b4',
    secondary: '#4f606c',
    dark: '#1b262e',
    accent: '#38bdf8',
    glow: '#a5f3fc',
    roughness: 0.42,
    metalness: 0.72
  },
  crimson: {
    id: 'crimson',
    name: 'CRIMSON / STRIKE',
    primary: '#7a2b2b',
    secondary: '#3b1717',
    dark: '#170b0b',
    accent: '#f59e0b',
    glow: '#fb7185',
    roughness: 0.38,
    metalness: 0.8
  },
  olive: {
    id: 'olive',
    name: 'OLIVE / SIEGE',
    primary: '#55603c',
    secondary: '#2d3522',
    dark: '#141910',
    accent: '#facc15',
    glow: '#bef264',
    roughness: 0.55,
    metalness: 0.62
  },
  void: {
    id: 'void',
    name: 'VOID / BLACK OPS',
    primary: '#252a33',
    secondary: '#12161c',
    dark: '#050709',
    accent: '#a78bfa',
    glow: '#c084fc',
    roughness: 0.3,
    metalness: 0.92
  },
  desert: {
    id: 'desert',
    name: 'DESERT / DUNE',
    primary: '#9c7b4d',
    secondary: '#5c4728',
    dark: '#241b0e',
    accent: '#2dd4bf',
    glow: '#5eead4',
    roughness: 0.5,
    metalness: 0.66
  }
}

export function getPalette(id: PaintScheme): PaintDefinition {
  return PAINT_SCHEMES[id] ?? PAINT_SCHEMES.gunmetal
}
