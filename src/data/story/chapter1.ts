import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 1 · Pradera Kanto · «Despertar». Teaches that story levels are more than "kill them
 * all": cages, a golden crate, a branch (rescue against the tide / a quiet puzzle), rising water
 * and a three-phase guardian. See docs/modo-historia.md §5.
 */

const GLOOM = '#84CC16';
const DANGER = '#F43F5E';

const MINIONS = { name: 'Secuaces de Gloomworm', color: '#4D7C0F' } as const;

export const LEVEL_1_1: StoryLevelDef = {
  id: '1-1',
  chapter: 1,
  code: '1-1',
  title: 'Despertar',
  tagline: 'Tus compañeros están enjaulados. Sácalos de ahí.',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  seed: 110101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [200, 480], [290, 522], [400, 578], [520, 565], [680, 578], [820, 680], [1000, 716], [1110, 700],
          [1230, 718], [1380, 690], [1520, 612], [1700, 578], [1880, 592], [2040, 640],
        ],
      },
    ],
    platforms: [{ x: 1110, y: 540, w: 170, h: 24 }],
  },
  playerSpawns: [560],
  captives: [
    { skinId: 'blastworm', x: 990, cageId: 'cage_a', joinsRoster: true },
    { skinId: 'venuworm', x: 1240, cageId: 'cage_b', joinsRoster: true },
  ],
  enemies: {
    ...MINIONS,
    controller: 'ai_novice',
    // Cheap minions: only Grass seeds (weak against your Fire) and a tail swipe
    ammo: { seed_bomb: Infinity, iron_tail: Infinity },
    members: [
      { skinId: 'ludicoworm', name: 'Secuaz Ludico', x: 1720, hpMul: 0.8 },
      { skinId: 'serpeworm', name: 'Secuaz Serpe', x: 1880, hpMul: 0.8 },
    ],
  },
  props: [
    { id: 'cage_a', kind: 'cage', x: 990 },
    { id: 'cage_b', kind: 'cage', x: 1240 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Oh, se ha despertado uno. Qué tierno. Tus amigos siguen en sus jaulitas.' }] },
    { trigger: { cagesBroken: 1 }, actions: [{ kind: 'say', text: 'Rompiste mi jaula. Era de diseño, ¿sabes?' }] },
    { trigger: { cagesBroken: 2 }, actions: [{ kind: 'say', text: 'Tres contra dos. Bah. Mis secuaces son baratos.' }] },
  ],
  stars: [{ kind: 'free_all_by_round', round: 3 }, { kind: 'min_hp', hp: 50 }],
  reward: 'none',
  intro: [
    'Hola, gusanito. Te has despertado en mi tablero.',
    'Tus amigos cuelgan en jaulas. Una buena explosión las abre… o los aplasta. Tú decides.',
  ],
  hint: 'Las jaulas se rompen con cualquier explosión cercana. Libera primero a Blastworm: su Agua y tu Fuego cubren a los dos secuaces.',
  outro: 'Has abierto dos jaulas. Bravo. Tengo cientos.',
};

