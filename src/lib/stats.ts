import { ALL_MOUNTS, MOUNT_LABELS, fitsMount, pairBan, resolveLoadout } from '@/data/partsCatalog'
import { formatDecimal } from '@/lib/format'
import { formatLength } from '@/lib/scale'
import { cycleMomentum } from '@/sim/ballistics'
import { buildMassModel, pitchInertiaAbout, summarizeMass } from '@/sim/massModel'
import { computeMechRig, powerBudget, type MechRig } from '@/sim/rig'
import { GRAVITY } from '@/sim/suspension'
import type { BuildStats, BuildWarning, Loadout, MountId, PartTier, ResolvedLoadout } from '@/types/mecha'

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
const toDegrees = (radians: number): number => (radians * 180) / Math.PI

/** Angolo di ribaltamento statico oltre il quale il telaio è considerato pienamente stabile. */
const FULL_STABILITY_TIP_ANGLE = 25
/** Sotto questo angolo basta un urto leggero per ribaltare il mecha. */
const MIN_SAFE_TIP_ANGLE = 6
/** Quota dell'impulso di ribaltamento oltre la quale il rinculo viene segnalato. */
const RECOIL_WARNING_RATIO = 0.6
const RECOIL_DANGER_RATIO = 0.9

interface StabilityAnalysis {
  balance: number
  tipAngle: number
  recoilTipRatio: number
}

/**
 * Stabilità statica e margine al rinculo.
 * - `tipAngle`: di quanto si può inclinare il telaio prima che il baricentro
 *   esca dal poligono di appoggio (verso il bordo più vicino).
 * - `recoilTipRatio`: velocità angolare impressa da un ciclo di fuoco completo,
 *   rapportata a quella che serve per portare il baricentro sopra i talloni.
 */
function analyseStability(rig: MechRig, resolved: ResolvedLoadout): StabilityAnalysis & { com: BuildStats['com'] } {
  const elements = buildMassModel(resolved, rig)
  const { mass, com } = summarizeMass(elements)
  const { minX, maxX, minZ, maxZ } = rig.support

  const marginX = Math.min(com[0] - minX, maxX - com[0])
  const marginZ = Math.min(com[2] - minZ, maxZ - com[2])
  const halfWidth = (maxX - minX) / 2
  const halfDepth = (maxZ - minZ) / 2
  const balance = clamp(Math.min(marginX / halfWidth, marginZ / halfDepth) * 100, 0, 100)
  const tipAngle = com[1] > 0 ? Math.max(0, toDegrees(Math.atan2(Math.min(marginX, marginZ), com[1]))) : 0

  // Il rinculo spinge all'indietro: il perno di ribaltamento è la linea dei talloni.
  const lever = com[2] - minZ
  let recoilTipRatio = 0
  if (mass > 0 && lever > 0) {
    const inertia = pitchInertiaAbout(elements, 0, minZ)
    const barrier = mass * GRAVITY * (Math.hypot(com[1], lever) - com[1])
    const tipRate = Math.sqrt((2 * barrier) / inertia)
    const angularMomentum = ALL_MOUNTS.reduce((sum, mount) => {
      const weapon = resolved.weapons[mount]
      if (!weapon || !rig.mounts[mount].available) return sum
      return sum + cycleMomentum(weapon) * rig.mounts[mount].position[1]
    }, 0)
    recoilTipRatio = tipRate > 0 ? angularMomentum / inertia / tipRate : 0
  } else if (mass > 0) {
    recoilTipRatio = Number.POSITIVE_INFINITY
  }

  return { com, balance, tipAngle, recoilTipRatio }
}

const TIER_RANK: Record<PartTier, number> = { I: 1, II: 2, III: 3, IV: 4 }

/**
 * Livello della build, da 1 a 4: la media dei tier dei moduli montati.
 * Un solo pezzo di tier alto non basta ad alzarlo.
 */
export function computeBuildLevel(loadout: Loadout): number {
  const resolved = resolveLoadout(loadout)
  const parts = [resolved.chassis, resolved.legs, resolved.arms, resolved.reactor, resolved.electronics, ...Object.values(resolved.weapons)]
  const ranks = parts.flatMap((part) => (part ? [TIER_RANK[part.tier]] : []))
  if (ranks.length === 0) return 1
  return Math.round(ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length)
}

/**
 * Calcolo deterministico del progetto.
 * È una funzione pura: la UI la richiama con useMemo, il motore fisico usa lo
 * stesso rig e le stesse masse, quindi i numeri mostrati sono quelli simulati.
 */
