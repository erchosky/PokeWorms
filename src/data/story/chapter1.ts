import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 1 · Pradera Kanto · «Despertar». Teaches that story levels are more than "kill them
 * all": cages, a golden crate, a branch (rescue against the tide / a quiet puzzle), rising water
 * and a three-phase guardian. See docs/modo-historia.md §5.
 */

const GLOOM = '#84CC16';
const DANGER = '#F43F5E';

const MINIONS = { name: 'Becarios de Gloomworm', color: '#4D7C0F' } as const;

export const LEVEL_1_1: StoryLevelDef = {
  id: '1-1',
  chapter: 1,
  code: '1-1',
  title: 'Resaca en Kanto',
  tagline: 'Despiertas tras una barra libre sospechosa. Tus colegas están enjaulados y sin contrato.',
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
      { skinId: 'ludicoworm', name: 'Ludico el Fumeta', x: 1720, hpMul: 0.8 },
      { skinId: 'serpeworm', name: 'Serpe el Pijo', x: 1880, hpMul: 0.8 },
    ],
  },
  props: [
    { id: 'cage_a', kind: 'cage', x: 990 },
    { id: 'cage_b', kind: 'cage', x: 1240 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mira qué mono, el lagarto enchufao de portada ya se ha levantado. Saca a tus colegas antes de que les caduque el contrato.' }] },
    { trigger: { cagesBroken: 1 }, actions: [{ kind: 'say', text: '¡Oye, hijo de puta, esa jaula me costó 12 pavos en el bazar y no me dieron ticket!' }] },
    { trigger: { cagesBroken: 2 }, actions: [{ kind: 'say', text: 'Tres contra dos. Bah, a Ludico y Serpe les pago en tabaco de liar y bayas pochas, me la suda.' }] },
  ],
  stars: [{ kind: 'free_all_by_round', round: 3 }, { kind: 'min_hp', hp: 50 }],
  reward: 'none',
  intro: [
    '¡Buenos días, lagartija! Ayer os invitasteis a mis Caramelos Raros caducados y hoy amanecéis en mi reality clandestino.',
    'Tus colegas cuelgan en jaulas de Wallapop. Una buena explosión las abre… o los hace puré. ¡Respetad mi autoridad!',
  ],
  hint: '¿Palmas en el primer nivel, tronco? Las jaulas saltan con cualquier explosión. Saca primero a Blastworm: su Agua y tu Fuego dejan a mis becarios hechos caldo.',
  outro: 'Has reventado dos jaulas del chino y a dos becarios sin alta en la Seguridad Social. Tranquilo, tengo el almacén lleno.',
};

