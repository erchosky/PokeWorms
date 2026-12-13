import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 4 · Torre Lavanda · «Oscuridad». The room's rule: you only see around your own worms
 * and the candles you light; foes show up when they attack. Gloomworm lets the truth slip: the
 * guardians were prisoners, and so are you. See docs/modo-historia.md §8.
 */

const DANGER = '#F43F5E';
const GHOST = '#C084FC';

const SPECTRES = { shadow_ball: 4, flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, teleport: 1 } as const;

export const LEVEL_4_1: StoryLevelDef = {
  id: '4-1',
  chapter: 4,
  code: '4-1',
  title: 'Velas',
  tagline: 'Enciende tres velas con Fuego para ver la sala. Los espectros acechan a oscuras.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 410101,
  turnTime: 45,
  darkness: 230,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [320, 620], [500, 630], [680, 660], [860, 640], [1040, 600], [1220, 620],
          [1400, 660], [1580, 640], [1760, 600], [1940, 610], [2120, 640], [2220, 660],
        ],
      },
    ],
    platforms: [
      { x: 900, y: 500, w: 170, h: 20 },
      { x: 1500, y: 480, w: 170, h: 20 },
    ],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'Espectros',
    color: '#7C3AED',
    controller: 'ai_lv2',
    ammo: SPECTRES,
    members: [
      { skinId: 'mimiworm', name: 'Mimiworm', x: 1700 },
      { skinId: 'cerulworm', name: 'Cerulworm', x: 1900 },
      { skinId: 'alakaworm', name: 'Alakaworm', x: 2080 },
    ],
  },
  props: [
    { id: 'vela_a', kind: 'candle', x: 900, fromY: 440 },
    { id: 'vela_b', kind: 'candle', x: 1220 },
    { id: 'vela_c', kind: 'candle', x: 1500, fromY: 420 },
  ],
  objectives: [{ kind: 'light_candles' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'En mi torre no hay luz. Hay tres velas. Solo el Fuego las enciende. Ellos te ven igual.' }] },
    {
      trigger: { candlesLit: 2 },
      actions: [
        { kind: 'unlight', count: 1 },
        { kind: 'say', text: '¿Luz? No en mi torre. Fuuu.' },
      ],
    },
    { trigger: { round: 5 }, actions: [{ kind: 'say', text: '¿Sabes por qué mis guardianes te hacen caso? Porque también los encerré yo. Ups. Olvida eso.' }] },
  ],
  stars: [{ kind: 'candles_by_round', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['La Torre Lavanda. Aquí solo ves lo que alumbras.', 'Enciende las velas con el Lanzallamas. Y mira bien los destellos: ahí está quien te dispara.'],
  hint: 'Los enemigos se iluminan un momento al disparar. Las velas de las repisas iluminan toda una zona: enciéndelas primero.',
  outro: 'Has encendido mi torre. Ahora se ve el polvo. Qué vergüenza.',
};

export const LEVEL_4_2: StoryLevelDef = {
  id: '4-2',
  chapter: 4,
  code: '4-2',
  title: 'Pisos',
  tagline: 'Una torre de pisos. Cada pocas rondas se hunde un suelo. El primero, el tuyo.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 420202,
  turnTime: 45,
  darkness: 320,
  terrain: {
    islands: [{ points: [[300, 900], [500, 880], [800, 885], [1200, 890], [1600, 885], [1900, 880], [2100, 900]], shore: 100 }],
    platforms: [
      { x: 1200, y: 760, w: 1000, h: 26 },
      { x: 1200, y: 620, w: 800, h: 26 },
      { x: 1200, y: 480, w: 600, h: 26 },
      { x: 1200, y: 340, w: 380, h: 26 },
    ],
  },
  playerSpawns: [800, 860, 920, 740, 980],
  playerFromY: 700,
  enemies: {
    name: 'Inquilinos',
    color: '#6D28D9',
    controller: 'ai_lv3',
    ammo: SPECTRES,
    members: [
      { skinId: 'cerulworm', name: 'Inquilino del 2º', x: 1350, fromY: 560 },
      { skinId: 'mimiworm', name: 'Inquilino del 3º', x: 1080, fromY: 420 },
      { skinId: 'alakaworm', name: 'Inquilino del ático', x: 1250, fromY: 280 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Una torre de pisos. Los vecinos de arriba son ruidosos. Y los suelos, viejos.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'collapse', points: [{ x: 730, y: 760, r: 32 }, { x: 800, y: 760, r: 32 }, { x: 870, y: 760, r: 32 }, { x: 940, y: 760, r: 32 }, { x: 1010, y: 760, r: 32 }], damage: 8 },
        { kind: 'banner', text: '¡TU SUELO SE HUNDE AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: 'El suelo que se hunde es el tuyo. Qué casualidad.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'collapse', points: [{ x: 900, y: 620, r: 30 }, { x: 1000, y: 620, r: 30 }, { x: 1400, y: 620, r: 30 }, { x: 1500, y: 620, r: 30 }], damage: 8 },
        { kind: 'banner', text: '¡SE HUNDE EL SEGUNDO PISO!', color: DANGER },
      ],
    },
    {
      trigger: { round: 7 },
      actions: [
        { kind: 'collapse', points: [{ x: 1000, y: 480, r: 30 }, { x: 1200, y: 480, r: 30 }, { x: 1400, y: 480, r: 30 }], damage: 8 },
        { kind: 'banner', text: '¡SE HUNDE EL TERCER PISO!', color: DANGER },
        { kind: 'say', text: 'Esta torre se cae a pedazos. Como tus planes.' },
      ],
    },
  ],
  stars: [{ kind: 'win_by_round', round: 9 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Cuatro pisos. Tú abajo, mis inquilinos arriba.', 'Los suelos se hunden al final de algunas rondas. Te aviso antes. A veces.'],
  hint: 'En la ronda 3 cae tu piso: antes de que acabe, sube con el Látigo Cepa o salta al suelo de abajo por el borde. Disparar desde abajo hacia arriba funciona.',
  outro: 'Has vaciado mi edificio. Ahora, ¿quién paga la comunidad?',
};

export const LEVEL_4_3A: StoryLevelDef = {
  id: '4-3A',
  chapter: 4,
  code: '4-3A',
  title: 'Cazafantasmas',
  tagline: 'Casi a oscuras. Los fantasmas solo se ven al atacar. Y se clonan.',
  branch: 'hard',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 430303,
  turnTime: 45,
  darkness: 170,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 600], [520, 620], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 660], [1600, 640], [1780, 600], [1960, 620], [2140, 660],
        ],
      },
    ],
    hollows: [{ x: 1240, y: 600, r: 40 }],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'Fantasmas',
    color: '#A855F7',
    controller: 'ai_lv3',
    ammo: SPECTRES,
    members: [
      { skinId: 'mimiworm', name: 'Fantasma', x: 1500 },
      { skinId: 'cerulworm', name: 'Fantasma', x: 1800 },
      { skinId: 'mimiworm', name: 'Clon', x: 1300, hpMul: 0.6, dormant: 'clones' },
      { skinId: 'cerulworm', name: 'Clon', x: 2000, hpMul: 0.6, dormant: 'clones' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Aquí no se ve nada. Ellos sí te ven. Dispara a los destellos.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'clones' },
        { kind: 'banner', text: '¡SE CLONAN!', color: GHOST },
        { kind: 'say', text: '¿Dos fantasmas? Mejor cuatro.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: { item: 'assault_vest', label: 'Chaleco Asalto para tu equipo' },
  intro: ['Niebla y oscuridad. Mi combinación favorita.', 'Los fantasmas se iluminan al atacar. Memoriza dónde estaban.'],
  hint: 'Tras cada disparo enemigo, el atacante queda iluminado unos segundos: dispárale en tu turno a ese punto. Agrupa a tu equipo para ver más terreno.',
  outro: 'Cazafantasmas certificado. Toma un Chaleco Asalto. Es de mi talla.',
};

export const LEVEL_4_3B: StoryLevelDef = {
  id: '4-3B',
  chapter: 4,
  code: '4-3B',
  title: 'Capilla',
  tagline: 'Cuatro campanas. Tócalas en orden. Si desafinas, vuelta a empezar.',
  branch: 'easy',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 430404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [{ points: [[200, 660], [400, 650], [700, 655], [1000, 650], [1300, 655], [1600, 650], [1900, 655], [2150, 660]] }],
    platforms: [{ x: 1700, y: 520, w: 150, h: 20 }],
    rocks: [{ x: 1300, y: 600, r: 54 }],
  },
  playerSpawns: [420, 500, 580, 340, 660],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 2 },
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'campana_1', kind: 'bell', x: 1100, order: 1 },
    { id: 'campana_2', kind: 'bell', x: 1700, fromY: 460, order: 2 },
    { id: 'campana_3', kind: 'bell', x: 820, order: 3 },
    { id: 'campana_4', kind: 'bell', x: 1460, order: 4 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Cuatro campanas. Uno, dos, tres, cuatro. Si desafinas, vuelta a empezar. Me encanta ver sufrir a los músicos.' }] },
  ],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 4 }],
  reward: 'heal_team',
  intro: ['Una capilla tranquila. Cuatro campanas con su número.', 'Tócalas en orden con siete disparos. La cuarta se esconde detrás del pilar.'],
  hint: 'Un golpe toca solo la campana más cercana a la explosión. Para la 4, detrás del pilar, usa un disparo en arco alto.',
  outro: 'Bonita melodía. La capilla cura a tu equipo. No te acostumbres.',
};

