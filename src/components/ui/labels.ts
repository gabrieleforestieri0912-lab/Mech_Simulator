import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { titleCase } from '@/lib/format'
import type { ArmStyle, BayId, LegType, Part, WeaponClass } from '@/types/mecha'

/* Nomi leggibili per i valori che il catalogo conserva come identificatori. */

export const WEAPON_CLASS_LABEL: Record<WeaponClass, string> = {
  ballistic: 'balistica',
  missile: 'missili',
  melee: 'corpo a corpo',
  energy: 'energia'
}

export const LEG_TYPE_LABEL: Record<LegType, string> = {
  biped: 'bipede',
  quad: 'quadrupede',
  tracks: 'cingoli'
}

export const ARM_STYLE_LABEL: Record<ArmStyle, string> = {
  heavy: 'pesanti',
  medium: 'medie',
  light: 'leggere',
  brawler: 'da mischia'
}

/** Il ruolo appartiene alla baia, non alla build salvata: si legge sempre dal catalogo. */
export function bayRole(bayId: BayId): string {
  return DEFAULT_LOADOUTS[bayId].role
}

export function makerName(part: Part): string {
  return titleCase(part.manufacturer)
}
