import { getPart, historicId } from '@/data/partsCatalog'
import { LABOR_RATE } from '@/lib/economy'
import { billOf, billValue, laborHours } from '@/lib/production'
import type { Loadout, MechClass } from '@/types/mecha'

/* ============================================================================
 * Catalogo dei mech
 * Modelli completi venduti da altre aziende: si pagano all'ordine e arrivano
 * dopo i giorni di consegna, già montati e collaudati in fabbrica. Costano più
 * che costruirli in casa, ma non chiedono materiali né livelli d'accesso.
 * ========================================================================== */

export interface MechOffer {
  id: string
  model: string
  maker: string
  description: string
  mechClass: MechClass
  leadDays: number
  loadout: Loadout
  /** Progetto importato dall'azienda stessa. */
  own?: true
}

const OFFERS: MechOffer[] = [
  {
    id: 'meridian-md7',
    model: 'MD-7 Presidio',
    maker: 'Meridian Dynamics',
    description: 'Bipede da presidio a passo corto, lento e quasi impossibile da ribaltare',
    mechClass: 'standard',
    leadDays: 5,
    loadout: {
      chassisId: 'chassis-nomad-4',
      legsId: 'legs-mk4-strider',
      armsId: 'arms-raptor',
      reactorId: 'reactor-nomad-cell',
      electronicsId: 'elx-sentry-s1',
      weapons: { leftShoulder: 'wpn-raffica-m24', rightShoulder: 'wpn-raffica-l12' },
      paint: 'desert',
      callsign: 'MD-7',
      role: 'Presidio'
    }
  },
  {
    id: 'meridian-md9',
    model: 'MD-9 Spettro',
    maker: 'Meridian Dynamics',
    description: 'Bipede leggero da ricognizione, un cannone rotante e un laser',
    mechClass: 'standard',
    leadDays: 4,
    loadout: {
      chassisId: 'chassis-viper-9',
      legsId: 'legs-scout-biped',
      armsId: 'arms-seraph',
      reactorId: 'reactor-viper-cold',
      electronicsId: 'elx-kestrel-r2',
      weapons: { rightShoulder: 'wpn-falco-l20', rightHand: 'wpn-raffica-l12' },
      paint: 'arctic',
      callsign: 'SPETTRO',
      role: 'Ricognizione'
    }
  },
  {
    id: 'ferrum-lancia',
    model: 'Lancia FA-2',
    maker: 'Ferrum Atlas',
    description: "Bipede d'assalto: cannone elettromagnetico, missili e autocannone",
    mechClass: 'standard',
    leadDays: 6,
    loadout: {
      chassisId: 'chassis-aegis-7',
      legsId: 'legs-atlas-biped',
      armsId: 'arms-bulwark',
      reactorId: 'reactor-atlas-fusion',
      electronicsId: 'elx-aegis-fc3',
      weapons: { rightShoulder: 'wpn-dardo-c11', leftShoulder: 'wpn-vortice-s3', rightHand: 'wpn-raffica-m24', leftHand: 'wpn-maglio-p8' },
      paint: 'gunmetal',
      callsign: 'LANCIA',
      role: 'Assalto'
    }
  },
  {
    id: 'korvax-bastione',
    model: 'Bastione KX-4',
    maker: 'Korvax Heavy Industries',
    description: "Bipede d'assedio con mortaio e lanciamissili, piedi larghi da piattaforma",
    mechClass: 'standard',
    leadDays: 8,
    loadout: {
      chassisId: 'chassis-titan-3',
      legsId: 'legs-bastion-biped',
      armsId: 'arms-hydra',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-vortice-s3', rightShoulder: 'wpn-grandine-a9', rightHand: 'wpn-raffica-m24' },
      paint: 'olive',
      callsign: 'BASTIONE',
      role: 'Assedio'
    }
  },
  {
    id: 'meridian-sr3',
    model: 'SR-3 Scorridore',
    maker: 'Meridian Dynamics',
    description: 'Incursore leggero: corre più di tutti e brucia da vicino con il lanciafiamme',
    mechClass: 'standard',
    leadDays: 4,
    loadout: {
      chassisId: 'chassis-shrike-6',
      legsId: 'legs-heron-reverse',
      armsId: 'arms-seraph',
      reactorId: 'reactor-viper-cold',
      electronicsId: 'elx-kestrel-r2',
      weapons: { rightHand: 'wpn-vampa-f6', leftShoulder: 'wpn-raffica-l12' },
      paint: 'crimson',
      callsign: 'SCORRIDORE',
      role: 'Incursione'
    }
  },
  {
    id: 'ferrum-bordata',
    model: 'Bordata FB-5',
    maker: 'Ferrum Atlas',
    description: 'Fuoco di supporto: mortaio a grappolo e mitragliatrice rotante sulle ali, plasma a carica in mano',
    mechClass: 'standard',
    leadDays: 6,
    loadout: {
      chassisId: 'chassis-corvus-8',
      legsId: 'legs-atlas-biped',
      armsId: 'arms-raptor',
      reactorId: 'reactor-atlas-fusion',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-sciame-g12', rightShoulder: 'wpn-raffica-m24', rightHand: 'wpn-folgore-e5' },
      paint: 'olive',
      callsign: 'BORDATA',
      role: 'Supporto'
    }
  },
  {
    id: 'korvax-cuneo',
    model: 'Cuneo KX-6',
    maker: 'Korvax Heavy Industries',
    description: 'Sfondatore pesante: razzo pesante, mitragliatrice rotante e lanciafiamme',
    mechClass: 'standard',
    leadDays: 8,
    loadout: {
      chassisId: 'chassis-taurus-6',
      legsId: 'legs-bastion-biped',
      armsId: 'arms-hydra',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { rightShoulder: 'wpn-ariete-h1', leftShoulder: 'wpn-raffica-m24', rightHand: 'wpn-vampa-f6', leftHand: 'wpn-falco-m40' },
      paint: 'void',
      callsign: 'CUNEO',
      role: 'Sfondamento'
    }
  },
  {
    id: 'ferrum-ironclad',
    model: 'Ironclad GR-1',
    maker: 'Ferrum Atlas',
    description: 'Mech da linea con due mitragliatrici rotanti sulle braccia e un lanciarazzi a parabola sulla spalla',
    mechClass: 'standard',
    leadDays: 6,
    loadout: {
      chassisId: 'chassis-ironclad-gr1',
      legsId: 'legs-ironclad-gr1',
      armsId: 'arms-ironclad-gr1',
      reactorId: 'reactor-atlas-fusion',
      electronicsId: 'elx-aegis-fc3',
      weapons: { rightShoulder: 'wpn-grandine-a9', leftHand: 'wpn-raffica-m24', rightHand: 'wpn-raffica-m24' },
      paint: 'gunmetal',
      callsign: 'IRONCLAD',
      role: 'Linea'
    }
  },
  {
    id: 'aegis-tempra',
    model: 'Tempra T-1',
    maker: 'Aegis Dynamics',
    description: 'Mech da linea disegnato in casa, con attacchi universali su braccia e spalle: ogni arma dell\'arsenale ci sta sopra e si vede com\'è',
    mechClass: 'standard',
    leadDays: 5,
    loadout: {
      chassisId: 'chassis-tempra-t1',
      legsId: 'legs-tempra-t1',
      armsId: 'arms-tempra-t1',
      reactorId: 'reactor-atlas-fusion',
      electronicsId: 'elx-aegis-fc3',
      weapons: { rightShoulder: 'wpn-grandine-a9', leftShoulder: 'wpn-grandine-a9', leftHand: 'wpn-falco-m40', rightHand: 'wpn-raffica-m24' },
      paint: 'gunmetal',
      callsign: 'TEMPRA',
      role: 'Linea'
    }
  },
  {
    id: 'korvax-aracnide',
    model: 'Aracnide Q-4',
    maker: 'Korvax Heavy Industries',
    description: 'Quadrupede a quattro zampe ad arco con due armi dorsali: appoggio enorme, impossibile da rovesciare',
    mechClass: 'standard',
    leadDays: 8,
    loadout: {
      chassisId: 'chassis-arachne-q4',
      legsId: 'legs-arachne-q4',
      armsId: 'arms-arachne-q4',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-dardo-c11', rightShoulder: 'wpn-dardo-c11', leftHand: 'wpn-raffica-m24', rightHand: 'wpn-raffica-m24' },
      paint: 'desert',
      callsign: 'ARACNIDE',
      role: 'Assalto a quattro zampe'
    }
  },
  {
    id: 'orbital-hawk',
    model: 'Hawk M-1',
    maker: 'Ferrum Atlas',
    description: 'Mimetico da assalto: cabina a vetri, due mitragliatrici sulle braccia e armi di supporto sul dorso',
    mechClass: 'standard',
    leadDays: 6,
    loadout: {
      chassisId: 'chassis-hawk-m1',
      legsId: 'legs-hawk-m1',
      armsId: 'arms-hawk-m1',
      reactorId: 'reactor-atlas-fusion',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-vortice-s3', rightShoulder: 'wpn-grandine-a9', leftHand: 'wpn-raffica-m24', rightHand: 'wpn-raffica-m24' },
      paint: 'olive',
      callsign: 'FALCO',
      role: 'Assalto'
    }
  },
  {
    id: 'korvax-pike',
    model: 'Pike P-0',
    maker: 'Korvax Heavy Industries',
    description: 'Contraereo a zampe di rapace: tamburo corazzato, radar sul palo e lanciarazzi sul dorso',
    mechClass: 'standard',
    leadDays: 7,
    loadout: {
      chassisId: 'chassis-pike-p0',
      legsId: 'legs-pike-p0',
      armsId: 'arms-pike-p0',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-vortice-s3', rightShoulder: 'wpn-dardo-c11', leftHand: 'wpn-raffica-m24', rightHand: 'wpn-raffica-m24' },
      paint: 'void',
      callsign: 'PICCA',
      role: 'Assalto pesante'
    }
  },
  {
    id: 'meridian-paladin',
    model: 'Paladin D-1',
    maker: 'Meridian Dynamics',
    description: 'Cavaliere blu e bianco: corazza a petto, elmo con la visiera e due laser sulle spalle',
    mechClass: 'standard',
    leadDays: 5,
    loadout: {
      chassisId: 'chassis-paladin-d1',
      legsId: 'legs-paladin-d1',
      armsId: 'arms-paladin-d1',
      reactorId: 'reactor-nomad-cell',
      electronicsId: 'elx-kestrel-r2',
      weapons: { leftShoulder: 'wpn-falco-l20', rightShoulder: 'wpn-falco-l20', leftHand: 'wpn-raffica-l12', rightHand: 'wpn-raffica-m24' },
      paint: 'arctic',
      callsign: 'PALADINO',
      role: 'Linea'
    }
  },
  {
    id: 'meridian-treader',
    model: 'Treader T-1',
    maker: 'Meridian Dynamics',
    description: 'Piccolo ricognitore tozzo: torre ottagonale su gambe basse, con una lama da sfondamento sul muso',
    mechClass: 'standard',
    leadDays: 4,
    loadout: {
      chassisId: 'chassis-treader-t1',
      legsId: 'legs-treader-t1',
      armsId: 'arms-treader-t1',
      reactorId: 'reactor-viper-cold',
      electronicsId: 'elx-kestrel-r2',
      weapons: { rightShoulder: 'wpn-falco-l20', leftHand: 'wpn-raffica-l12', rightHand: 'wpn-falco-l20' },
      paint: 'desert',
      callsign: 'CINGOLO',
      role: 'Ricognizione'
    }
  },
  {
    id: 'korvax-colosso',
    model: 'Colosso Q-6',
    maker: 'Korvax Heavy Industries',
    description: 'Ragno a quattro zampe ad arco con due armi dorsali e due sui fianchi',
    mechClass: 'standard',
    leadDays: 10,
    loadout: {
      chassisId: 'chassis-arachne-q6',
      legsId: 'legs-arachne-q6',
      armsId: 'arms-arachne-q6',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-dardo-c11', rightShoulder: 'wpn-dardo-c11', leftHand: 'wpn-raffica-m24', rightHand: 'wpn-raffica-m24' },
      paint: 'gunmetal',
      callsign: 'COLOSSO',
      role: 'Assedio a quattro zampe'
    }
  },
  {
    id: 'korvax-cittadella',
    model: 'Cittadella KX-T',
    maker: 'Korvax Heavy Industries',
    description: 'Titan da assedio. Si vende solo a chi ha la licenza Titan',
    mechClass: 'titan',
    leadDays: 14,
    loadout: {
      chassisId: 'chassis-titan-citadel',
      legsId: 'legs-titan-biped',
      armsId: 'arms-titan-rampart',
      reactorId: 'reactor-titan-sunforge',
      electronicsId: 'elx-titan-bastion',
      weapons: { leftShoulder: 'wpn-titan-longbow', rightShoulder: 'wpn-titan-tremor', rightHand: 'wpn-titan-bulwark', leftHand: 'wpn-titan-cleaver' },
      paint: 'desert',
      callsign: 'CITTADELLA',
      role: "Titan d'assedio"
    }
  },
  {
    id: 'aegis-araldo',
    model: 'Araldo A-6',
    maker: 'Aegis Dynamics',
    description: 'Alto e snello, con le braccia chiuse in ali di corazza e due armi lunghe sopra le spalle: tiene la distanza e si copre',
    mechClass: 'standard',
    leadDays: 9,
    loadout: {
      chassisId: 'chassis-araldo-a6',
      legsId: 'legs-araldo-a6',
      armsId: 'arms-araldo-a6',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-quadriga-q4', rightShoulder: 'wpn-tridente-t3', leftHand: null, rightHand: null },
      paint: 'gunmetal',
      callsign: 'ARALDO',
      role: 'Tiratore scudato'
    }
  },
  {
    id: 'meridian-medusa',
    model: 'Medusa M-8',
    maker: 'Meridian Dynamics',
    description: 'Cupola corazzata su quattro zampe raccolte, con quattro bombarde agli angoli: entra nelle strade strette e le svuota',
    mechClass: 'standard',
    leadDays: 11,
    loadout: {
      chassisId: 'chassis-medusa-m8',
      legsId: 'legs-medusa-m8',
      armsId: 'arms-medusa-m8',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-orbital-ew4',
      weapons: { leftShoulder: 'wpn-bombarda-s9', rightShoulder: 'wpn-bombarda-s9', leftHand: 'wpn-bombarda-s9', rightHand: 'wpn-bombarda-s9' },
      paint: 'void',
      callsign: 'MEDUSA',
      role: 'Assedio ravvicinato'
    }
  },
  {
    id: 'ferrum-demolitore',
    model: 'Demolitore D-9',
    maker: 'Ferrum Atlas',
    description: 'Gobbo da sfondamento: un braccio a tamburo, uno da cannone e una rastrelliera a tre canne sul dorso',
    mechClass: 'standard',
    leadDays: 12,
    loadout: {
      chassisId: 'chassis-demolitore-d9',
      legsId: 'legs-demolitore-d9',
      armsId: 'arms-demolitore-d9',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-bombarda-s9', rightShoulder: 'wpn-tridente-t3', leftHand: 'wpn-bombarda-s9', rightHand: 'wpn-bombarda-s9' },
      paint: 'crimson',
      callsign: 'DEMOLITORE',
      role: 'Sfondamento'
    }
  },
  {
    id: 'orbital-falcata',
    model: 'Falcata F-7',
    maker: 'Orbital Foundries',
    description: 'Scafo a becco su zampe inverse: due bombarde in gondola e quattro canne lunghe al centro del dorso',
    mechClass: 'standard',
    leadDays: 10,
    loadout: {
      chassisId: 'chassis-falcata-f7',
      legsId: 'legs-falcata-f7',
      armsId: 'arms-falcata-f7',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-aegis-fc3',
      weapons: { leftShoulder: 'wpn-bombarda-s9', rightShoulder: 'wpn-bombarda-s9', leftHand: 'wpn-diade-b2', rightHand: 'wpn-diade-b2' },
      paint: 'desert',
      callsign: 'FALCATA',
      role: 'Cacciatore'
    }
  },
  {
    id: 'korvax-scorpione',
    model: 'Scorpione S-4',
    maker: 'Korvax Heavy Industries',
    description: 'Quadrupede con il corpo ad arco e un occhio solo: quattro mitragliatrici gemelle e un appoggio che non si ribalta',
    mechClass: 'standard',
    leadDays: 10,
    loadout: {
      chassisId: 'chassis-scorpione-s4',
      legsId: 'legs-scorpione-s4',
      armsId: 'arms-scorpione-s4',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-kestrel-r2',
      weapons: { leftShoulder: 'wpn-gemella-g10', rightShoulder: 'wpn-gemella-g10', leftHand: 'wpn-gemella-g10', rightHand: 'wpn-gemella-g10' },
      paint: 'desert',
      callsign: 'SCORPIONE',
      role: 'Mischia'
    }
  },
  {
    id: 'meridian-grifone',
    model: 'Grifone G-8',
    maker: 'Meridian Dynamics',
    description: 'Rapace con due semiali corazzate e una mitragliatrice gemella sopra e sotto ogni punta',
    mechClass: 'standard',
    leadDays: 8,
    loadout: {
      chassisId: 'chassis-grifone-g8',
      legsId: 'legs-grifone-g8',
      armsId: 'arms-grifone-g8',
      reactorId: 'reactor-helios-antimatter',
      electronicsId: 'elx-kestrel-r2',
      weapons: { leftShoulder: 'wpn-gemella-g10', rightShoulder: 'wpn-gemella-g10', leftHand: 'wpn-gemella-g10', rightHand: 'wpn-gemella-g10' },
      paint: 'olive',
      callsign: 'GRIFONE',
      role: 'Assalto'
    }
  }
]