export const LEVEL_4_4: StoryLevelDef = {
  id: '4-4',
  chapter: 4,
  code: '4-4',
  title: 'Sala de espejos',
  tagline: 'Tus rivales son copias de tu equipo. Y a mitad de partida, os cambian de sitio.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 440505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 580], [520, 600], [700, 640], [880, 660], [1060, 630], [1200, 600],
          [1340, 630], [1520, 660], [1700, 640], [1880, 600], [2060, 580], [2220, 600],
        ],
      },
    ],
  },
  playerSpawns: [340, 440, 540, 260, 620],
  enemies: {
    name: 'Reflejos',
    color: '#C084FC',
    controller: 'ai_lv3',
    mirror: true,
    members: [
      { skinId: 'eeveeworm', x: 2060 },
      { skinId: 'eeveeworm', x: 1960 },
      { skinId: 'eeveeworm', x: 1860 },
      { skinId: 'eeveeworm', x: 2140 },
      { skinId: 'eeveeworm', x: 1780 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Te presento a tu reflejo. Tus mismas caras, tus mismas armas y tu misma cara de susto.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'swap_mirror' },
        { kind: 'banner', text: '¡CAMBIO DE LUGAR!', color: GHOST },
        { kind: 'say', text: '¿Y si os cambio de sitio? Ahora, ¿cuál eres tú? Mira bien antes de disparar.' },
      ],
    },
  ],
  stars: [{ kind: 'no_friendly_fire' }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['La sala de espejos. Lucharás contra ti mismo.', 'Fíjate en el color del equipo, no en la cara.'],
  hint: 'Tras el cambio de lugar, comprueba el color del nombre antes de disparar: rojo eres tú. Las copias tienen tus mismos tipos, aprovecha las ventajas cruzadas.',
  outro: 'Has roto todos mis espejos. Siete años de mala suerte. Para mí no, para ti.',
};

