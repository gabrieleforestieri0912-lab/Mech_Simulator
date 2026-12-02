import type {
  ArmsPart,
  ChassisPart,
  HardpointDef,
  LegsPart,
  Loadout,
  MountId,
  Part,
  PartCategory,
  ReactorPart,
  ResolvedLoadout,
  WeaponPart
} from '@/types/mecha'

/* ============================================================================
 * ARSENALE AEGIS — catalogo tipizzato
 * Ogni categoria dispone di più varianti con massa, potenza, corazza e
 * prestazioni reali. I valori alimentano sia la UI sia la simulazione fisica.
 * ========================================================================== */

function shoulderHardpoints(x: number, y: number, accepts: PartCategory[], size: HardpointDef['size']): HardpointDef[] {
  return [
    {
      id: 'leftShoulder',
      label: 'SPALLA SINISTRA',
      position: [-x, y, 0.02],
      rotation: [0, 0, 0],
      accepts,
      size
    },
    {
      id: 'rightShoulder',
      label: 'SPALLA DESTRA',
      position: [x, y, 0.02],
      rotation: [0, 0, 0],
      accepts,
      size
    }
  ]
}

/* -------------------------------------------------------------------------- */
/* CHASSIS / TORSO                                                            */
/* -------------------------------------------------------------------------- */

export const CHASSIS_PARTS: ChassisPart[] = [
  {
    id: 'chassis-aegis-7',
    name: 'AEGIS-7 BASTION',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'III',
    description:
      'Telaio d\'assalto modulare. Piastre a strati, gabbia di sopravvivenza rinforzata e quattro hardpoint di serie. Lo standard operativo della Fonderia.',
    weight: 8200,
    power: -1.4,
    armor: 3400,
    recoil: 0,
    cost: 245000,
    accent: '#f2a33c',
    emissive: '#67e8f9',
    style: 'bastion',
    plating: 0.34,
    silhouette: { torso: [1.9, 1.7, 1.15], hipWidth: 0.64, shoulderY: 3.72, head: 'visor' },
    hardpoints: shoulderHardpoints(1.5, 3.72, ['weapon'], 'heavy')
  },
  {
    id: 'chassis-viper-9',
    name: 'VIPER-9 STILETTO',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'chassis',
    tier: 'II',
    description:
      'Telaio da ricognizione a profilo basso. Corazza leggera, avionica ridondante, agilità superiore. Sacrifica la protezione per la mobilità.',
    weight: 5400,
    power: -0.8,
    armor: 1900,
    recoil: 0,
    cost: 168000,
    accent: '#38bdf8',
    emissive: '#5eead4',
    style: 'stiletto',
    plating: 0.28,
    silhouette: { torso: [1.5, 1.5, 0.95], hipWidth: 0.52, shoulderY: 3.52, head: 'sensor' },
    hardpoints: shoulderHardpoints(1.16, 3.52, ['weapon'], 'medium')
  },
  {
    id: 'chassis-titan-3',
    name: 'TITAN-3 COLOSSUS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'IV',
    description:
      'Nucleo da assedio. Volume interno triplo, corazzatura a doppio strato e hardpoint capaci di sostenere artiglierie pesanti. Lento, inarrestabile.',
    weight: 12800,
    power: -2.2,
    armor: 5200,
    recoil: 0,
    cost: 410000,
    accent: '#facc15',
    emissive: '#fbbf24',
    style: 'colossus',
    plating: 0.42,
    silhouette: { torso: [2.5, 2.0, 1.4], hipWidth: 0.82, shoulderY: 4.0, head: 'command' },
    hardpoints: shoulderHardpoints(1.92, 4.0, ['weapon'], 'heavy')
  },
  {
    id: 'chassis-nomad-4',
    name: 'NOMAD-4 WARDEN',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'II',
    description:
      'Telaio da presidio e pattugliamento. Bilanciamento eccellente, vani modulari rapidamente riconfigurabili e sensori a lungo raggio.',
    weight: 6800,
    power: -1.0,
    armor: 2600,
    recoil: 0,
    cost: 197000,
    accent: '#2dd4bf',
    emissive: '#5eead4',
    style: 'warden',
    plating: 0.33,
    silhouette: { torso: [1.75, 1.62, 1.05], hipWidth: 0.58, shoulderY: 3.62, head: 'visor' },
    hardpoints: shoulderHardpoints(1.36, 3.62, ['weapon'], 'medium')
  }
]

