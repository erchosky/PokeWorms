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
  title: 'Grietas',
  tagline: 'Las grietas brillan una ronda antes de estallar. Atrae a los rivales hacia ellas.',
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
    name: 'Brasas',
    color: '#EA580C',
    controller: 'ai_lv2',
    ammo: FIRE_GANG,
    members: [
      { skinId: 'corvikworm', name: 'Corvikworm', x: 1700 },
      { skinId: 'typhworm', name: 'Typhworm', x: 1880 },
      { skinId: 'arcaworm', name: 'Arcaworm', x: 2040 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Bienvenido a mi volcán. El suelo está calentito. Ya verás por qué.' }] },
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 55, damage: 28, style: 'lava', nearPlayer: false },
        { kind: 'banner', text: '¡GRIETAS! ESTALLAN AL FINAL DE LA RONDA', color: LAVA },
        { kind: 'say', text: 'Esas grietas brillantes estallan al final de cada ronda. Empuja a mis chicos encima. O pisa una tú.' },
      ],
    },
    {
      trigger: { round: 4 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 60, damage: 30, style: 'lava', nearPlayer: true },
        { kind: 'say', text: 'Vaya, una grieta justo bajo tus pies. Qué casualidad más casual.' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'eruptions', count: 4, radius: 55, damage: 28, style: 'lava', nearPlayer: false },
        { kind: 'say', text: 'Más grietas. El volcán está de buen humor. Yo no.' },
      ],
    },
  ],
  stars: [{ kind: 'eruption_kos', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['El volcán avisa: las grietas brillan una ronda antes de reventar.', 'Úsalas. O que te usen ellas.'],
  hint: 'Las grietas marcadas estallan al final de la ronda (después del turno rival). Muévete fuera y empuja a los enemigos hacia ellas.',
  outro: 'Has bailado sobre mis grietas. Te odio un poquito más.',
};

export const LEVEL_3_2: StoryLevelDef = {
  id: '3-2',
  chapter: 3,
  code: '3-2',
  title: 'Ladera arriba',
  tagline: 'La lava sube rápido. Llega a la cumbre con al menos dos gusanos.',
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
    name: 'Guardianes del Cráter',
    color: '#C2410C',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 2 },
    members: [
      { skinId: 'chandelworm', name: 'Chandelworm', x: 1100 },
      { skinId: 'arcaworm', name: 'Arcaworm', x: 1620 },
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
        { kind: 'say', text: 'Sube la lava. Tú también, si quieres vivir. La cumbre está arriba del todo.' },
      ],
    },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'collapse', points: [{ x: 1300, y: 590, r: 48 }, { x: 1365, y: 560, r: 48 }], damage: 14 },
        { kind: 'banner', text: '¡EL CAMINO SE DERRUMBARÁ AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: 'El camino fácil se derrumba al final de la ronda. Las repisas de arriba siguen ahí. De nada.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['Una carrera. Tú contra la lava. Y mis guardianes en medio.', 'Basta con que dos lleguen a la cumbre. Los demás… que corran.'],
  hint: 'No te pares a pelear: avanza con cada gusano en su turno. Cuando caiga el camino, usa las repisas de arriba con el Látigo Cepa o una Viga.',
  outro: 'Cumbre conquistada. La lava se queda con las ganas. Y yo también.',
};

export const LEVEL_3_3A: StoryLevelDef = {
  id: '3-3A',
  chapter: 3,
  code: '3-3A',
  title: 'Sin fuego',
  tagline: 'Gloomworm te confisca el Fuego. Los rivales son todos de Fuego.',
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
    name: 'Hermandad Ígnea',
    color: '#DC2626',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, rolling_voltorb: 1, sunny_day: 1 },
    members: [
      { skinId: 'arcaworm', name: 'Arcaworm', x: 1700 },
      { skinId: 'typhworm', name: 'Typhworm', x: 1880 },
      { skinId: 'chandelworm', name: 'Chandelworm', x: 2060 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Te he confiscado el Fuego. Aquí solo quema lo mío. El Agua, en cambio… úsala bien.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'give_enemy', weapon: 'super_pokeball', count: 1 },
        { kind: 'banner', text: '¡GLOOMWORM LES DA UNA SÚPER POKÉBALL!', color: DANGER },
        { kind: 'say', text: 'Te devuelvo un arma… a ellos. Una Súper Pokéball. Sepárate de tus amigos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: { item: 'life_orb', label: 'Vidasfera para tu equipo (+daño, cuesta vida)' },
  intro: ['Sala sin Fuego. Para ti, claro. Ellos lo tienen todo.', 'Agua, Roca y paciencia. Lo demás te lo he guardado yo.'],
  hint: 'La Hidrobomba y las armas de Agua son súper eficaces contra todos. No os agrupéis a partir de la ronda 3: la Súper Pokéball tiene mucho radio.',
  outro: 'Sin fuego y aun así. Te regalo una Vidasfera. Que te queme por dentro.',
};

export const LEVEL_3_3B: StoryLevelDef = {
  id: '3-3B',
  chapter: 3,
  code: '3-3B',
  title: 'Fuente termal',
  tagline: 'Unas termas bajo tierra. Llega cavando, sin enemigos y con pocas herramientas.',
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Las termas curan… si llegas. Están bajo tierra. Cava, gusano, cava.' }] },
  ],
  stars: [{ kind: 'max_shots', shots: 2 }, { kind: 'win_by_round', round: 3 }],
  reward: 'heal_team',
  intro: ['Un rincón tranquilo de mi volcán. Unas termas escondidas bajo la roca.', 'Tienes dos excavaciones, dos vigas y dos látigos. Y cinco rondas.'],
  hint: 'Camina hasta encima de la cueva (a la derecha de la roca dura) y usa Excavar hacia abajo: caes justo en las termas.',
  outro: 'Las termas curan a tu equipo. Disfruta del vapor. Es lo último bueno que verás.',
};

