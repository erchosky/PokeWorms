import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 3 · Volcán Canela · «Erupción». The room's rule: glowing cracks that blow up at the end
 * of the round, announced one round ahead, and lava instead of water. Gloomworm gets irritated
 * and cheats openly. See docs/modo-historia.md §7.
 */

const DANGER = '#F43F5E';
const LAVA = '#FB923C';

const FIRE_GANG = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2, rolling_voltorb: 1 } as const;

export const LEVEL_3_1: StoryLevelDef = {
  id: '3-1',
  chapter: 3,
  code: '3-1',
  title: 'Grietas sin garantía',
  tagline: 'Suelo radiante ilegal a 48 grados: las grietas brillan una ronda antes de reventarte las suelas.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'day',
  weather: 'sun',
  seed: 310101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [320, 580], [480, 600], [640, 650], [780, 700], [920, 680], [1060, 600],
          [1200, 560], [1340, 600], [1480, 680], [1620, 700], [1760, 650], [1900, 600], [2060, 590], [2200, 630],
        ],
      },
    ],
    rocks: [{ x: 1200, y: 640, r: 40 }],
  },
  playerSpawns: [300, 400, 500, 240, 560],
  enemies: {
    name: 'Banda del Brasero',
    color: '#EA580C',
    controller: 'ai_lv2',
    ammo: FIRE_GANG,
    members: [
      { skinId: 'corvikworm', name: 'Corvik el Taxista', x: 1700 },
      { skinId: 'typhworm', name: 'Typh el Pirómano', x: 1880 },
      { skinId: 'arcaworm', name: 'Arca el Jubilao', x: 2040 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Bienvenidos al Volcán Canela. Hace más calor que en Sevilla en agosto a las tres, y la caldera no pasa Industria.' }] },
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 55, damage: 28, style: 'lava', nearPlayer: false },
        { kind: 'banner', text: '¡GRIETAS! ESTALLAN AL FINAL DE LA RONDA', color: LAVA },
        { kind: 'say', text: 'Esas grietas brillantes revientan al acabar la ronda. Empuja a mis chavales encima… o quédate tú haciendo el churro.' },
      ],
    },
    {
      trigger: { round: 4 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 60, damage: 30, style: 'lava', nearPlayer: true },
        { kind: 'say', text: '¡Qué mala pata, justo te sale una grieta debajo de las chanclas! A ver si corres o hueles a panceta.' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'eruptions', count: 4, radius: 55, damage: 28, style: 'lava', nearPlayer: false },
        { kind: 'say', text: 'Más grietas por la patilla. El volcán está cachondo perdío y yo ya empiezo a estar hasta los cojones de vosotros.' },
      ],
    },
  ],
  stars: [{ kind: 'eruption_kos', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Se acabó el buen rollo playero. Esto es Volcán Canela: calefacción geotérmica ilegal, sobrecoste térmico y cero extintores.',
    'Las grietas brillan una ronda antes de explotar. Manda a mis brasas encima o acaba más churruscao que una paella de guiri.',
  ],
  hint: 'Las grietas estallan al final de la ronda (justo tras el turno rival). Saca a tus gusanos de la marca y empuja a los enemigos hacia ella.',
  outro: 'Encima bailáis sobre las grietas como si estuvierais en una verbena. Me estáis hinchando las narices de verdad.',
};

