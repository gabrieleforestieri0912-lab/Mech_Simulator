import type { BayId, BayState, Loadout } from '@/types/mecha'

export const DEFAULT_LOADOUTS: Record<BayId, Loadout> = {
  1: {
    chassisId: 'chassis-aegis-7',
    legsId: 'legs-atlas-biped',
    armsId: 'arms-bulwark',
    reactorId: 'reactor-atlas-fusion',
    weapons: {
      rightShoulder: 'wpn-railgun-mk9',
      leftShoulder: 'wpn-hydra-6',
      leftHand: 'wpn-reaper-blade',
      rightHand: 'wpn-plasma-lance'
    },
    paint: 'gunmetal',
    callsign: 'VALKYRIE',
    role: 'ASSAULT / LINE BREAKER'
  },
  2: {
    chassisId: 'chassis-viper-9',
    legsId: 'legs-scout-biped',
    armsId: 'arms-seraph',
    reactorId: 'reactor-viper-cold',
    weapons: {
      rightShoulder: 'wpn-helios-l2',
      rightHand: 'wpn-vulcan-v30',
      leftHand: 'wpn-reaper-blade'
    },
    paint: 'arctic',
    callsign: 'WRAITH',
    role: 'RECON / AMBUSH'
  },
  3: {
    chassisId: 'chassis-titan-3',
    legsId: 'legs-bastion-quad',
    armsId: 'arms-hydra',
    reactorId: 'reactor-helios-antimatter',
    weapons: {
      leftShoulder: 'wpn-hydra-6',
      rightShoulder: 'wpn-quake-mortar',
      rightHand: 'wpn-marauder-40'
    },
    paint: 'olive',
    callsign: 'GOLIATH',
    role: 'SIEGE / AREA DENIAL'
  },
  4: {
    chassisId: 'chassis-nomad-4',
    legsId: 'legs-mk4-tracks',
    armsId: 'arms-raptor',
    reactorId: 'reactor-nomad-cell',
    weapons: {
      leftShoulder: 'wpn-marauder-40',
      rightShoulder: 'wpn-vulcan-v30'
    },
    paint: 'desert',
    callsign: 'SENTINEL',
    role: 'GARRISON / PATROL'
  },
  5: {
    chassisId: 'chassis-viper-9',
    legsId: 'legs-atlas-biped',
    armsId: 'arms-bulwark',
    reactorId: 'reactor-viper-cold',
    weapons: {
      leftShoulder: 'wpn-plasma-lance',
      rightShoulder: 'wpn-helios-l2',
      rightHand: 'wpn-railgun-mk9',
      leftHand: 'wpn-reaper-blade'
    },
    paint: 'void',
    callsign: 'REVENANT',
    role: 'EXPERIMENTAL / OVERCLOCK'
  }
}

export function createDefaultBays(): BayState[] {
  return ([1, 2, 3, 4, 5] as BayId[]).map((id) => ({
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
