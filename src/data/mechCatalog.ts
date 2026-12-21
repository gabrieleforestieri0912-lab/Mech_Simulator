import { getPart } from '@/data/partsCatalog'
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
}

export const MECH_CATALOG: MechOffer[] = [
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
      legsId: 'legs-heron-reverse',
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
      legsId: 'legs-ghost-biped',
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
    description: "Bipede d'assedio dal muso cornuto: cassoni missilistici sulle spalle, mortaio e mitragliatrice rotante, ginocchia all'indietro (modello Arctic Bull Warrior)",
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
    description: 'Incursore basso e tozzo a tre artigli per piede, con il lanciafiamme per il corpo a corpo (modello military_mech)',
    mechClass: 'standard',
    leadDays: 4,
    loadout: {
      chassisId: 'chassis-shrike-6',
      legsId: 'legs-scout-biped',
      armsId: 'arms-vigil-m3',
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
    description: 'Fuoco di supporto accovacciato, con cannoni lunghi: mortaio a grappolo e mitragliatrice rotante sulle spalle, plasma a carica in mano',
    mechClass: 'standard',
    leadDays: 6,
    loadout: {
      chassisId: 'chassis-corvus-8',
      legsId: 'legs-ghost-biped',
      armsId: 'arms-bulwark',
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
    description: 'Sfondatore pesante dietro il grande scudo X-10: razzo pesante, mitragliatrice rotante e lanciafiamme',
    mechClass: 'standard',
    leadDays: 8,
    loadout: {
      chassisId: 'chassis-taurus-6',
      legsId: 'legs-atlas-biped',
      armsId: 'arms-aegir-x1',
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
    description: 'Mech da linea con due mitragliatrici rotanti sulle braccia e un lanciarazzi a parabola sulla spalla (modello di Dmitriev Nikita)',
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
    id: 'korvax-aracnide',
    model: 'Aracnide Q-4',
    maker: 'Korvax Heavy Industries',
    description: 'Quadrupede a quattro zampe a X con due cannoni lunghi sul dorso: appoggio enorme, impossibile da rovesciare (modello mech_model_2)',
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
    description: 'Mimetico da assalto: due cannoni a canne gemelle sui fianchi e cassoni dorsali per il supporto (modello mech_model)',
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
    description: 'Assaltatore a zampe di rapace, con moduli a canne lunghe e un lanciarazzi (modello mech_pvo)',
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
    description: 'Bipede accovacciato a guscio, con due cannoni a tre canne e gondole alate (modello dva_mech)',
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
    description: 'Piccolo ricognitore a cingoli: cannone a tamburo a destra e mitragliatrice rotante a sinistra (modello jake_parker_concept_mech)',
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
    description: 'Ragno a quattro zampe ad arco con due torrette dorsali a doppia canna (scultura ZBrush)',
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
  }
]

/** Ricarico del produttore su materiali e manodopera. */
const MAKER_MARKUP = 1.35

function partIds(loadout: Loadout): string[] {
  return [loadout.chassisId, loadout.legsId, loadout.armsId, loadout.reactorId, loadout.electronicsId, ...Object.values(loadout.weapons)].filter((id): id is string => Boolean(id))
}

export function offerPrice(offer: MechOffer): number {
  let total = 0
  for (const id of partIds(offer.loadout)) {
    const part = getPart(id)
    if (!part) continue
    total += billValue(billOf(part)) + laborHours(part) * LABOR_RATE
  }
  return Math.round((total * MAKER_MARKUP) / 1000) * 1000
}
