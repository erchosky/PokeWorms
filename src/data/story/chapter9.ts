import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 9 · Volcán Helado · «Fuego y hielo». The Collector froze Gloomworm's old volcano.
 * The room's rule: time bombs, cracks that erupt and ice ledges that melt under fire.
 * See docs/modo-historia.md §13.
 */

const DANGER = '#F43F5E';
const LAVA = '#FB923C';

const FROST = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, draco_meteor: 1, rolling_voltorb: 1 } as const;

export const LEVEL_9_1: StoryLevelDef = {
  id: '9-1',
  chapter: 9,
  code: '9-1',
  title: 'Campo minado',
  tagline: 'Seis bombas con cuenta atrás entre tú y ellos. Cada una es un arma… o una tumba.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'dawn',
  weather: 'hail',
  seed: 910101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 660], [1060, 640], [1240, 600],
          [1420, 620], [1600, 650], [1780, 620], [1960, 590], [2140, 610],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Zapadores',
    color: '#0EA5E9',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'gompworm', name: 'Zapador', x: 1700 },
      { skinId: 'blaziworm', name: 'Zapador', x: 1900 },
      { skinId: 'dragoworm', name: 'Zapador', x: 2080 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 700, timer: 4 },
    { id: 'b2', kind: 'bomb', x: 960, timer: 3 },
    { id: 'b3', kind: 'bomb', x: 1240, timer: 5 },
    { id: 'b4', kind: 'bomb', x: 1500, timer: 2 },
    { id: 'b5', kind: 'bomb', x: 1780, timer: 6 },
    { id: 'b6', kind: 'bomb', x: 1980, timer: 3 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi volcán, congelado y minado. El Coleccionista no tiene gusto. Las bombas estallan en cadena: piénsalo.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Un campo de bombas con su cuenta atrás.', 'Una explosión arrastra a las vecinas. Úsalo.'],
  hint: 'La bomba de 1500 estalla en la ronda 2 y su cadena llega a la de 1780: si los zapadores se acercan, dispárale antes. Mantén a tu equipo lejos de 700 y 960.',
  outro: 'Has convertido su campo minado en tus fuegos artificiales. Me caes cada vez mejor.',
};

export const LEVEL_9_2: StoryLevelDef = {
  id: '9-2',
  chapter: 9,
  code: '9-2',
  title: 'Rey del cráter',
  tagline: 'Controla el fondo del cráter mientras las grietas estallan a su alrededor.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 920202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 520], [340, 500], [520, 540], [700, 620], [880, 700], [1060, 740], [1200, 750],
          [1340, 740], [1520, 700], [1700, 620], [1880, 540], [2060, 500], [2200, 520],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Guardianes del Cráter Helado',
    color: '#0284C7',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'dragoworm', name: 'Guardián', x: 1880 },
      { skinId: 'gompworm', name: 'Guardián', x: 2020 },
      { skinId: 'flygaworm', name: 'Guardián', x: 2140 },
    ],
  },
  props: [{ id: 'crater', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 55, damage: 24, style: 'lava', nearPlayer: false },
        { kind: 'say', text: 'El cráter despierta. Grietas alrededor del círculo cada ronda. Quédate dentro… si puedes.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['El fondo del cráter es la zona a controlar.', 'Tres rondas dentro sin rivales. Y las grietas no ayudan.'],
  hint: 'Baja dos gusanos al círculo y deja otro arriba para disparar a los que bajen. Termina el turno fuera de las grietas marcadas.',
  outro: 'Rey del cráter helado. Corona de escarcha incluida.',
};

export const LEVEL_9_3A: StoryLevelDef = {
  id: '9-3A',
  chapter: 9,
  code: '9-3A',
  title: 'Escolta en llamas',
  tagline: 'Lleva al Cartógrafo por puentes de hielo mientras sube la lava.',
  branch: 'hard',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 930303,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 720], [320, 700], [460, 710], [580, 740]], shore: 70 },
      { points: [[1760, 600], [1880, 560], [2020, 550], [2180, 580]], shore: 70 },
    ],
    platforms: [
      { x: 740, y: 720, w: 140, h: 24, ice: true },
      { x: 960, y: 690, w: 140, h: 24, ice: true },
      { x: 1180, y: 660, w: 140, h: 24, ice: true },
      { x: 1400, y: 630, w: 140, h: 24, ice: true },
      { x: 1610, y: 610, w: 140, h: 24, ice: true },
    ],
  },
  playerSpawns: [300, 360, 420, 240, 480, 520],
  captives: [{ skinId: 'pikaworm', name: 'Cartógrafo', x: 380, hpMul: 0.6, vip: true, joinsRoster: false }],
  enemies: {
    name: 'Cazadores de hielo',
    color: '#0369A1',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'dragoworm', name: 'Cazador', x: 1900 },
      { skinId: 'blaziworm', name: 'Cazador', x: 2080 },
    ],
  },
  props: [{ id: 'salida', kind: 'flag', x: 2000, label: 'Paso seguro' }],
  objectives: [{ kind: 'escort' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 24, maxLevel: 500 },
        { kind: 'say', text: 'El Cartógrafo conoce el camino a la Cumbre del Tablero. Llévalo por los puentes de hielo. La lava sube. El hielo, se funde.' },
      ],
    },
  ],
  stars: [{ kind: 'vip_hp', hp: 50 }, { kind: 'win_by_round', round: 7 }],
  reward: { item: 'leftovers', label: 'Restos para tu equipo (curan un poco cada turno)' },
  intro: ['Puentes de hielo sobre la lava. El Cartógrafo no sabe nadar. Ni en agua.', 'Si cae, nos quedamos sin mapa.'],
  hint: 'Mueve al Cartógrafo un puente por turno. No dispares fuego cerca de los puentes: el hielo se rompe. Las Vigas sirven para tapar huecos.',
  outro: 'El Cartógrafo dibuja el camino a la Cumbre. Toma unos Restos. No preguntes de qué.',
};

