import { BAY_IDS } from './bays'
import type { BayId, BayState, Loadout } from '@/types/mecha'

export const DEFAULT_LOADOUTS: Record<BayId, Loadout> = {
  1: {
    chassisId: 'chassis-aegis-7',
    legsId: 'legs-atlas-biped',
    armsId: 'arms-bulwark',
    reactorId: 'reactor-atlas-fusion',
    electronicsId: 'elx-aegis-fc3',
    weapons: {
      rightShoulder: 'wpn-railgun-mk9',
      leftShoulder: 'wpn-hydra-6',
      leftHand: 'wpn-reaper-blade',
      rightHand: 'wpn-plasma-lance'
    },
    paint: 'gunmetal',
    callsign: 'VALKYRIE',
    role: 'Assalto'
  },
  2: {
    chassisId: 'chassis-viper-9',
    legsId: 'legs-scout-biped',
    armsId: 'arms-seraph',
    reactorId: 'reactor-viper-cold',
    electronicsId: 'elx-kestrel-r2',
    weapons: {
      rightShoulder: 'wpn-helios-l2',
      rightHand: 'wpn-vulcan-v30',
      leftHand: 'wpn-reaper-blade'
    },
    paint: 'arctic',
    callsign: 'WRAITH',
    role: 'Ricognizione'
  },
  3: {
    chassisId: 'chassis-titan-3',
    legsId: 'legs-bastion-biped',
    armsId: 'arms-hydra',
    reactorId: 'reactor-helios-antimatter',
    electronicsId: 'elx-aegis-fc3',
    weapons: {
      leftShoulder: 'wpn-hydra-6',
      rightShoulder: 'wpn-quake-mortar',
      rightHand: 'wpn-marauder-40'
    },
    paint: 'olive',
    callsign: 'GOLIATH',
    role: 'Assedio'
  },
  4: {
    chassisId: 'chassis-nomad-4',
    legsId: 'legs-mk4-strider',
    armsId: 'arms-raptor',
    reactorId: 'reactor-nomad-cell',
    electronicsId: 'elx-sentry-s1',
    weapons: {
      leftShoulder: 'wpn-marauder-40',
      rightShoulder: 'wpn-vulcan-v30'
    },
    paint: 'desert',
    callsign: 'SENTINEL',
    role: 'Presidio'
  },
  5: {
    chassisId: 'chassis-viper-9',
    legsId: 'legs-ghost-biped',
    armsId: 'arms-bulwark',
    reactorId: 'reactor-atlas-fusion',
    electronicsId: 'elx-orbital-ew4',
    weapons: {
      leftShoulder: 'wpn-plasma-lance',
      rightShoulder: 'wpn-helios-l2',
      leftHand: 'wpn-reaper-blade'
    },
    paint: 'void',
    callsign: 'REVENANT',
    role: 'Sperimentale'
  },
  6: {
    chassisId: 'chassis-titan-citadel',
    legsId: 'legs-titan-biped',
    armsId: 'arms-titan-rampart',
    reactorId: 'reactor-titan-sunforge',
    electronicsId: 'elx-titan-bastion',
    weapons: {
      leftShoulder: 'wpn-titan-longbow',
      rightShoulder: 'wpn-titan-tremor',
      rightHand: 'wpn-titan-bulwark',
      leftHand: 'wpn-titan-cleaver'
    },
    paint: 'desert',
    callsign: 'LEVIATHAN',
    role: "Titan d'assedio"
  }
}

/**
 * Il REVENANT com'era di fabbrica fino alla 1.0: reattore da 7 MW e railgun, 5,6 MW di
 * deficit e gambe ferme. Chi lo ha ancora così nel salvataggio riceve quello nuovo.
 */
export function isStalledRevenant(loadout: Loadout): boolean {
  const { weapons } = loadout
  return (
    loadout.chassisId === 'chassis-viper-9' &&
    loadout.legsId === 'legs-ghost-biped' &&
    loadout.armsId === 'arms-bulwark' &&
    loadout.reactorId === 'reactor-viper-cold' &&
    weapons.leftShoulder === 'wpn-plasma-lance' &&
    weapons.rightShoulder === 'wpn-helios-l2' &&
    weapons.rightHand === 'wpn-railgun-mk9' &&
    weapons.leftHand === 'wpn-reaper-blade'
  )
}

export function createDefaultBays(): BayState[] {
  return BAY_IDS.map((id) => ({
    id,
    loadout: {
      ...DEFAULT_LOADOUTS[id],
      weapons: { ...DEFAULT_LOADOUTS[id].weapons }
    },
    testMode: false,
    engineOn: false,
    fireTick: 0,
    stressTick: 0,
    targetHp: 1000,
    targetHitTick: 0,
    lastEquip: null
  }))
}