export const LEVEL_1_2: StoryLevelDef = {
  id: '1-2',
  chapter: 1,
  code: '1-2',
  title: 'La caja dorada',
  tagline: 'Hay una Súper Pokéball en el fondo del valle. Bajar a por ella te deja expuesto.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 120202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 470], [240, 522], [330, 580], [430, 560], [600, 566], [760, 602], [900, 700], [1050, 800], [1200, 826],
          [1350, 800], [1480, 702], [1620, 602], [1780, 560], [1950, 570], [2080, 612],
        ],
      },
    ],
    rocks: [{ x: 1200, y: 905, r: 58 }],
    hollows: [{ x: 1480, y: 742, r: 34 }],
  },
  playerSpawns: [420, 560, 700],
  enemies: {
    name: 'Banda del Valle',
    color: '#0EA5E9',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, sludge_bomb: 2, dig: 2 },
    members: [
      { skinId: 'psyduworm', name: 'Psyduworm', x: 1560 },
      { skinId: 'eeveeworm', name: 'Eeveeworm', x: 1770 },
      { skinId: 'machworm', name: 'Machworm', x: 1930 },
    ],
  },
  goldCrate: { x: 1200, weaponId: 'super_pokeball' },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Una caja dorada. Para el más valiente. O el más tonto.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wind', value: -88 },
        { kind: 'banner', text: '¡VIENTO EN CONTRA FIJADO!', color: DANGER },
        { kind: 'say', text: 'Uy. Se me resbaló el dedo. El viento sopla en tu contra. Hasta el final.' },
      ],
    },
  ],
  stars: [{ kind: 'grab_crate' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: [
    'Esta sala tiene premio: una caja dorada en el fondo del valle.',
    'Mis chicos están más cerca que tú. Y yo controlo el viento.',
  ],
  hint: 'Ve a por la caja en la ronda 1 o 2, antes de que fije el viento. La Súper Pokéball limpia el valle de un golpe.',
  outro: '¿La caja? Te la regalé. Bueno, no. Pero casi.',
};

export const LEVEL_1_3A: StoryLevelDef = {
  id: '1-3A',
  chapter: 1,
  code: '1-3A',
  title: 'Al filo del agua',
  tagline: 'Dos prisioneros en cornisas bajas. El agua sube desde el primer turno.',
  branch: 'hard',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 130303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [300, 560], [450, 520], [600, 542], [660, 700], [710, 830], [770, 888], [830, 886],
          [880, 820], [960, 712], [1080, 640], [1250, 632], [1380, 662], [1440, 760],
          [1500, 852], [1560, 900], [1620, 896], [1680, 800], [1740, 690], [1800, 560],
          [1860, 502], [2000, 520], [2100, 562],
        ],
      },
    ],
    platforms: [{ x: 640, y: 800, w: 90, h: 18 }, { x: 1700, y: 880, w: 90, h: 18 }],
  },
  playerSpawns: [1100, 1180, 1250, 1040, 1300],
  captives: [
    { skinId: 'pikaworm', x: 800, cageId: 'cage_pika', joinsRoster: true },
    { skinId: 'jigglyworm', x: 1560, cageId: 'cage_jiggly', joinsRoster: true },
  ],
  enemies: {
    name: 'Guardias de la Marea',
    color: '#2563EB',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2, shadow_ball: 2 },
    members: [
      { skinId: 'celeworm', name: 'Guardia Celeworm', x: 430 },
      { skinId: 'greniworm', name: 'Guardia Greniworm', x: 1880 },
      { skinId: 'machworm', name: 'Guardia Machworm', x: 2010 },
    ],
  },
  props: [
    { id: 'cage_pika', kind: 'cage', x: 800 },
    { id: 'cage_jiggly', kind: 'cage', x: 1560 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  defeatIfCaptivesLost: true,
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 20, maxLevel: 700 },
        { kind: 'say', text: 'Abrí el grifo. Tranquilo, solo sube un poquito cada ronda.' },
      ],
    },
    { trigger: { cagesBroken: 1 }, actions: [{ kind: 'say', text: 'Uno fuera. El otro todavía puede aprender a bucear.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'Glu, glu. ¿Oyes eso? Es el sonido de tu prisa.' }] },
  ],
  stars: [{ kind: 'rescue_all' }, { kind: 'free_all_by_round', round: 3 }],
  reward: 'none',
  intro: [
    'Dos prisioneros, dos cornisas y un grifo que yo controlo.',
    'Sálvalos y vendrán contigo. Tarda, y que aprendan a nadar.',
  ],
  hint: 'La jaula de la derecha está más baja: ábrela primero. En su turno, el liberado debe subir por la rampa (o usar Látigo Cepa) antes de que llegue el agua.',
  outro: 'Los has sacado del agua. Qué heroico. Qué irritante.',
};

export const LEVEL_1_3B: StoryLevelDef = {
  id: '1-3B',
  chapter: 1,
  code: '1-3B',
  title: 'El manantial',
  tagline: 'Sin enemigos. Cuatro efigies y cinco disparos contados.',
  branch: 'easy',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 130404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      {
        points: [
          [360, 640], [500, 620], [650, 632], [780, 700], [950, 740], [1100, 746], [1250, 740],
          [1400, 722], [1490, 604], [1560, 592], [1630, 722], [1760, 760], [1900, 770], [2050, 742],
        ],
      },
    ],
    platforms: [{ x: 1880, y: 664, w: 300, h: 38, rock: true }],
    rocks: [{ x: 1525, y: 690, r: 46 }],
  },
  playerSpawns: [480, 560, 640, 420, 700],
  playerAmmo: { seed_bomb: 2, hydro_pump: 1, shadow_ball: 1, thunder: 1 },
  initialWind: 0,
  props: [
    { id: 'eff_a', kind: 'effigy', x: 1060 },
    { id: 'eff_b', kind: 'effigy', x: 1124 },
    { id: 'eff_c', kind: 'effigy', x: 1540 },
    { id: 'eff_d', kind: 'effigy', x: 1880 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Un claro tranquilo. Cuatro estatuas mías. Rómpelas si puedes.' }] },
    {
      trigger: { effigiesBroken: 2 },
      actions: [
        { kind: 'wind', value: -55 },
        { kind: 'banner', text: '¡SOPLA EL VIENTO!', color: DANGER },
        { kind: 'say', text: 'Demasiado fácil. Toma un poco de viento en la cara.' },
      ],
    },
  ],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: [
    'Un manantial que cura. Lo custodian cuatro efigies de mi preciosa cara.',
    'Tienes cinco disparos. Ni uno más. Las cuento, ¿eh?',
  ],
  hint: 'Las dos primeras efigies están pegadas: una bomba entre ambas las rompe a la vez. El Trueno no alcanza bajo la roca.',
  outro: 'El agua del manantial cura a tu equipo. Disfrútalo. Será la última vez.',
};

