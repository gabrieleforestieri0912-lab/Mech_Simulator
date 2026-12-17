import type { PaintDefinition, PaintScheme } from '@/types/mecha'

/**
 * Livree. Sono vernici opache da officina: colore pieno, poco metallo, e una
 * sola tinta di marcatura, spenta come la vernice militare vera. I materiali dei pezzi si ricavano da qui.
 */
export const PAINT_SCHEMES: Record<PaintScheme, PaintDefinition> = {
  gunmetal: {
    id: 'gunmetal',
    name: 'Grigio canna di fucile',
    primary: '#5b636a',
    secondary: '#353b40',
    dark: '#17191c',
    accent: '#a98a3c',
    lens: '#cfe3ea',
    roughness: 0.55,
    metalness: 0.3
  },
  arctic: {
    id: 'arctic',
    name: 'Bianco artico',
    primary: '#b8bfc2',
    secondary: '#6b757b',
    dark: '#20262a',
    accent: '#8c4630',
    lens: '#cfe3ea',
    roughness: 0.6,
    metalness: 0.15
  },
  crimson: {
    id: 'crimson',
    name: 'Rosso ossido',
    primary: '#84342a',
    secondary: '#43221d',
    dark: '#171010',
    accent: '#d6d0c2',
    lens: '#f0d9b0',
    roughness: 0.58,
    metalness: 0.2
  },
  olive: {
    id: 'olive',
    name: 'Verde oliva',
    primary: '#5e6944',
    secondary: '#373e2b',
    dark: '#161912',
    accent: '#bdb6a2',
    lens: '#f0d9b0',
    roughness: 0.66,
    metalness: 0.12
  },
  void: {
    id: 'void',
    name: 'Nero opaco',
    primary: '#2c2f34',
    secondary: '#191b1e',
    dark: '#08090a',
    accent: '#8d939a',
    lens: '#e9b0a0',
    roughness: 0.5,
    metalness: 0.3
  },
  desert: {
    id: 'desert',
    name: 'Sabbia',
    primary: '#a68859',
    secondary: '#695539',
    dark: '#272017',
    accent: '#3d4a3b',
    lens: '#f0d9b0',
    roughness: 0.68,
    metalness: 0.1
  }
}

export function getPalette(id: PaintScheme): PaintDefinition {
  return PAINT_SCHEMES[id] ?? PAINT_SCHEMES.gunmetal
}

/* -------------------------------------------------------------------------- */
/* Finiture delle armi                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Le armi arrivano dal fabbricante con la loro finitura e non si riverniciano
 * con il mech: brunitura, cerakote, ceramica. Si riconoscono a colpo d'occhio
 * su qualunque livrea.
 */
export const WEAPON_FINISHES: Record<string, PaintDefinition> = {
  graphite: { id: 'w-graphite', name: 'Grafite brunita', primary: '#33383d', secondary: '#202428', dark: '#0e1012', accent: '#c9a24a', lens: '#cfe3ea', roughness: 0.4, metalness: 0.55 },
  coldGrey: { id: 'w-cold-grey', name: 'Grigio freddo', primary: '#737b80', secondary: '#4a5156', dark: '#15181a', accent: '#4f86a6', lens: '#cfe3ea', roughness: 0.45, metalness: 0.45 },
  oliveDrab: { id: 'w-olive-drab', name: 'Verde militare', primary: '#4d5233', secondary: '#2f3220', dark: '#111209', accent: '#d8d2c2', lens: '#f0d9b0', roughness: 0.7, metalness: 0.1 },
  ceramic: { id: 'w-ceramic', name: 'Ceramica bianca', primary: '#c9ccca', secondary: '#7e8487', dark: '#1d2124', accent: '#3d7fb0', lens: '#cfe3ea', roughness: 0.35, metalness: 0.05 },
  heatBlued: { id: 'w-heat-blued', name: 'Acciaio azzurrato', primary: '#2b3240', secondary: '#1a1f28', dark: '#0b0d11', accent: '#b07a3a', lens: '#f0d9b0', roughness: 0.32, metalness: 0.75 },
  tan: { id: 'w-tan', name: 'Cerakote sabbia', primary: '#8f7a55', secondary: '#5b4d35', dark: '#1e1a12', accent: '#2f2f2c', lens: '#f0d9b0', roughness: 0.62, metalness: 0.12 }
}

const WEAPON_FINISH_OF: Record<string, keyof typeof WEAPON_FINISHES> = {
  'wpn-raffica-l12': 'coldGrey',
  'wpn-falco-l20': 'graphite',
  'wpn-vortice-s3': 'oliveDrab',
  'wpn-rovo-r4': 'tan',
  'wpn-grandine-a9': 'oliveDrab',
  'wpn-egida': 'ceramic',
  'wpn-raffica-m24': 'coldGrey',
  'wpn-falco-m40': 'graphite',
  'wpn-maglio-p8': 'heatBlued',
  'wpn-dardo-c11': 'graphite',
  'wpn-titan-longbow': 'graphite',
  'wpn-titan-tremor': 'tan',
  'wpn-titan-thresher': 'coldGrey',
  'wpn-titan-bulwark': 'oliveDrab',
  'wpn-titan-sunspear': 'ceramic',
  'wpn-titan-cleaver': 'heatBlued'
}

/** La finitura di fabbrica di un'arma. */
export function weaponFinish(weaponId: string): PaintDefinition {
  return WEAPON_FINISHES[WEAPON_FINISH_OF[weaponId] ?? 'graphite']
}
