/* ============================================================================
 * Crediti dei modelli di terzi e dei suoni
 * Un'unica fonte per la guida dell'app (`HelpOverlay.tsx`): `tests/crediti.test.ts`
 * controlla che ogni `.ogg` stia in un gruppo di `SOUND_CREDITS` (testo completo in
 * `assets/sounds/CREDITS.md`). I modelli 3D sono originali del progetto, tranne i mech
 * della serie storica (CC BY: vanno citati qui e in `assets/models/CREDITS.md`).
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

/** I mech della serie storica, in vendita solo nel catalogo. */
export const MODEL_CREDITS: ModelFileCredit[] = [
  {
    file: 'tl22-storico.glb',
    credits: [
      {
        title: 'mech TL-22',
        author: 'Comrade1280',
        authorUrl: sk('comrade1280'),
        sourceUrl: model('mech-tl-22-2694c68765aa4f67ab81a259ff39d654'),
        use: 'Lancia serie storica'
      }
    ]
  },
  {
    file: 'ironclad-storico.glb',
    credits: [
      {
        title: 'Mech gameready',
        author: 'Dmitriev Nikita',
        authorUrl: sk('dmitriev_nd'),
        sourceUrl: model('mech-gameready-220d9957eaa84cc2a3cfc3f659a22ee8'),
        use: 'Ironclad GR-1 serie storica'
      }
    ]
  },
  {
    file: 'battle-storico.glb',
    credits: [
      {
        title: 'Battle Mech',
        author: 'Felipe Maciel',
        authorUrl: sk('mrchampu'),
        sourceUrl: model('battle-mech-6cc2ba0a1e2e4f298e1e45e6e5704b6f'),
        use: 'Treader T-1 serie storica'
      }
    ]
  },
  {
    file: 'military-storico.glb',
    credits: [
      {
        title: 'military Mech',
        author: 'Doaa Sheha',
        authorUrl: sk('DoaaSheha'),
        sourceUrl: model('military-mech-49c464a639d34c97b20032a5018c6a04'),
        use: 'Paladin D-1 serie storica'
      }
    ]
  },
  {
    file: 'camo-storico.glb',
    credits: [
      {
        title: 'Mech model',
        author: 'Dmitriy Korotkov',
        authorUrl: sk('ArtDmitriyK'),
        sourceUrl: model('mech-model-cc62c242c4e447ee8c9e0bad6a12ecba'),
        use: 'Hawk M-1 serie storica'
      }
    ]
  },
  {
    file: 'pvo-storico.glb',
    credits: [
      {
        title: 'Mech_PVO',
        author: 'Radika-ma',
        authorUrl: sk('Radika-ma'),
        sourceUrl: model('mech-pvo-bc6e3a4e825242529fb659549dfd3eca'),
        use: 'Pike P-0 serie storica'
      }
    ]
  },
  {
    file: 'ragno3-storico.glb',
    credits: [
      {
        title: 'ZBrush 4R4 how to draw mech using insert mesh.1',
        author: 'Moon dong hwa',
        authorUrl: sk('moondonghwa'),
        sourceUrl: model('zbrush-4r4-how-to-draw-mech-using-insert-mesh1-53792f69e2c846a2b0f515548d17da41'),
        use: 'Colosso Q-6 e Aracnide Q-4 serie storica'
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
  { title: 'Male Grunt/Yelling sounds', author: 'HaelDB', url: 'https://opengameart.org/content/male-gruntyelling-sounds', files: ['grunt_1.ogg', 'grunt_2.ogg', 'grunt_3.ogg'], license: 'CC0' },
  { title: '68 Workshop Sounds', author: 'bart (OpenGameArt)', url: 'https://opengameart.org/content/68-workshop-sounds', files: ['martello_1.ogg', 'martello_2.ogg', 'martello_3.ogg', 'martello_4.ogg', 'martello_5.ogg', 'cricchetto_1.ogg', 'cricchetto_2.ogg', 'lavoro_1.ogg', 'lavoro_2.ogg', 'lavoro_3.ogg', 'lavoro_4.ogg', 'lavoro_5.ogg', 'lavoro_6.ogg', 'lavoro_7.ogg', 'lavoro_8.ogg', 'lavoro_9.ogg', 'lavoro_10.ogg', 'lavoro_11.ogg'], license: 'CC0' },
  { title: 'Metallurgical factory', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/metallurgical-factory-s0749.html', files: ['fondo_2.ogg'], license: 'CC0' },
  { title: 'Long welding 1', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/long-welding-1-s0950.html', files: ['saldatura_1.ogg', 'saldatura_2.ogg'], license: 'CC0' },
  { title: 'Long welding 2', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/long-welding-2-s0951.html', files: ['saldatura_3.ogg', 'saldatura_4.ogg'], license: 'CC0' },
  { title: 'Impact wrench 1', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/impact-wrench-1-s0964.html', files: ['avvitatore_1.ogg', 'avvitatore_2.ogg', 'avvitatore_3.ogg', 'avvitatore_4.ogg'], license: 'CC0' },
  { title: 'Impact wrench 2', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/impact-wrench-2-s0965.html', files: ['avvitatore_5.ogg'], license: 'CC0' },
  { title: 'Metal grinding 3', author: 'Joseph Sardin', url: 'https://bigsoundbank.com/metal-grinding-3-s1043.html', files: ['lavoro_12.ogg', 'lavoro_13.ogg'], license: 'CC0' },
  { title: 'Sunset Editorial Sound Effects Library, ambienti industriali', author: 'USC, Craig Smith', url: 'https://archive.org/details/SSE_Library_AMBIENCE', files: ['fondo_1.ogg', 'lavoro_14.ogg', 'lavoro_15.ogg', 'lavoro_16.ogg'], license: 'CC0' }
]