/** Le stesse macchine con il modello della serie precedente (`HISTORIC_PARTS`): si ordinano solo da qui. */
const HISTORIC: Record<string, string> = {
  'ferrum-lancia': "Bipede d'assalto: cannone elettromagnetico, missili e autocannone",
  'ferrum-ironclad': 'Mech da linea con due mitragliatrici rotanti sulle braccia e un lanciarazzi a parabola sulla spalla (modello di Dmitriev Nikita)',
  'korvax-aracnide': 'Quadrupede a quattro zampe ad arco con due torrette dorsali a doppia canna: appoggio enorme, impossibile da rovesciare (scultura ZBrush)',
  'orbital-hawk': 'Mimetico da assalto: due cannoni a canne gemelle sui fianchi e cassoni dorsali per il supporto (modello mech_model)',
  'korvax-pike': 'Assaltatore a zampe di rapace, con moduli a canne lunghe e un lanciarazzi (modello mech_pvo)',
  'meridian-paladin': 'Bipede tozzo a guscio, con una mitragliatrice a tre canne da un lato e un grosso serbatoio dall\'altro (modello military_mech)',
  'meridian-treader': 'Piccolo ricognitore tozzo: busto enorme su gambe basse, con una mitragliatrice da un lato e un cannone lungo dall\'altro (modello battle_mech)',
  'korvax-colosso': 'Ragno a quattro zampe ad arco con due torrette dorsali a doppia canna (scultura ZBrush)'
}