export const LEVEL_3_2: StoryLevelDef = {
  id: '3-2',
  chapter: 3,
  code: '3-2',
  title: 'Ladera a todo gas',
  tagline: 'La lava sube más rápido que el precio del aceite. Mete al menos dos gusanos en la cumbre.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 320202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [150, 860], [300, 850], [450, 820], [600, 780], [750, 730], [900, 690], [1050, 640],
          [1150, 620], [1250, 600], [1350, 560], [1450, 520], [1550, 470], [1650, 420], [1750, 360],
          [1850, 300], [1950, 280], [2050, 300], [2150, 360],
        ],
      },
    ],
    platforms: [
      { x: 1210, y: 470, w: 120, h: 18 },
      { x: 1390, y: 410, w: 110, h: 18 },
    ],
  },
  playerSpawns: [250, 330, 410, 180, 480],
  enemies: {
    name: 'Porteros del Cráter',
    color: '#C2410C',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2 },
    members: [
      { skinId: 'chandelworm', name: 'Chandel de Ikea', x: 1100 },
      { skinId: 'arcaworm', name: 'Arca el Dinamita', x: 1620 },
    ],
  },
  props: [{ id: 'cumbre', kind: 'flag', x: 1950, label: 'Cumbre' }],
  objectives: [{ kind: 'reach_flag', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 34, maxLevel: 300 },
        { kind: 'banner', text: '¡LA LAVA SUBE!', color: LAVA },
        { kind: 'say', text: '¡Corre, que sube la lava y no hay ascensor! Llega a la cumbre antes de quedar como un torrezno de Soria.' },
      ],
    },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'collapse', points: [{ x: 1300, y: 590, r: 48 }, { x: 1365, y: 560, r: 48 }], damage: 14 },
        { kind: 'banner', text: '¡EL CAMINO SE DERRUMBARÁ AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: 'Esa cuesta la asfaltó mi cuñao con presupuesto inflado: se derrumba al final de la ronda. Tira por las repisas de arriba.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Carrera cuesta arriba contra la lava. Más agobio que correr al último Cercanías de Renfe sabiendo que no pasa otro hasta las seis.',
    'Con que dos lleguen a la cumbre os doy el pase. Los demás que se queden de recuerdo en la ceniza.',
  ],
  hint: 'Pasa de pelearte en la cuesta y sube con cada gusano en su turno. Cuando caiga el camino en la ronda 3, cruza por las repisas de arriba con Látigo Cepa o Vigas.',
  outro: 'Dos arriba y sin chamuscarse el culo. Vale, ya paso de jugar legal: en la siguiente os confisco hasta el mechero.',
};

export const LEVEL_3_3A: StoryLevelDef = {
  id: '3-3A',
  chapter: 3,
  code: '3-3A',
  title: 'Confiscación de Fuego',
  tagline: 'Gloomworm te requisa el Fuego por decreto y arma a sus pirómanos hasta los dientes. Juego sucio sin disimulo.',
  branch: 'hard',
  biome: 'cinnabar_volcano',
  timeOfDay: 'day',
  weather: 'sun',
  seed: 330303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [320, 560], [500, 580], [700, 640], [900, 660], [1100, 620], [1300, 600],
          [1500, 640], [1700, 660], [1900, 600], [2060, 570], [2200, 600],
        ],
      },
    ],
    hollows: [{ x: 1000, y: 640, r: 40 }, { x: 1600, y: 660, r: 36 }],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  playerBanned: ['flamethrower', 'sunny_day'],
  enemies: {
    name: 'Cofradía de la Brasa',
    color: '#DC2626',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, rolling_voltorb: 1, sunny_day: 1 },
    members: [
      { skinId: 'arcaworm', name: 'Arca el Chispas', x: 1700 },
      { skinId: 'typhworm', name: 'Typh el Mordor', x: 1880 },
      { skinId: 'chandelworm', name: 'Chandel el Mueble', x: 2060 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Nuevo impuesto al sol y tasa térmica de mis cojones: Fuego confiscado pa vosotros. Mis chicos sí queman, que pa eso mando yo.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'give_enemy', weapon: 'super_pokeball', count: 1 },
        { kind: 'banner', text: '¡GLOOMWORM LES DA UNA SÚPER POKÉBALL!', color: DANGER },
        { kind: 'say', text: '¿Qué pasa, no te mola el arbitraje? Pues toma, les regalo una Súper Pokéball a ellos. ¡Hala, a llorar al VAR!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: { item: 'life_orb', label: 'Vidasfera de estraperlo (+daño, cuesta vida)' },
  intro: [
    'Se acabó fingir imparcialidad: os he confiscado el Fuego en la entrada porque me sale de las narices. Ellos sí tienen barra libre.',
    'Apañaos con Agua, Roca y paciencia. Si no os gusta mi reglamento, poned una hoja de reclamaciones en la lava.',
  ],
  hint: 'La Hidrobomba y cualquier ataque de Agua funden a toda la banda rival. A partir de la ronda 3 sepárate: su Súper Pokéball revienta un área enorme.',
  outro: '¿Incluso haciendo trampas a cara descubierta me ganáis? Toma esta Vidasfera, ojalá te dé ardores de estómago.',
};

export const LEVEL_3_3B: StoryLevelDef = {
  id: '3-3B',
  chapter: 3,
  code: '3-3B',
  title: 'Termas clandestinas',
  tagline: 'Un spa pirata bajo la roca sin permiso de Sanidad. Cava hasta dentro sin enemigos y con herramientas justitas.',
  branch: 'easy',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 330404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      {
        points: [
          [200, 620], [340, 600], [500, 610], [700, 620], [900, 600], [1100, 580], [1300, 600],
          [1500, 640], [1700, 700], [1900, 740], [2100, 760],
        ],
      },
    ],
    hollows: [
      { x: 1520, y: 790, r: 66 },
      { x: 1610, y: 810, r: 60 },
    ],
    rocks: [{ x: 1420, y: 760, r: 36 }],
  },
  playerSpawns: [300, 380, 460, 220, 540],
  playerAmmo: { dig: 2, rock_girder: 2, vine_whip: 2 },
  initialWind: 0,
  roundLimit: 5,
  props: [{ id: 'termas', kind: 'flag', x: 1600, fromY: 770, label: 'Termas' }],
  objectives: [{ kind: 'reach_flag', count: 1 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Unas termas ilegales bajo la lava que curan hasta las agujetas. Si quieres bañarte gratis, pilla la pala y cava, obrero.' }] },
  ],
  stars: [{ kind: 'max_shots', shots: 2 }, { kind: 'win_by_round', round: 3 }],
  reward: 'heal_team',
  intro: [
    'Mi spa subterráneo secreto, montado sin licencia sanitaria ni depuradora. Tranquilo, aquí abajo no te dispara ni el Tato.',
    'Tienes dos excavaciones, dos vigas, dos látigos y cinco rondas. Saca al peón de obras de la M-30 que llevas dentro.',
  ],
  hint: 'Camina hasta colocarte justo encima de la cueva (a la derecha de la roca dura) y usa Excavar hacia abajo: caes de cabeza en las termas.',
  outro: 'Hala, ya vais limpitos y con olor a azufre. Disfrutad del spa, que en la forja os espera una caldera a punto de reventar.',
};