export function computeBuildStats(loadout: Loadout): BuildStats {
  const resolved = resolveLoadout(loadout)
  const rig = computeMechRig(loadout, resolved)
  const { chassis, legs, arms, reactor } = resolved
  const weapons = ALL_MOUNTS.flatMap((id) => {
    const weapon = resolved.weapons[id]
    return weapon ? [{ id, weapon }] : []
  })
  const parts = [chassis, legs, arms, reactor, resolved.electronics, ...weapons.map((entry) => entry.weapon)]

  const totalWeight = rig.totalMass
  const maxLoad = legs?.maxLoad ?? 0
  const loadRatio = maxLoad > 0 ? totalWeight / maxLoad : 1

  const power = powerBudget(resolved)
  const powerBalance = power.output - power.draw
  const powerDeficit = powerBalance < 0

  const totalArmor = parts.reduce((sum, part) => sum + (part?.armor ?? 0), 0)
  const totalRecoil = weapons.reduce((sum, entry) => sum + cycleMomentum(entry.weapon), 0)

  const { com, balance, tipAngle, recoilTipRatio } = analyseStability(rig, resolved)
  const bottomedOut = rig.suspension?.bottomedOut ?? false

  let stability = (legs?.stability ?? 0) * 0.55 + Math.min(1, tipAngle / FULL_STABILITY_TIP_ANGLE) * 45
  if (loadRatio > 0.95) stability -= Math.min(60, (loadRatio - 0.95) * 130)
  if (powerDeficit) stability -= 8
  if (recoilTipRatio > RECOIL_WARNING_RATIO) stability -= Math.min(20, (recoilTipRatio - RECOIL_WARNING_RATIO) * 40)
  if (!legs) stability = 0
  stability = clamp(stability, 0, 100)

  /* -------------------------------- Warning -------------------------------- */
  const warnings: BuildWarning[] = []
  if (loadRatio > 1) {
    warnings.push({
      id: 'overweight',
      severity: 'critical',
      message: `Sovraccarico del ${Math.round((loadRatio - 1) * 100)}% oltre il limite delle gambe, sospensioni a fine corsa`
    })
  } else if (loadRatio > 0.9) {
    warnings.push({
      id: 'load-near',
      severity: 'warning',
      message: `Carico al ${Math.round(loadRatio * 100)}% del limite delle gambe`
    })
  }
  // Un mech salvato o consegnato con una coppia che l'arsenale ora vieta: si può usare, ma si avverte.
  const banned = pairBan(loadout.chassisId, loadout.legsId)
  if (banned) warnings.push({ id: 'unstable-pair', severity: 'critical', message: banned })
  if (powerDeficit) {
    warnings.push({
      id: 'power-deficit',
      severity: 'critical',
      message: `Deficit di ${formatDecimal(Math.abs(powerBalance))} MW, gambe sottoalimentate`
    })
  }
  if (tipAngle < MIN_SAFE_TIP_ANGLE) {
    warnings.push({
      id: 'balance',
      severity: 'critical',
      message: `Baricentro al limite dell'appoggio (X ${formatLength(com[0])}, Z ${formatLength(com[2])}), ribaltamento a ${tipAngle.toFixed(0)}°`
    })
  } else if (balance < 72) {
    warnings.push({
      id: 'balance-warn',
      severity: 'warning',
      message: `Baricentro decentrato (X ${formatLength(com[0])}, Z ${formatLength(com[2])})`
    })
  }
  if (!arms) {
    warnings.push({
      id: 'no-arms',
      severity: 'warning',
      message: 'Senza braccia i due attacchi sulle braccia non sono disponibili'
    })
  }
  if (recoilTipRatio > RECOIL_WARNING_RATIO) {
    warnings.push({
      id: 'recoil',
      severity: recoilTipRatio > RECOIL_DANGER_RATIO ? 'critical' : 'warning',
      message: `Rinculo di ${formatDecimal(totalRecoil / 1000)} MN·s, il ${Math.round(recoilTipRatio * 100)}% dell'impulso che ribalta il telaio`
    })
  }
  if (weapons.length === 0) {
    warnings.push({ id: 'unarmed', severity: 'info', message: 'Nessuna arma installata' })
  }
  for (const { id, weapon } of weapons) {
    if (!rig.mounts[id].available) {
      warnings.push({
        id: `mount-${id}`,
        severity: 'critical',
        message: `${MOUNT_LABELS[id].label}: servono le braccia`
      })
    }
    if (!fitsMount(loadout, id, weapon)) {
      warnings.push({
        id: `hardpoint-${id}`,
        severity: 'critical',
        message: `${weapon.name} è troppo grande per l'attacco: ${MOUNT_LABELS[id].label.toLowerCase()}`
      })
    }
  }

  const mounts = ALL_MOUNTS.map((id: MountId) => ({
    id,
    label: MOUNT_LABELS[id].label,
    short: MOUNT_LABELS[id].short,
    available: rig.mounts[id].available,
    weapon: resolved.weapons[id]
  }))

  return {
    totalWeight,
    maxLoad,
    loadRatio,
    powerDraw: power.draw,
    powerOutput: power.output,
    powerBalance,
    totalArmor,
    totalRecoil,
    stability,
    balance,
    com,
    tipAngle,
    recoilTipRatio,
    rideSag: rig.suspension?.staticSag ?? 0,
    bottomedOut,
    isOverweight: loadRatio > 1,
    powerDeficit,
    weaponCount: weapons.length,
    height: rig.height,
    warnings,
    mounts
  }
}

/**
 * Previsione di rischio mostrata prima del collaudo. Non pilota la simulazione:
 * il mecha cade solo se la fisica lo fa cadere. Qui si segnalano le build per
 * cui è probabile (sospensioni esaurite, appoggio insufficiente, rinculo oltre
 * il margine di ribaltamento).
 */
export function isPhysicallyUnstable(stats: BuildStats): boolean {
  return (
    !stats.maxLoad ||
    stats.isOverweight ||
    stats.bottomedOut ||
    stats.tipAngle < MIN_SAFE_TIP_ANGLE ||
    stats.recoilTipRatio > RECOIL_DANGER_RATIO
  )
}