/* -------------------------------------------------------------------------- */
/* LEGS                                                                       */
/* -------------------------------------------------------------------------- */

export const LEGS_PARTS: LegsPart[] = [
  {
    id: 'legs-atlas-biped',
    name: 'ATLAS H-BIPED',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'III',
    description:
      'Bipede pesante con attuatori idraulici gemelli e piedi ad alta aderenza. Il punto di riferimento per carichi fino a 26 tonnellate.',
    weight: 4200,
    power: -1.8,
    armor: 1800,
    recoil: 0,
    cost: 132000,
    accent: '#f2a33c',
    emissive: '#67e8f9',
    legType: 'biped',
    maxLoad: 26000,
    stability: 88,
    hipHeight: 2.32,
    supportWidth: 1.6,
    supportDepth: 1.5,
    stride: 1.1
  },
  {
    id: 'legs-scout-biped',
    name: 'SCOUT L-BIPED',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'legs',
    tier: 'I',
    description:
      'Bipede leggero ad alta escursione. Giunti in fibra di carbonio e sospensioni attive: veloce, ma con margine di carico ridotto.',
    weight: 2600,
    power: -1.0,
    armor: 1000,
    recoil: 0,
    cost: 74000,
    accent: '#38bdf8',
    emissive: '#7dd3fc',
    legType: 'biped',
    maxLoad: 15000,
    stability: 72,
    hipHeight: 2.15,
    supportWidth: 1.3,
    supportDepth: 1.3,
    stride: 1.35
  },
  {
    id: 'legs-bastion-quad',
    name: 'BASTION QUADRUPED',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'IV',
    description:
      'Configurazione quadrupede da assedio. Quattro punti di appoggio, stabilità quasi assoluta e capacità di carico da piattaforma corazzata.',
    weight: 6800,
    power: -2.4,
    armor: 2600,
    recoil: 0,
    cost: 226000,
    accent: '#facc15',
    emissive: '#fbbf24',
    legType: 'quad',
    maxLoad: 34000,
    stability: 96,
    hipHeight: 2.05,
    supportWidth: 2.0,
    supportDepth: 2.0,
    stride: 0.9
  },
  {
    id: 'legs-mk4-tracks',
    name: 'MK-4 SIEGE TRACKS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'III',
    description:
      'Cingoli corazzati a basso profilo. Impossibile da sbilanciare, ma lento e con un\'impronta termica enorme. Ideale per linee difensive.',
    weight: 7600,
    power: -2.6,
    armor: 3000,
    recoil: 0,
    cost: 188000,
    accent: '#f59e0b',
    emissive: '#fbbf24',
    legType: 'tracks',
    maxLoad: 42000,
    stability: 92,
    hipHeight: 1.65,
    supportWidth: 1.8,
    supportDepth: 2.2,
    stride: 0.6
  },
  {
    id: 'legs-ghost-biped',
    name: 'GHOST V-BIPED',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'legs',
    tier: 'II',
    description:
      'Bipede stealth con smorzatori acustici e articolazioni a bassa firma. Buon compromesso tra carico, silenziosità e stabilità.',
    weight: 3600,
    power: -1.4,
    armor: 1400,
    recoil: 0,
    cost: 141000,
    accent: '#a78bfa',
    emissive: '#c084fc',
    legType: 'biped',
    maxLoad: 20000,
    stability: 80,
    hipHeight: 2.45,
    supportWidth: 1.4,
    supportDepth: 1.4,
    stride: 1.2
  }
]

