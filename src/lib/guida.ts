/* ============================================================================
 * Percorso guidato del primo avvio: i sei passi e quando ciascuno è fatto.
 * Solo dati e funzioni pure; lo stato che si ricorda sta in `useGuidaStore`,
 * la scheda in `PrimoAvvio`.
 * ========================================================================== */

/** Le schede della schermata del mech (vedi `MechScreen`). */
export type SchedaMech = 'loadout' | 'build' | 'upgrade' | 'mission'

/** Quello che il simulatore mostra adesso, ridotto a ciò che serve per decidere se un passo è fatto. */
export interface StatoGuida {
  /** La camera è su una baia, non sulla panoramica dell'hangar. */
  vistaBaia: boolean
  /** Le armi montate o in produzione in tutte le baie, in una sola stringa: cambia quando se ne monta, cambia o smonta una. */
  armi: string
  /** Come erano quando il passo delle armi è cominciato. */
  armiIniziali: string
  /** Scheda aperta nella schermata del mech; nulla fuori da quella schermata. */
  scheda: SchedaMech | null
  /** Un mech è in missione. */
  inCampo: boolean
}

export interface PassoGuida {
  id: string
  titolo: string
  testo: string
  /** Selettore CSS dell'elemento da evidenziare: un attributo `data-guida`. */
  bersaglio: string
  /** Vero quando lo stato mostra che il passo è stato compiuto. */
  completatoQuando: (stato: StatoGuida) => boolean
}

export const PASSI_GUIDA: readonly PassoGuida[] = [
  {
    id: 'baia',
    titolo: 'Apri una baia',
    testo: 'Dalla panoramica fai clic su un mech, o sulla sua targhetta in basso: si apre la sua schermata.',
    bersaglio: '[data-guida="baie"]',
    completatoQuando: (stato) => stato.vistaBaia
  },
  {
    id: 'arma',
    titolo: 'Monta un’arma',
    testo: 'Apri l’Arsenale, scegli un’arma e trascinala su un attacco libero. Un clic su un’arma montata la smonta.',
    bersaglio: '[data-guida="attacchi"]',
    completatoQuando: (stato) => stato.armi !== stato.armiIniziali
  },
  {
    id: 'avviso',
    titolo: 'Leggi gli avvisi',
    testo: 'Nella scheda «Build» gli avvisi si ricalcolano a ogni modifica: un avviso critico indica una build che in campo può cedere.',
    bersaglio: '[data-guida="scheda-build"]',
    completatoQuando: (stato) => stato.scheda === 'build'
  },
  {
    id: 'missione',
    titolo: 'Prepara la missione',
    testo: 'Nella scheda «Missione» scegli mappa, difficoltà e carico: valgono per la battaglia e per il collaudo.',
    bersaglio: '[data-guida="scheda-missione"]',
    completatoQuando: (stato) => stato.scheda === 'mission'
  },
  {
    id: 'poligono',
    titolo: 'Parti per il collaudo',
    testo: 'Premi «Collaudo», o T: gli elicotteri sganciano il mech sul campo di pratica. La battaglia vera parte dall’hangar, con «Al combattimento».',
    bersaglio: '[data-guida="partenza"]',
    completatoQuando: (stato) => stato.inCampo
  },
  {
    id: 'rientro',
    titolo: 'Rientra in hangar',
    testo: 'Quando vuoi premi T e scegli «Abbandona»: il mech torna in baia e puoi montare, riparare e ripartire.',
    bersaglio: '[data-guida="rientro"]',
    completatoQuando: (stato) => !stato.inCampo
  }
]

/** Il primo passo non ancora fatto, o `null` se sono tutti fatti. */
export function prossimoPasso(fatti: readonly string[]): PassoGuida | null {
  return PASSI_GUIDA.find((passo) => !fatti.includes(passo.id)) ?? null
}

/** Quanti passi, e a che numero è quello in corso (da 1). */
export function numeroPasso(passo: PassoGuida): { numero: number; totale: number } {
  return { numero: PASSI_GUIDA.indexOf(passo) + 1, totale: PASSI_GUIDA.length }
}
