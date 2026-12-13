import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 5 · Ruinas Viridian · «Mecanismos». The room's rule: levers that build bridges (or
 * open traps), crumbling ceilings and a thief. Gloomworm is desperate and your recruited
 * guardians fight with you. See docs/modo-historia.md §9.
 */

const DANGER = '#F43F5E';

const RAIDERS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2, dig: 2, rolling_voltorb: 1 } as const;

export const LEVEL_5_1: StoryLevelDef = {
  id: '5-1',
  chapter: 5,
  code: '5-1',
  title: 'Palancas chapuceras',
  tagline: 'Mecanismos sin revisar desde la Expo del 92: dispara a las palancas para sacar puentes… pero una te tira el suelo.',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  seed: 510101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 600], [300, 560], [460, 560], [600, 600]], shore: 60 },
      { points: [[900, 620], [1000, 590], [1150, 580], [1300, 600]], shore: 60 },
      { points: [[1600, 600], [1720, 560], [1900, 550], [2100, 570], [2220, 600]], shore: 60 },
    ],
  },
  playerSpawns: [360, 440, 500, 250, 560],
  enemies: {
    name: 'Saqueadores del Chatarrero',
    color: '#A16207',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'corvikworm', name: 'Corvik Chatarra', x: 1150 },
      { skinId: 'onixworm', name: 'Onix la Tapia', x: 1800 },
      { skinId: 'lucaworm', name: 'Luca el Flipao', x: 1960 },
      { skinId: 'machworm', name: 'Macho Esteroide', x: 2110 },
    ],
  },
  props: [
    { id: 'palanca_puente_1', kind: 'lever', x: 540 },
    { id: 'palanca_puente_2', kind: 'lever', x: 1230 },
    { id: 'palanca_trampa', kind: 'lever', x: 300 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ruinas Viridian, sin pasar una revisión desde el 92. Unas palancas sacan puentes y otra te manda al hoyo. Prueba suerte.' }] },
    {
      trigger: { leverPulled: 'palanca_puente_1' },
      actions: [
        { kind: 'bridge', x0: 640, y0: 612, x1: 870, y1: 628 },
        { kind: 'say', text: 'Mierda, ese era el puente bueno. Qué poco humor tenéis, coño.' },
      ],
    },
    {
      trigger: { leverPulled: 'palanca_puente_2' },
      actions: [
        { kind: 'bridge', x0: 1340, y0: 608, x1: 1570, y1: 606 },
        { kind: 'say', text: 'Otro puente directo a mis chatarreros. Ojalá te cobren peaje a hostias.' },
      ],
    },
    {
      trigger: { leverPulled: 'palanca_trampa' },
      actions: [
        { kind: 'collapse', points: [{ x: 410, y: 565, r: 58 }], damage: 18 },
        { kind: 'banner', text: '¡TRAMPA! EL SUELO CAE AL FINAL DE LA RONDA', color: DANGER },
        { kind: 'say', text: '¡JAJAJA, PICASTE! Esa palanca hunde tu suelo al acabar la ronda. Corre, listo.' },
      ],
    },
  ],
  stars: [{ kind: 'pull_levers', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Bienvenidos a mis ruinas, con más grietas que una carretera secundaria. Abismos, palancas oxidadas y chatarreros al otro lado.',
    'Tú verás: bombardeo desde tu isla o accionar palancas para cruzar. Ojo, que una tiene regalito.',
  ],
  hint: 'Ni se te ocurra tocar la palanca del extremo izquierdo: es la trampa. Las otras dos tienden puentes directos hacia la meseta enemiga.',
  outro: '¿Ni con trampas de dibujo animado caéis? Pues ahora voy a pasar directamente a mangaros las armas en la cara.',
};

export const LEVEL_5_2: StoryLevelDef = {
  id: '5-2',
  chapter: 5,
  code: '5-2',
  title: 'Carterista de armas',
  tagline: 'Gloomworm desesperado te hace el tirón como en la Línea 1 del Metro: cada dos rondas te manga tu arma favorita.',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  weather: 'sandstorm',
  seed: 520202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 580], [520, 590], [700, 630], [880, 600], [1060, 560], [1240, 580],
          [1420, 620], [1600, 600], [1780, 560], [1960, 570], [2140, 610],
        ],
      },
    ],
    rocks: [{ x: 880, y: 640, r: 34 }, { x: 1420, y: 660, r: 34 }],
  },
  playerSpawns: [340, 430, 520, 260, 600],
  enemies: {
    name: 'Banda del Tirón',
    color: '#CA8A04',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'lucaworm', name: 'Luca el Carterista', x: 1600 },
      { skinId: 'scizoworm', name: 'Scizo el Pinzas', x: 1800 },
      { skinId: 'corvikworm', name: 'Corvik el Buitre', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'steal_weapons', every: 2 },
        { kind: 'say', text: '¡Atención, carteristas en el andén! Cada dos rondas te mango tu arma más usada y la escondo en una caja. ¡Vigila la mochila!' },
      ],
    },
    { trigger: { round: 5 }, actions: [{ kind: 'say', text: 'Mira qué colección más maja estoy sacando pa revender en el Rastro. Gracias por colaborar, pardillos.' }] },
  ],
  stars: [{ kind: 'recover_weapons', count: 2 }, { kind: 'win_by_round', round: 10 }],
  reward: 'none',
  intro: [
    'Estoy desesperao y me da igual quedar de cutre: aprovecho la tormenta de arena para hacerte el tirón como en hora punta del Metro.',
    'O cambias de arma cada turno, o te pasas la partida corriendo detrás de mis cajas doradas.',
  ],
  hint: 'Gloomworm te roba el arma que más repites: alterna disparos para colarle una morralla. Las cajas con tus armas robadas brillan en dorado.',
  outro: '¿Encima recuperáis todo y me dejáis sin mercancía pal domingo? Qué asco de clientes.',
};

