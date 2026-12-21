/* ============================================================================
 * Crediti dei modelli 3D e dei suoni
 * Un'unica fonte per la guida dell'app (`HelpOverlay.tsx`): la licenza CC BY
 * chiede il nome dell'autore, il titolo, il link alla licenza e la fonte dove
 * gli utenti li vedono. Il testo completo, con le modifiche fatte a ogni modello,
 * sta in `assets/models/CREDITS.md`; `tests/crediti.test.ts` controlla che ogni
 * `.glb` della cartella abbia qui la sua voce e là la sua sezione, e che ogni `.ogg`
 * stia in un gruppo di `SOUND_CREDITS` (testo completo in `assets/sounds/CREDITS.md`).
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

/* -------------------------------------------------------------------------- */
/* Suoni                                                                      */
/* -------------------------------------------------------------------------- */

export const CC0_NAME = 'CC0'
export const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/'
export const CC_BY_3_NAME = 'CC BY 3.0'
export const CC_BY_3_URL = 'https://creativecommons.org/licenses/by/3.0/'

export interface SoundCredit {
  /** Raccolta o titolo d'origine. */
  title: string
  author: string
  /** Pagina d'origine. */
  url: string
  /** I file `.ogg` di `assets/sounds/` che ne vengono. */
  files: string[]
  license: 'CC0' | 'CC BY 3.0'
}

export const soundLicenseUrl = (credit: SoundCredit): string => (credit.license === 'CC0' ? CC0_URL : CC_BY_3_URL)