export const LEVEL_9_3B: StoryLevelDef = {
  id: '9-3B',
  chapter: 9,
  code: '9-3B',
  title: 'Forja fría',
  tagline: 'La forja helada esconde unas termas. Portales y poco tiempo.',
  branch: 'easy',
  biome: 'cinnabar_volcano',
  timeOfDay: 'dawn',
  seed: 930404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [640, 660]], shore: 70 },
      { points: [[900, 560], [1020, 520], [1140, 530], [1260, 570]], shore: 70 },
      { points: [[1520, 460], [1640, 420], [1780, 410], [1900, 440]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: 1, rock_girder: 1 },
  initialWind: 0,
  roundLimit: 5,
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 960, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 1200, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1580, pair: 'p3' },
    { id: 'termas', kind: 'flag', x: 1820, label: 'Termas heladas' },
  ],
  objectives: [{ kind: 'reach_flag', count: 1 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi vieja forja. Ahora es una nevera. Las termas siguen allí arriba. Los portales, también.' }] }],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 0 }],
  reward: 'heal_team',
  intro: ['Tres terrazas heladas y dos pares de portales.', 'Llega a las termas en cinco rondas. Sin herramientas, mejor.'],
  hint: 'Portal de la izquierda al segundo saliente, camina hasta el siguiente portal y aparecerás junto a las termas.',
  outro: 'Agua caliente en un volcán congelado. Tu equipo lo agradece. Yo también, aunque no lo diga.',
};

export const LEVEL_9_4: StoryLevelDef = {
  id: '9-4',
  chapter: 9,
  code: '9-4',
  title: 'Asedio volcánico',
  tagline: 'Aguanta seis rondas con grietas bajo tus pies y enemigos por oleadas.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 940505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 700], [340, 680], [520, 640], [700, 580], [880, 540], [1060, 520], [1200, 510],
          [1340, 520], [1520, 540], [1700, 580], [1880, 640], [2060, 680], [2200, 700],
        ],
      },
    ],
  },
  playerSpawns: [1060, 1140, 1220, 1000, 1300, 1360],
  enemies: {
    name: 'Horda Helada',
    color: '#075985',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'gompworm', name: 'Horda', x: 300 },
      { skinId: 'dragoworm', name: 'Horda', x: 2100 },
      { skinId: 'flygaworm', name: 'Horda', x: 400, dormant: 'w2' },
      { skinId: 'blaziworm', name: 'Horda', x: 2000, dormant: 'w2' },
      { skinId: 'zapworm', name: 'Horda', x: 250, dormant: 'w3' },
      { skinId: 'amphaworm', name: 'Horda', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 55, damage: 24, style: 'lava', nearPlayer: true },
        { kind: 'say', text: 'Nos tienen sitiados en lo alto. Grietas bajo nuestros pies cada ronda. Seis rondas y nos vamos.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Última oleada. Aguanta.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'eruption_kos', count: 1 }],
  reward: 'none',
  intro: ['Un asedio en la cima del volcán.', 'No hace falta ganar. Hace falta seguir de pie seis rondas.'],
  hint: 'Las grietas siguen a tus gusanos: al final de cada turno, apártate de la marca. Atrae a la horda hacia las grietas.',
  outro: 'Seis rondas sobre un volcán que explota. Tu equipo merece vacaciones. No las tendrá.',
};

