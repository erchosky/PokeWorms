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
  title: 'Palancas',
  tagline: 'Dispara a las palancas para tender puentes sobre los abismos. Una es una trampa.',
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
    name: 'Saqueadores',
    color: '#A16207',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'corvikworm', name: 'Saqueador', x: 1150 },
      { skinId: 'onixworm', name: 'Saqueador', x: 1800 },
      { skinId: 'lucaworm', name: 'Saqueador', x: 1960 },
      { skinId: 'machworm', name: 'Saqueador', x: 2110 },
    ],
  },
  props: [
    { id: 'palanca_puente_1', kind: 'lever', x: 540 },
    { id: 'palanca_puente_2', kind: 'lever', x: 1230 },
    { id: 'palanca_trampa', kind: 'lever', x: 300 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Palancas antiguas. Algunas tienden puentes. Otras… no. Dispárales y verás.' }] },
    {
      trigger: { leverPulled: 'palanca_puente_1' },
      actions: [
        { kind: 'bridge', x0: 640, y0: 612, x1: 870, y1: 628 },
        { kind: 'say', text: 'Un puente. Qué civilizado. Qué aburrido.' },
      ],
    },
    {
      trigger: { leverPulled: 'palanca_puente_2' },
      actions: [
        { kind: 'bridge', x0: 1340, y0: 608, x1: 1570, y1: 606 },
        { kind: 'say', text: 'Otro puente hasta mis saqueadores. Tú sabrás lo que haces.' },
      ],
    },
    {
      trigger: { leverPulled: 'palanca_trampa' },
      actions: [
        { kind: 'collapse', points: [{ x: 410, y: 565, r: 58 }], damage: 18 },
        { kind: 'banner', text: '¡TRAMPA! EL SUELO CAE AL FINAL DE LA RONDA', color: DANGER },
        { kind: 'say', text: 'Esa palanca era mía. Abre una trampa al final de la ronda. Corre.' },
      ],
    },
  ],
  stars: [{ kind: 'pull_levers', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Mis ruinas. Abismos, palancas y saqueadores al otro lado.', 'Tú eliges: artillería de lejos o puentes para ir a por ellos.'],
  hint: 'La palanca del extremo izquierdo es la trampa. Las otras dos tienden puentes: el segundo puente lleva directo a la meseta de los saqueadores.',
  outro: 'Has cruzado mis abismos. Mis saqueadores, no. Qué pena.',
};

export const LEVEL_5_2: StoryLevelDef = {
  id: '5-2',
  chapter: 5,
  code: '5-2',
  title: 'Ladrón de armas',
  tagline: 'Cada dos rondas Gloomworm te roba tu arma más usada y la esconde en una caja.',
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
    name: 'Ladronzuelos',
    color: '#CA8A04',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'lucaworm', name: 'Ladronzuelo', x: 1600 },
      { skinId: 'scizoworm', name: 'Ladronzuelo', x: 1800 },
      { skinId: 'corvikworm', name: 'Ladronzuelo', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'steal_weapons', every: 2 },
        { kind: 'say', text: 'Cada dos rondas me quedo con tu arma favorita y la escondo en una caja. Es un juego, ¿no?' },
      ],
    },
    { trigger: { round: 5 }, actions: [{ kind: 'say', text: 'Mi colección crece. Gracias por los préstamos.' }] },
  ],
  stars: [{ kind: 'recover_weapons', count: 2 }, { kind: 'win_by_round', round: 10 }],
  reward: 'none',
  intro: ['Tormenta de arena y un ladrón muy simpático: yo.', 'Varía de arma. O persigue mis cajas.'],
  hint: 'Gloomworm roba el arma que más usas: alterna armas para que robe una que no necesites. Las cajas con armas robadas brillan en dorado.',
  outro: 'Has recuperado tus juguetes. Me quedo con el polvo.',
};

