import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { titleCase } from '@/lib/format'
import type { ArmStyle, BayId, LegType, Part, WeaponClass, WeaponPart } from '@/types/mecha'
import { weaponSize } from '@/data/partsCatalog'
import { magazineOf, reloadOf } from '@/field/fieldState'
import { formatDecimal, formatNumber } from '@/lib/format'
import { formatLength } from '@/lib/scale'

/* Nomi leggibili per i valori che il catalogo conserva come identificatori. */

export const WEAPON_CLASS_LABEL: Record<WeaponClass, string> = {
  ballistic: 'balistica',
  missile: 'missili',
  melee: 'corpo a corpo',
  energy: 'energia',
  shield: 'scudo'
}

/** Riassunto d'arma per le schede: taglia, cadenza, caricatore e ricarica, gittata. Lo scudo dice i suoi punti. */
export function weaponSummary(part: WeaponPart): string {
  const size = WEAPON_SIZE_LABEL[weaponSize(part)]
  if (part.weaponClass === 'shield') return `scudo ${size} · ${formatNumber(part.shield ?? 0)} punti`
  const salvo = part.salvo
    ? ` · salve da ${part.salvo}`
    : part.pellets
      ? ` · ${part.pellets} pallettoni`
      : part.cluster
        ? ` · grappolo da ${part.cluster.count}`
        : part.flame
          ? ' · getto di fiamme'
          : part.charge
            ? ` · carica ${formatDecimal(part.charge.time)} s`
            : ''
  return `${WEAPON_CLASS_LABEL[part.weaponClass]} ${size} · ${formatDecimal(part.rateOfFire)}/s${salvo} · caricatore ${magazineOf(part)}, ricarica ${formatDecimal(reloadOf(part))} s · ${formatLength(part.range)}`
}

const WEAPON_SIZE_LABEL = { light: 'leggera', medium: 'media', heavy: 'pesante' } as const

export const LEG_TYPE_LABEL: Record<LegType, string> = {
  biped: 'bipede',
  reverse: 'bipede a zampa inversa',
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
