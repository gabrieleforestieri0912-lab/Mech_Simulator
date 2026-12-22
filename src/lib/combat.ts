import { getMountAvailability, resolveLoadout } from '@/data/partsCatalog'
import type { BuildStats, Loadout, MountId, WeaponPart } from '@/types/mecha'
import { formatNumber } from './format'

/* ============================================================================
 * Qualità di combattimento
 * Sette voci da 0 a 100 che riassumono come si comporta un mecha in campo.
 * Derivano dai moduli e dalle cifre della build, non da valori inventati:
 * cambiando un'arma o le gambe le voci si muovono di conseguenza.
 * ========================================================================== */

export interface CombatRating {
  id: string
  label: string
  value: number
  /** La cifra da cui viene il voto, in parole. */
  basis: string
}

const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)))
const log = (value: number, full: number) => (100 * Math.log10(1 + value)) / Math.log10(1 + full)

const MOBILITY_BASE = { biped: 72, reverse: 84, quad: 52, tracks: 38 } as const
const LOCOMOTION = { biped: 'bipede', reverse: 'zampa inversa', quad: 'quadrupede', tracks: 'cingolato' } as const

export interface MountedWeapon {
  mount: MountId
  weapon: WeaponPart
}

export function mountedWeapons(loadout: Loadout): MountedWeapon[] {
  const resolved = resolveLoadout(loadout)
  const available = getMountAvailability(loadout)
  return (Object.keys(resolved.weapons) as MountId[])
    .filter((mount) => available[mount] && resolved.weapons[mount])
    .map((mount) => ({ mount, weapon: resolved.weapons[mount] as WeaponPart }))
}

/** Danno al secondo sostenuto da tutte le armi insieme. */
export function sustainedDps(loadout: Loadout): number {
  return mountedWeapons(loadout).reduce((sum, { weapon }) => sum + weapon.damage * weapon.rateOfFire, 0)
}

export function combatRatings(loadout: Loadout, stats: BuildStats): CombatRating[] {
  const resolved = resolveLoadout(loadout)
  const weapons = mountedWeapons(loadout)
  const dps = sustainedDps(loadout)
  const ranged = weapons.filter(({ weapon }) => weapon.weaponClass !== 'melee')
  const reach = ranged.reduce((max, { weapon }) => Math.max(max, weapon.range), 0)
  const legType = resolved.legs?.legType ?? 'biped'
  const mobility = MOBILITY_BASE[legType] * (1.15 - stats.loadRatio * 0.4) * (stats.powerDeficit ? 0.75 : 1)
  const supply = stats.powerDraw > 0 ? stats.powerOutput / stats.powerDraw : 1

  return [
    { id: 'firepower', label: 'Potenza di fuoco', value: clamp(log(dps, 6000)), basis: `${formatNumber(dps)} danni al secondo` },
    { id: 'reach', label: 'Gittata', value: clamp((reach / 480) * 100), basis: reach > 0 ? `${reach} m con l'arma più lunga` : 'nessuna arma a distanza' },
    { id: 'protection', label: 'Protezione', value: clamp(stats.totalArmor / 120), basis: `${formatNumber(stats.totalArmor)} punti di corazza` },
    { id: 'stability', label: 'Tenuta', value: clamp(stats.stability), basis: `si ribalta oltre ${Math.round(stats.tipAngle)}° di inclinazione` },
    { id: 'recoil', label: 'Controllo del rinculo', value: clamp(100 * (1 - stats.recoilTipRatio)), basis: `una salva vale il ${Math.round(stats.recoilTipRatio * 100)}% dell'impulso che lo ribalta` },
    { id: 'mobility', label: 'Mobilità', value: clamp(mobility), basis: `${LOCOMOTION[legType]}, carico al ${Math.round(stats.loadRatio * 100)}%` },
    { id: 'endurance', label: 'Autonomia', value: clamp(supply * 70 + (stats.powerDeficit ? 0 : 15)), basis: `${stats.powerOutput.toLocaleString('it-IT', { maximumFractionDigits: 1 })} GW prodotti per ${stats.powerDraw.toLocaleString('it-IT', { maximumFractionDigits: 1 })} assorbiti` }
  ]
}