export const LEVEL_3_4: StoryLevelDef = {
  id: '3-4',
  chapter: 3,
  code: '3-4',
  title: 'La forja',
  tagline: 'Tres fuelles alimentan la forja. Si siguen en pie en la ronda 5, todo estalla.',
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
    name: 'Herreros',
    color: '#B45309',
    controller: 'ai_lv3',
    ammo: FIRE_GANG,
    members: [
      { skinId: 'arcaworm', name: 'Herrero Arcaworm', x: 1600 },
      { skinId: 'corvikworm', name: 'Herrero Corvikworm', x: 1850 },
      { skinId: 'typhworm', name: 'Herrero Typhworm', x: 2100 },
    ],
  },
  props: [
    { id: 'fuelle_a', kind: 'bellows', x: 1150 },
    { id: 'fuelle_b', kind: 'bellows', x: 1700 },
    { id: 'fuelle_c', kind: 'bellows', x: 2000 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Tres fuelles alimentan mi forja. Si siguen en pie en la ronda 5, todo estalla. Todo. Incluidos los míos.' }] },
    {
      trigger: { round: 4 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'banner', text: '¡LA FORJA ESTALLARÁ AL FINAL DE LA RONDA 5!', color: DANGER },
        { kind: 'say', text: 'Tic, tac. La forja se calienta.' },
      ],
    },
    {
      trigger: { round: 5 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 30, text: 'Forja' },
        { kind: 'banner', text: '¡LA FORJA ESTALLA AL FINAL DE ESTA RONDA!', color: DANGER },
        { kind: 'say', text: 'Te avisé. La forja revienta al final de la ronda. Para todos.' },
      ],
    },
    {
      trigger: { round: 8 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 30, text: 'Forja' },
        { kind: 'say', text: 'Otra vez. Me encanta ese sonido.' },
      ],
    },
  ],
  stars: [{ kind: 'props_before_round', prop: 'bellows', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Bienvenido a mi forja. Hace calor, hay martillos y una bomba de relojería.', 'Revienta los fuelles o reza para que tus gusanos aguanten el estallido.'],
  hint: 'Los fuelles aguantan un par de golpes. Rómpelos antes de la ronda 5: el estallido quita 30 de vida a todos, también a ti.',
  outro: 'Sin fuelles no hay forja. Sin forja no hay espadas. Sin espadas… me aburro.',
};

export const LEVEL_3_5: StoryLevelDef = {
  id: '3-5',
  chapter: 3,
  code: '3-5',
  title: 'El Herrero de Magma',
  tagline: 'Armadura de magma que solo agrieta el Agua. Después, lluvia de erupciones.',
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
    name: 'Herrero de Magma',
    color: '#9A3412',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, rolling_voltorb: 2, sunny_day: 2 },
    members: [
      { skinId: 'incineworm', name: 'Herrero', x: 1900, hpMul: 2.4, boss: true },
      { skinId: 'chandelworm', name: 'Aprendiz', x: 1700, hpMul: 0.6 },
      { skinId: 'arcaworm', name: 'Aprendiz', x: 2080, hpMul: 0.6 },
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi herrero lleva armadura de magma. Solo el Agua la agrieta. ¿Te queda Hidrobomba?' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡ARMADURA ROTA!', color: '#7DD3FC' },
        { kind: 'say', text: '¡Mi armadura! ¡Era de edición limitada!' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'eruptions', count: 3, radius: 60, damage: 26, style: 'lava', nearPlayer: true },
        { kind: 'banner', text: '¡LLUVIA DE ERUPCIONES!', color: LAVA },
        { kind: 'say', text: 'El volcán está de mi parte. Grietas bajo tus pies, cada ronda.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'water_rise', perRound: 30, maxLevel: 520 },
        { kind: 'collapse', points: [{ x: 330, y: 590, r: 60 }, { x: 2060, y: 570, r: 60 }], damage: 10 },
        { kind: 'banner', text: '¡EL SUELO SE FUNDE!', color: DANGER },
        { kind: 'say', text: 'Que suba la lava y se fundan los bordes. Al centro, todos juntitos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Herrero forja mis jaulas. Y no le gustan las visitas.', 'Su armadura de magma solo cede al Agua. Guarda la Hidrobomba para él.'],
  hint: 'Mientras tenga armadura, solo el Agua cuenta (la barra azul). Después, aléjate de las grietas marcadas y remátalo antes de que la lava llegue al centro.',
  outro: 'El Herrero tira el martillo y se une a ti. ¿Qué os dan, galletas? Nos vemos en la torre.',
};

export const CHAPTER_3_LEVELS: readonly StoryLevelDef[] = [LEVEL_3_1, LEVEL_3_2, LEVEL_3_3A, LEVEL_3_3B, LEVEL_3_4, LEVEL_3_5];