export const MECH_CATALOG: MechOffer[] = [
  ...OFFERS,
  ...OFFERS.filter((offer) => offer.id in HISTORIC).map((offer) => ({
    ...offer,
    id: historicId(offer.id),
    model: `${offer.model} serie storica`,
    description: HISTORIC[offer.id],
    loadout: { ...offer.loadout, chassisId: historicId(offer.loadout.chassisId ?? ''), legsId: historicId(offer.loadout.legsId ?? ''), armsId: historicId(offer.loadout.armsId ?? '') }
  }))
]

/**
 * I mech che arrivano anche come ostili speciali, oltre a quelli di serie delle baie.
 * L'ordine viaggia in rete (`EnemySource` = posto + `SPIDER`): i nuovi vanno in fondo.
 */
export const SPECIAL_FOES = ['korvax-aracnide', 'aegis-araldo', 'meridian-medusa', 'ferrum-demolitore', 'orbital-falcata', 'korvax-scorpione', 'meridian-grifone']

/** Ricarico del produttore su materiali e manodopera. */
const MAKER_MARKUP = 1.35

function partIds(loadout: Loadout): string[] {
  return [loadout.chassisId, loadout.legsId, loadout.armsId, loadout.reactorId, loadout.electronicsId, ...Object.values(loadout.weapons)].filter((id): id is string => Boolean(id))
}