export const LEVEL_9_5: StoryLevelDef = {
  id: '9-5',
  chapter: 9,
  code: '9-5',
  title: 'El Dragón de Escarcha',
  tagline: 'Escarcha que solo derrite el Fuego. Luego vuela de pico en pico y lo hace estallar todo.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  weather: 'hail',
  seed: 950606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 600], [520, 610], [700, 560], [820, 460], [900, 450], [980, 560],
          [1160, 620], [1340, 600], [1500, 470], [1580, 440], [1660, 480], [1820, 600], [2000, 610], [2180, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Dragón de Escarcha',
    color: '#0C4A6E',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, draco_meteor: 2, hydro_pump: Infinity, thunder: 1 },
    members: [
      { skinId: 'dragoworm', name: 'Dragón de Escarcha', x: 1580, hpMul: 2.5, boss: true },
      { skinId: 'gompworm', name: 'Cría', x: 1820, hpMul: 0.6 },
      { skinId: 'flygaworm', name: 'Cría', x: 2000, hpMul: 0.6 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 700, timer: 2, hidden: true },
    { id: 'b2', kind: 'bomb', x: 1160, timer: 2, hidden: true },
    { id: 'b3', kind: 'bomb', x: 1820, timer: 3, hidden: true },
  ],
  boss: {
    name: 'Dragón de Escarcha',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Escarcha: solo el Fuego la derrite',
    armor: { hp: 100, types: ['fire'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El Dragón de Escarcha. Primero derrite su escarcha con Fuego. Después, Dragón contra Dragón: el Cometa Draco le duele de verdad.' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡ESCARCHA DERRETIDA!', color: LAVA },
        { kind: 'say', text: 'Escarcha fuera. Ahora es solo un dragón muy enfadado. Mucho mejor. Creo.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_hop', spots: [900, 1580, 1160, 2000] },
        { kind: 'eruptions', count: 3, radius: 55, damage: 26, style: 'lava', nearPlayer: true },
        { kind: 'banner', text: '¡VUELA DE PICO EN PICO!', color: DANGER },
        { kind: 'say', text: 'Ahora vuela de pico en pico y el volcán le ayuda. Mira las marcas.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'water_rise', perRound: 30, maxLevel: 520 },
        { kind: 'banner', text: '¡BOMBAS Y LAVA!', color: DANGER },
        { kind: 'say', text: 'Bombas en el valle y lava subiendo. Esto ya es personal, dragón.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Dragón de Escarcha guarda el camino a la Cumbre del Tablero.', 'Fuego para su escarcha. Dragón para el dragón.'],
  hint: 'Derrite la escarcha con el Lanzallamas (barra azul). Guarda los Cometas Draco para después. En la fase 3, sube a los picos para escapar de la lava.',
  outro: 'El Dragón pliega las alas y se une a nosotros. La Cumbre del Tablero está ahí arriba. El Coleccionista, también.',
};

export const CHAPTER_9_LEVELS: readonly StoryLevelDef[] = [LEVEL_9_1, LEVEL_9_2, LEVEL_9_3A, LEVEL_9_3B, LEVEL_9_4, LEVEL_9_5];