export const LEVEL_1_2: StoryLevelDef = {
  id: '1-2',
  chapter: 1,
  code: '1-2',
  title: 'La caja dorada',
  tagline: 'Una Súper Pokéball de estraperlo en el fondo del valle. Bajar a por ella es jugarse los piños.',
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
    name: 'Banda del Polígono',
    color: '#0EA5E9',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, sludge_bomb: 2, dig: 2 },
    members: [
      { skinId: 'psyduworm', name: 'Psydu el Jaquecas', x: 1560 },
      { skinId: 'eeveeworm', name: 'Eevee el Pirao', x: 1770 },
      { skinId: 'machworm', name: 'Macho de Gym', x: 1930 },
    ],
  },
  goldCrate: { x: 1200, weaponId: 'super_pokeball' },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Una caja dorada sin pasar por Hacienda. Para el más valiente… o el más tonto del pueblo.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wind', value: -88 },
        { kind: 'banner', text: '¡VIENTO EN CONTRA FIJADO!', color: DANGER },
        { kind: 'say', text: 'Uy, se me ha caído el cubata encima del panel. Viento huracanado en tu jeta hasta el final. ¡Qué pena!' },
      ],
    },
  ],
  stars: [{ kind: 'grab_crate' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: [
    'Oferta flash de Black Friday en mi tablero: una caja dorada con una Súper Pokéball caída de un camión.',
    'Los chavales del polígono están más cerca que tú… y el mando del ventilador industrial lo tengo yo.',
  ],
  hint: 'Espabila y baja a por la caja en la ronda 1 o 2, antes de que te enchufe el viento en la cara. La Súper Pokéball limpia el valle como un ERE.',
  outro: '¿Te crees listo por mangarme la caja? Era de segunda mano y sin garantía. Bueno, vale, sí que picaba.',
};

export const LEVEL_1_3A: StoryLevelDef = {
  id: '1-3A',
  chapter: 1,
  code: '1-3A',
  title: 'Al filo del agua',
  tagline: 'Pikaworm y Jigglyworm colgados al borde del mar. El grifo ya está abierto y sin socorrista.',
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
    name: 'Socorristas en B',
    color: '#2563EB',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2, shadow_ball: 2 },
    members: [
      { skinId: 'celeworm', name: 'Cele el Spoiler', x: 430 },
      { skinId: 'greniworm', name: 'Greni el Ninja', x: 1880 },
      { skinId: 'machworm', name: 'Macho de Gym', x: 2010 },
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
        { kind: 'say', text: 'He abierto el grifo del pantano a ver si se ahoga la rata amarilla antes de que lleguen sus abogados.' },
      ],
    },
    { trigger: { cagesBroken: 1 }, actions: [{ kind: 'say', text: 'Uno fuera. Al otro todavía le da tiempo a hacer un Kenny y acabar cenando con los Magikarp.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'Glu, glu… ¿oyes eso? Es el sonido del agua subiendo y de tu seguro sin cubrir inundaciones.' }] },
  ],
  stars: [{ kind: 'rescue_all' }, { kind: 'free_all_by_round', round: 3 }],
  reward: 'none',
  intro: [
    'Dos estrellas invitadas: la rata con contrato blindado y el globo psicópata del karaoke. Ni en un zulo de Madrid estaban tan apretados.',
    'He abierto las compuertas porque me sale de la bandana. Sálvalos y se unen… o que aprendan a bucear.',
  ],
  hint: 'La jaula de la derecha está más hundida que la economía: ábrela primero. En cuanto salga el prisionero, súbelo por la rampa o con Látigo Cepa antes de que trague agua.',
  outro: 'Has rescatado a la rata enchufada y al globo con mala leche. Qué heroico. Qué puto asco dais.',
};

export const LEVEL_1_3B: StoryLevelDef = {
  id: '1-3B',
  chapter: 1,
  code: '1-3B',
  title: 'El manantial',
  tagline: 'Sin enemigos, sin prisa y con 5 tiros contados. Rompe mis estatuas ilegales y date un spa gratis.',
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
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'eff_a', kind: 'effigy', x: 1060 },
    { id: 'eff_b', kind: 'effigy', x: 1124 },
    { id: 'eff_c', kind: 'effigy', x: 1540 },
    { id: 'eff_d', kind: 'effigy', x: 1880 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Un claro de chill, rollo balneario del IMSERSO. Cuatro estatuas mías: rómpelas si tienes manos.' }] },
    { trigger: { effigiesBroken: 1 }, actions: [{ kind: 'say', text: '¡Eh, a la cara no, animal! Esas efigies las esculpió un primo mío de Murcia por dos bocatas.' }] },
    {
      trigger: { effigiesBroken: 2 },
      actions: [
        { kind: 'wind', value: -55 },
        { kind: 'banner', text: '¡SOPLA EL VIENTO!', color: DANGER },
        { kind: 'say', text: 'Qué facilito te lo estás pasando, ¿no? Toma ventolera en toda la jeta, a ver si ahora clavas el ángulo, fenómeno.' },
      ],
    },
  ],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: [
    'Un manantial curativo que me he agenciado sin permiso de Costas. Lo vigilan cuatro estatuas de mi precioso jeto.',
    'Tienes cinco disparos. Ni uno más. Como falles, te mando a hacer cuatro horas de cola con la enfermera Joy.',
  ],
  hint: 'Las dos primeras efigies están más pegadas que dos jubilados mirando una obra: una sola bomba entre medias las revienta a la vez. Y el Trueno no atraviesa la roca.',
  outro: 'El agüita milagrosa os ha dejado nuevos sin pasar por la Seguridad Social. Disfrútalo, que en la siguiente se acaba el cachondeo.',
};

