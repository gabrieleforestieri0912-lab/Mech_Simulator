import type { ArmsPart, ChassisPart, LegsPart, Loadout, Part, SkinId, WeaponPart } from '@/types/mecha'
import type { MisureMech, Orientamento, Taglio } from '@/lib/modello3d'
import { MECH_CATALOG, type MechOffer } from './mechCatalog'
import { ALL_PARTS, PART_INDEX, getArms, getChassis, getLegs, getWeapon } from './partsCatalog'
import { SKINS } from './skins'

/* ============================================================================
 * Progetti dell'azienda
 * Armi e mech importati da un file 3D. La forma è quella del file, le
 * prestazioni sono quelle di un modello di serie scelto all'importazione: così
 * fisica, economia e collaudi restano gli stessi di tutto il catalogo. Un
 * progetto registrato diventa pezzi veri: chi li usa non sa che sono importati.
 * ========================================================================== */

export type ProgettoId = `progetto-${string}`

interface Base {
  id: ProgettoId
  nome: string
  azienda: string
  /** Nome del file da cui viene, con la sua estensione: dice con che lettore aprirlo. */
  file: string
  /** Modello di serie che gli dà le prestazioni: offerta del catalogo per un mech, arma dell'arsenale per un'arma. */
  base: string
  orientamento: Orientamento
}
export type ProgettoMech = Base & { tipo: 'mech'; taglio: Taglio; misure: MisureMech }
export type ProgettoArma = Base & { tipo: 'arma' }
export type Progetto = ProgettoMech | ProgettoArma

/** Mech e armi di serie su cui si può basare un progetto. */
export const BASI_MECH = MECH_CATALOG.filter((offer) => !offer.id.endsWith('-storico'))
export const BASI_ARMA: WeaponPart[] = (ALL_PARTS as Part[]).filter((part): part is WeaponPart => part.category === 'weapon' && part.kit !== 'shield')

const progetti = new Map<string, Progetto>()
const offerte = new Map<string, MechOffer>()
/** Da ogni pezzo importato al pezzo di serie che gli dà le prestazioni. */
const serie = new Map<string, string>()

export const getProgetto = (id: string): Progetto | undefined => progetti.get(id)
export const ownOffers = (): MechOffer[] => [...offerte.values()]
export const findOffer = (id: string | undefined): MechOffer | undefined => MECH_CATALOG.find((offer) => offer.id === id) ?? offerte.get(id ?? '')

/** I pezzi con cui un progetto entra nel catalogo; vuoto se il suo modello di serie non c'è. */
function pezziDi(progetto: Progetto): Array<{ pezzo: Part; daSerie: string }> {
  const comune = (pezzo: Part) => ({ manufacturer: progetto.azienda, description: `Progetto importato dal file «${progetto.file}». Prestazioni di ${pezzo.name}.` })
  if (progetto.tipo === 'arma') {
    const arma = getWeapon(progetto.base)
    if (!arma || arma.kit === 'shield') return []
    return [{ pezzo: { ...arma, ...comune(arma), id: progetto.id, name: progetto.nome, progetto: progetto.id }, daSerie: arma.id }]
  }
  const loadout = MECH_CATALOG.find((offer) => offer.id === progetto.base)?.loadout
  const telaio = getChassis(loadout?.chassisId)
  const gambe = getLegs(loadout?.legsId)
  const braccia = getArms(loadout?.armsId)
  if (!telaio || !gambe || !braccia) return []
  const { hipHeight, supportWidth, supportDepth, torso } = progetto.misure
  const skin: SkinId = progetto.id
  const chassis: ChassisPart = { ...telaio, ...comune(telaio), id: `${progetto.id}-telaio`, name: progetto.nome, skin, frameScale: undefined, silhouette: { ...telaio.silhouette, torso }, catalogOnly: true }
  const legs: LegsPart = { ...gambe, ...comune(gambe), id: `${progetto.id}-gambe`, name: `Gambe ${progetto.nome}`, skin, legType: 'biped', hipHeight, supportWidth, supportDepth, catalogOnly: true }
  const arms: ArmsPart = { ...braccia, ...comune(braccia), id: `${progetto.id}-braccia`, name: `Attacchi ${progetto.nome}`, skin, catalogOnly: true }
  return [
    { pezzo: chassis, daSerie: telaio.id },
    { pezzo: legs, daSerie: gambe.id },
    { pezzo: arms, daSerie: braccia.id }
  ]
}

