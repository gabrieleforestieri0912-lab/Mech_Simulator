import type {
  ArmsPart,
  ChassisPart,
  ElectronicsPart,
  HardpointDef,
  LegsPart,
  Loadout,
  MechClass,
  MountId,
  Part,
  PartCategory,
  ReactorPart,
  WeaponSize,
  ResolvedLoadout,
  WeaponPart
} from '@/types/mecha'
import { NO_PERKS, getTuning, tunePart } from './tuning'

/* ============================================================================
 * ARSENALE AEGIS — catalogo tipizzato
 * Ogni categoria dispone di più varianti con massa, potenza, corazza e
 * prestazioni reali. I valori alimentano sia la UI sia la simulazione fisica.
 * ========================================================================== */

/** I due piloni dorsali di ogni telaio: cambia solo la classe di carico. */
function shoulderHardpoints(size: HardpointDef['size']): HardpointDef[] {
  return [
    { id: 'leftShoulder', label: 'Pilone dorsale sinistro', accepts: ['weapon'], size },
    { id: 'rightShoulder', label: 'Pilone dorsale destro', accepts: ['weapon'], size }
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
    cost: 245000,
    style: 'model',
    silhouette: { torso: [2.08, 1.71, 3.21], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'tl22'
  },
  {
    id: 'chassis-viper-9',
    name: 'VIPER-9 STILETTO',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'chassis',
    tier: 'II',
    description:
      'Telaio da ricognizione leggero. Corazza sottile, avionica ridondante, agilità superiore. Sacrifica la protezione per la mobilità.',
    weight: 5400,
    power: -0.8,
    armor: 1900,
    cost: 168000,
    style: 'model',
    // Telaio leggero: tutta la macchina è più piccola, tre o quattro piani invece di cinque.
    frameScale: 0.72,
    silhouette: { torso: [2.01, 2.23, 1.8], head: 'visor' },
    hardpoints: shoulderHardpoints('medium'),
    skin: 'camo'
  },
  {
    id: 'chassis-titan-3',
    name: 'KODIAK-3 COLOSSUS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'IV',
    description:
      'Nucleo da assedio. Volume interno triplo, corazzatura a doppio strato e hardpoint capaci di sostenere artiglierie pesanti. Lento, inarrestabile.',
    weight: 12800,
    power: -2.2,
    armor: 5200,
    cost: 410000,
    style: 'model',
    silhouette: { torso: [1.75, 2.09, 2.49], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'pvo'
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
    cost: 197000,
    style: 'model',
    silhouette: { torso: [2.96, 2.85, 3.36], head: 'visor' },
    hardpoints: shoulderHardpoints('medium'),
    skin: 'battle'
  },
  {
    id: 'chassis-shrike-6',
    name: 'SHRIKE-6 HARRIER',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'chassis',
    tier: 'II',
    description: 'Telaio da incursione. Cabina a vetri tutt\'attorno e palo dei sensori: poca corazza, sagoma sottile, attacchi leggeri.',
    weight: 4600,
    power: -0.7,
    armor: 1600,
    cost: 152000,
    style: 'model',
    // Telaio leggero come il Viper: tutta la macchina è più piccola.
    frameScale: 0.72,
    silhouette: { torso: [2.01, 2.23, 1.8], head: 'visor' },
    hardpoints: shoulderHardpoints('light'),
    skin: 'camo'
  },
  {
    id: 'chassis-corvus-8',
    name: 'CORVUS-8 BROADSIDE',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'III',
    description: 'Telaio da fuoco di supporto. Fusoliera lunga da elicottero, due tettucci in fila e gondole dei motori ai lati: le armi dorsali stanno sopra la schiena.',
    weight: 7600,
    power: -1.2,
    armor: 2900,
    cost: 228000,
    style: 'model',
    silhouette: { torso: [2.08, 1.71, 3.21], head: 'visor' },
    hardpoints: shoulderHardpoints('medium'),
    skin: 'tl22'
  },
  {
    id: 'chassis-taurus-6',
    name: 'TAURUS-6 BREACHER',
    manufacturer: 'BASTION ARMS',
    category: 'chassis',
    tier: 'IV',
    description: 'Telaio da sfondamento. Scafo a tamburo con la cupola corazzata: fatto per arrivare addosso al nemico e restarci.',
    weight: 11200,
    power: -1.9,
    armor: 4800,
    cost: 352000,
    style: 'model',
    silhouette: { torso: [1.75, 2.09, 2.49], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'pvo'
  },
  {
    id: 'chassis-ironclad-gr1',
    name: 'IRONCLAD GR-1',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'III',
    description: 'Telaio da linea a casamatta, come una corazzata a vapore: pareti inclinate e rivettate, sperone, torre di comando e due fumaioli. Le armi dorsali stanno sulle mensole ai lati.',
    weight: 8400,
    power: -1.3,
    armor: 3300,
    cost: 236000,
    style: 'model',
    skin: 'ironclad',
    silhouette: { torso: [1.6, 1.4, 1.5], head: 'visor' },
    hardpoints: shoulderHardpoints('medium')
  },
  {
    id: 'chassis-tempra-t1',
    name: 'TEMPRA T-1',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'III',
    description:
      'Telaio da linea disegnato in casa: cabina a vetri inclinati, prese d\'aria sui fianchi e due piloni dorsali liberi, che portano qualunque arma dorsale dell\'arsenale.',
    weight: 8100,
    power: -1.3,
    armor: 3200,
    cost: 228000,
    style: 'model',
    skin: 'tempra',
    silhouette: { torso: [1.6, 1.4, 1.5], head: 'visor' },
    hardpoints: shoulderHardpoints('medium')
  },
  {
    id: 'chassis-arachne-q4',
    name: 'ARACHNE Q-4 CARAPACE',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'chassis',
    tier: 'III',
    description: 'Carapace da quadrupede più leggero del Colosso: gusci sovrapposti, un grappolo di sensori sul muso e due piloni dorsali. Si regge su quattro zampe ad arco.',
    weight: 9000,
    power: -1.4,
    armor: 3600,
    cost: 268000,
    style: 'model',
    skin: 'ragno3',
    silhouette: { torso: [2.3, 2.3, 2.76], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-hawk-m1',
    name: 'HAWK M-1 CAMO',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'III',
    description: 'Telaio d\'assalto mimetico: cabina a vetri tutt\'attorno, verricello e fari sul muso, palo dei sensori sulla schiena e due piloni per il supporto a lungo raggio.',
    weight: 7800,
    power: -1.3,
    armor: 3100,
    cost: 228000,
    style: 'model',
    silhouette: { torso: [2.01, 2.23, 1.8], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'camo'
  },
  {
    id: 'chassis-pike-p0',
    name: 'PIKE P-0',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'chassis',
    tier: 'IV',
    description: 'Telaio contraereo verde scuro: scafo a tamburo con gli oblò, cabina sporgente e il piatto del radar sul palo, fra le due armi dorsali.',
    weight: 9400,
    power: -1.6,
    armor: 3900,
    cost: 290000,
    style: 'model',
    silhouette: { torso: [1.75, 2.09, 2.49], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'pvo'
  },
  {
    id: 'chassis-paladin-d1',
    name: 'PALADIN D-1',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'chassis',
    tier: 'III',
    description: 'Telaio blu e bianco da cavaliere: corazza a petto con la chiglia, elmo con la visiera e la cresta, falde sui fianchi.',
    weight: 6200,
    power: -1.2,
    armor: 2500,
    cost: 240000,
    style: 'model',
    silhouette: { torso: [3.08, 2.75, 3.48], head: 'visor' },
    hardpoints: shoulderHardpoints('medium'),
    skin: 'military'
  },
  {
    id: 'chassis-treader-t1',
    name: 'TREADER T-1',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'chassis',
    tier: 'II',
    description: 'Telaio da ricognizione corto e largo: torre ottagonale con il vetro a feritoia e una lama da sfondamento sul muso.',
    weight: 4200,
    power: -0.8,
    armor: 1700,
    cost: 170000,
    frameScale: 0.8,
    style: 'model',
    silhouette: { torso: [2.96, 2.85, 3.36], head: 'visor' },
    hardpoints: shoulderHardpoints('medium'),
    skin: 'battle'
  },
  {
    id: 'chassis-arachne-q6',
    name: 'ARACHNE Q-6 COLOSSUS',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'chassis',
    tier: 'IV',
    description: 'Colosso a quattro zampe ad arco con la punta d\'acciaio: gusci sovrapposti, grappolo d\'occhi e due piloni dorsali. Lento, altissimo: fa piovere fuoco dall\'alto sul campo.',
    weight: 15000,
    power: -2.8,
    armor: 6200,
    cost: 420000,
    style: 'model',
    silhouette: { torso: [2.3, 2.3, 2.76], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'ragno3'
  },
  {
    id: 'chassis-araldo-a6',
    name: 'ARALDO A-6',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'IV',
    description: 'Torace a chiglia su una vita sottile, con la visiera a fessura dietro una gorgiera alta. I due piloni stanno sopra le spalle, larghi, e portano le armi più lunghe dell\'arsenale.',
    weight: 8400,
    power: -1.5,
    armor: 3500,
    cost: 286000,
    style: 'model',
    skin: 'araldo',
    silhouette: { torso: [2, 1.6, 1.3], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-medusa-m8',
    name: 'MEDUSA M-8',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'chassis',
    tier: 'IV',
    description: 'Cupola corazzata senza un davanti né un dietro deboli: i colpi scivolano sulle piastre curve. Quattro torrette agli angoli, i sensori in fila nella fessura del muso.',
    weight: 9800,
    power: -1.6,
    armor: 4300,
    cost: 318000,
    style: 'model',
    skin: 'medusa',
    silhouette: { torso: [2.9, 1.35, 3.2], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-demolitore-d9',
    name: 'DEMOLITORE D-9',
    manufacturer: 'FERRUM ATLAS',
    category: 'chassis',
    tier: 'IV',
    description: 'Gobba di corazza con la testa incassata fra le spalle: fatto per arrivare addosso e restarci. Sul dorso una piastra larga per due armi pesanti.',
    weight: 10600,
    power: -1.6,
    armor: 4700,
    cost: 332000,
    style: 'model',
    skin: 'demolitore',
    silhouette: { torso: [2.2, 1.9, 2.2], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-falcata-f7',
    name: 'FALCATA F-7',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'IV',
    description: 'Scafo lungo a becco, sottile visto di fronte. Le armi stanno tutte in alto: due in gondola sulle semiali e due sulla rastrelliera del dorso.',
    weight: 7600,
    power: -1.4,
    armor: 2900,
    cost: 274000,
    style: 'model',
    skin: 'falcata',
    silhouette: { torso: [1.5, 1.1, 3.2], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-scorpione-s4',
    name: 'SCORPIONE S-4',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'chassis',
    tier: 'IV',
    description: 'Corpo ad arco a piastre embricate, che sale dalla coda fino a una torretta con un occhio solo. Quattro attacchi per le mitragliatrici gemelle.',
    weight: 9200,
    power: -1.5,
    armor: 3700,
    cost: 296000,
    style: 'model',
    skin: 'scorpione',
    silhouette: { torso: [1.7, 2.4, 2.4], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
  },
  {
    id: 'chassis-grifone-g8',
    name: 'GRIFONE G-8',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'chassis',
    tier: 'III',
    description: 'Rapace piegato in avanti sotto due semiali corazzate: le armi stanno sopra e sotto le punte, lontane fra loro, e coprono un fronte largo.',
    weight: 7900,
    power: -1.3,
    armor: 3200,
    cost: 248000,
    style: 'model',
    skin: 'grifone',
    silhouette: { torso: [1.6, 1.4, 2.3], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy')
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
    cost: 132000,
    legType: 'biped',
    maxLoad: 26000,
    stability: 88,
    hipHeight: 3.19,
    supportWidth: 2.44,
    supportDepth: 2.05,
    skin: 'tl22'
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
    cost: 74000,
    legType: 'biped',
    maxLoad: 15000,
    stability: 72,
    hipHeight: 2.15,
    supportWidth: 1.51,
    supportDepth: 1.55,
    skin: 'camo'
  },
  {
    id: 'legs-bastion-biped',
    name: 'BASTION SIEGE BIPED',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'IV',
    description: 'Bipede da assedio con piedi a due dita e doppi ammortizzatori. Regge 36 tonnellate su due gambe, con un appoggio da piattaforma.',
    weight: 6400,
    power: -2.6,
    armor: 2500,
    cost: 226000,
    legType: 'biped',
    maxLoad: 36000,
    stability: 92,
    hipHeight: 2.25,
    supportWidth: 1.75,
    supportDepth: 1.8,
    skin: 'pvo'
  },
  {
    id: 'legs-mk4-strider',
    name: 'MK-4 STRIDER',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'III',
    description:
      'Bipede da presidio a passo corto e baricentro basso: anca bassa, piedi larghi, attuatori sovradimensionati. Lento, ma quasi impossibile da sbilanciare.',
    weight: 6200,
    power: -2.4,
    armor: 2800,
    cost: 188000,
    legType: 'biped',
    maxLoad: 34000,
    stability: 94,
    hipHeight: 1.41,
    supportWidth: 2.63,
    supportDepth: 1.35,
    skin: 'battle'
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
    cost: 141000,
    legType: 'biped',
    maxLoad: 20000,
    stability: 80,
    hipHeight: 1.55,
    supportWidth: 2.61,
    supportDepth: 1.38,
    skin: 'military'
  },
  {
    id: 'legs-heron-reverse',
    name: 'HERON R-BIPED',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'legs',
    tier: 'II',
    description:
      'Bipede a zampa lunga: la falcata è ampia. Il più veloce in rettilineo, ma regge poco carico e scarta male di lato.',
    weight: 2400,
    power: -1.1,
    armor: 950,
    cost: 92000,
    legType: 'reverse',
    maxLoad: 14000,
    stability: 66,
    hipHeight: 2.15,
    supportWidth: 1.51,
    supportDepth: 1.55,
    skin: 'camo'
  },
  {
    id: 'legs-ironclad-gr1',
    name: 'IRONCLAD GR-1 LEGS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'III',
    description: 'Bipede a tre snodi con piedi larghi a scarpone. Garretto lungo e appoggio ampio: stabile anche sotto un carico pesante.',
    weight: 4800,
    power: -1.9,
    armor: 1900,
    cost: 138000,
    legType: 'biped',
    maxLoad: 28000,
    stability: 86,
    // Un po' più basso che nel modello (2,40): ginocchia più piegate, e il margine per il passo lungo.
    hipHeight: 2.25,
    supportWidth: 3.1,
    supportDepth: 1.63,
    skin: 'ironclad'
  },
  {
    id: 'legs-tempra-t1',
    name: 'TEMPRA T-1 BIPED',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'III',
    description: 'Bipede a tre snodi con pistoni in vista e piedi a due artigli: appoggio largo e passo regolare anche a pieno carico.',
    weight: 4700,
    power: -1.9,
    armor: 1850,
    cost: 134000,
    legType: 'biped',
    maxLoad: 27000,
    stability: 85,
    hipHeight: 2.4,
    supportWidth: 2.7,
    supportDepth: 1.65,
    skin: 'tempra'
  },
  {
    id: 'legs-arachne-q4',
    name: 'ARACHNE Q-4 QUAD',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'legs',
    tier: 'III',
    description: 'Quattro zampe ad arco con la punta d\'acciaio e anche massicce. Un passo largo e un appoggio enorme: regge carichi pesanti e non si ribalta.',
    weight: 7600,
    power: -2.3,
    armor: 3000,
    cost: 212000,
    legType: 'quad',
    maxLoad: 36000,
    stability: 96,
    hipHeight: 2.4,
    supportWidth: 4.76,
    supportDepth: 4.4,
    skin: 'ragno3'
  },
  {
    id: 'legs-hawk-m1',
    name: 'HAWK M-1 LEGS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'III',
    description: 'Gambe a colonna con la ginocchiera sporgente e piedi a due dita: appoggio stretto, ma reggono un busto d\'assalto.',
    weight: 4800,
    power: -1.9,
    armor: 1900,
    cost: 140000,
    legType: 'biped',
    maxLoad: 34000,
    stability: 90,
    hipHeight: 2.15,
    supportWidth: 1.51,
    supportDepth: 1.55,
    skin: 'camo'
  },
  {
    id: 'legs-pike-p0',
    name: 'PIKE P-0 LEGS',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'legs',
    tier: 'IV',
    description: 'Gambe a zampa di rapace: ginocchio all\'indietro, stinco lungo e piedi a due dita.',
    weight: 5600,
    power: -2.2,
    armor: 2300,
    cost: 190000,
    legType: 'biped',
    maxLoad: 36000,
    stability: 90,
    hipHeight: 2.25,
    supportWidth: 1.75,
    supportDepth: 1.8,
    skin: 'pvo'
  },
  {
    id: 'legs-paladin-d1',
    name: 'PALADIN D-1 LEGS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'legs',
    tier: 'III',
    description: 'Gambe tozze con cosce tonde, schinieri e lunghi scarponi corazzati.',
    weight: 3600,
    power: -1.5,
    armor: 1500,
    cost: 120000,
    legType: 'biped',
    maxLoad: 36000,
    stability: 94,
    hipHeight: 1.55,
    supportWidth: 2.61,
    supportDepth: 1.38,
    skin: 'military'
  },
  {
    id: 'legs-treader-t1',
    name: 'TREADER T-1 LEGS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'legs',
    tier: 'II',
    description: 'Gambe corte e robuste, con il ginocchio basso, uno scudo sullo stinco e piedi a tre dita.',
    weight: 2800,
    power: -1.1,
    armor: 1100,
    cost: 98000,
    legType: 'biped',
    maxLoad: 36000,
    stability: 96,
    hipHeight: 1.41,
    supportWidth: 2.63,
    supportDepth: 1.35,
    skin: 'battle'
  },
  {
    id: 'legs-arachne-q6',
    name: 'ARACHNE Q-6 QUAD',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'legs',
    tier: 'IV',
    description: 'Quattro zampe ad arco che escono dal corpo quasi in orizzontale e scendono su artigli d\'acciaio: appoggio larghissimo.',
    weight: 11000,
    power: -3.2,
    armor: 4200,
    cost: 300000,
    legType: 'quad',
    maxLoad: 80000,
    stability: 98,
    hipHeight: 2.4,
    supportWidth: 4.76,
    supportDepth: 4.4,
    skin: 'ragno3'
  },
  {
    id: 'legs-araldo-a6',
    name: 'ARALDO A-6 BIPED',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'IV',
    description: 'Gambe lunghe e snelle con lo schiniere alto fino al ginocchio: passo lungo e regolare.',
    weight: 4900,
    power: -1.9,
    armor: 1900,
    cost: 148000,
    legType: 'biped',
    maxLoad: 30000,
    stability: 86,
    // Un po' più basso che nel modello (2,70): il margine per il passo lungo in curva.
    hipHeight: 2.6,
    supportWidth: 2.4,
    supportDepth: 1.55,
    skin: 'araldo'
  },
  {
    id: 'legs-medusa-m8',
    name: 'MEDUSA M-8 QUAD',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'legs',
    tier: 'IV',
    description: 'Quattro zampe affusolate raccolte sotto lo scafo, a segmenti sempre più sottili fino all\'artiglio. Occupa poco spazio e passa dove un ragno non passa.',
    weight: 7800,
    power: -2.4,
    armor: 2800,
    cost: 226000,
    legType: 'quad',
    maxLoad: 40000,
    stability: 90,
    hipHeight: 2.7,
    supportWidth: 1.96,
    supportDepth: 1.96,
    skin: 'medusa'
  },
  {
    id: 'legs-demolitore-d9',
    name: 'DEMOLITORE D-9 BIPED',
    manufacturer: 'FERRUM ATLAS',
    category: 'legs',
    tier: 'IV',
    description: 'Gambe corte e grosse con le ginocchiere a lama e piedi a tre dita. Reggono quattro armi pesanti senza scomporsi.',
    weight: 6800,
    power: -2.3,
    armor: 2900,
    cost: 204000,
    legType: 'biped',
    maxLoad: 40000,
    stability: 92,
    // Come l'Araldo, più basso del modello (2,45).
    hipHeight: 2.3,
    supportWidth: 3.1,
    supportDepth: 1.85,
    skin: 'demolitore'
  },
  {
    id: 'legs-falcata-f7',
    name: 'FALCATA F-7 RAPTOR',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'IV',
    description: 'Zampe inverse con il cosciale a guscio e lo stinco lungo: il ginocchio piega all\'indietro e il passo copre molto terreno.',
    weight: 5400,
    power: -2.1,
    armor: 2000,
    cost: 172000,
    legType: 'reverse',
    maxLoad: 32000,
    stability: 86,
    // Come l'Araldo, più basso del modello (3,00).
    hipHeight: 2.85,
    supportWidth: 2.7,
    supportDepth: 2.4,
    skin: 'falcata'
  },
  {
    id: 'legs-scorpione-s4',
    name: 'SCORPIONE S-4 QUAD',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'legs',
    tier: 'IV',
    description: 'Zampe orizzontali che scendono di colpo, con uno sperone sul ginocchio e quattro dita per piede. Appoggio largo e baricentro basso.',
    weight: 7900,
    power: -2.3,
    armor: 3100,
    cost: 224000,
    legType: 'quad',
    maxLoad: 40000,
    stability: 96,
    hipHeight: 2.1,
    supportWidth: 4.4,
    supportDepth: 4.0,
    skin: 'scorpione'
  },
  {
    id: 'legs-grifone-g8',
    name: 'GRIFONE G-8 BIPED',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'legs',
    tier: 'III',
    description: 'Gambe da rapace con la coscia corazzata davanti e tre artigli lunghi: buone per scatti brevi e svolte strette.',
    weight: 5000,
    power: -1.9,
    armor: 1900,
    cost: 142000,
    legType: 'biped',
    maxLoad: 30000,
    stability: 87,
    hipHeight: 2.5,
    supportWidth: 2.7,
    supportDepth: 1.95,
    skin: 'grifone'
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
    cost: 98000,
    style: 'heavy',
    length: 1.9,
    recoilAbsorb: 0.82,
    skin: 'tl22'
  },
  {
    id: 'arms-ironclad-gr1',
    name: 'IRONCLAD ROTARY ARMS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'arms',
    tier: 'III',
    description: 'Spallacci tondi e rivettati con l\'attacco universale sotto il gomito: ci va qualunque arma da braccio.',
    weight: 2900,
    power: -0.9,
    armor: 1300,
    cost: 104000,
    style: 'heavy',
    length: 1.5,
    recoilAbsorb: 0.78,
    skin: 'ironclad'
  },
  {
    id: 'arms-tempra-t1',
    name: 'TEMPRA T-1 ARMS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'arms',
    tier: 'III',
    description: 'Spalle corazzate con l\'attacco universale sotto lo spallaccio: l\'arma montata è quella che si vede, pezzo per pezzo.',
    weight: 2800,
    power: -0.9,
    armor: 1250,
    cost: 101000,
    style: 'heavy',
    length: 1.5,
    recoilAbsorb: 0.77,
    skin: 'tempra'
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
    cost: 62000,
    style: 'medium',
    length: 1.75,
    recoilAbsorb: 0.64,
    skin: 'battle'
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
    cost: 39000,
    style: 'light',
    length: 1.65,
    recoilAbsorb: 0.52,
    skin: 'camo'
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
    cost: 113000,
    style: 'brawler',
    length: 1.85,
    recoilAbsorb: 0.7,
    skin: 'pvo'
  },
  {
    id: 'arms-arachne-q4',
    name: 'ARACHNE Q-4 SIDE MOUNTS',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'arms',
    tier: 'III',
    description: 'Il quadrupede non ha braccia: due affusti fissi sui fianchi del carapace, in basso, reggono anche le armi pesanti.',
    weight: 1500,
    power: -0.5,
    armor: 900,
    cost: 54000,
    style: 'heavy',
    length: 1.2,
    recoilAbsorb: 0.7,
    skin: 'ragno3'
  },
  {
    id: 'arms-hawk-m1',
    name: 'HAWK M-1 SIDE GUNS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'arms',
    tier: 'III',
    description: 'Spalle a cassone mimetiche con l\'attacco universale sotto il gomito.',
    weight: 3000,
    power: -0.9,
    armor: 1300,
    cost: 100000,
    style: 'heavy',
    length: 1.7,
    recoilAbsorb: 0.8,
    skin: 'camo'
  },
  {
    id: 'arms-pike-p0',
    name: 'PIKE P-0 SIDE MODULES',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'arms',
    tier: 'IV',
    description: 'Due cassoni corazzati ai lati del tamburo, ognuno con il suo braccio corto e l\'attacco universale.',
    weight: 3400,
    power: -1,
    armor: 1500,
    cost: 118000,
    style: 'heavy',
    length: 1.8,
    recoilAbsorb: 0.82,
    skin: 'pvo'
  },
  {
    id: 'arms-paladin-d1',
    name: 'PALADIN D-1 ARMS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'arms',
    tier: 'III',
    description: 'Spallacci tondi da armatura su braccia corte: l\'arma sta bassa e in avanti.',
    weight: 2200,
    power: -0.7,
    armor: 900,
    cost: 78000,
    style: 'medium',
    length: 1.6,
    recoilAbsorb: 0.66,
    skin: 'military'
  },
  {
    id: 'arms-treader-t1',
    name: 'TREADER T-1 ARMS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'arms',
    tier: 'II',
    description: 'Spalle massicce a lastre, con l\'arma appesa all\'avambraccio.',
    weight: 1700,
    power: -0.5,
    armor: 600,
    cost: 60000,
    style: 'light',
    length: 1.4,
    recoilAbsorb: 0.55,
    skin: 'battle'
  },
  {
    id: 'arms-arachne-q6',
    name: 'ARACHNE Q-6 SIDE MOUNTS',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'arms',
    tier: 'IV',
    description: 'Il colosso non ha braccia: due affusti fissi sui fianchi del corpo reggono anche le armi pesanti.',
    weight: 2000,
    power: -0.6,
    armor: 1000,
    cost: 70000,
    style: 'heavy',
    length: 1.2,
    recoilAbsorb: 0.75,
    skin: 'ragno3'
  },
  {
    id: 'arms-araldo-a6',
    name: 'ARALDO A-6 WING SHIELDS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'arms',
    tier: 'IV',
    description: 'Braccia chiuse in tre lamelle corazzate che scendono fino alle ginocchia. Sono soprattutto protezione, ma l\'avambraccio ha comunque l\'attacco universale.',
    weight: 3600,
    power: -0.8,
    armor: 2400,
    cost: 138000,
    style: 'heavy',
    length: 1.9,
    recoilAbsorb: 0.72,
    skin: 'araldo'
  },
  {
    id: 'arms-medusa-m8',
    name: 'MEDUSA M-8 SIDE TURRETS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'arms',
    tier: 'IV',
    description: 'Due bracci corti ai lati della cupola, con la torretta in punta.',
    weight: 2200,
    power: -0.7,
    armor: 1100,
    cost: 86000,
    style: 'heavy',
    length: 1.2,
    recoilAbsorb: 0.78,
    skin: 'medusa'
  },
  {
    id: 'arms-demolitore-d9',
    name: 'DEMOLITORE D-9 RAM ARMS',
    manufacturer: 'FERRUM ATLAS',
    category: 'arms',
    tier: 'IV',
    description: 'Due braccia diverse: a destra un tamburo corazzato con l\'arma che esce dal centro, a sinistra l\'affusto da cannone con lo spallaccio doppio.',
    weight: 4200,
    power: -1.0,
    armor: 2300,
    cost: 152000,
    style: 'heavy',
    length: 1.8,
    recoilAbsorb: 0.88,
    skin: 'demolitore'
  },
  {
    id: 'arms-falcata-f7',
    name: 'FALCATA F-7 DORSAL RACK',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'arms',
    tier: 'IV',
    description: 'Non sono braccia: è la rastrelliera al centro del dorso, divisa in due metà. Le due armi stanno affiancate e sparano sopra il becco.',
    weight: 1700,
    power: -0.6,
    armor: 900,
    cost: 78000,
    style: 'heavy',
    length: 1.2,
    recoilAbsorb: 0.76,
    skin: 'falcata'
  },
  {
    id: 'arms-scorpione-s4',
    name: 'SCORPIONE S-4 SIDE MOUNTS',
    manufacturer: 'KORVAX HEAVY INDUSTRIES',
    category: 'arms',
    tier: 'IV',
    description: 'Due affusti sui fianchi del corpo, più bassi e arretrati delle torrette dorsali.',
    weight: 1900,
    power: -0.6,
    armor: 1000,
    cost: 74000,
    style: 'heavy',
    length: 1.2,
    recoilAbsorb: 0.76,
    skin: 'scorpione'
  },
  {
    id: 'arms-grifone-g8',
    name: 'GRIFONE G-8 WING MOUNTS',
    manufacturer: 'MERIDIAN DYNAMICS',
    category: 'arms',
    tier: 'III',
    description: 'L\'arma sta appesa sotto la punta della semiala, su un braccio corto con la contropiastra.',
    weight: 1800,
    power: -0.6,
    armor: 1000,
    cost: 72000,
    style: 'heavy',
    length: 1.3,
    recoilAbsorb: 0.72,
    skin: 'grifone'
  }
]

/* -------------------------------------------------------------------------- */
/* WEAPONS                                                                    */
/* -------------------------------------------------------------------------- */

export const WEAPON_PARTS: WeaponPart[] = [
  {
    id: 'wpn-raffica-l12',
    name: 'RAFFICA L-12',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'I',
    description:
      'Mitragliatrice a raffica. Dopo tre secondi di fuoco continuo le canne vanno a regime e la cadenza sale di metà. Morde gli scudi.',
    weight: 1100,
    power: -1.0,
    armor: 200,
    cost: 48000,
    weaponClass: 'ballistic',
    kit: { receiver: 'light', barrel: 'rotary', feed: 'drum', optic: 'ball' },
    damage: 42,
    rateOfFire: 10,
    projectileSpeed: 300,
    range: 150,
    projectileMass: 0.32,
    muzzleVelocity: 1050,
    barrelLength: 1.4,
    tracerColor: '#fbbf24',
    blastRadius: 0.4,
    size: 'light',
    damageType: 'kinetic',
    magazine: 90,
    reload: 10,
    spinUp: { after: 3, factor: 1.5 },
    shieldBonus: 1.6,
  },
  {
    id: 'wpn-falco-l20',
    name: 'FALCO L-20',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'II',
    description:
      'Mitragliatrice a lunga gittata. Spara più piano della Raffica, ma raccoglie i colpi anche lontano.',
    weight: 1250,
    power: -1.1,
    armor: 220,
    cost: 62000,
    weaponClass: 'ballistic',
    kit: { receiver: 'light', barrel: 'auto', tip: 'flash', feed: 'box', optic: 'scope' },
    damage: 58,
    rateOfFire: 6.5,
    projectileSpeed: 380,
    range: 240,
    projectileMass: 0.5,
    muzzleVelocity: 1250,
    barrelLength: 1.9,
    tracerColor: '#fde68a',
    blastRadius: 0.5,
    size: 'light',
    damageType: 'kinetic',
    magazine: 60,
    reload: 10,
  },
  {
    id: 'wpn-vortice-s3',
    name: 'VORTICE S-3',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    description:
      'Micro-missili a ricerca. Parte solo con un ostile agganciato: tre missili per volta che lo inseguono e aggirano in parte gli ostacoli.',
    weight: 1300,
    power: -0.9,
    armor: 180,
    cost: 96000,
    weaponClass: 'missile',
    kit: { receiver: 'cradle', barrel: 'six', optic: 'range' },
    damage: 150,
    rateOfFire: 6,
    projectileSpeed: 170,
    range: 180,
    projectileMass: 40,
    muzzleVelocity: 260,
    barrelLength: 1.1,
    tracerColor: '#fb923c',
    blastRadius: 3,
    size: 'light',
    damageType: 'explosive',
    magazine: 12,
    reload: 12,
    salvo: 3,
    homing: true,
    needsLock: true,
  },
  {
    id: 'wpn-rovo-r4',
    name: 'ROVO R-4',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'II',
    description:
      'Lanciarazzi a salve. Quattro razzi per volta, con un\'esplosione larga: prende anche chi sta dietro un riparo.',
    weight: 1200,
    power: -0.6,
    armor: 180,
    cost: 74000,
    weaponClass: 'missile',
    kit: { receiver: 'cradle', barrel: 'eight', optic: 'ball' },
    damage: 135,
    rateOfFire: 8,
    projectileSpeed: 200,
    range: 150,
    projectileMass: 36,
    muzzleVelocity: 240,
    barrelLength: 1.0,
    tracerColor: '#f97316',
    blastRadius: 6,
    size: 'light',
    damageType: 'explosive',
    magazine: 16,
    reload: 12,
    salvo: 4,
  },
  {
    id: 'wpn-grandine-a9',
    name: 'GRANDINE A-9',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'III',
    description:
      'Artiglieria a razzi. Spara verso l\'alto una pioggia di razzi che ricade sul punto mirato. Non colpisce sotto i 300 m.',
    weight: 1500,
    power: -0.8,
    armor: 240,
    cost: 128000,
    weaponClass: 'missile',
    kit: { receiver: 'cradle', barrel: 'mortar', optic: 'ball' },
    damage: 120,
    rateOfFire: 6,
    projectileSpeed: 150,
    range: 330,
    projectileMass: 30,
    muzzleVelocity: 180,
    barrelLength: 1.1,
    tracerColor: '#fca5a5',
    blastRadius: 5,
    size: 'light',
    damageType: 'explosive',
    magazine: 24,
    reload: 15,
    salvo: 4,
    arc: true,
    minRange: 90,
  },
  {
    id: 'wpn-egida',
    name: 'EGIDA',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'II',
    description:
      'Scudo corazzato. Non spara: assorbe i colpi cinetici ed esplosivi che arrivano dal davanti finché non viene distrutto. Si monta su attacchi leggeri e medi.',
    weight: 1700,
    power: -0.4,
    armor: 900,
    cost: 88000,
    weaponClass: 'shield',
    kit: 'shield',
    damage: 0,
    rateOfFire: 0,
    projectileSpeed: 0,
    range: 0,
    projectileMass: 0,
    muzzleVelocity: 0,
    barrelLength: 0.6,
    tracerColor: '#7dd3fc',
    blastRadius: 0,
    size: 'light',
    shield: 3000,
  },
  {
    id: 'wpn-raffica-m24',
    name: 'RAFFICA M-24',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'III',
    description:
      'La Raffica a doppia canna per attacchi medi: stessa accelerazione dopo tre secondi, il doppio dei colpi.',
    weight: 1900,
    power: -1.6,
    armor: 320,
    cost: 112000,
    weaponClass: 'ballistic',
    kit: { receiver: 'heavy', barrel: 'rotary', feed: 'belt', optic: 'range' },
    damage: 42,
    rateOfFire: 16,
    projectileSpeed: 300,
    range: 150,
    projectileMass: 0.32,
    muzzleVelocity: 1050,
    barrelLength: 1.6,
    tracerColor: '#fbbf24',
    blastRadius: 0.4,
    size: 'medium',
    damageType: 'kinetic',
    magazine: 150,
    reload: 10,
    spinUp: { after: 3, factor: 1.5 },
    shieldBonus: 1.6,
  },
  {
    id: 'wpn-falco-m40',
    name: 'FALCO M-40',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'III',
    description:
      'La Falco per attacchi medi: proiettili più pesanti che oltre i 400 m fanno un quarto di danno in più.',
    weight: 2100,
    power: -1.7,
    armor: 340,
    cost: 138000,
    weaponClass: 'ballistic',
    kit: { receiver: 'heavy', barrel: 'heavy', tip: 'brake', feed: 'box', optic: 'scope' },
    damage: 72,
    rateOfFire: 8,
    projectileSpeed: 400,
    range: 240,
    projectileMass: 0.8,
    muzzleVelocity: 1300,
    barrelLength: 2.1,
    tracerColor: '#fde68a',
    blastRadius: 0.6,
    size: 'medium',
    damageType: 'kinetic',
    magazine: 80,
    reload: 10,
    longRange: { from: 120, factor: 1.25 },
  },
  {
    id: 'wpn-maglio-p8',
    name: 'MAGLIO P-8',
    manufacturer: 'BASTION ARMS',
    category: 'weapon',
    tier: 'III',
    description:
      'Fucile a pompa automatico. Rose di pallettoni devastanti sotto i 200 m, che si disperdono più lontano.',
    weight: 2600,
    power: -1.8,
    armor: 420,
    cost: 152000,
    weaponClass: 'ballistic',
    kit: { receiver: 'heavy', barrel: 'heavy', tip: 'flash', feed: 'drum', optic: 'ball' },
    damage: 34,
    rateOfFire: 2.6,
    projectileSpeed: 320,
    range: 150,
    projectileMass: 0.4,
    muzzleVelocity: 900,
    barrelLength: 1.5,
    tracerColor: '#fde047',
    blastRadius: 0.5,
    size: 'heavy',
    damageType: 'kinetic',
    magazine: 10,
    reload: 10,
    pellets: 10,
    falloff: [60, 150],
  },
  {
    id: 'wpn-dardo-c11',
    name: 'DARDO C-11',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    description:
      'Cannone di precisione. Un solo proiettile velocissimo e pesante a ogni colpo: per colpire da lontano.',
    weight: 2800,
    power: -2.2,
    armor: 360,
    cost: 196000,
    weaponClass: 'ballistic',
    kit: { receiver: 'energy', barrel: 'rail', tip: 'rail', feed: 'cells', optic: 'scope' },
    damage: 620,
    rateOfFire: 1.4,
    projectileSpeed: 700,
    range: 330,
    projectileMass: 3.4,
    muzzleVelocity: 2400,
    barrelLength: 2.4,
    tracerColor: '#7dd3fc',
    blastRadius: 1,
    size: 'heavy',
    damageType: 'kinetic',
    magazine: 6,
    reload: 9,
  },
  {
    id: 'wpn-vampa-f6',
    name: 'VAMPA F-6',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'II',
    description:
      'Lanciafiamme. Un getto continuo di combustibile acceso che avvolge il bersaglio: fortissimo sotto i 100 m, inutile oltre i 200.',
    weight: 1000,
    power: -0.5,
    armor: 180,
    cost: 58000,
    weaponClass: 'ballistic',
    kit: { receiver: 'light', barrel: 'lance', tip: 'nozzle', feed: 'tanks', optic: 'ball' },
    damage: 30,
    rateOfFire: 14,
    projectileSpeed: 90,
    range: 60,
    projectileMass: 0.05,
    muzzleVelocity: 60,
    barrelLength: 1.4,
    tracerColor: '#fb923c',
    blastRadius: 0.6,
    size: 'light',
    damageType: 'energy',
    magazine: 140,
    reload: 9,
    falloff: [30, 60],
    flame: true,
  },
  {
    id: 'wpn-folgore-e5',
    name: 'FOLGORE E-5',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    description:
      'Cannone al plasma a carica. Spara dalla batteria di bordo: un colpo a pieno danno se aspetti un secondo e mezzo dall\'ultimo, uno debole se tieni premuto.',
    weight: 1800,
    power: -2.0,
    armor: 300,
    cost: 146000,
    weaponClass: 'energy',
    kit: { receiver: 'energy', barrel: 'plasma', tip: 'emitter', feed: 'cells', optic: 'range' },
    damage: 380,
    rateOfFire: 2,
    projectileSpeed: 260,
    range: 220,
    projectileMass: 0,
    muzzleVelocity: 0,
    barrelLength: 1.6,
    tracerColor: '#a78bfa',
    blastRadius: 2.5,
    size: 'medium',
    damageType: 'energy',
    magazine: 10,
    reload: 8,
    charge: { time: 1.5, min: 0.3 },
  },
  {
    id: 'wpn-sciame-g12',
    name: 'SCIAME G-12',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'III',
    description:
      'Mortaio a grappolo. Lancia una granata a parabola che sopra il bersaglio si apre in sei bombette: copre una piazza intera. Non colpisce sotto i 260 m.',
    weight: 2000,
    power: -0.9,
    armor: 280,
    cost: 142000,
    weaponClass: 'missile',
    kit: { receiver: 'cradle', barrel: 'honeycomb', optic: 'range' },
    damage: 85,
    rateOfFire: 1.2,
    projectileSpeed: 140,
    range: 300,
    projectileMass: 45,
    muzzleVelocity: 170,
    barrelLength: 1.0,
    tracerColor: '#fdba74',
    blastRadius: 3.5,
    size: 'medium',
    damageType: 'explosive',
    magazine: 8,
    reload: 14,
    arc: true,
    minRange: 80,
    cluster: { count: 6, spread: 9 },
  },
  {
    id: 'wpn-ariete-h1',
    name: 'ARIETE H-1',
    manufacturer: 'BASTION ARMS',
    category: 'weapon',
    tier: 'IV',
    description:
      'Lanciarazzi pesante. Un solo razzo grosso e lento per volta, con un\'esplosione larghissima: abbatte un mech leggero in un colpo, ma si vede arrivare.',
    weight: 2900,
    power: -0.9,
    armor: 380,
    cost: 184000,
    weaponClass: 'missile',
    kit: { receiver: 'cradle', barrel: 'ram', optic: 'scope' },
    damage: 900,
    rateOfFire: 0.8,
    projectileSpeed: 120,
    range: 260,
    projectileMass: 120,
    muzzleVelocity: 160,
    barrelLength: 1.6,
    tracerColor: '#f87171',
    blastRadius: 9,
    size: 'heavy',
    damageType: 'explosive',
    magazine: 4,
    reload: 12,
  },
  {
    id: 'wpn-tridente-t3',
    name: 'TRIDENTE T-3',
    manufacturer: 'FERRUM ATLAS',
    category: 'weapon',
    tier: 'IV',
    description: 'Tre canne lunghe a triangolo che sparano insieme. Una salva sola apre una corazza, poi bisogna aspettare: si usa da lontano e mirando.',
    weight: 2900,
    power: -1.6,
    armor: 380,
    cost: 192000,
    weaponClass: 'ballistic',
    kit: { receiver: 'breech', barrel: 'triple', feed: 'box', optic: 'scope' },
    damage: 185,
    rateOfFire: 2.4,
    projectileSpeed: 480,
    range: 310,
    projectileMass: 1.6,
    muzzleVelocity: 1500,
    barrelLength: 2.9,
    tracerColor: '#fdba74',
    blastRadius: 0.9,
    size: 'heavy',
    damageType: 'kinetic',
    magazine: 15,
    reload: 10,
    salvo: 3
  },
  {
    id: 'wpn-quadriga-q4',
    name: 'QUADRIGA Q-4',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    description: 'Autocannone a quattro canne lunghe che sparano a turno: ognuna ha il tempo di raffreddarsi. Tiene sotto tiro un ostile fino a grande distanza.',
    weight: 2700,
    power: -1.8,
    armor: 380,
    cost: 178000,
    weaponClass: 'ballistic',
    kit: { receiver: 'breech', barrel: 'quad', feed: 'belt', optic: 'range' },
    damage: 88,
    rateOfFire: 8,
    projectileSpeed: 420,
    range: 270,
    projectileMass: 0.9,
    muzzleVelocity: 1300,
    barrelLength: 2.8,
    tracerColor: '#fde68a',
    blastRadius: 0.6,
    size: 'heavy',
    damageType: 'kinetic',
    magazine: 96,
    reload: 11
  },
  {
    id: 'wpn-diade-b2',
    name: 'DIADE B-2',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    description: 'Due canne lunghe affiancate, un colpo da ciascuna a ogni pressione. Precisa, abbastanza leggera da montarne due vicine.',
    weight: 2200,
    power: -1.5,
    armor: 320,
    cost: 146000,
    weaponClass: 'ballistic',
    kit: { receiver: 'breech', barrel: 'duo', optic: 'scope' },
    damage: 205,
    rateOfFire: 2.4,
    projectileSpeed: 520,
    range: 300,
    projectileMass: 1.5,
    muzzleVelocity: 1500,
    barrelLength: 2.8,
    tracerColor: '#bae6fd',
    blastRadius: 0.8,
    size: 'medium',
    damageType: 'kinetic',
    magazine: 12,
    reload: 9,
    salvo: 2
  },
  {
    id: 'wpn-bombarda-s9',
    name: 'BOMBARDA S-9',
    manufacturer: 'BASTION ARMS',
    category: 'weapon',
    tier: 'III',
    description: 'Cannone corto e grosso con il tamburo da otto colpi. Granate lente che scoppiano larghe: pericolosa da vicino, imprecisa da lontano.',
    weight: 2500,
    power: -1.2,
    armor: 420,
    cost: 158000,
    weaponClass: 'ballistic',
    kit: { receiver: 'turret', barrel: 'siege', optic: 'range' },
    damage: 260,
    rateOfFire: 1.3,
    projectileSpeed: 210,
    range: 190,
    projectileMass: 7,
    muzzleVelocity: 420,
    barrelLength: 2.1,
    tracerColor: '#fb923c',
    blastRadius: 4,
    size: 'heavy',
    damageType: 'explosive',
    magazine: 8,
    reload: 11
  },
  {
    id: 'wpn-gemella-g10',
    name: 'GEMELLA G-10',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    description: 'Due mitragliatrici rotanti sullo stesso castello, ingranate una sull\'altra. Dopo tre secondi va a regime. Da vicino consuma gli scudi in un attimo.',
    weight: 2300,
    power: -1.7,
    armor: 340,
    cost: 134000,
    weaponClass: 'ballistic',
    kit: { receiver: 'twin', barrel: 'gemini', feed: 'belt', optic: 'range' },
    damage: 38,
    rateOfFire: 20,
    projectileSpeed: 300,
    range: 145,
    projectileMass: 0.3,
    muzzleVelocity: 1050,
    barrelLength: 1.9,
    tracerColor: '#fbbf24',
    blastRadius: 0.4,
    size: 'medium',
    damageType: 'kinetic',
    magazine: 200,
    reload: 11,
    spinUp: { after: 3, factor: 1.4 },
    shieldBonus: 1.5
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
    cost: 156000,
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
    cost: 88000,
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
    cost: 312000,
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
    cost: 104000,
    heat: 30,
    coreColor: '#5eead4',
    spinUp: 0.8
  }
]

/* -------------------------------------------------------------------------- */
/* CLASSE TITAN                                                               */
/* Pezzi a parte: stessa scala di progetto, ingranditi dal rig (vedi          */
/* MECH_CLASS_SCALE). Masse, potenze e rinculi sono già quelli reali.         */
/* -------------------------------------------------------------------------- */

const TITAN_CHASSIS: ChassisPart[] = [
  {
    id: 'chassis-titan-citadel',
    name: 'CITADEL-1',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'chassis',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Scafo Titan da prima linea. Cittadella corazzata a doppio guscio, plancia di comando rialzata e due piloni dorsali per artiglieria pesante.',
    weight: 34000,
    power: -5.5,
    armor: 14500,
    cost: 1480000,
    style: 'model',
    silhouette: { torso: [1.6, 1.4, 1.5], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'ironclad'
  },
  {
    id: 'chassis-titan-warlord',
    name: 'WARLORD-2',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'chassis',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Scafo Titan più stretto e slanciato. Sei tonnellate in meno della Citadel a prezzo di un quinto della corazza: lascia margine per armi più pesanti.',
    weight: 28000,
    power: -4.6,
    armor: 11500,
    cost: 1210000,
    style: 'model',
    silhouette: { torso: [3.08, 2.75, 3.48], head: 'visor' },
    hardpoints: shoulderHardpoints('heavy'),
    skin: 'military'
  }
]

const TITAN_LEGS: LegsPart[] = [
  {
    id: 'legs-titan-biped',
    name: 'COLOSSUS T-BIPED',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'legs',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Bipede Titan con doppio attuatore per coscia e piede a quattro artigli. Regge 115 tonnellate; l\'appoggio largo compensa il baricentro alto.',
    weight: 19500,
    power: -6.8,
    armor: 7200,
    cost: 690000,
    legType: 'biped',
    maxLoad: 115000,
    stability: 90,
    hipHeight: 2.25,
    supportWidth: 3.1,
    supportDepth: 1.63,
    skin: 'ironclad'
  },
  {
    id: 'legs-titan-strider',
    name: 'MAMMOTH T-STRIDER',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'legs',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Bipede Titan a passo corto, più basso e più largo del Colossus: regge 140 tonnellate e non si sbilancia nemmeno sotto la propria raffica.',
    weight: 26000,
    power: -8.0,
    armor: 9400,
    cost: 820000,
    legType: 'biped',
    maxLoad: 140000,
    stability: 95,
    hipHeight: 1.55,
    supportWidth: 2.61,
    supportDepth: 1.38,
    skin: 'military'
  }
]

const TITAN_ARMS: ArmsPart[] = [
  {
    id: 'arms-titan-rampart',
    name: 'RAMPART T-ARMS',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'arms',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Braccia Titan con spallacci a scudo e servo di spalla sovradimensionato: assorbono il rinculo dei calibri da assedio senza perdere la mira.',
    weight: 11500,
    power: -3.4,
    armor: 4600,
    cost: 410000,
    style: 'heavy',
    length: 1.95,
    recoilAbsorb: 0.88,
    skin: 'ironclad'
  },
  {
    id: 'arms-titan-reaver',
    name: 'REAVER T-ARMS',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'arms',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Braccia Titan da mischia, più leggere e con avambraccio lungo. Il servo è più morbido: le armi pesanti impiegano di più a tornare in linea.',
    weight: 8800,
    power: -2.6,
    armor: 3900,
    cost: 335000,
    style: 'brawler',
    length: 2.0,
    recoilAbsorb: 0.66,
    skin: 'military'
  }
]

const TITAN_WEAPONS: WeaponPart[] = [
  {
    id: 'wpn-titan-longbow',
    name: 'LONGBOW SIEGE RAIL',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Cannone a rotaia da assedio. Un dardo da 24 kg: 60 kN·s di rinculo per colpo, quanto otto railgun standard.',
    weight: 7800,
    power: -9.5,
    armor: 1200,
    cost: 760000,
    weaponClass: 'ballistic',
    kit: { receiver: 'energy', barrel: 'rail', tip: 'rail', feed: 'box', optic: 'range' },
    damage: 2600,
    rateOfFire: 0.4,
    projectileSpeed: 420,
    range: 450,
    projectileMass: 24,
    muzzleVelocity: 2500,
    barrelLength: 2.5,
    tracerColor: '#cfe6f5',
    blastRadius: 1.6
  },
  {
    id: 'wpn-titan-tremor',
    name: 'TREMOR HOWITZER',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'weapon',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Obice a canna corta. Granata da 260 kg in tiro curvo: danno ad area enorme, un colpo ogni sette secondi.',
    weight: 9400,
    power: -3.8,
    armor: 1800,
    cost: 690000,
    weaponClass: 'ballistic',
    kit: { receiver: 'cradle', barrel: 'mortar', optic: 'range' },
    damage: 4200,
    rateOfFire: 0.14,
    projectileSpeed: 70,
    range: 480,
    projectileMass: 260,
    muzzleVelocity: 240,
    barrelLength: 1.4,
    tracerColor: '#f2c9a0',
    blastRadius: 7
  },
  {
    id: 'wpn-titan-thresher',
    name: 'THRESHER ROTARY',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Cannone rotante a sei canne da 57 mm. Rinculo modesto per colpo, ma continuo: sulle braccia leggere fa perdere la linea di tiro.',
    weight: 5200,
    power: -4.2,
    armor: 900,
    cost: 480000,
    weaponClass: 'ballistic',
    kit: { receiver: 'heavy', barrel: 'rotary', feed: 'belt', optic: 'scope' },
    damage: 310,
    rateOfFire: 11,
    projectileSpeed: 260,
    range: 260,
    projectileMass: 2.6,
    muzzleVelocity: 1080,
    barrelLength: 2.0,
    tracerColor: '#f5d48a',
    blastRadius: 0.5
  },
  {
    id: 'wpn-titan-bulwark',
    name: 'BULWARK AUTOCANNON',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Cannone automatico da 120 mm. Il compromesso della classe Titan: buona cadenza, buona penetrazione, rinculo gestibile da qualunque braccio.',
    weight: 6100,
    power: -3.0,
    armor: 1100,
    cost: 520000,
    weaponClass: 'ballistic',
    kit: { receiver: 'heavy', barrel: 'heavy', tip: 'brake', feed: 'belt', optic: 'range' },
    damage: 1150,
    rateOfFire: 1.3,
    projectileSpeed: 240,
    range: 300,
    projectileMass: 9.5,
    muzzleVelocity: 1250,
    barrelLength: 2.2,
    tracerColor: '#f2b866',
    blastRadius: 1.2
  },
  {
    id: 'wpn-titan-sunspear',
    name: 'SUNSPEAR BEAM',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'weapon',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Fascio a stato solido da 14 MW. Nessun rinculo e precisione assoluta: il limite è solo quanta potenza avanza al reattore.',
    weight: 4600,
    power: -14,
    armor: 700,
    cost: 840000,
    weaponClass: 'energy',
    kit: { receiver: 'energy', barrel: 'laser', tip: 'emitter', feed: 'cells', optic: 'ball' },
    damage: 1900,
    rateOfFire: 0.9,
    projectileSpeed: 450,
    range: 420,
    projectileMass: 0,
    muzzleVelocity: 0,
    barrelLength: 2.1,
    tracerColor: '#ffd9a8',
    blastRadius: 0.4
  },
  {
    id: 'wpn-titan-cleaver',
    name: 'CLEAVER T-BLADE',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'weapon',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Lama termica lunga trecento metri. Non spara: il servo di spalla esegue il fendente e lo scafo ne subisce tutta la reazione.',
    weight: 3900,
    power: -2.4,
    armor: 1600,
    cost: 390000,
    weaponClass: 'melee',
    kit: { receiver: 'light', barrel: 'blade' },
    damage: 3400,
    rateOfFire: 0.8,
    projectileSpeed: 0,
    range: 9,
    projectileMass: 0,
    muzzleVelocity: 0,
    barrelLength: 2.3,
    tracerColor: '#f29a66',
    blastRadius: 1.5
  }
]

const TITAN_REACTORS: ReactorPart[] = [
  {
    id: 'reactor-titan-sunforge',
    name: 'SUNFORGE TWIN CORE',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'reactor',
    tier: 'IV',
    mechClass: 'titan',
    description:
      'Doppio nucleo a fusione da 62 MW. Alimenta qualunque configurazione Titan, comprese le armi a fascio, al prezzo di dodici tonnellate sulla schiena.',
    weight: 12000,
    power: 62,
    armor: 2200,
    cost: 980000,
    heat: 90,
    coreColor: '#f2b866',
    spinUp: 2.6
  },
  {
    id: 'reactor-titan-keel',
    name: 'KEEL FISSION STACK',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'reactor',
    tier: 'III',
    mechClass: 'titan',
    description:
      'Pila a fissione da 44 MW. Quattro tonnellate più leggera della Sunforge: basta per le armi balistiche, non per un fascio più un railgun.',
    weight: 8000,
    power: 44,
    armor: 1900,
    cost: 610000,
    heat: 60,
    coreColor: '#d9e3ea',
    spinUp: 1.8
  }
]

/* -------------------------------------------------------------------------- */
/* ELETTRONICA DI BORDO                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Radar, telemetro laser, calcolatore di tiro, stabilizzazione e guerra
 * elettronica. Consumano decine di kW, non MW: pesano sul bilancio energetico
 * poco, sulla distinta (schede, cablaggio) molto.
 */
export const ELECTRONICS_PARTS: ElectronicsPart[] = [
  {
    id: 'elx-sentry-s1',
    name: 'SENTRY S1',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'electronics',
    tier: 'I',
    style: 'mast',
    description:
      'Suite di base: radar di sorveglianza su albero, telemetro laser a impulso singolo, stabilizzazione elementare. Vede poco lontano ma non si rompe mai.',
    weight: 180,
    power: -0.04,
    armor: 80,
    cost: 38000,
    sensorRange: 160,
    rangingError: 0.08,
    stabilization: 0.2,
    ecm: 0,
    datalink: 1,
    wiring: 2.4
  },
  {
    id: 'elx-kestrel-r2',
    name: 'LONGSIGHT R2',
    manufacturer: 'KESTREL SYSTEMS',
    category: 'electronics',
    tier: 'II',
    style: 'dome',
    description:
      'Radar a scansione in una cupola dorsale: scopre un mech a quasi un chilometro, anche dietro i palazzi. Telemetro e stabilizzatore di classe media.',
    weight: 260,
    power: -0.07,
    armor: 100,
    cost: 72000,
    sensorRange: 280,
    rangingError: 0.04,
    stabilization: 0.35,
    ecm: 0.1,
    datalink: 2,
    wiring: 3.6
  },
  {
    id: 'elx-aegis-fc3',
    name: 'TALON FC-3',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'electronics',
    tier: 'III',
    style: 'array',
    description:
      "Calcolatore di tiro con telemetro laser continuo all'1% e piattaforme giroscopiche sulle armi: si spara camminando quasi come da fermi.",
    weight: 340,
    power: -0.1,
    armor: 120,
    cost: 118000,
    sensorRange: 220,
    rangingError: 0.01,
    stabilization: 0.75,
    ecm: 0.15,
    datalink: 2,
    wiring: 5.1
  },
  {
    id: 'elx-orbital-ew4',
    name: 'NIGHTVEIL EW-4',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'electronics',
    tier: 'IV',
    style: 'dome',
    description:
      'Guerra elettronica: disturba i sensori di mira degli ostili e ne allarga gli errori di oltre la metà. Radar a lunga portata, collegamento dati a tre canali.',
    weight: 420,
    power: -0.15,
    armor: 130,
    cost: 164000,
    sensorRange: 300,
    rangingError: 0.02,
    stabilization: 0.55,
    ecm: 0.6,
    datalink: 3,
    wiring: 6.8
  }
]

const TITAN_ELECTRONICS: ElectronicsPart[] = [
  {
    id: 'elx-titan-bastion',
    name: 'BASTION C2 SUITE',
    manufacturer: 'AEGIS DYNAMICS',
    category: 'electronics',
    tier: 'III',
    mechClass: 'titan',
    style: 'array',
    description:
      'Posto di comando di un Titan: radar a schiera, calcolatore di tiro per sei armi, quattro canali verso la base. Quattordici chilometri di cavi.',
    weight: 1400,
    power: -0.25,
    armor: 400,
    cost: 320000,
    sensorRange: 380,
    rangingError: 0.015,
    stabilization: 0.8,
    ecm: 0.3,
    datalink: 4,
    wiring: 14
  },
  {
    id: 'elx-titan-oracle',
    name: 'ORACLE SIGINT CORE',
    manufacturer: 'ORBITAL FOUNDRIES',
    category: 'electronics',
    tier: 'IV',
    mechClass: 'titan',
    style: 'dome',
    description:
      'Intercettazione e disturbo a largo spettro sotto una cupola rinforzata: vede a un chilometro e mezzo e acceca i sistemi di mira vicini.',
    weight: 1900,
    power: -0.35,
    armor: 480,
    cost: 470000,
    sensorRange: 460,
    rangingError: 0.008,
    stabilization: 0.9,
    ecm: 0.55,
    datalink: 6,
    wiring: 19
  }
]

/** Elettronica di fabbrica per classe: quella che ricevono i salvataggi che non l'hanno. */
export const DEFAULT_ELECTRONICS: Record<MechClass, string> = {
  standard: 'elx-sentry-s1',
  titan: 'elx-titan-bastion'
}

/* -------------------------------------------------------------------------- */
/* Indexes & helpers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Serie storica: gli stessi pezzi con il modello 3D usato fino alla 1.12.0. Si comprano solo
 * come mech completi (`mechCatalog.ts`): l'arsenale e l'officina non li propongono.
 */
const HISTORIC_DESCRIPTIONS: Record<string, string> = {
  'chassis-aegis-7': 'Telaio d\'assalto modulare. Piastre a strati, gabbia di sopravvivenza rinforzata e quattro hardpoint di serie. Lo standard operativo della Fonderia.',
  'legs-atlas-biped': 'Bipede pesante con attuatori idraulici gemelli e piedi ad alta aderenza. Il punto di riferimento per carichi fino a 26 tonnellate.',
  'arms-bulwark': 'Braccia da assalto con spallacci corazzati e smorzatori di rinculo. Pensate per sostenere cannoni pesanti senza perdere precisione.',
  'chassis-ironclad-gr1': 'Telaio da linea con i lanciatori dorsali incorporati sopra le spalle. Viene da un modello 3D intero («Mech gameready» di Dmitriev Nikita, CC BY 4.0): le armi dorsali sono le sue.',
  'legs-ironclad-gr1': 'Bipede a tre snodi con piedi larghi ad artigli, dal modello «Mech gameready». Garretto lungo e appoggio ampio: stabile anche sotto un carico pesante.',
  'arms-ironclad-gr1': 'Spalle corazzate con l\'arma appesa direttamente al perno, senza avambraccio: dal modello «Mech gameready». L\'arma montata spara dalla canna rotante del modello.',
  'chassis-arachne-q4': 'Carapace da quadrupede più leggero del Colosso, con due torrette dorsali a doppia canna incorporate: sono le sue armi dorsali. Si regge su quattro zampe ad arco; dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».',
  'legs-arachne-q4': 'Quattro zampe ad arco con artigli d\'acciaio e anche massicce. Un passo largo e un appoggio enorme: regge carichi pesanti e non si ribalta. Dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».',
  'arms-arachne-q4': 'Il quadrupede non ha braccia: due affusti fissi sul fronte del carapace, in basso, reggono anche le armi pesanti. Dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».',
  'chassis-hawk-m1': 'Telaio d\'assalto mimetico verde-bruno: cabina blindata con il vetro blu al centro, due cassoni sui fianchi con un cannone a canne gemelle ciascuno e due cassoni dorsali per il supporto a lungo raggio. Dal modello 3D «mech_model».',
  'legs-hawk-m1': 'Gambe a colonna con ginocchiera sporgente e polpaccio a piastra: appoggio stretto, ma reggono un busto d\'assalto. Dal modello 3D «mech_model».',
  'arms-hawk-m1': 'I due cassoni esterni del busto con i cannoni a canne gemelle: l\'arma montata spara dalle loro canne. Dal modello 3D «mech_model».',
  'chassis-pike-p0': 'Telaio d\'assalto verde-oliva con la cabina a cupola corazzata: sui fianchi due moduli a canne lunghe con lanciarazzi e cassa munizioni, sul tetto un lanciamissili girevole. Dal modello 3D «mech_pvo».',
  'legs-pike-p0': 'Gambe a zampa di rapace: ginocchio all\'indietro, stinco lungo e piedi a tre artigli. Dal modello 3D «mech_pvo».',
  'arms-pike-p0': 'Un modulo per lato, a canne lunghe: da una parte un lanciarazzi a due tubi, dall\'altra la cassa munizioni con i nastri. Dal modello 3D «mech_pvo».',
  'chassis-paladin-d1': 'Telaio a guscio grigio-nero con strisce arancio: busto massiccio a scudo, un serbatoio cilindrico da un lato e una mitragliatrice a tre canne dall\'altro. Dal modello 3D «military_mech».',
  'legs-paladin-d1': 'Gambe tozze con cosce a botte, stinchi squadrati e piedi a tre artigli. Dal modello 3D «military_mech».',
  'arms-paladin-d1': 'Braccio con la mitragliatrice a tre canne da un lato, il grosso serbatoio con una lancia sottile dall\'altro. Dal modello 3D «military_mech».',
  'chassis-treader-t1': 'Telaio da ricognizione corto e largo: busto enorme su gambe basse, spalle massicce e un cannone lungo da un lato. Dal modello 3D «battle_mech».',
  'legs-treader-t1': 'Gambe corte e robuste, con il ginocchio basso e piedi ad artiglio. Dal modello 3D «battle_mech».',
  'arms-treader-t1': 'Spalle massicce che reggono l\'arma: da un lato una mitragliatrice, dall\'altro un cannone lungo. Dal modello 3D «battle_mech».',
  'chassis-arachne-q6': 'Colosso a quattro zampe ad arco con artigli d\'acciaio e due torrette dorsali a doppia canna. Lento, altissimo: fa piovere fuoco dall\'alto sul campo. Dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».',
  'legs-arachne-q6': 'Quattro zampe ad arco che escono dal corpo quasi in orizzontale e scendono in artigli ricurvi verso l\'interno: appoggio larghissimo. Dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».',
  'arms-arachne-q6': 'Il colosso non ha braccia: due affusti fissi sul fronte del corpo reggono anche le armi pesanti. Dalla scultura 3D «ZBrush 4R4 how to draw mech using insert mesh».'
}
export const historicId = (id: string): string => `${id}-storico`
const HISTORIC_PARTS = [...CHASSIS_PARTS, ...LEGS_PARTS, ...ARMS_PARTS]
  .filter((part) => part.id in HISTORIC_DESCRIPTIONS)
  .map((part) => ({ ...part, id: historicId(part.id), name: `${part.name} serie storica`, description: HISTORIC_DESCRIPTIONS[part.id], skin: `${part.skin}-storico`, catalogOnly: true }) as Part)

export const ALL_PARTS: Part[] = [
  ...CHASSIS_PARTS,
  ...LEGS_PARTS,
  ...ARMS_PARTS,
  ...WEAPON_PARTS,
  ...REACTOR_PARTS,
  ...ELECTRONICS_PARTS,
  ...TITAN_CHASSIS,
  ...TITAN_LEGS,
  ...TITAN_ARMS,
  ...TITAN_WEAPONS,
  ...TITAN_REACTORS,
  ...TITAN_ELECTRONICS,
  ...HISTORIC_PARTS
]

export const PART_INDEX: Record<string, Part> = Object.fromEntries(
  ALL_PARTS.map((part) => [part.id, part])
) as Record<string, Part>

export const PART_CATEGORIES: PartCategory[] = ['weapon', 'legs', 'chassis', 'arms', 'reactor', 'electronics']

export function partClass(part: Part | undefined): MechClass {
  return part?.mechClass ?? 'standard'
}

/** I pezzi di una categoria montabili su un telaio di quella classe. */
export function partsFor(category: PartCategory, mechClass: MechClass): Part[] {
  return ALL_PARTS.filter((part) => part.category === category && partClass(part) === mechClass && !part.catalogOnly)
}

/** Classe di un loadout: la decide il telaio, in mancanza le gambe. */
export function loadoutClass(resolved: ResolvedLoadout): MechClass {
  return partClass(resolved.chassis ?? resolved.legs)
}

export const CATEGORY_META: Record<PartCategory, { label: string; short: string; description: string }> = {
  chassis: { label: 'Telai', short: 'Telaio', description: 'Nucleo e hardpoint' },
  legs: { label: 'Gambe', short: 'Gambe', description: 'Carico e stabilità' },
  arms: { label: 'Braccia', short: 'Braccia', description: 'Attacchi per armi' },
  weapon: { label: 'Armi', short: 'Armi', description: 'Potenza di fuoco' },
  reactor: { label: 'Reattori', short: 'Reattore', description: 'Bilancio energetico' },
  electronics: { label: 'Elettronica', short: 'Elettronica', description: 'Sensori, tiro, disturbo' }
}

export const MOUNT_LABELS: Record<MountId, { label: string; short: string }> = {
  leftShoulder: { label: 'Pilone dorsale sinistro', short: 'Dorso sx' },
  rightShoulder: { label: 'Pilone dorsale destro', short: 'Dorso dx' },
  leftHand: { label: 'Braccio sinistro', short: 'Braccio sx' },
  rightHand: { label: 'Braccio destro', short: 'Braccio dx' }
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

export function getElectronics(id: string | null | undefined): ElectronicsPart | undefined {
  const part = getPart(id)
  return part?.category === 'electronics' ? part : undefined
}

/** Gambe tolte dal catalogo quando i mech sono diventati tutti bipedi, e il bipede che le sostituisce. */
export const RETIRED_LEGS: Record<string, string> = {
  'legs-bastion-quad': 'legs-bastion-biped',
  'legs-mk4-tracks': 'legs-mk4-strider',
  'legs-titan-quad': 'legs-titan-strider'
}

/** Armi standard tolte quando è arrivato il catalogo a caricatori, e quella che le sostituisce. */
export const RETIRED_WEAPONS: Record<string, string> = {
  'wpn-railgun-mk9': 'wpn-dardo-c11',
  'wpn-vulcan-v30': 'wpn-raffica-l12',
  'wpn-hydra-6': 'wpn-vortice-s3',
  'wpn-plasma-lance': 'wpn-falco-m40',
  'wpn-reaper-blade': 'wpn-maglio-p8',
  'wpn-marauder-40': 'wpn-raffica-m24',
  'wpn-helios-l2': 'wpn-falco-l20',
  'wpn-quake-mortar': 'wpn-grandine-a9'
}

/** Ogni pezzo ritirato, gambe e armi, con il suo sostituto. */
export const RETIRED_PARTS: Record<string, string> = { ...RETIRED_LEGS, ...RETIRED_WEAPONS }

const SIZE_RANK: Record<WeaponSize, number> = { light: 0, medium: 1, heavy: 2 }
/** La stessa famiglia d'arma una taglia più piccola: un attacco troppo piccolo riceve questa. */
const SMALLER: Record<string, string> = {
  'wpn-dardo-c11': 'wpn-falco-m40',
  'wpn-maglio-p8': 'wpn-raffica-m24',
  'wpn-falco-m40': 'wpn-falco-l20',
  'wpn-raffica-m24': 'wpn-raffica-l12'
}

/** Taglia di un'arma: dichiarata, o dal peso per le armi che non la dichiarano. I Titan sono tutti pesanti. */
export function weaponSize(weapon: WeaponPart): WeaponSize {
  if (weapon.size) return weapon.size
  if (weapon.mechClass === 'titan') return 'heavy'
  return weapon.weight > 2400 ? 'heavy' : weapon.weight > 1600 ? 'medium' : 'light'
}

/** Taglia di un attacco: le spalle dal telaio, le mani dalle braccia (le pesanti reggono armi pesanti). */
export function mountSize(loadout: Pick<Loadout, 'chassisId' | 'armsId'>, mount: MountId): WeaponSize {
  const chassis = getChassis(loadout.chassisId)
  if (chassis?.mechClass === 'titan') return 'heavy'
  if (mount === 'leftShoulder' || mount === 'rightShoulder') return chassis?.hardpoints.find((entry) => entry.id === mount)?.size ?? 'medium'
  const style = getArms(loadout.armsId)?.style
  return style === 'heavy' ? 'heavy' : style === 'light' ? 'light' : 'medium'
}

/** L'arma ci sta nell'attacco. */
export function fitsMount(loadout: Pick<Loadout, 'chassisId' | 'armsId'>, mount: MountId, weapon: WeaponPart): boolean {
  return SIZE_RANK[weaponSize(weapon)] <= SIZE_RANK[mountSize(loadout, mount)]
}

/**
 * Coppie di telaio e gambe che l'arsenale non lascia montare insieme: da ferme, con il carico
 * di fabbrica, si ribaltano in avanti dopo qualche secondo (la prova di `tests/marcia.test.ts`
 * le trova provando tutte le coppie; ogni coppia che non regge deve stare qui con il suo motivo,
 * e ogni coppia qui deve cadere davvero).
 *
 * Oggi è vuoto: con i sei modelli 3D sostituiti per la licenza (PALADIN, TAURUS-6 e gli altri
 * hanno la sagoma e le gambe dei modelli tenuti) tutte le 424 coppie restano in piedi. Il meccanismo
 * resta per i modelli futuri: `'chassis-id|legs-id': 'motivo'`.
 */
export const UNSTABLE_PAIRS: Record<string, string> = {}

/** Il motivo per cui telaio e gambe non si montano insieme, o null se la coppia va bene. */
export function pairBan(chassisId: string | null | undefined, legsId: string | null | undefined): string | null {
  const reason = UNSTABLE_PAIRS[`${chassisId}|${legsId}`]
  if (!reason) return null
  return `${getPart(chassisId)?.name ?? chassisId} su ${getPart(legsId)?.name ?? legsId}: ${reason}`
}

/** Il divieto che scatta montando questo pezzo sul loadout: solo telai e gambe, e solo se la coppia che ne esce non regge. */
export function installBan(loadout: Pick<Loadout, 'chassisId' | 'legsId'>, part: Part): string | null {
  if (part.category === 'chassis') return pairBan(part.id, loadout.legsId)
  if (part.category === 'legs') return pairBan(loadout.chassisId, part.id)
  return null
}

/** Porta un loadout salvato con una versione precedente a quella attuale: pezzi ritirati, armi troppo grandi, elettronica mancante. */
export function normalizeLoadout(loadout: Loadout): Loadout {
  const legsId = RETIRED_LEGS[loadout.legsId] ?? loadout.legsId
  let changed = legsId !== loadout.legsId
  const weapons: Loadout['weapons'] = { ...loadout.weapons }
  for (const mount of Object.keys(weapons) as MountId[]) {
    let id = weapons[mount]
    if (!id) continue
    id = RETIRED_WEAPONS[id] ?? id
    // Un'arma nuova più grande dell'attacco scende di taglia nella sua famiglia.
    for (let weapon = getWeapon(id); weapon && !fitsMount(loadout, mount, weapon) && SMALLER[id]; weapon = getWeapon(id)) id = SMALLER[id]
    if (id !== weapons[mount]) {
      weapons[mount] = id
      changed = true
    }
  }
  return withElectronics(changed ? { ...loadout, legsId, weapons } : loadout)
}

/** Un loadout salvato prima dell'elettronica di bordo riceve quella di fabbrica della sua classe. */
export function withElectronics(loadout: Loadout): Loadout {
  if (loadout.electronicsId && getElectronics(loadout.electronicsId)) return loadout
  const mechClass = partClass(getChassis(loadout.chassisId) ?? getLegs(loadout.legsId))
  return { ...loadout, electronicsId: DEFAULT_ELECTRONICS[mechClass] }
}

export function getWeapon(id: string | null | undefined): WeaponPart | undefined {
  const part = getPart(id)
  return part?.category === 'weapon' ? part : undefined
}

/**
 * I pezzi di un mech come sono davvero montati: al livello a cui l'officina ha portato
 * ogni modello e con quello che ci aggiunge il pilota (vedi `tuning.ts`). Un mech di
 * serie (`stock`) resta di fabbrica.
 */
export function resolveLoadout(loadout: Loadout): ResolvedLoadout {
  const tuning = loadout.stock ? null : getTuning()
  const perks = tuning ? tuning.perks(loadout.pilotId) : NO_PERKS
  const tuned = <P extends Part>(part: P | undefined): P | undefined => (part && tuning ? tunePart(part, tuning.level(part.id), perks) : part)
  const weapons: Partial<Record<MountId, WeaponPart>> = {}
  for (const key of Object.keys(loadout.weapons) as MountId[]) {
    const weapon = tuned(getWeapon(loadout.weapons[key] ?? null))
    if (weapon) weapons[key] = weapon
  }
  return {
    chassis: tuned(getChassis(loadout.chassisId)),
    legs: tuned(getLegs(loadout.legsId)),
    arms: tuned(getArms(loadout.armsId)),
    reactor: tuned(getReactor(loadout.reactorId)),
    electronics: tuned(getElectronics(loadout.electronicsId)),
    weapons
  }
}

export const ALL_MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder', 'leftHand', 'rightHand']

/**
 * Quali attacchi esistono su questo telaio: i piloni dorsali dipendono dagli
 * hardpoint dello chassis, quelli delle mani dalla presenza delle braccia.
 */
export function getMountAvailability(loadout: Loadout): Record<MountId, boolean> {
  const hardpoints = getChassis(loadout.chassisId)?.hardpoints ?? []
  const hasArms = Boolean(getArms(loadout.armsId))
  return {
    leftShoulder: hardpoints.some((hardpoint) => hardpoint.id === 'leftShoulder'),
    rightShoulder: hardpoints.some((hardpoint) => hardpoint.id === 'rightShoulder'),
    leftHand: hasArms,
    rightHand: hasArms
  }
}

/** Nessun attacco disponibile porta un'arma: il mecha è disarmato. */
export function isDisarmed(loadout: Loadout): boolean {
  const available = getMountAvailability(loadout)
  return (Object.keys(available) as MountId[]).every((mount) => !available[mount] || !getWeapon(loadout.weapons[mount]))
}