export const SOUND_CREDITS: SoundCredit[] = [
  { title: 'Rocket Launch Pack', author: 'dklon', url: 'https://opengameart.org/content/rocket-launch-pack', files: ['missile_1.ogg', 'missile_2.ogg'], license: 'CC BY 3.0' },
  { title: 'Body Hitting Ground', author: 'dklon', url: 'https://opengameart.org/content/body-hitting-ground', files: ['body_fall_1.ogg', 'body_fall_2.ogg'], license: 'CC BY 3.0' },
  { title: '4 projectile launches', author: 'Michel Baradari', url: 'https://opengameart.org/content/4-projectile-launches', files: ['missile_3.ogg'], license: 'CC BY 3.0' },
  { title: '2 High Quality Explosions', author: 'Michel Baradari', url: 'https://opengameart.org/content/2-high-quality-explosions', files: ['explosion_big_1.ogg', 'explosion_small_1.ogg'], license: 'CC BY 3.0' },
  { title: 'Footsteps on different surfaces', author: 'congusbongus (da «Robotic mechanic step sounds» di Lee Barkovich)', url: 'https://opengameart.org/content/footsteps-on-different-surfaces', files: ['step_mech_3.ogg'], license: 'CC BY 3.0' },
  {
    title: 'The Free Firearm Sound Library',
    author: 'Ben Jaszczak, Brian Nelson, Kevin Heras e Matthew Nanney',
    url: 'https://opengameart.org/content/the-free-firearm-sound-library',
    files: ['rifle_1.ogg', 'rifle_2.ogg', 'pistol_1.ogg', 'pistol_2.ogg', 'shotgun_1.ogg', 'shotgun_2.ogg', 'cannon_2.ogg', 'cannon_3.ogg'],
    license: 'CC0'
  },
  { title: 'Cannon fire', author: 'Thimras', url: 'https://opengameart.org/content/cannon-fire', files: ['cannon_1.ogg'], license: 'CC0' },
  { title: 'Chunky Explosion', author: 'Joth', url: 'https://opengameart.org/content/chunky-explosion', files: ['explosion_big_2.ogg'], license: 'CC0' },
  {
    title: 'Sci-fi Sounds',
    author: 'Kenney',
    url: 'https://kenney.nl/assets/sci-fi-sounds',
    files: ['explosion_small_2.ogg', 'laser_1.ogg', 'laser_2.ogg', 'hatch_open_1.ogg', 'hatch_close_1.ogg'],
    license: 'CC0'
  },
  {
    title: 'Impact Sounds',
    author: 'Kenney',
    url: 'https://kenney.nl/assets/impact-sounds',
    files: ['impact_concrete_2.ogg', 'impact_concrete_3.ogg', 'step_boot_1.ogg', 'step_boot_2.ogg', 'step_boot_3.ogg', 'step_boot_4.ogg', 'step_mech_2.ogg', 'punch_1.ogg', 'punch_2.ogg'],
    license: 'CC0'
  },
  {
    title: 'RPG Audio',
    author: 'Kenney',
    url: 'https://kenney.nl/assets/rpg-audio',
    files: ['knife_slash_1.ogg', 'knife_draw_1.ogg', 'empty_click_1.ogg', 'grenade_pin_1.ogg', 'pickup_1.ogg', 'pickup_2.ogg', 'bandage_1.ogg'],
    license: 'CC0'
  },
  { title: 'Interface Sounds', author: 'Kenney', url: 'https://kenney.nl/assets/interface-sounds', files: ['ui_click_1.ogg', 'ui_click_2.ogg', 'ui_open_1.ogg', 'ui_close_1.ogg'], license: 'CC0' },
  { title: 'S31-15 Shooting gallery; hitting metal targets.wav', author: 'craigsmith', url: 'https://freesound.org/people/craigsmith/sounds/675951/', files: ['impact_metal_1.ogg', 'impact_metal_2.ogg'], license: 'CC0' },
  { title: 'S20-02 Rifle ricochets.wav', author: 'craigsmith', url: 'https://freesound.org/people/craigsmith/sounds/675955/', files: ['ricochet_1.ogg', 'ricochet_2.ogg'], license: 'CC0' },
  { title: 'S38-30 Spaceship servo motors from 2010.wav', author: 'craigsmith', url: 'https://freesound.org/people/craigsmith/sounds/675726/', files: ['servo_1.ogg'], license: 'CC0' },
  { title: 'bullet impacts', author: 'pushkin', url: 'https://freesound.org/people/pushkin/sounds/144444/', files: ['impact_metal_3.ogg'], license: 'CC0' },
  { title: 'Whipper Snappers/Bullet Hits.wav', author: 'deleted_user_1371021', url: 'https://freesound.org/people/deleted_user_1371021/sounds/161001/', files: ['impact_concrete_1.ogg'], license: 'CC0' },
  { title: 'Bullet Fly By', author: 'GO_s0unds123', url: 'https://freesound.org/people/GO_s0unds123/sounds/730351/', files: ['whiz_1.ogg', 'whiz_2.ogg'], license: 'CC0' },
  { title: 'Whizzby', author: 'Daleonfire', url: 'https://freesound.org/people/Daleonfire/sounds/505238/', files: ['whiz_3.ogg'], license: 'CC0' },
  { title: '42 Snow and Gravel Footsteps', author: 'Corsica_S, estratti da Iwan Gabovitch (qubodup)', url: 'https://opengameart.org/content/42-snow-and-gravel-footsteps', files: ['step_gravel_1.ogg', 'step_gravel_2.ogg', 'step_gravel_3.ogg'], license: 'CC0' },
  { title: 'Mech Stomp / Step Sound', author: 'hc (da una registrazione di Iwan Gabovitch)', url: 'https://opengameart.org/content/mech-stomp-step-sound', files: ['step_mech_1.ogg'], license: 'CC0' },
  { title: 'Swishes Sound Pack', author: 'artisticdude', url: 'https://opengameart.org/content/swishes-sound-pack', files: ['swing_1.ogg', 'swing_2.ogg'], license: 'CC0' },
  {
    title: 'Gun Reload Sounds',
    author: 'SpringySpringo',
    url: 'https://opengameart.org/content/gun-reload-sounds',
    files: ['reload_out_1.ogg', 'reload_in_1.ogg', 'reload_out_2.ogg', 'reload_in_2.ogg', 'cock_1.ogg'],
    license: 'CC0'
  },
  { title: 'Metal Interactions', author: 'qubodup', url: 'https://opengameart.org/content/metal-interactions', files: ['hatch_clank_1.ogg'], license: 'CC0' },
  { title: 'Sci-Fi RTS War Unit Sounds', author: 'qubodup (fonti di Ferdinger)', url: 'https://opengameart.org/content/sci-fi-rts-war-unit-sounds', files: ['servo_2.ogg'], license: 'CC0' },
  { title: 'Helicopter SFX', author: 'WuxiaScrub', url: 'https://opengameart.org/content/helicopter-sfx', files: ['rotor_loop.ogg'], license: 'CC0' },
  { title: 'Sirens and Alarm Noise', author: 'aquinn', url: 'https://opengameart.org/content/sirens-and-alarm-noise', files: ['alarm_1.ogg'], license: 'CC0' },
  { title: 'Male Grunt/Yelling sounds', author: 'HaelDB', url: 'https://opengameart.org/content/male-gruntyelling-sounds', files: ['grunt_1.ogg', 'grunt_2.ogg', 'grunt_3.ogg'], license: 'CC0' }
]
