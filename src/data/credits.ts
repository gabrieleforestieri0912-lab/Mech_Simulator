/* ============================================================================
 * Crediti dei modelli 3D
 * Un'unica fonte per la guida dell'app (`HelpOverlay.tsx`): la licenza CC BY
 * chiede il nome dell'autore, il titolo, il link alla licenza e la fonte dove
 * gli utenti li vedono. Il testo completo, con le modifiche fatte a ogni modello,
 * sta in `assets/models/CREDITS.md`; `tests/crediti.test.ts` controlla che ogni
 * `.glb` della cartella abbia qui la sua voce e là la sua sezione.
 * ========================================================================== */

export const CC_BY_URL = 'http://creativecommons.org/licenses/by/4.0/'
export const CC_BY_NAME = 'CC BY 4.0'

export interface ModelCredit {
  /** Titolo del modello sulla pagina d'origine. */
  title: string
  author: string
  authorUrl: string
  /** Pagina del modello su Sketchfab. */
  sourceUrl: string
  /** Dove si vede nel simulatore. */
  use: string
}

export interface ModelFileCredit {
  /** Il file in `assets/models/`. */
  file: string
  credits: ModelCredit[]
}

const sk = (path: string) => `https://sketchfab.com/${path}`
const model = (slug: string) => sk(`3d-models/${slug}`)