export const LEVEL_5_3A: StoryLevelDef = {
  id: '5-3A',
  chapter: 5,
  code: '5-3A',
  title: 'Ruinas sin pasar ITE',
  tagline: 'Este techo lleva tres siglos sin inspección técnica: caen cascotes cada ronda y en la 6 se desploma entero.',
  branch: 'hard',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 530303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 700], [340, 680], [520, 690], [700, 720], [880, 700], [1060, 680], [1240, 700],
          [1420, 720], [1600, 700], [1780, 680], [1960, 690], [2140, 720],
        ],
      },
    ],
    platforms: [{ x: 1200, y: 380, w: 1700, h: 60 }],
  },
  playerSpawns: [340, 430, 520, 260, 600],
  enemies: {
    name: 'Topos sin Casco',
    color: '#92400E',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'onixworm', name: 'Onix el Escombro', x: 1600 },
      { skinId: 'corvikworm', name: 'Corvik el Blindao', x: 1800 },
      { skinId: 'lucaworm', name: 'Luca el Temerario', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 50, damage: 30, style: 'rock', nearPlayer: true },
        { kind: 'say', text: 'Esta galería no pasa la ITE ni sobornando al aparejador. Las sombras marcan dónde llueven cascotes al cerrar la ronda.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'banner', text: '¡EL TECHO ENTERO CAERÁ AL FINAL DE LA RONDA 6!', color: DANGER },
        { kind: 'say', text: '¡Una ronda más y se viene abajo todo el tejado! Acaba ya o pide ambulancia pa todos.' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'damage_all', amount: 40, text: 'Derrumbe' },
        {
          kind: 'collapse',
          points: [
            { x: 500, y: 380, r: 44 }, { x: 750, y: 380, r: 44 }, { x: 1000, y: 380, r: 44 },
            { x: 1250, y: 380, r: 44 }, { x: 1500, y: 380, r: 44 }, { x: 1750, y: 380, r: 44 },
          ],
          damage: 6,
        },
        { kind: 'banner', text: '¡SE VIENE ABAJO!', color: DANGER },
      ],
    },
  ],
  stars: [{ kind: 'win_by_round', round: 5 }, { kind: 'no_losses' }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: [
    'Galería declarada en ruina técnica desde hace siglos, pero oye, el alquiler me salía tirao de precio.',
    'Las sombras en el suelo marcan dónde caen los cascotes cada ronda. Si llegas a la 6, se desploma el techo entero.',
  ],
  hint: 'Termina siempre tu turno fuera de las sombras redondas. Liquida a los topos antes del final de la ronda 6 o el derrumbe os quita 40 de vida a todos.',
  outro: 'Salisteis sin un rasguño de un derrumbe sin ITE. Toma un Pañuelo Elección pa taparte la boca del polvo.',
};

