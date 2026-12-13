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
  title: 'Campo minado helado',
  tagline: 'Seis bombas en fila india sobre mi viejo volcán congelado. Si salta una, saltan las vecinas.',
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
    name: 'Zapadores del Frío',
    color: '#0EA5E9',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'gompworm', name: 'Gomp el Zapador', x: 1700 },
      { skinId: 'blaziworm', name: 'Blazi el Pollo', x: 1900 },
      { skinId: 'dragoworm', name: 'Drago el Paquetes', x: 2080 },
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mira cómo me ha dejado el volcán el hortera nuevo rico del Coleccionista: congelado como un piso con el aire a 14 grados y lleno de bombas en cadena.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'El Coleccionista congeló mi viejo volcán solo para presumir de chalet en la nieve, el muy fantasma.',
    'Hay seis bombas con cuenta atrás entre vosotros: si explota una, arrastra a la de al lado en cadena.',
  ],
  hint: 'La bomba del centro-derecha (1500) estalla en la ronda 2 y encadena con la siguiente (1780): dispárale si se arriman. Y mantén a los tuyos lejos de las dos de la izquierda.',
  outro: 'Has convertido su campo minado en una verbena de pueblo. Qué bonito arde el hielo cuando lo pagan otros.',
};

export const LEVEL_9_2: StoryLevelDef = {
  id: '9-2',
  chapter: 9,
  code: '9-2',
  title: 'Rey del cráter',
  tagline: 'Aguanta tres rondas en el fondo del cráter mientras la lava escupe grietas a tu alrededor.',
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
    name: 'Guardias del Cráter',
    color: '#0284C7',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'dragoworm', name: 'Drago el Matón', x: 1880 },
      { skinId: 'gompworm', name: 'Gomp el Fresa', x: 2020 },
      { skinId: 'flygaworm', name: 'Flyga el Gafas', x: 2140 },
    ],
  },
  props: [{ id: 'crater', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 55, damage: 24, style: 'lava', nearPlayer: false },
        { kind: 'say', text: 'El volcán está hasta los huevos de estar congelado: empiezan a abrirse grietas de lava alrededor del círculo cada ronda.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'El fondo del cráter es la única zona caliente de esta nevera industrial que se ha montado mi ex-jefe.',
    'Controla el círculo tres rondas sin intrusos mientras el suelo se abre en grietas de lava.',
  ],
  hint: 'Baja a dos gusanos al círculo para sumar rondas y deja francotiradores arriba para barrer a quien asome. Nunca acabes el turno encima de una grieta marcada.',
  outro: 'Rey del cráter helado, con diploma y sabañones. Ahora toca sacar a alguien que sabe llegar a la Cumbre.',
};

export const LEVEL_9_3A: StoryLevelDef = {
  id: '9-3A',
  chapter: 9,
  code: '9-3A',
  title: 'Puentes de hielo',
  tagline: 'Escolta al Cartógrafo por cinco puentes de hielo sobre la lava. El fuego los derrite.',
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
  captives: [{ skinId: 'pikaworm', name: 'El Cartógrafo', x: 380, hpMul: 0.6, vip: true, joinsRoster: false }],
  enemies: {
    name: 'Cazadores de Escarcha',
    color: '#0369A1',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'dragoworm', name: 'Drago el Reparto', x: 1900 },
      { skinId: 'blaziworm', name: 'Blazi el Brasas', x: 2080 },
    ],
  },
  props: [{ id: 'salida', kind: 'flag', x: 2000, label: 'Paso seguro' }],
  objectives: [{ kind: 'escort' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 24, maxLevel: 500 },
        { kind: 'say', text: 'Este Cartógrafo tiene el mapa secreto a la Cumbre del Tablero. Pásalo por los puentes de hielo, pero ni se te ocurra tirar fuego ahí o se funde todo.' },
      ],
    },
  ],
  stars: [{ kind: 'vip_hp', hp: 50 }, { kind: 'win_by_round', round: 7 }],
  reward: { item: 'leftovers', label: 'Restos para tu equipo (curan un poco cada turno)' },
  intro: [
    'Cinco puentes de hielo fino sobre lava subiendo y un Cartógrafo con menos resistencia que una servilleta.',
    'Si cae al caldo nos quedamos dando vueltas por el volcán como guiris sin Google Maps.',
  ],
  hint: 'Avanza al Cartógrafo un puente por turno y nunca dispares Fuego cerca del hielo o lo derrites bajo sus patas. Si falta un tramo, tápalo con una Viga.',
  outro: 'El Cartógrafo llega entero y te pinta la ruta a la Cumbre. De propina unos Restos: no preguntes de qué tupper han salido.',
};

export const LEVEL_9_3B: StoryLevelDef = {
  id: '9-3B',
  chapter: 9,
  code: '9-3B',
  title: 'Termas en la nevera',
  tagline: 'Mi vieja forja convertida en congelador, pero las termas siguen calientes. Cinco rondas.',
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
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi antigua forja, hecha un arcón congelador del súper. Por suerte las termas de arriba siguen echando vapor y los portales tiran.' }] }],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 0 }],
  reward: 'heal_team',
  intro: [
    'Tres terrazas heladas, dos pares de portales y unas termas clandestinas arriba del todo.',
    'Plántate allí en cinco rondas para curar al equipo; si lo haces sin gastar herramientas, mejor.',
  ],
  hint: 'Métete en el portal de la izquierda para subir al saliente central, camina hasta el siguiente portal y saldrás a un paso de las termas.',
  outro: 'Agüita termal en mitad del hielo sin pagar entrada de spa. Tu equipo vuelve nuevo; yo hasta me he quitado la escarcha de la bandana.',
};