/* -------------------------------------------------------------------------- */
/* ARMS                                                                       */
/* -------------------------------------------------------------------------- */

export const ARMS_PARTS: ArmsPart[] = [
  {
    id: 'arms-bulwark',
    name: 'BULWARK HEAVY ARMS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'arms',
    tier: 'III',
    description:
      'Braccia da assalto con spallacci corazzati e smorzatori di rinculo. Pensate per sostenere cannoni pesanti senza perdere precisione.',
    weight: 3200,
    power: -1.1,
    armor: 1200,
    recoil: 0,
    cost: 98000,
    accent: '#f2a33c',
    emissive: '#67e8f9',
    style: 'heavy',
    weaponSlotsPerArm: 1,
    length: 1.9,
    recoilAbsorb: 0.82
  },
  {
    id: 'arms-raptor',
    name: 'RAPTOR MEDIUM ARMS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'arms',
    tier: 'II',
    description:
      'Braccia modulari multiruolo. Buon compromesso tra peso, protezione e libertà di puntamento. Compatibili con la maggior parte dell\'arsenale.',
    weight: 2100,
    power: -0.6,
    armor: 700,
    recoil: 0,
    cost: 62000,
    accent: '#2dd4bf',
    emissive: '#5eead4',
    style: 'medium',
    weaponSlotsPerArm: 1,
    length: 1.75,
    recoilAbsorb: 0.64
  },
  {
    id: 'arms-seraph',
    name: 'SERAPH LIGHT ARMS',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'arms',
    tier: 'I',
    description:
      'Braccia da precisione in lega leggera. Puntamento rapido e ingombro minimo, ma scarsa capacità di assorbire il rinculo.',
    weight: 1400,
    power: -0.4,
    armor: 500,
    recoil: 0,
    cost: 39000,
    accent: '#38bdf8',
    emissive: '#7dd3fc',
    style: 'light',
    weaponSlotsPerArm: 1,
    length: 1.65,
    recoilAbsorb: 0.52
  },
  {
    id: 'arms-hydra',
    name: 'HYDRA BRAWLER ARMS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'arms',
    tier: 'IV',
    description:
      'Braccia da mischia con avambracci rinforzati e pistoni a doppia azione. Progettate per reggere lame termiche e impatti diretti.',
    weight: 2800,
    power: -0.9,
    armor: 1500,
    recoil: 0,
    cost: 113000,
    accent: '#f87171',
    emissive: '#fb7185',
    style: 'brawler',
    weaponSlotsPerArm: 1,
    length: 1.85,
    recoilAbsorb: 0.7
  }
]

/* -------------------------------------------------------------------------- */
/* WEAPONS                                                                    */
/* -------------------------------------------------------------------------- */