export const LEVEL_4_5: StoryLevelDef = {
  id: '4-5',
  chapter: 4,
  code: '4-5',
  title: 'El Doble',
  tagline: 'Sombras que explotan, intercambios de sitio y un apagón final.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 450606,
  turnTime: 45,
  darkness: 260,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 620], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
    platforms: [{ x: 1240, y: 460, w: 190, h: 20 }],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'El Doble',
    color: '#581C87',
    controller: 'ai_lv3',
    ammo: { shadow_ball: 6, flamethrower: Infinity, iron_tail: Infinity, teleport: 2 },
    members: [
      { skinId: 'gengworm', name: 'Gengworm', x: 1800, hpMul: 2.2, boss: true },
      { skinId: 'gengworm', name: 'Sombra', x: 1600, hpMul: 0.3 },
      { skinId: 'gengworm', name: 'Sombra', x: 2000, hpMul: 0.3 },
      { skinId: 'gengworm', name: 'Sombra', x: 1240, fromY: 400, hpMul: 0.3, dormant: 'sombras' },
      { skinId: 'gengworm', name: 'Sombra', x: 1420, hpMul: 0.3, dormant: 'sombras' },
    ],
  },
  boss: {
    name: 'El Doble',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Solo el auténtico brilla en la oscuridad',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¿Cuál es el auténtico? Pista: solo uno brilla. Las sombras revientan al caer. Cuidado con las que tengas cerca.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡INTERCAMBIO!', color: GHOST },
        { kind: 'say', text: 'A partir de ahora, cada ronda cambia de sitio con uno de los tuyos. Divertido, ¿verdad?' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'darkness', radius: 120 },
        { kind: 'wake', group: 'sombras' },
        { kind: 'banner', text: '¡APAGÓN!', color: DANGER },
        { kind: 'say', text: 'Apagón. Y más sombras. Si brilla, dispara. Si no, reza.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Doble nunca está donde crees. Ni es quien crees.', 'Las sombras son señuelos que explotan. El auténtico brilla.'],
  hint: 'Las Sombras tienen poca vida: elimínalas de lejos, nunca a su lado. En la fase 2, el jefe aparece donde estaba uno de tus gusanos: ten un disparo preparado.',
  outro: 'El Doble… se une a ti. Ya no sé quién juega para quién. Ven a mis ruinas y acabemos.',
};

export const CHAPTER_4_LEVELS: readonly StoryLevelDef[] = [LEVEL_4_1, LEVEL_4_2, LEVEL_4_3A, LEVEL_4_3B, LEVEL_4_4, LEVEL_4_5];