export const MODEL_CREDITS: ModelFileCredit[] = [
  {
    file: 'ironclad.glb',
    credits: [
      {
        title: 'Mech gameready',
        author: 'Dmitriev Nikita',
        authorUrl: sk('dmitriev_nd'),
        sourceUrl: model('mech-gameready-220d9957eaa84cc2a3cfc3f659a22ee8'),
        use: 'IRONCLAD GR-1, CITADEL-1, COLOSSUS T-BIPED, RAMPART'
      }
    ]
  },
  {
    file: 'battle.glb',
    credits: [
      {
        title: 'Battle Mech',
        author: 'Felipe Maciel',
        authorUrl: sk('mrchampu'),
        sourceUrl: model('battle-mech-6cc2ba0a1e2e4f298e1e45e6e5704b6f'),
        use: 'NOMAD-4 WARDEN, MK-4 STRIDER, RAPTOR, TREADER T-1'
      }
    ]
  },
  {
    file: 'tl22.glb',
    credits: [
      {
        title: 'mech TL-22',
        author: 'Comrade1280',
        authorUrl: sk('comrade1280'),
        sourceUrl: model('mech-tl-22-2694c68765aa4f67ab81a259ff39d654'),
        use: 'AEGIS-7 BASTION, CORVUS-8 BROADSIDE, ATLAS H-BIPED, BULWARK'
      }
    ]
  },
  {
    file: 'military.glb',
    credits: [
      {
        title: 'military Mech',
        author: 'Doaa Sheha',
        authorUrl: sk('DoaaSheha'),
        sourceUrl: model('military-mech-49c464a639d34c97b20032a5018c6a04'),
        use: 'GHOST V-BIPED, WARLORD-2, MAMMOTH T-STRIDER, REAVER, PALADIN D-1'
      }
    ]
  },
  {
    file: 'camo.glb',
    credits: [
      {
        title: 'Mech model',
        author: 'Dmitriy Korotkov',
        authorUrl: sk('ArtDmitriyK'),
        sourceUrl: model('mech-model-cc62c242c4e447ee8c9e0bad6a12ecba'),
        use: 'HAWK M-1, VIPER-9 STILETTO, SHRIKE-6 HARRIER, SCOUT L-BIPED, HERON R-BIPED, SERAPH'
      }
    ]
  },
  {
    file: 'pvo.glb',
    credits: [
      {
        title: 'Mech_PVO',
        author: 'Radika-ma',
        authorUrl: sk('Radika-ma'),
        sourceUrl: model('mech-pvo-bc6e3a4e825242529fb659549dfd3eca'),
        use: 'PIKE P-0, KODIAK-3 COLOSSUS, TAURUS-6 BREACHER, BASTION SIEGE BIPED, HYDRA'
      }
    ]
  },
  {
    file: 'ragno3.glb',
    credits: [
      {
        title: 'ZBrush 4R4 how to draw mech using insert mesh.1',
        author: 'Moon dong hwa',
        authorUrl: sk('moondonghwa'),
        sourceUrl: model('zbrush-4r4-how-to-draw-mech-using-insert-mesh1-53792f69e2c846a2b0f515548d17da41'),
        use: 'ARACHNE Q-6 COLOSSUS, ARACHNE Q-4'
      }
    ]
  },
  {
    file: 'colossus.glb',
    credits: [
      {
        title: 'ZBrush 4R4 how to draw mech using insert mesh.4',
        author: 'Moon dong hwa',
        authorUrl: sk('moondonghwa'),
        sourceUrl: model('zbrush-4r4-how-to-draw-mech-using-insert-mesh4-3d48fafa685740ff84941324d0f453ec'),
        use: 'il relitto del colosso nella piazza della missione'
      }
    ]
  },
  {
    file: 'chinook.glb',
    credits: [
      {
        title: 'Boeing CH-47 Chinook Military Transport Aircraft',
        author: 'Muhamad Mirza Arrafi',
        authorUrl: sk('MirzaArrafiERV_45'),
        sourceUrl: model('boeing-ch-47-chinook-military-transport-aircraft-cdac73e931f6482e86960a326fef73bf'),
        use: "l'elicottero da trasporto"
      }
    ]
  },
  {
    file: 'jet.glb',
    credits: [
      {
        title: 'Grumman F-14 Tomcat Fighter Jet',
        author: 'Muhamad Mirza Arrafi',
        authorUrl: sk('MirzaArrafiERV_45'),
        sourceUrl: model('grumman-f-14-tomcat-fighter-jet-ea556e61aebf4153b9b34cdb3a64b559'),
        use: 'il caccia'
      }
    ]
  },
  {
    file: 'figure.glb',
    credits: [
      {
        title: 'Workmen',
        author: 'Dakta.Grower.Nzl',
        authorUrl: sk('Dakta.Grower.Nzl'),
        sourceUrl: model('workmen-a4fd8a383df6490ab1b9e54a638b5076'),
        use: 'operai e piloti'
      }
    ]
  },
  {
    file: 'pilot.glb',
    credits: [
      {
        title: 'Mech Pilot UN.',
        author: 'gueriero',
        authorUrl: sk('gueriero'),
        sourceUrl: model('mech-pilot-un-722b12227c634489a3436a18a07064d4'),
        use: 'il pilota accanto al mech e in cabina'
      }
    ]
  },
  {
    file: 'soldier.glb',
    credits: [
      {
        title: 'Stylized Sci- Fi Soldier (animated)',
        author: 'Jungle Jim',
        authorUrl: sk('jungle_jim'),
        sourceUrl: model('stylized-sci-fi-soldier-animated-9e19e517429c4077b800273890186456'),
        use: 'i soldati a terra'
      }
    ]
  },
  {
    file: 'truck.glb',
    credits: [
      {
        title: 'Truck',
        author: 'ROY',
        authorUrl: sk('roy.3dartist'),
        sourceUrl: model('truck-eda924f23ba04cd5b1e5160abf2320fa'),
        use: "gli autotreni attorno all'hangar"
      }
    ]
  },
  {
    file: 'drones.glb',
    credits: [
      {
        title: 'Subdiv-ready Drone',
        author: 'Ida Faber',
        authorUrl: sk('Ida..Faber'),
        sourceUrl: model('subdiv-ready-drone-bc72c016cef9433ea6572ce03ffe75dd'),
        use: 'il drone Picchio'
      },
      {
        title: 'Drone Scout HyperX',
        author: 'Lukas Bobor',
        authorUrl: sk('LukasBobor'),
        sourceUrl: model('drone-scout-hyperx-da388c84e442474fa5f464a2cc1f32b2'),
        use: 'il drone Vespa'
      },
      {
        title: 'Support_Drone_concept',
        author: 'Leksandr',
        authorUrl: sk('leksandr'),
        sourceUrl: model('support-drone-concept-1839a4af10684320bdbc53ee9fd67f07'),
        use: 'il drone Scudiero'
      }
    ]
  },
  {
    file: 'hovertank.glb',
    credits: [
      {
        title: 'Stormbringer-H4 / Armored Hover Tank',
        author: 'Treva',
        authorUrl: sk('hakankaraten54443'),
        sourceUrl: model('stormbringer-h4-armored-hover-tank-ae42b017d4084503824746c770220a6d'),
        use: 'il carro fermo nei depositi'
      }
    ]
  },
  {
    file: 'tanks.glb',
    credits: [
      {
        title: 'Cyber Tank (Futuristic/Cyberpunk)',
        author: 'kraytay',
        authorUrl: sk('lokikikiko75'),
        sourceUrl: model('cyber-tank-futuristiccyberpunk-8882ab6534e14ce6b09ed9cd65206290'),
        use: 'carro di missione'
      },
      {
        title: 'Panzer IV Medium Tank - Toshueyi',
        author: 'Joanthan To',
        authorUrl: sk('jonathanto99'),
        sourceUrl: model('panzer-iv-medium-tank-toshueyi-14c74d148326448c8edb5fee81be3894'),
        use: 'carro di missione'
      },
      {
        title: 'World war one tank',
        author: 'samt2510',
        authorUrl: sk('samt2510'),
        sourceUrl: model('world-war-one-tank-47d02846381946fcae848c7ac00e95fd'),
        use: 'carro di missione'
      },
      {
        title: "Ra'am Segol MBT",
        author: 'Jeyhun1985',
        authorUrl: sk('Jeyhun1985'),
        sourceUrl: model('raam-segol-mbt-55f0798fb6dc41c5bc23a673602d5f3c'),
        use: 'carro di missione'
      }
    ]
  },
  {
    file: 'industry.glb',
    credits: [
      {
        title: 'Abandoned building and cement storage tank',
        author: 'Metazeon',
        authorUrl: sk('Metazeon'),
        sourceUrl: model('abandoned-building-and-cement-storage-tank-22b1aa5f1a3d4e5d820dd3faffa89ac3'),
        use: 'il cementificio nella mappa'
      },
      {
        title: 'Old oil tank',
        author: 'ittoKubashi7',
        authorUrl: sk('ittoKubashi7'),
        sourceUrl: model('old-oil-tank-d8e9ced5cc11428280ffad57f96d8686'),
        use: 'il serbatoio nella mappa'
      }
    ]
  }
]
