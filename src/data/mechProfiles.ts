import type { BayId } from '@/types/mecha'

/* ============================================================================
 * Profili dei sei mecha di fabbrica
 * Designazione, dottrina d'impiego, punti di forza e limiti, come li
 * scriverebbe l'ufficio tecnico della Fonderia. Valgono finché la baia monta
 * la configurazione di fabbrica: una build modificata ha un profilo ricavato
 * dai moduli (vedi `describeBuild` nella scheda).
 * ========================================================================== */

export interface MechProfile {
  /** Codice di serie della macchina. */
  serial: string
  /** Classe e impiego in una riga. */
  designation: string
  doctrine: string
  strengths: string[]
  limits: string[]
}

export const FACTORY_PROFILES: Record<BayId, MechProfile> = {
  1: {
    serial: 'AF-A7-0114',
    designation: 'Camminatore d\'assalto medio-pesante',
    doctrine:
      'Apre la strada alla fanteria in combattimento urbano. Il cannone a rotaia sfonda i ripari a media distanza, il lanciatore dorsale satura le posizioni, lama termica e lancia al plasma chiudono il corpo a corpo quando le strade si stringono.',
    strengths: ['Quattro armi, tutte le distanze coperte', 'Scafo corazzato con piastre sostituibili', 'Bilancio energetico in attivo'],
    limits: ['Bipede pesante: negli urti laterali tende a perdere l\'appoggio', 'Rinculo del cannone a rotaia da compensare in movimento']
  },
  2: {
    serial: 'AF-V9-0207',
    designation: 'Esploratore leggero',
    doctrine:
      'Precede le unità pesanti, individua i bersagli e li illumina per l\'artiglieria. Combatte poco e da lontano: batteria laser per i sensori nemici, mitragliatrice rotante per difendersi, lama per sganciarsi.',
    strengths: ['Il più leggero e il più basso della fila: 14 t per undici metri', 'Gambe ad alta escursione', 'Rinculo quasi nullo'],
    limits: ['Gambe al 94% del carico', 'Corazza sottile', 'Reattore appena sotto il fabbisogno']
  },
  3: {
    serial: 'AF-K3-0031',
    designation: 'Piattaforma d\'assedio bipede',
    doctrine:
      'Si piazza e non si sposta più. Il mortaio pesante colpisce oltre gli edifici, il lanciatore copre le vie d\'accesso, il cannone automatico tiene lontana la fanteria. Due gambe larghe e un nucleo ad antimateria ne fanno un fortino che cammina.',
    strengths: ['Stabilità 79%', 'Riserva di potenza di oltre 11 MW', 'Corazza più spessa della classe standard'],
    limits: ['Lento', 'Gambe all\'89% del carico']
  },
  4: {
    serial: 'AF-N4-0158',
    designation: 'Torretta di presidio bipede',
    doctrine:
      'Difende un punto: un incrocio, un ponte, l\'ingresso di una base. Il passo corto lo rende difficile da ribaltare, la torretta a tamburo ruota sul posto con due armi automatiche dorsali.',
    strengths: ['Margine di carico del 40%', 'Stabilità 84%', 'Nessun avviso sulla build'],
    limits: ['Niente braccia armate', 'Gittata limitata alle armi dorsali']
  },
  5: {
    serial: 'AF-V9-X005',
    designation: 'Prototipo sperimentale a bassa firma',
    doctrine:
      'Banco di prova della Fonderia per armi a energia su uno scafo leggero. Gambe Ghost silenziate, laser e lancia al plasma sui piloni, lama termica al braccio. Il reattore ATLAS lo tiene in attivo, ma di carico non avanza quasi nulla: il braccio destro resta libero apposta.',
    strengths: ['Gambe a bassa firma acustica', 'Armi a energia: niente munizioni pesanti a bordo'],
    limits: ['Gambe al 91% del carico', 'Corazza sottile', 'Spara finché dura la batteria']
  },
  6: {
    serial: 'AF-T1-0001',
    designation: 'Titan d\'assedio',
    doctrine:
      'Una fortezza su due gambe alta quasi trenta metri, quanto un palazzo di nove piani. Il cannone d\'assedio e l\'obice tirano oltre il chilometro, il cannone automatico e la mannaia proteggono la base. Si muove solo con la scorta: da solo è un bersaglio enorme.',
    strengths: ['Oltre cento tonnellate di macchina, 34.600 punti di corazza', 'Gittata fino a un chilometro e mezzo', 'Riserva di potenza di 27,3 MW'],
    limits: ['Rinculo dell\'obice al 75% del ribaltamento', 'Gambe al 92% del carico']
  }
}