export const LEVEL_9_4: StoryLevelDef = {
  id: '9-4',
  chapter: 9,
  code: '9-4',
  title: 'Asedio volcánico',
  tagline: 'Seis rondas en lo alto mientras las grietas te persiguen y llegan oleadas sin parar.',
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
    name: 'Horda del Congelador',
    color: '#075985',
    controller: 'ai_lv3',
    ammo: FROST,
    members: [
      { skinId: 'gompworm', name: 'Gomp el Hielo', x: 300 },
      { skinId: 'dragoworm', name: 'Drago el Express', x: 2100 },
      { skinId: 'flygaworm', name: 'Flyga el Viento', x: 400, dormant: 'w2' },
      { skinId: 'blaziworm', name: 'Blazi el Quema', x: 2000, dormant: 'w2' },
      { skinId: 'zapworm', name: 'Zap el Voltio', x: 250, dormant: 'w3' },
      { skinId: 'amphaworm', name: 'Ampha el Faro', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 55, damage: 24, style: 'lava', nearPlayer: true },
        { kind: 'say', text: 'Sitiados en la cresta y encima las grietas de lava nos persiguen como un comercial de telefonía. Aguanta seis rondas y salimos pitando.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Última oleada de pesados. Aguanta el tirón, que arriba nos espera el repartidor más chungo del volcán.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'eruption_kos', count: 1 }],
  reward: 'none',
  intro: [
    'Nos tienen rodeados en la cima del volcán y el suelo revienta justo debajo de donde pisáis.',
    'No hace falta limpiar el mapa: sobrevive seis rondas y que se queden peleando contra la lava.',
  ],
  hint: 'Las grietas persiguen a tus gusanos: al acabar cada turno, muévete fuera de la marca brillante. Si atraes a la horda hacia esas grietas, el volcán hace el curro.',
  outro: 'Seis rondas bailando sobre erupciones sin un rasguño. Ahora viene el jefe del volcán, con furgoneta y mala hostia.',
};

export const LEVEL_9_5: StoryLevelDef = {
  id: '9-5',
  chapter: 9,
  code: '9-5',
  title: 'Dragón de Escarcha',
  tagline: 'Repartidor de Correos Exprés con barriga cervecera, coraza de escarcha y paquetes bomba.',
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
      { skinId: 'gompworm', name: 'Mozo Gomp', x: 1820, hpMul: 0.6 },
      { skinId: 'flygaworm', name: 'Mozo Flyga', x: 2000, hpMul: 0.6 },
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
    shieldLabel: 'Coraza de escarcha: solo el Fuego la derrite',
    armor: { hp: 100, types: ['fire'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El Dragón de Escarcha: ex-repartidor de Correos Exprés con tres órdenes de alejamiento. Derrítele el hielo con Fuego y luego fríelo con Cometa Draco.' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡ESCARCHA DERRETIDA!', color: LAVA },
        { kind: 'say', text: '¡Coraza fuera! Ahora ya no es un paquete congelado, solo un dragón con barriga cervecera y muy malas pulgas.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_hop', spots: [900, 1580, 1160, 2000] },
        { kind: 'eruptions', count: 3, radius: 55, damage: 26, style: 'lava', nearPlayer: true },
        { kind: 'banner', text: '¡VUELA DE PICO EN PICO Y LAVA!', color: DANGER },
        { kind: 'say', text: 'Se ha puesto a volar de pico en pico sin dejarte aviso en el buzón y el volcán escupe grietas. Mira las marcas antes de moverte.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'water_rise', perRound: 30, maxLevel: 520 },
        { kind: 'banner', text: '¡PAQUETES BOMBA Y LAVA SUBIENDO!', color: DANGER },
        { kind: 'say', text: '¡Bombas por el valle y la lava subiendo a lo bestia! Este reparto exprés viene con recargo mortal, sube a los picos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Dragón de Escarcha guarda el paso a la Cumbre: repartía paquetes en Johto hasta que el Coleccionista lo fichó.',
    'Derrite su capa de hielo con Fuego y guárdate los Cometas Draco para cuando quede al descubierto.',
  ],
  hint: 'Fase 1: usa Lanzallamas para vaciar la barra azul de escarcha y guarda los Cometas Draco para después. En la fase 3, trepa a los picos altos para librarte de la lava.',
  outro: 'El Dragón tira el albarán al fuego y se une al equipo. La Cumbre del Tablero está ahí arriba… y el calvo especulador nos espera.',
};

export const CHAPTER_9_LEVELS: readonly StoryLevelDef[] = [LEVEL_9_1, LEVEL_9_2, LEVEL_9_3A, LEVEL_9_3B, LEVEL_9_4, LEVEL_9_5];