export const LEVEL_1_4: StoryLevelDef = {
  id: '1-4',
  chapter: 1,
  code: '1-4',
  title: '¿Creíais que el agua no subía?',
  tagline: 'Un combate normal. Durante dos rondas.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 140505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [170, 430], [250, 482], [340, 522], [420, 510], [560, 516], [660, 560], [760, 760], [900, 830], [1050, 842],
          [1200, 802], [1350, 842], [1500, 832], [1640, 762], [1740, 542], [1880, 502],
          [2020, 506], [2110, 542],
        ],
      },
    ],
    platforms: [{ x: 1200, y: 610, w: 190, h: 26 }],
  },
  playerSpawns: [480, 1000, 1110, 560, 1270],
  enemies: {
    name: 'Escuadra Charca',
    color: '#0891B2',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 1, sludge_bomb: 2 },
    members: [
      { skinId: 'greniworm', name: 'Greniworm', x: 1400 },
      { skinId: 'sceptiworm', name: 'Sceptiworm', x: 1840 },
      { skinId: 'amphaworm', name: 'Amphaworm', x: 1980 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Un combate normalito. Sin trucos. Palabra de Gloomworm.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'water_rise', perRound: 36, maxLevel: 600 },
        { kind: 'banner', text: '¡EL AGUA SUBE CADA RONDA!', color: '#38BDF8' },
        { kind: 'say', text: '¿Creíais que el agua no subía? Qué ingenuos.' },
      ],
    },
    { trigger: { round: 6 }, actions: [{ kind: 'say', text: 'El que esté abajo, que vaya despidiéndose.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Esta sala es justa. Te lo juro.', 'Bueno. Casi justa.'],
  hint: 'A partir de la ronda 3 el fondo se inunda. Sube a las alturas o a la plataforma central y empuja a los rivales al agua.',
  outro: 'Sobreviviste a la crecida. El Guardián no será tan blando.',
};

export const LEVEL_1_5: StoryLevelDef = {
  id: '1-5',
  chapter: 1,
  code: '1-5',
  title: 'El Guardián de la Pradera',
  tagline: 'Coraza, raíces y la furia de Gloomworm. Tres fases.',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  seed: 150606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [170, 520], [250, 580], [330, 630], [440, 610], [600, 616], [720, 682], [880, 762], [1020, 722], [1150, 652],
          [1280, 722], [1420, 772], [1520, 702], [1600, 562], [1760, 540], [1950, 546], [2080, 582],
        ],
      },
    ],
    rocks: [{ x: 1150, y: 760, r: 60 }],
  },
  playerSpawns: [420, 500, 580, 660, 340],
  enemies: {
    name: 'Guardián de la Pradera',
    color: '#15803D',
    controller: 'ai_lv3',
    // A grass arsenal: weak against your Fire, deadly against your Water
    ammo: { seed_bomb: Infinity, iron_tail: Infinity, sludge_bomb: 3, vine_whip: 3 },
    members: [
      { skinId: 'torterworm', name: 'Guardián', x: 1850, hpMul: 2.2, boss: true },
      { skinId: 'ludicoworm', name: 'Escolta Ludico', x: 1680, hpMul: 0.6 },
      { skinId: 'celeworm', name: 'Escolta Celeworm', x: 2010, hpMul: 0.6 },
    ],
  },
  props: [
    { id: 'sprout_a', kind: 'sprout', x: 1720, hidden: true, hp: 20 },
    { id: 'sprout_b', kind: 'sprout', x: 1990, hidden: true, hp: 20 },
  ],
  boss: {
    name: 'Guardián de la Pradera',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Coraza de hojas: solo el Fuego la atraviesa',
    sproutHeal: 10,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [{ kind: 'say', text: 'Te presento al Guardián. Su coraza de hojas solo teme al Fuego. Suerte con el viento.' }],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_relocate', x: 1150 },
        { kind: 'activate_props', ids: ['sprout_a', 'sprout_b'] },
        { kind: 'banner', text: '¡RAÍCES! LOS BROTES CURAN AL GUARDIÁN', color: GLOOM },
        { kind: 'say', text: '¡Raíces! Se ha enterrado y ha sembrado brotes. Cada ronda le curan. ¿A quién disparas ahora?' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'mines_near_player', count: 3 },
        { kind: 'water_rise', perRound: 26, maxLevel: 640 },
        { kind: 'banner', text: '¡FURIA DE GLOOMWORM!', color: DANGER },
        { kind: 'say', text: 'Basta de jardinería. Minas para todos y que suba el agua.' },
      ],
    },
  ],
  stars: [{ kind: 'boss_heal_under', hp: 30 }, { kind: 'no_losses' }],
  reward: 'recruit_boss',
  intro: [
    'El Guardián protege esta sala desde antes de que tú nacieras. Bueno, desde el martes.',
    'Tiene tres fases. Yo tengo palomitas.',
  ],
  hint: 'Fase 1: solo el Lanzallamas le hace daño, así que mira el viento. Fase 2: rompe los brotes o se curará cada ronda. Fase 3: aléjate de las minas.',
  outro: '…Interesante. Odio lo interesante. El Guardián se une a ti. Nos vemos en las Islas Espuma.',
};

export const CHAPTER_1_LEVELS: readonly StoryLevelDef[] = [
  LEVEL_1_1,
  LEVEL_1_2,
  LEVEL_1_3A,
  LEVEL_1_3B,
  LEVEL_1_4,
  LEVEL_1_5,
];