export const LEVEL_5_3B: StoryLevelDef = {
  id: '5-3B',
  chapter: 5,
  code: '5-3B',
  title: 'Archivo clasificado',
  tagline: 'Tres murales destapan los trapos sucios de Gloomworm… y apuntan a que hay un pez mucho más gordo arriba.',
  branch: 'easy',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  seed: 530404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 620], [520, 630], [700, 600], [880, 560], [1060, 560], [1240, 600],
          [1420, 640], [1600, 600], [1780, 560], [1960, 520], [2140, 540],
        ],
      },
    ],
    platforms: [{ x: 1060, y: 430, w: 170, h: 20 }],
  },
  playerSpawns: [340, 420, 500, 260, 580],
  playerAmmo: { vine_whip: 3, rock_girder: 2, teleport: 1 },
  initialWind: 0,
  roundLimit: 6,
  props: [
    { id: 'mural_1', kind: 'flag', x: 880, label: 'Mural I' },
    { id: 'mural_2', kind: 'flag', x: 1060, fromY: 380, label: 'Mural II' },
    { id: 'mural_3', kind: 'flag', x: 1960, label: 'Mural III' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Eh, ahí no se entra, que es mi archivo privado! Son solo tres pintadas viejas, ni las leas… bueno, tú mismo.' }] },
    { trigger: { flagsReached: 1 }, actions: [{ kind: 'say', text: 'Mural I: «Gloomworm fue el primer pringao atrapado en el tablero tras firmar sin leer la letra pequeña.» …¡Eran tiempos duros!' }] },
    { trigger: { flagsReached: 2 }, actions: [{ kind: 'say', text: 'Mural II: «Para no palmar solo, metió a otros gusanos cobrando comisiones en negro.» ¡Oye, que había que comer!' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Mural III: «El tablero solo cae si cae su verdadero amo… y el jefe de arriba jamás da la cara.» ¡Bah, chorradas de becario!' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 1 }],
  reward: 'heal_team',
  intro: [
    'Mi trastero de papeles comprometedores, sin guardias ni peleas. Si cotilleas los tres murales en seis rondas, ya sabes demasiado.',
    'El segundo mural está colgado en la repisa alta. Tira de Látigo Cepa y deja de reírte de mi pasado.',
  ],
  hint: 'Reparte el trabajo: manda un gusano distinto a cada mural. Para el Mural II, ponte justo debajo de la repisa y sube con el Látigo Cepa.',
  outro: 'Vale, ya has visto mis vergüenzas y la leyenda del jefe de arriba. Toma curación gratis y haz como que no has leído nada.',
};

export const LEVEL_5_4: StoryLevelDef = {
  id: '5-4',
  chapter: 5,
  code: '5-4',
  title: 'Huelga de secuaces',
  tagline: 'Tus guardianes rescatados contra toda la plantilla precaria de Gloomworm en tres oleadas seguidas.',
  biome: 'viridian_ruins',
  timeOfDay: 'dawn',
  seed: 540505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 570], [520, 580], [700, 620], [880, 640], [1060, 610], [1240, 590],
          [1420, 610], [1600, 640], [1780, 610], [1960, 580], [2140, 600],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 540, 620, 700],
  enemies: {
    name: 'Plantilla de Gloomworm',
    color: '#4D7C0F',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2, shadow_ball: 2 },
    members: [
      { skinId: 'corvikworm', name: 'Corvik Veterano', x: 1600 },
      { skinId: 'lucaworm', name: 'Luca Veterano', x: 1800 },
      { skinId: 'scizoworm', name: 'Scizo Veterano', x: 2000 },
      { skinId: 'machworm', name: 'Macho Refuerzo', x: 2100, dormant: 'oleada_2' },
      { skinId: 'onixworm', name: 'Onix Refuerzo', x: 1700, dormant: 'oleada_2' },
      { skinId: 'ludicoworm', name: 'Ludico Refuerzo', x: 1900, dormant: 'oleada_2' },
      { skinId: 'serpeworm', name: 'Serpe Última', x: 1500, dormant: 'oleada_3' },
      { skinId: 'celeworm', name: 'Cele Última', x: 2050, dormant: 'oleada_3' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Se acabaron las salas de calentamiento! Toda mi plantilla contra tus enchufaos. ¡A currar horas extra gratis, panda de vagos!' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'oleada_2' },
        { kind: 'say', text: '¡Turno de tarde, adentro! Tengo más currelas en lista de espera que tú paciencia.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'defect', count: 1 },
        { kind: 'banner', text: '¡UN SECUAZ CAMBIA DE BANDO!', color: '#4ADE80' },
        { kind: 'say', text: '¿¡Qué coño haces pasándote al enemigo!? ¡Traidor, te quito los tickets restaurante y te meto un ERTE!' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'wake', group: 'oleada_3' },
        { kind: 'say', text: 'Última tanda de becarios. Si caen estos… me quedo solo ante la inspección.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'combo' }],
  reward: 'none',
  intro: [
    'Se acabó jugar al escondite: he llamado a todos los secuaces de los cuatro capítulos para haceros un bocadillo histórico.',
    'Tus guardianes reclutados pelean contigo. Aprovecha sus tipos y no dejes que te coman por la derecha.',
  ],
  hint: 'Entran refuerzos en las rondas 3 y 6 por la derecha. Planta a tus tanques en ese flanco y encadena combos elementales (Fuego, Agua, Trueno…).',
  outro: 'Me habéis dejado la empresa en concurso de acreedores. Solo queda el Coloso pa aplastaros… y después me toca a mí.',
};

export const LEVEL_5_5: StoryLevelDef = {
  id: '5-5',
  chapter: 5,
  code: '5-5',
  title: 'El Coloso',
  tagline: 'Desayuna montañas y deja el mapa como un descampao de polígono: cava túneles, tira el techo y parte la arena en tres.',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 550606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 630], [880, 610], [1060, 580], [1240, 600],
          [1420, 630], [1600, 610], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 540, 220, 620],
  enemies: {
    name: 'El Coloso',
    color: '#78350F',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, dig: 3, rolling_voltorb: 2, rock_girder: 2 },
    members: [
      { skinId: 'tyranworm', name: 'Tyranworm', x: 1900, hpMul: 2.5, boss: true },
      { skinId: 'onixworm', name: 'Onix Cantero', x: 1700, hpMul: 0.6 },
      { skinId: 'corvikworm', name: 'Corvik Cantero', x: 2100, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'El Coloso',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Cava túneles: sale donde tiembla el suelo',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 1, radius: 70, damage: 26, style: 'burrow', nearPlayer: true },
        { kind: 'say', text: 'Desayuna montañas enteras y deja los mapas como un descampao de polígono. Donde tiemble el suelo, asoma al final de la ronda.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'eruptions', count: 4, radius: 50, damage: 26, style: 'rock', nearPlayer: true },
        { kind: 'banner', text: '¡SE DERRUMBA EL TECHO!', color: DANGER },
        { kind: 'say', text: '¡Hala, ya se ha puesto bruto y está tirando las bóvedas! Esquiva las sombras antes de acabar hecho calcomanía.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        {
          kind: 'collapse',
          points: [
            { x: 900, y: 640, r: 42 }, { x: 900, y: 720, r: 42 }, { x: 900, y: 800, r: 42 }, { x: 900, y: 880, r: 42 }, { x: 900, y: 960, r: 42 },
            { x: 1500, y: 650, r: 42 }, { x: 1500, y: 730, r: 42 }, { x: 1500, y: 810, r: 42 }, { x: 1500, y: 890, r: 42 }, { x: 1500, y: 970, r: 42 },
          ],
          damage: 8,
        },
        { kind: 'eruptions', count: 1, radius: 80, damage: 30, style: 'burrow', nearPlayer: true },
        { kind: 'water_rise', perRound: 26, maxLevel: 560 },
        { kind: 'banner', text: '¡LA ARENA SE PARTE EN TRES!', color: DANGER },
        { kind: 'say', text: '¡Obra ilegal a lo bestia! Parte la arena en tres islotes, sube el agua y vuelve a excavar. ¡No dejéis ni los cimientos!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'Mi última línea de defensa: un dinosaurio de piedra más duro que el pan de la semana pasada y con afición a las demoliciones.',
    'Cava túneles por debajo y revienta el suelo donde salen los temblores. Como te quedes quieto, te deja el mapa como un solar.',
  ],
  hint: 'La marca de temblor persigue a uno de tus gusanos: sácalo de ahí antes de cerrar la ronda. Agua, Planta y Lucha le hacen mucho más daño a la Roca.',
  outro: '…No puede ser. ¡Hasta el Coloso me deja tirado! Ya no me queda ni un becario. Baja a la Cueva Celeste, que esto lo arreglamos tú y yo.',
};

export const CHAPTER_5_LEVELS: readonly StoryLevelDef[] = [LEVEL_5_1, LEVEL_5_2, LEVEL_5_3A, LEVEL_5_3B, LEVEL_5_4, LEVEL_5_5];