export const WEAPON_PARTS: WeaponPart[] = [
  {
    id: 'wpn-railgun-mk9',
    name: 'MK-9 RAILGUN',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    description:
      'Cannone a rotaia magnetica. Penetrazione devastante e rinculo estremo: richiede gambe pesanti e un telaio ben bilanciato.',
    weight: 1800,
    power: -2.2,
    armor: 300,
    recoil: 34,
    cost: 185000,
    accent: '#7dd3fc',
    emissive: '#7dd3fc',
    weaponClass: 'ballistic',
    visual: 'rail',
    damage: 480,
    rateOfFire: 0.55,
    projectileSpeed: 140,
    range: 90,
    recoilImpulse: 34,
    barrelLength: 2.4,
    tracerColor: '#7dd3fc',
    blastRadius: 1
  },
  {
    id: 'wpn-vulcan-v30',
    name: 'VULCAN V-30',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'II',
    description:
      'Rotativa a sei canne per saturazione ravvicinata. Peso contenuto e rateo altissimo, ideale per abbattere droni e fanteria corazzata.',
    weight: 1200,
    power: -1.4,
    armor: 200,
    recoil: 7,
    cost: 54000,
    accent: '#fbbf24',
    emissive: '#fbbf24',
    weaponClass: 'ballistic',
    visual: 'gatling',
    damage: 55,
    rateOfFire: 14,
    projectileSpeed: 120,
    range: 60,
    recoilImpulse: 5,
    barrelLength: 1.5,
    tracerColor: '#fbbf24',
    blastRadius: 0.4
  },
  {
    id: 'wpn-hydra-6',
    name: 'HYDRA-6 MISSILE POD',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    description:
      'Lanciatore a sei celle con missili a guida termica. Danno ad area elevato e rinculo contenuto, ma lento a ricaricare.',
    weight: 1600,
    power: -0.6,
    armor: 350,
    recoil: 12,
    cost: 92000,
    accent: '#fb923c',
    emissive: '#fb923c',
    weaponClass: 'missile',
    visual: 'missile',
    damage: 720,
    rateOfFire: 0.35,
    projectileSpeed: 55,
    range: 120,
    recoilImpulse: 10,
    barrelLength: 1.1,
    tracerColor: '#fb923c',
    blastRadius: 3.5
  },
  {
    id: 'wpn-plasma-lance',
    name: 'LANCE P-7 PLASMA',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'III',
    description:
      'Lancia al plasma a confinamento magnetico. Colpi ad alta energia con grande consumo: ogni raffica prosciuga il reattore.',
    weight: 1400,
    power: -3.2,
    armor: 250,
    recoil: 16,
    cost: 148000,
    accent: '#c084fc',
    emissive: '#c084fc',
    weaponClass: 'energy',
    visual: 'plasma',
    damage: 340,
    rateOfFire: 1.1,
    projectileSpeed: 85,
    range: 80,
    recoilImpulse: 13,
    barrelLength: 1.8,
    tracerColor: '#c084fc',
    blastRadius: 2
  },
  {
    id: 'wpn-reaper-blade',
    name: 'REAPER THERMAL BLADE',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'III',
    description:
      'Lama termica a filo monomolecolare. Nessun proiettile, nessun rinculo significativo: solo acciaio incandescente e un motore che urla.',
    weight: 900,
    power: -1.0,
    armor: 150,
    recoil: 2,
    cost: 71000,
    accent: '#f87171',
    emissive: '#fb7185',
    weaponClass: 'melee',
    visual: 'blade',
    damage: 650,
    rateOfFire: 0.8,
    projectileSpeed: 0,
    range: 4,
    recoilImpulse: 3,
    barrelLength: 2.2,
    tracerColor: '#fb7185',
    blastRadius: 0
  },
  {
    id: 'wpn-marauder-40',
    name: 'MARAUDER 40 AUTOCANNON',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'II',
    description:
      'Cannone automatico da 40 mm. Cadenza controllata, munizioni perforanti e rinculo importante. Il martello universale dell\'hangar.',
    weight: 2200,
    power: -1.0,
    armor: 450,
    recoil: 26,
    cost: 86000,
    accent: '#fde68a',
    emissive: '#fbbf24',
    weaponClass: 'ballistic',
    visual: 'cannon',
    damage: 240,
    rateOfFire: 2.2,
    projectileSpeed: 110,
    range: 85,
    recoilImpulse: 24,
    barrelLength: 2.0,
    tracerColor: '#fde68a',
    blastRadius: 0.8
  },
  {
    id: 'wpn-helios-l2',
    name: 'HELIOS L-2 LASER BATTERY',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'III',
    description:
      'Batteria laser a stato solido. Colpi istantanei, precisione chirurgica e firma termica ridotta. Consuma energia in modo severo.',
    weight: 1100,
    power: -2.8,
    armor: 180,
    recoil: 3,
    cost: 126000,
    accent: '#f0abfc',
    emissive: '#f0abfc',
    weaponClass: 'energy',
    visual: 'laser',
    damage: 130,
    rateOfFire: 6,
    projectileSpeed: 200,
    range: 100,
    recoilImpulse: 2,
    barrelLength: 1.9,
    tracerColor: '#f0abfc',
    blastRadius: 0.3
  },
  {
    id: 'wpn-quake-mortar',
    name: 'QUAKE SIEGE MORTAR',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    description:
      'Mortaio d\'assedio a carica termobarica. Danno enorme ad area, rateo lentissimo e rinculo capace di rovesciare un telaio leggero.',
    weight: 2600,
    power: -1.2,
    armor: 500,
    recoil: 42,
    cost: 204000,
    accent: '#fca5a5',
    emissive: '#f87171',
    weaponClass: 'ballistic',
    visual: 'mortar',
    damage: 980,
    rateOfFire: 0.18,
    projectileSpeed: 45,
    range: 150,
    recoilImpulse: 40,
    barrelLength: 1.3,
    tracerColor: '#fca5a5',
    blastRadius: 4.5
  }
]