export const LEVEL_3_4: StoryLevelDef = {
  id: '3-4',
  chapter: 3,
  code: '3-4',
  title: 'La forja sin ITV',
  tagline: 'Tres fuelles alimentan una caldera ilegal. Si siguen en pie en la ronda 5, vuela todo el taller por los aires.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 340505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [320, 570], [480, 580], [640, 620], [800, 660], [960, 640], [1120, 600],
          [1280, 620], [1440, 660], [1600, 640], [1760, 600], [1920, 580], [2080, 590], [2200, 620],
        ],
      },
    ],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'Herreros en Negro',
    color: '#B45309',
    controller: 'ai_lv3',
    ammo: FIRE_GANG,
    members: [
      { skinId: 'arcaworm', name: 'Arca el Martillo', x: 1600 },
      { skinId: 'corvikworm', name: 'Corvik el Chapa', x: 1850 },
      { skinId: 'typhworm', name: 'Typh el Soplete', x: 2100 },
    ],
  },
  props: [
    { id: 'fuelle_a', kind: 'bellows', x: 1150 },
    { id: 'fuelle_b', kind: 'bellows', x: 1700 },
    { id: 'fuelle_c', kind: 'bellows', x: 2000 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Tres fuelles sin pasar la inspección de Industria. Como sigan vivos en la ronda 5, revienta la caldera y volamos todos.' }] },
    {
      trigger: { round: 4 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'banner', text: '¡LA FORJA ESTALLARÁ AL FINAL DE LA RONDA 5!', color: DANGER },
        { kind: 'say', text: 'Tic, tac… huele a butano y cero prevención de riesgos laborales. En una ronda esto parece una mascletà.' },
      ],
    },
    {
      trigger: { round: 5 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 30, text: 'Forja' },
        { kind: 'banner', text: '¡LA FORJA ESTALLA AL FINAL DE ESTA RONDA!', color: DANGER },
        { kind: 'say', text: '¡A TOMAR VIENTO LA CALDERA! Al acabar la ronda nos comemos todos un pepinazo. Me da igual, los míos van sin seguro.' },
      ],
    },
    {
      trigger: { round: 8 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 30, text: 'Forja' },
        { kind: 'say', text: '¡Otro petardazo! Qué maravilla de horno industrial de segunda mano.' },
      ],
    },
  ],
  stars: [{ kind: 'props_before_round', prop: 'bellows', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Mi taller metalúrgico clandestino: cero cascos, cero inspección de trabajo y una caldera a punto de mandar el volcán a Marte.',
    'Peta los tres fuelles antes de la ronda 5 o reza para que tus gusanos aguanten la explosión general.',
  ],
  hint: 'Cada fuelle aguanta un par de golpes. Rómpelos antes de la ronda 5: el estallido quita 30 de vida a todo bicho viviente, incluidos los tuyos.',
  outro: 'Me habéis reventado el taller entero. A ver qué le contáis ahora al bestia que lleva el cinturón de campeón aquí al lado.',
};