/** Mette un progetto nel catalogo. Falso se il modello di serie su cui si basa non esiste più. */
export function registraProgetto(progetto: Progetto): boolean {
  const pezzi = pezziDi(progetto)
  if (pezzi.length === 0) return false
  togliProgetto(progetto.id)
  progetti.set(progetto.id, progetto)
  if (progetto.tipo === 'mech') SKINS[progetto.id] = progetto.misure.rig
  for (const { pezzo, daSerie } of pezzi) {
    PART_INDEX[pezzo.id] = pezzo
    ALL_PARTS.push(pezzo)
    serie.set(pezzo.id, daSerie)
  }
  const base = progetto.tipo === 'mech' ? MECH_CATALOG.find((offer) => offer.id === progetto.base) : undefined
  if (base) {
    const [chassisId, legsId, armsId] = pezzi.map(({ pezzo }) => pezzo.id)
    offerte.set(progetto.id, {
      id: progetto.id,
      model: progetto.nome,
      maker: progetto.azienda,
      description: `Progetto della tua azienda, con le prestazioni del ${base.model}`,
      mechClass: base.mechClass,
      leadDays: 1,
      loadout: { ...base.loadout, chassisId, legsId, armsId, callsign: progetto.nome.toUpperCase().slice(0, 20) },
      own: true
    })
  }
  return true
}

export function idPezzi(id: string): string[] {
  return [id, `${id}-telaio`, `${id}-gambe`, `${id}-braccia`]
}

export function togliProgetto(id: string): void {
  if (!progetti.delete(id)) return
  offerte.delete(id)
  delete SKINS[id as ProgettoId]
  for (const pezzo of idPezzi(id)) {
    delete PART_INDEX[pezzo]
    serie.delete(pezzo)
    const posto = ALL_PARTS.findIndex((part) => part.id === pezzo)
    if (posto >= 0) ALL_PARTS.splice(posto, 1)
  }
}

/** Una partita aperta dove il progetto non c'è (altro computer, progetto eliminato): il mech torna alla forma di fabbrica, l'arma sparisce. */
export function senzaProgettiPersi(loadout: Loadout, fabbrica: Loadout): Loadout {
  const perso = (id: string | null | undefined) => Boolean(id?.startsWith('progetto-') && !PART_INDEX[id])
  const forma = [loadout.chassisId, loadout.legsId, loadout.armsId].some(perso)
  if (!forma && !Object.values(loadout.weapons).some(perso)) return loadout
  return {
    ...loadout,
    ...(forma ? { chassisId: fabbrica.chassisId, legsId: fabbrica.legsId, armsId: fabbrica.armsId } : {}),
    weapons: Object.fromEntries(Object.entries(loadout.weapons).map(([mount, id]) => [mount, perso(id) ? null : id]))
  }
}

/** Lo stesso mech con i soli pezzi di serie: ai compagni di squadra il file 3D non arriva, le prestazioni sì. */
export function loadoutDiSerie(loadout: Loadout): Loadout {
  const di = (id: string) => serie.get(id) ?? id
  return {
    ...loadout,
    chassisId: di(loadout.chassisId),
    legsId: di(loadout.legsId),
    armsId: di(loadout.armsId),
    weapons: Object.fromEntries(Object.entries(loadout.weapons).map(([mount, id]) => [mount, id ? di(id) : id]))
  }
}

const oggetto = (valore: unknown): valore is Record<string, unknown> => typeof valore === 'object' && valore !== null

/** Vero se una voce letta dalla memoria è un progetto intero: una storta si salta, non ferma l'avvio. */
export function progettoValido(voce: unknown): voce is Progetto {
  if (!oggetto(voce) || !oggetto(voce.orientamento)) return false
  if (typeof voce.id !== 'string' || !/^progetto-[a-z0-9]+$/.test(voce.id)) return false
  if ([voce.nome, voce.azienda, voce.file, voce.base].some((testo) => typeof testo !== 'string')) return false
  if (voce.tipo === 'arma') return true
  return voce.tipo === 'mech' && oggetto(voce.taglio) && oggetto(voce.misure) && oggetto(voce.misure.rig) && Array.isArray(voce.misure.torso)
}