/* -------------------------------------------------------------------------- */
/* REACTORS                                                                   */
/* -------------------------------------------------------------------------- */

export const REACTOR_PARTS: ReactorPart[] = [
  {
    id: 'reactor-atlas-fusion',
    name: 'ATLAS FUSION CORE',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'reactor',
    tier: 'III',
    description:
      'Reattore a fusione compatta da 12 MW. Affidabile, schermato e con riserva di picco per armamenti pesanti. Il cuore della linea Aegis.',
    weight: 2100,
    power: 12,
    armor: 500,
    recoil: 0,
    cost: 156000,
    accent: '#67e8f9',
    emissive: '#67e8f9',
    heat: 40,
    coreColor: '#67e8f9',
    spinUp: 1.4
  },
  {
    id: 'reactor-viper-cold',
    name: 'VIPER COLD FUSION',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'reactor',
    tier: 'II',
    description:
      'Reattore criogenico leggero da 7 MW. Bassa segnatura termica e peso minimo, ma margine energetico limitato per carichi pesanti.',
    weight: 1200,
    power: 7,
    armor: 300,
    recoil: 0,
    cost: 88000,
    accent: '#a5f3fc',
    emissive: '#a5f3fc',
    heat: 20,
    coreColor: '#a5f3fc',
    spinUp: 1.0
  },
  {
    id: 'reactor-helios-antimatter',
    name: 'HELIOS ANTIMATTER CORE',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'reactor',
    tier: 'IV',
    description:
      'Annullamento materia-antimateria da 20 MW. Energia quasi illimitata, ma massa elevata, calore estremo e contenimento critico.',
    weight: 3200,
    power: 20,
    armor: 600,
    recoil: 0,
    cost: 312000,
    accent: '#c084fc',
    emissive: '#c084fc',
    heat: 95,
    coreColor: '#c084fc',
    spinUp: 2.1
  },
  {
    id: 'reactor-nomad-cell',
    name: 'NOMAD HYDROGEN CELL',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'reactor',
    tier: 'II',
    description:
      'Cella a idrogeno da 9 MW per pattugliamenti prolungati. Bassa manutenzione, avvio rapido, prestazioni di picco moderate.',
    weight: 1600,
    power: 9,
    armor: 380,
    recoil: 0,
    cost: 104000,
    accent: '#5eead4',
    emissive: '#5eead4',
    heat: 30,
    coreColor: '#5eead4',
    spinUp: 0.8
  }
]

/* -------------------------------------------------------------------------- */
/* Indexes & helpers                                                          */
/* -------------------------------------------------------------------------- */

export const ALL_PARTS: Part[] = [
  ...CHASSIS_PARTS,
  ...LEGS_PARTS,
  ...ARMS_PARTS,
  ...WEAPON_PARTS,
  ...REACTOR_PARTS
]

export const PART_INDEX: Record<string, Part> = Object.fromEntries(
  ALL_PARTS.map((part) => [part.id, part])
) as Record<string, Part>