export const LEVEL_3_5: StoryLevelDef = {
  id: '3-5',
  chapter: 3,
  code: '3-5',
  title: 'El Herrero de Magma',
  tagline: 'Pressing Catch sin árbitro, cinturón lanzallamas ilegal y armadura de magma que solo agrieta el Agua.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 350606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 560], [320, 580], [480, 620], [640, 680], [800, 720], [960, 700], [1120, 660],
          [1280, 640], [1440, 660], [1600, 700], [1760, 660], [1920, 600], [2080, 560], [2200, 580],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540],
  enemies: {
    name: 'El Herrero de Magma',
    color: '#9A3412',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, rolling_voltorb: 2, sunny_day: 2 },
    members: [
      { skinId: 'incineworm', name: 'Incineworm', x: 1900, hpMul: 2.4, boss: true },
      { skinId: 'chandelworm', name: 'Chandel Becario', x: 1700, hpMul: 0.6 },
      { skinId: 'arcaworm', name: 'Arca Becario', x: 2080, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'Herrero de Magma',
    phase2At: 0.5,
    phase3At: 0.25,
    shieldLabel: 'Armadura de magma: solo el Agua la agrieta',
    armor: { hp: 90, types: ['water'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡En la esquina roja, con silla plegable ardiendo y cinturón lanzallamas ilegal: el Herrero! Solo el Agua raja su armadura.' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡ARMADURA ROTA!', color: '#7DD3FC' },
        { kind: 'say', text: '¡Cagontó, le habéis roto la armadura de coleccionista! ¡Ahora va a repartir sillazos a pecho descubierto!' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 60, damage: 26, style: 'lava', nearPlayer: true },
        { kind: 'banner', text: '¡LLUVIA DE ERUPCIONES!', color: LAVA },
        { kind: 'say', text: '¡Sin árbitro y sin reglas, como el Pressing Catch de los 90! Grietas de lava bajo tus pies en cada ronda.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'water_rise', perRound: 30, maxLevel: 520 },
        { kind: 'collapse', points: [{ x: 330, y: 590, r: 60 }, { x: 2060, y: 570, r: 60 }], damage: 10 },
        { kind: 'banner', text: '¡EL SUELO SE FUNDE!', color: DANGER },
        { kind: 'say', text: '¡Al ring del centro, cobardes! Fundo los bordes, subo la lava y que salga vivo el más animal.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Herrero forja mis jaulas a martillazos y en sus ratos libres destroza el competitivo con un sillazo en llamas.',
    'Su coraza de magma se ríe de todo menos del Agua. Guarda la Hidrobomba si no quieres acabar haciendo el ridículo en la lona.',
  ],
  hint: 'Mientras tenga la barra azul de armadura, solo el Agua le hace mella. Cuando salte, esquiva las grietas marcadas y remátalo antes de que la lava cierre el ring.',
  outro: '¿¡También se pasa a tu bando el del cinturón!? ¡Pero si le prometí salir en la tele! Venga, nos vemos a oscuras en Torre Lavanda.',
};

export const CHAPTER_3_LEVELS: readonly StoryLevelDef[] = [LEVEL_3_1, LEVEL_3_2, LEVEL_3_3A, LEVEL_3_3B, LEVEL_3_4, LEVEL_3_5];