export const LEVEL_5_3A: StoryLevelDef = {
  id: '5-3A',
  chapter: 5,
  code: '5-3A',
  title: 'Derrumbe',
  tagline: 'El techo cae a trozos donde se marquen las sombras. En la ronda 6, cae entero.',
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
    name: 'Topos de Gloomworm',
    color: '#92400E',
    controller: 'ai_lv3',
    ammo: RAIDERS,
    members: [
      { skinId: 'onixworm', name: 'Topo', x: 1600 },
      { skinId: 'corvikworm', name: 'Topo', x: 1800 },
      { skinId: 'lucaworm', name: 'Topo', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 50, damage: 30, style: 'rock', nearPlayer: true },
        { kind: 'say', text: 'El techo cruje. Las sombras marcan dónde caen las rocas al final de cada ronda.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'banner', text: '¡EL TECHO ENTERO CAERÁ AL FINAL DE LA RONDA 6!', color: DANGER },
        { kind: 'say', text: 'Una ronda más y se viene abajo todo. Yo que tú, me daba prisa.' },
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
  intro: ['Una galería vieja. Muy vieja. Demasiado vieja.', 'Las rocas caen donde se marquen las sombras. Y en la ronda 6, cae todo.'],
  hint: 'Las sombras redondas en el suelo marcan dónde caen las rocas al final de la ronda: termina tu turno fuera de ellas. Acaba antes de la ronda 6 o el derrumbe quitará 40 a todos.',
  outro: 'Saliste antes del derrumbe. Toma un Pañuelo Elección. Para el polvo.',
};

export const LEVEL_5_3B: StoryLevelDef = {
  id: '5-3B',
  chapter: 5,
  code: '5-3B',
  title: 'Archivo',
  tagline: 'Tres murales cuentan el pasado de Gloomworm. Visítalos sin prisa… pero sin pausa.',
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi archivo. Tres murales cuentan mi historia. No los leas. Bueno, léelos.' }] },
    { trigger: { flagsReached: 1 }, actions: [{ kind: 'say', text: 'Mural I: «Gloomworm fue el primer gusano encerrado en este tablero.» …Detalles.' }] },
    { trigger: { flagsReached: 2 }, actions: [{ kind: 'say', text: 'Mural II: «Para salir, encerró a otros en su lugar.» Era eso o aburrirse.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Mural III: «El tablero solo se rompe si su dueño pierde.» Bah. Mentiras de cueva.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 1 }],
  reward: 'heal_team',
  intro: ['Un rincón silencioso de mis ruinas. Sin enemigos.', 'Visita los tres murales en seis rondas. El segundo está en lo alto.'],
  hint: 'Reparte los murales: un gusano a cada uno. Para el Mural II, colócate debajo de la repisa y usa el Látigo Cepa.',
  outro: 'Ahora sabes demasiado. El archivo cura a tu equipo. Considéralo un soborno.',
};

export const LEVEL_5_4: StoryLevelDef = {
  id: '5-4',
  chapter: 5,
  code: '5-4',
  title: 'Todos contra ti',
  tagline: 'Tus guardianes contra los secuaces de todas las salas, en oleadas.',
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
    name: 'Ejército de Gloomworm',
    color: '#4D7C0F',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2, shadow_ball: 2 },
    members: [
      { skinId: 'corvikworm', name: 'Veterano', x: 1600 },
      { skinId: 'lucaworm', name: 'Veterano', x: 1800 },
      { skinId: 'scizoworm', name: 'Veterano', x: 2000 },
      { skinId: 'machworm', name: 'Refuerzo', x: 2100, dormant: 'oleada_2' },
      { skinId: 'onixworm', name: 'Refuerzo', x: 1700, dormant: 'oleada_2' },
      { skinId: 'ludicoworm', name: 'Refuerzo', x: 1900, dormant: 'oleada_2' },
      { skinId: 'serpeworm', name: 'Última oleada', x: 1500, dormant: 'oleada_3' },
      { skinId: 'celeworm', name: 'Última oleada', x: 2050, dormant: 'oleada_3' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Todos mis secuaces de todas las salas contra ti y tus guardianes. Será divertido. Para mí.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'oleada_2' },
        { kind: 'say', text: 'Segunda oleada. Tengo más gusanos que tú paciencia.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'defect', count: 1 },
        { kind: 'banner', text: '¡UN SECUAZ CAMBIA DE BANDO!', color: '#4ADE80' },
        { kind: 'say', text: '¿Qué? ¿Uno de los míos se pasa a tu bando? ¡Traidor! ¡Te descuento el sueldo!' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'wake', group: 'oleada_3' },
        { kind: 'say', text: 'Última oleada. Después de esta… ya no me queda nadie. Bueno, yo.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'combo' }],
  reward: 'none',
  intro: ['Se acabaron las salas pequeñas. Todos contra ti.', 'Tus guardianes pelean contigo. Úsalos: cada uno tiene su tipo.'],
  hint: 'Llegan oleadas en las rondas 3 y 6 por la derecha. Cubre ese flanco con tus gusanos más resistentes y combina elementos (Fuego en hierba seca, Agua y Trueno…).',
  outro: 'Has vencido a mi ejército. Solo queda el Coloso. Y después… yo.',
};

export const LEVEL_5_5: StoryLevelDef = {
  id: '5-5',
  chapter: 5,
  code: '5-5',
  title: 'El Coloso',
  tagline: 'Cava túneles y sale bajo tus gusanos. Luego se cae el techo y se parte la arena.',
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
      { skinId: 'tyranworm', name: 'Coloso', x: 1900, hpMul: 2.5, boss: true },
      { skinId: 'onixworm', name: 'Cantero', x: 1700, hpMul: 0.6 },
      { skinId: 'corvikworm', name: 'Cantero', x: 2100, hpMul: 0.6 },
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
        { kind: 'say', text: 'El Coloso cava. Donde tiemble el suelo, saldrá al final de la ronda. Apártate de la marca.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'eruptions', count: 4, radius: 50, damage: 26, style: 'rock', nearPlayer: true },
        { kind: 'banner', text: '¡SE DERRUMBA EL TECHO!', color: DANGER },
        { kind: 'say', text: 'Se derrumba el techo. Sombras en el suelo, rocas al final de la ronda.' },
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
        { kind: 'say', text: 'La arena se parte en islas y sube el agua. El Coloso vuelve a cavar. Esto se acaba.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Coloso de Roca. Mi última línea de defensa.', 'Cava bajo tus pies. Sigue los temblores.'],
  hint: 'La marca de temblor sigue a uno de tus gusanos: muévelo fuera antes de que termine la ronda. Agua, Planta y Lucha hieren más a la Roca.',
  outro: '…No. NO. El Coloso se une a ti. Ya no me queda nadie. Ven a la Cueva Celeste. Te espero. Solo.',
};

export const CHAPTER_5_LEVELS: readonly StoryLevelDef[] = [LEVEL_5_1, LEVEL_5_2, LEVEL_5_3A, LEVEL_5_3B, LEVEL_5_4, LEVEL_5_5];
