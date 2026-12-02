import { ALL_MOUNTS, MOUNT_LABELS, getMountPositions, resolveLoadout } from '@/data/partsCatalog'
import type { BuildStats, BuildWarning, Loadout, MountId, Vec3 } from '@/types/mecha'

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/**
 * Calcolo deterministico del progetto.
 * È una funzione pura: la UI la richiama con useMemo, il motore fisico usa gli
 * stessi numeri per decidere se il mecha è stabile o deve cadere.
 */
export function computeBuildStats(loadout: Loadout): BuildStats {
  const resolved = resolveLoadout(loadout)
  const { chassis, legs, arms, reactor } = resolved
  const weaponList = ALL_MOUNTS.map((id) => ({ id, weapon: resolved.weapons[id] })).filter(
    (entry) => Boolean(entry.weapon)
  )

  const baseParts = [chassis, legs, arms, reactor].filter(Boolean)
  const weaponWeight = weaponList.reduce((sum, entry) => sum + (entry.weapon?.weight ?? 0), 0)
  const totalWeight = baseParts.reduce((sum, part) => sum + (part?.weight ?? 0), 0) + weaponWeight

  const maxLoad = legs?.maxLoad ?? 0
  const loadRatio = maxLoad > 0 ? totalWeight / maxLoad : 1

  const powerOutput = reactor?.power ?? 0
  const consumers = [chassis, legs, arms, ...weaponList.map((entry) => entry.weapon)].filter(Boolean)
  const powerDraw = consumers.reduce((sum, part) => sum + Math.abs(part?.power ?? 0), 0)
  const powerBalance = powerOutput - powerDraw
  const powerDeficit = powerBalance < 0

  const totalArmor = baseParts.reduce((sum, part) => sum + (part?.armor ?? 0), 0) +
    weaponList.reduce((sum, entry) => sum + (entry.weapon?.armor ?? 0), 0)

  const totalRecoil = weaponList.reduce((sum, entry) => sum + (entry.weapon?.recoil ?? 0), 0)

  /* ----------------------------- Centro di massa ---------------------------- */
  const shoulderY = chassis?.silhouette.shoulderY ?? 3.6
  const mountPositions = getMountPositions(loadout)
  const samples: Array<{ weight: number; position: Vec3 }> = []

  if (chassis) samples.push({ weight: chassis.weight, position: [0, shoulderY - 0.55, 0] })
  if (legs) samples.push({ weight: legs.weight, position: [0, legs.hipHeight * 0.5, 0] })
  if (arms) samples.push({ weight: arms.weight, position: [0, shoulderY - arms.length * 0.55, 0] })
  if (reactor) samples.push({ weight: reactor.weight, position: [0, shoulderY - 0.35, -0.9] })
  for (const entry of weaponList) {
    if (!entry.weapon) continue
    samples.push({ weight: entry.weapon.weight, position: mountPositions[entry.id].position })
  }

  const weightSum = samples.reduce((sum, sample) => sum + sample.weight, 0) || 1
  const com: Vec3 = [0, 0, 0]
  for (const sample of samples) {
    com[0] += sample.weight * sample.position[0]
    com[1] += sample.weight * sample.position[1]
    com[2] += sample.weight * sample.position[2]
  }
  com[0] /= weightSum
  com[1] /= weightSum
  com[2] /= weightSum

  const supportWidth = legs?.supportWidth ?? 0.8
  const supportDepth = legs?.supportDepth ?? 0.8
  const lateralRatio = Math.abs(com[0]) / Math.max(0.4, supportWidth * 0.6)
  const foreRatio = Math.abs(com[2]) / Math.max(0.4, supportDepth * 0.75)
  const balance = clamp(100 - lateralRatio * 38 - foreRatio * 22, 0, 100)

  const factoryStability = legs?.stability ?? 35
  let stability = factoryStability * 0.72 + balance * 0.28
  if (loadRatio > 0.95) stability -= Math.min(60, (loadRatio - 0.95) * 130)
  if (powerDeficit) stability -= 8
  if (totalRecoil > 70) stability -= 4
  if (!legs) stability = 0
  stability = clamp(stability, 0, 100)

  const height = (legs?.hipHeight ?? 2.2) + (chassis?.silhouette.torso[1] ?? 1.6) + 1.05

  /* -------------------------------- Warning -------------------------------- */
  const warnings: BuildWarning[] = []
  if (loadRatio > 1) {
    warnings.push({
      id: 'overweight',
      severity: 'critical',
      message: `Sovraccarico: ${Math.round((loadRatio - 1) * 100)}% oltre il limite delle gambe. Rischio collasso in test.`
    })
  } else if (loadRatio > 0.9) {
    warnings.push({
      id: 'load-near',
      severity: 'warning',
      message: `Carico al ${Math.round(loadRatio * 100)}% del limite. Margine strutturale ridotto.`
    })
  }
  if (powerDeficit) {
    warnings.push({
      id: 'power-deficit',
      severity: 'critical',
      message: `Deficit energetico di ${Math.abs(powerBalance).toFixed(1)} MW. I sistemi entreranno in brownout.`
    })
  }
  if (balance < 55) {
    warnings.push({
      id: 'balance',
      severity: 'critical',
      message: `Baricentro fuori dall'impronta di appoggio (X ${com[0].toFixed(2)} m / Z ${com[2].toFixed(2)} m).`
    })
  } else if (balance < 72) {
    warnings.push({
      id: 'balance-warn',
      severity: 'warning',
      message: `Baricentro decentrato (X ${com[0].toFixed(2)} m). Stabilità ridotta.`
    })
  }
  if (!arms) {
    warnings.push({
      id: 'no-arms',
      severity: 'warning',
      message: 'Nessun manipolatore installato: i mount delle mani sono indisponibili.'
    })
  }
  if (totalRecoil > 70) {
    warnings.push({
      id: 'recoil',
      severity: 'warning',
      message: `Rinculo cumulato elevato (${totalRecoil.toFixed(0)} Ns): raffiche sostenute possono sbilanciare il telaio.`
    })
  }
  if (weaponList.length === 0) {
    warnings.push({ id: 'unarmed', severity: 'info', message: 'Configurazione non armata. Nessun carico bellico installato.' })
  }
  for (const entry of weaponList) {
    if (!entry.weapon) continue
    if (!mountPositions[entry.id].available) {
      warnings.push({
        id: `mount-${entry.id}`,
        severity: 'critical',
        message: `${MOUNT_LABELS[entry.id].label}: richiede braccia installate.`
      })
    }
    if (entry.weapon.weight > 2000 && (entry.id === 'leftShoulder' || entry.id === 'rightShoulder')) {
      const hardpoint = chassis?.hardpoints.find((hp) => hp.id === entry.id)
      if (hardpoint?.size === 'light') {
        warnings.push({
          id: `hardpoint-${entry.id}`,
          severity: 'warning',
          message: `${entry.weapon.name} supera la portata dell'hardpoint ${MOUNT_LABELS[entry.id].short}.`
        })
      }
    }
  }

  const mounts = ALL_MOUNTS.map((id: MountId) => ({
    id,
    label: MOUNT_LABELS[id].label,
    short: MOUNT_LABELS[id].short,
    available: mountPositions[id].available,
    weapon: resolved.weapons[id]
  }))

  return {
    totalWeight,
    maxLoad,
    loadRatio,
    powerDraw,
    powerOutput,
    powerBalance,
    totalArmor,
    totalRecoil,
    stability,
    balance,
    com,
    supportWidth,
    supportDepth,
    isOverweight: loadRatio > 1,
    powerDeficit,
    weaponCount: weaponList.length,
    height,
    warnings,
    mounts
  }
}

/** Soglia oltre la quale il motore fisico disabilita il controllo di assetto. */
export function isPhysicallyUnstable(stats: BuildStats): boolean {
  return stats.stability < 58 || stats.isOverweight || stats.balance < 58 || !stats.maxLoad
}