export const LEVEL_1_4: StoryLevelDef = {
  id: '1-4',
  chapter: 1,
  code: '1-4',
  title: '¿Creíais que el agua no subía?',
  tagline: 'Un combate limpio, legal y con factura. Durante exactamente dos rondas.',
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
      { skinId: 'greniworm', name: 'Greni el Ninja', x: 1400 },
      { skinId: 'sceptiworm', name: 'Scepti el Chulo', x: 1840 },
      { skinId: 'amphaworm', name: 'Ampha el Faro', x: 1980 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Un combate normalito, como los del online. Sin trampas, sin letra pequeña. ¿Cuándo os he mentido yo?' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'water_rise', perRound: 36, maxLevel: 600 },
        { kind: 'banner', text: '¡EL AGUA SUBE CADA RONDA!', color: '#38BDF8' },
        { kind: 'say', text: '¿Creíais que el agua no subía? ¡JAJAJA! Qué pardillos, os tragáis hasta las promesas electorales.' },
      ],
    },
    { trigger: { round: 6 }, actions: [{ kind: 'say', text: 'El que siga abajo que vaya sacando el bañador del Decathlon, que esto cubre más que una hipoteca.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Venga, esta sala es 100 % justa y con factura con IVA. Palabra de Gloomworm.',
    'Bueno… casi justa. Tráete manguitos por si acaso.',
  ],
  hint: 'A partir de la ronda 3 el fondo parece una piscina municipal en agosto. Sube a las alturas o a la plataforma central y manda a los rivales a hacer gluglú.',
  outro: 'Sobreviviste a la crecida sin salvavidas. Qué pesaos sois. El Guardián de la Pradera os va a quitar la tontería.',
};

export const LEVEL_1_5: StoryLevelDef = {
  id: '1-5',
  chapter: 1,
  code: '1-5',
  title: 'El Guardián de la Pradera',
  tagline: 'Presidente de la comunidad, coraza a prueba de agua y tres fases de pura mala hostia.',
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
      { skinId: 'torterworm', name: 'Torterworm', x: 1850, hpMul: 2.2, boss: true },
      { skinId: 'ludicoworm', name: 'Escolta Ludico', x: 1680, hpMul: 0.6 },
      { skinId: 'celeworm', name: 'Escolta Cele', x: 2010, hpMul: 0.6 },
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
    shield: true,
    shieldLabel: 'Coraza de hojas: solo el Fuego la atraviesa',
    sproutHeal: 10,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [{ kind: 'say', text: 'Ahí lo tienes, con más mala hostia que un presidente de comunidad sin cobrar la derrama. Su coraza solo teme al Fuego.' }],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_relocate', x: 1150 },
        { kind: 'activate_props', ids: ['sprout_a', 'sprout_b'] },
        { kind: 'banner', text: '¡RAÍCES! LOS BROTES CURAN AL GUARDIÁN', color: GLOOM },
        { kind: 'say', text: '¡Se ha enterrado y ha plantado brotes sin licencia del Ayuntamiento! Cada ronda le curan. ¿A quién disparas ahora, listillo?' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'mines_near_player', count: 3 },
        { kind: 'water_rise', perRound: 26, maxLevel: 640 },
        { kind: 'banner', text: '¡FURIA DE GLOOMWORM!', color: DANGER },
        { kind: 'say', text: '¡A tomar por culo la jardinería ecológica! ¡RESPETAD MI AUTORIDAD! Minas pa todos y que suba el agua.' },
      ],
    },
  ],
  stars: [{ kind: 'boss_heal_under', hp: 30 }, { kind: 'no_losses' }],
  reward: 'recruit_boss',
  intro: [
    'El Guardián protege este parque desde el martes, cuando le chivé que le ibais a pisar el césped y no hizo falta ni pagarle.',
    'Lleva coraza ignífuga al agua y tres fases de mala leche. Yo ya tengo las palomitas y las pipas.',
  ],
  hint: 'Fase 1: solo el Lanzallamas le hace pupa, mira el viento antes de hacer el ridículo. Fase 2: arranca los brotes o se cura más que un político con dieta. Fase 3: sal por patas de las minas.',
  outro: '…Espera. ¿Me has robado al Guardián? ¡Si le tenía engañao con un contrato en prácticas! Nos vemos en las Islas Espuma, cabrones.',
};

export const CHAPTER_1_LEVELS: readonly StoryLevelDef[] = [
  LEVEL_1_1,
  LEVEL_1_2,
  LEVEL_1_3A,
  LEVEL_1_3B,
  LEVEL_1_4,
  LEVEL_1_5,
];