export const PARTS_BY_CATEGORY: Record<PartCategory, Part[]> = {
  chassis: CHASSIS_PARTS,
  legs: LEGS_PARTS,
  arms: ARMS_PARTS,
  weapon: WEAPON_PARTS,
  reactor: REACTOR_PARTS
}

export const CATEGORY_META: Record<PartCategory, { label: string; short: string; description: string }> = {
  chassis: { label: 'CHASSIS / TORSO', short: 'TELAIO', description: 'Nucleo e hardpoint' },
  legs: { label: 'LEGS / LOCOMOTION', short: 'GAMBE', description: 'Carico e stabilità' },
  arms: { label: 'ARMS / MANIPULATORS', short: 'BRACCIA', description: 'Attacchi per armi' },
  weapon: { label: 'WEAPONS / PAYLOAD', short: 'ARMI', description: 'Potenza di fuoco' },
  reactor: { label: 'REACTOR / POWER', short: 'REATTORE', description: 'Bilancio energetico' }
}

export const MOUNT_LABELS: Record<MountId, { label: string; short: string }> = {
  leftShoulder: { label: 'SPALLA SINISTRA', short: 'L-SHLD' },
  rightShoulder: { label: 'SPALLA DESTRA', short: 'R-SHLD' },
  leftHand: { label: 'MANO SINISTRA', short: 'L-HAND' },
  rightHand: { label: 'MANO DESTRA', short: 'R-HAND' }
}

export function getPart(id: string | null | undefined): Part | undefined {
  if (!id) return undefined
  return PART_INDEX[id]
}

export function getChassis(id: string | null | undefined): ChassisPart | undefined {
  const part = getPart(id)
  return part?.category === 'chassis' ? part : undefined
}

export function getLegs(id: string | null | undefined): LegsPart | undefined {
  const part = getPart(id)
  return part?.category === 'legs' ? part : undefined
}

export function getArms(id: string | null | undefined): ArmsPart | undefined {
  const part = getPart(id)
  return part?.category === 'arms' ? part : undefined
}

export function getReactor(id: string | null | undefined): ReactorPart | undefined {
  const part = getPart(id)
  return part?.category === 'reactor' ? part : undefined
}

export function getWeapon(id: string | null | undefined): WeaponPart | undefined {
  const part = getPart(id)
  return part?.category === 'weapon' ? part : undefined
}

export function resolveLoadout(loadout: Loadout): ResolvedLoadout {
  const weapons: Partial<Record<MountId, WeaponPart>> = {}
  for (const key of Object.keys(loadout.weapons) as MountId[]) {
    const weapon = getWeapon(loadout.weapons[key] ?? null)
    if (weapon) weapons[key] = weapon
  }
  return {
    chassis: getChassis(loadout.chassisId),
    legs: getLegs(loadout.legsId),
    arms: getArms(loadout.armsId),
    reactor: getReactor(loadout.reactorId),
    weapons
  }
}

/**
 * Restituisce le posizioni locali dei quattro mount rispetto alla radice del
 * mecha (piedi a Y=0). Viene usata per statistiche, flash olografici e mira.
 */
export function getMountPositions(loadout: Loadout): Record<MountId, { position: [number, number, number]; available: boolean }> {
  const chassis = getChassis(loadout.chassisId)
  const arms = getArms(loadout.armsId)
  const shoulderY = chassis?.silhouette.shoulderY ?? 3.6
  const halfWidth = (chassis?.silhouette.torso[0] ?? 1.8) / 2
  const armLength = arms?.length ?? 1.8

  const shoulderX = halfWidth + 0.44
  const handY = shoulderY - armLength
  const handX = halfWidth + 0.55

  return {
    leftShoulder: { position: [-shoulderX, shoulderY, 0.05], available: true },
    rightShoulder: { position: [shoulderX, shoulderY, 0.05], available: true },
    leftHand: { position: [-handX, handY, 0.42], available: Boolean(arms) },
    rightHand: { position: [handX, handY, 0.42], available: Boolean(arms) }
  }
}

export const ALL_MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder', 'leftHand', 'rightHand']