/** Quanto costa produrlo: materiali e manodopera di ogni pezzo. */
export function productionCost(loadout: Loadout): number {
  let total = 0
  for (const id of partIds(loadout)) {
    const part = getPart(id)
    if (!part) continue
    total += billValue(billOf(part)) + laborHours(part) * LABOR_RATE
  }
  return total
}

/** Un progetto importato dall'azienda si produce al costo: nessun ricarico di altri. */
export function offerPrice(offer: MechOffer): number {
  return Math.round((productionCost(offer.loadout) * (offer.own ? 1 : MAKER_MARKUP)) / 1000) * 1000
}

export interface BuyerOffer {
  company: string
  price: number
}

/** Quanto pesa la reputazione sul prezzo di vendita: dall'80% del costo di produzione, da sconosciuti, al costo pieno. */
const SALE_BASE = 0.8
/** Quanto si allontana dal prezzo pieno l'azienda meno interessata a quel telaio. */
const SALE_SPREAD = 0.1

/**
 * Le tre aziende che offrono di più per un mech, dalla migliore. Mai oltre il costo di produzione:
 * comprare o costruire per rivendere non rende, vendere serve a cambiare macchina.
 */
export function buyerOffers(loadout: Loadout, reputation: number): BuyerOffer[] {
  const full = productionCost(loadout) * (SALE_BASE + (1 - SALE_BASE) * (Math.min(100, Math.max(0, reputation)) / 100))
  return [...new Set(OFFERS.map((offer) => offer.maker))]
    .map((company) => {
      // L'interesse di un'azienda per un telaio è sempre lo stesso: riaprire la scheda non cambia le offerte.
      const taste = [...`${company}|${loadout.chassisId}`].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) / 996
      return { company, price: Math.floor((full * (1 - SALE_SPREAD * taste)) / 1000) * 1000 }
    })
    .sort((a, b) => b.price - a.price)
    .slice(0, 3)
}
