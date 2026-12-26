import { BAY_IDS, START_BAY } from './bays'
import { RETIRED_WEAPONS } from './partsCatalog'
import type { BayId, BayState, Loadout } from '@/types/mecha'

export const DEFAULT_LOADOUTS: Record<BayId, Loadout> = {
  1: {
    chassisId: 'chassis-aegis-7',
    legsId: 'legs-atlas-biped',
    armsId: 'arms-bulwark',
    reactorId: 'reactor-atlas-fusion',
    electronicsId: 'elx-aegis-fc3',
    weapons: {
      rightShoulder: 'wpn-dardo-c11',
      leftShoulder: 'wpn-vortice-s3',
      leftHand: 'wpn-maglio-p8',
      rightHand: 'wpn-falco-m40'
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
      rightShoulder: 'wpn-falco-l20',
      rightHand: 'wpn-raffica-l12',
      leftHand: 'wpn-egida'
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
      leftShoulder: 'wpn-vortice-s3',
      rightShoulder: 'wpn-grandine-a9',
      rightHand: 'wpn-raffica-m24'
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
      leftShoulder: 'wpn-raffica-m24',
      rightShoulder: 'wpn-raffica-l12'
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
      leftShoulder: 'wpn-falco-m40',
      rightShoulder: 'wpn-falco-l20',
      leftHand: 'wpn-maglio-p8'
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
  // Le armi possono essere ancora quelle vecchie o già sostituite dal catalogo a caricatori.
  const weapons = Object.fromEntries(Object.entries(loadout.weapons).map(([mount, id]) => [mount, id ? (RETIRED_WEAPONS[id] ?? id) : id])) as Loadout['weapons']
  return (
    loadout.chassisId === 'chassis-viper-9' &&
    loadout.legsId === 'legs-ghost-biped' &&
    loadout.armsId === 'arms-bulwark' &&
    loadout.reactorId === 'reactor-viper-cold' &&
    weapons.leftShoulder === 'wpn-falco-m40' &&
    weapons.rightShoulder === 'wpn-falco-l20' &&
    weapons.rightHand === 'wpn-dardo-c11' &&
    weapons.leftHand === 'wpn-maglio-p8'
  )
}

/** Il mech con cui si comincia: il SENTINEL, di serie, senza avvisi e facile da guidare. */
const START_MECH: BayId = 4

/** Le baie di un'officina nuova: quelle di fabbrica, con il primo mech in quella al centro. */
export function startingBays(): BayState[] {
  const bays = createDefaultBays()
  const { loadout } = bays[START_MECH - 1]
  bays[START_BAY - 1].loadout = { ...loadout, weapons: { ...loadout.weapons } }
  return bays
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
