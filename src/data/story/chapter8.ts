import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 8 · Islas a la Deriva · «El archipiélago». The Collector has cut the islands loose.
 * The room's rule: portals between islands and a restless tide. See docs/modo-historia.md §12.
 */

const DANGER = '#F43F5E';
const SEA = '#38BDF8';

const CREW = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2 } as const;

export const LEVEL_8_1: StoryLevelDef = {
  id: '8-1',
  chapter: 8,
  code: '8-1',
  title: 'Saltos',
  tagline: 'Islas sueltas unidas por portales. Lleva a todo el equipo a la última.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'hail',
  seed: 810101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [300, 600], [440, 610], [560, 650]], shore: 70 },
      { points: [[800, 720], [900, 690], [1000, 700]], shore: 60 },
      { points: [[1250, 700], [1350, 670], [1450, 690]], shore: 60 },
      { points: [[1750, 640], [1880, 600], [2020, 600], [2160, 630]], shore: 70 },
    ],
  },
  playerSpawns: [300, 360, 420, 240, 480, 520],
  enemies: {
    name: 'Tripulación del Coleccionista',
    color: '#0369A1',
    controller: 'ai_lv2',
    ammo: CREW,
    members: [
      { skinId: 'psyduworm', name: 'Grumete', x: 1900 },
      { skinId: 'zapworm', name: 'Grumete', x: 2080 },
    ],
  },
  props: [
    { id: 'p1', kind: 'portal', x: 520, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 860, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 960, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1300, pair: 'p3' },
    { id: 'p5', kind: 'portal', x: 1420, pair: 'p6' },
    { id: 'p6', kind: 'portal', x: 1800, pair: 'p5' },
    { id: 'meta', kind: 'flag', x: 2000, label: 'Última isla' },
  ],
  objectives: [{ kind: 'reach_flag', count: 'all' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 50 },
        { kind: 'say', text: 'El Coleccionista ha soltado las islas. Por suerte, los portales siguen funcionando. Por desgracia, sus grumetes también.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: ['Islas a la deriva. Cada portal lleva a la siguiente.', 'Todos a la última isla. Sin dejar a nadie atrás, que sé lo que es eso.'],
  hint: 'Cada islote tiene dos portales: uno de llegada y otro de salida. Avanza un gusano por turno y no os amontonéis en el mismo islote.',
  outro: 'Todos en la última isla. Ahora dime que no echas de menos mis jaulas.',
};

export const LEVEL_8_2: StoryLevelDef = {
  id: '8-2',
  chapter: 8,
  code: '8-2',
  title: 'Contrabando',
  tagline: 'Recoge tres cajas de contrabando repartidas por las islas. Hay trampas entre ellas.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  seed: 820202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [600, 660]], shore: 70 },
      { points: [[780, 760], [880, 720], [1000, 730], [1100, 770]], shore: 60 },
      { points: [[1300, 760], [1400, 720], [1520, 730], [1620, 770]], shore: 60 },
      { points: [[1820, 650], [1940, 610], [2080, 620], [2200, 660]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  enemies: {
    name: 'Contrabandistas',
    color: '#075985',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'greniworm', name: 'Contrabandista', x: 1460 },
      { skinId: 'amphaworm', name: 'Contrabandista', x: 1960 },
      { skinId: 'blaziworm', name: 'Contrabandista', x: 2100 },
    ],
  },
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1040, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 820, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1880, pair: 'p3' },
  ],
  crates: [
    { x: 920, kind: 'ammo', weaponId: 'super_pokeball' },
    { x: 980, kind: 'trap' },
    { x: 1380, kind: 'medkit' },
    { x: 1560, kind: 'trap' },
    { x: 2160, kind: 'berry' },
  ],
  objectives: [{ kind: 'collect_crates', count: 3 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 70 },
        { kind: 'say', text: 'Cajas de contrabando del Coleccionista. Tres buenas y dos rellenas de pólvora. Tú eliges.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Contrabando a la deriva. Lo que cae al agua, se pierde.', 'Tres cajas buenas. Dos trampas. Y contrabandistas vigilando.'],
  hint: 'Las trampas están pegadas a una caja buena: acércate por el lado contrario. La marea alta puede tragarse las cajas de los islotes bajos.',
  outro: 'Contrabando recuperado. ¿Ves? Ahora somos los buenos. Más o menos.',
};

export const LEVEL_8_3A: StoryLevelDef = {
  id: '8-3A',
  chapter: 8,
  code: '8-3A',
  title: 'Tormenta',
  tagline: 'Viento de cien que cambia y miente, mareas enormes y oleadas de piratas.',
  branch: 'hard',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'gale',
  seed: 830303,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 580], [320, 550], [480, 560], [640, 600], [740, 700]], shore: 80 },
      { points: [[900, 820], [1050, 800], [1200, 790], [1350, 800], [1500, 820]], shore: 70 },
      { points: [[1660, 700], [1760, 600], [1920, 560], [2080, 570], [2200, 600]], shore: 80 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  enemies: {
    name: 'Piratas de la Tormenta',
    color: '#1E3A8A',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'flygaworm', name: 'Pirata', x: 1900 },
      { skinId: 'gompworm', name: 'Pirata', x: 2060 },
      { skinId: 'psyduworm', name: 'Abordaje', x: 1200, dormant: 'abordaje' },
      { skinId: 'greniworm', name: 'Abordaje', x: 1050, dormant: 'abordaje' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [100, -100, 100, -100], lieAtRound: 3 },
        { kind: 'tide', amplitude: 80 },
        { kind: 'say', text: 'Tormenta. El parte del viento lo da ahora el Coleccionista. Y miente más que yo.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'abordaje' }, { kind: 'say', text: '¡Abordaje por el centro! Suben desde el mar.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: { item: 'heavy_boots', label: 'Botas Pesadas para tu equipo' },
  intro: ['La peor tormenta del archipiélago.', 'Usa el viento para echarlos al mar. Antes de que te eche a ti.'],
  hint: 'Con viento de cien a favor, cualquier golpe empuja muy lejos: dispara cuando el viento sople hacia el mar que tienen detrás.',
  outro: 'Piratas al agua. Unas Botas Pesadas para que no salgas volando tú.',
};

export const LEVEL_8_3B: StoryLevelDef = {
  id: '8-3B',
  chapter: 8,
  code: '8-3B',
  title: 'Faro roto',
  tagline: 'Campanas en islas distintas. Tócalas en orden; los portales te acercan.',
  branch: 'easy',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  seed: 830404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [620, 650]], shore: 70 },
      { points: [[860, 760], [960, 730], [1060, 760]], shore: 60 },
      { points: [[1300, 740], [1400, 710], [1500, 740]], shore: 60 },
      { points: [[1760, 680], [1880, 650], [2000, 660], [2120, 690]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 2, vine_whip: 2 },
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'p1', kind: 'portal', x: 580, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 900, pair: 'p1' },
    { id: 'c1', kind: 'bell', x: 1400, order: 1 },
    { id: 'c2', kind: 'bell', x: 960, order: 2 },
    { id: 'c3', kind: 'bell', x: 1940, order: 3 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Las campanas del viejo faro avisaban de tormenta. Tócalas en orden y el archipiélago dormirá tranquilo.' }] },
  ],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 5 }],
  reward: 'heal_team',
  intro: ['Tres campanas en tres islas. La segunda está justo detrás de un portal.', 'Siete disparos. Afina.'],
  hint: 'La 1 está en el segundo islote: desde la orilla, un arco largo. Cruza por el portal para tocar la 2 de cerca y dispara a la 3 desde allí.',
  outro: 'El faro vuelve a sonar. Tu equipo descansa con el arrullo. Yo me tapo los oídos.',
};

export const LEVEL_8_4: StoryLevelDef = {
  id: '8-4',
  chapter: 8,
  code: '8-4',
  title: 'Bombas a la deriva',
  tagline: 'Bombas flotando en islotes junto a los enemigos. Su cuenta atrás no espera.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  seed: 840505,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 590], [480, 600], [640, 640]], shore: 70 },
      { points: [[880, 760], [980, 730], [1080, 760]], shore: 50 },
      { points: [[1300, 700], [1420, 660], [1540, 680], [1640, 720]], shore: 60 },
      { points: [[1820, 640], [1940, 600], [2080, 610], [2200, 650]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  enemies: {
    name: 'Artilleros del Coleccionista',
    color: '#1D4ED8',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'greniworm', name: 'Artillero', x: 1440 },
      { skinId: 'zapworm', name: 'Artillero', x: 1960 },
      { skinId: 'flygaworm', name: 'Artillero', x: 2100 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 980, timer: 4 },
    { id: 'b2', kind: 'bomb', x: 1520, timer: 3 },
    { id: 'b3', kind: 'bomb', x: 2020, timer: 5 },
    { id: 'b4', kind: 'bomb', x: 560, timer: 6 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'tide', amplitude: 40 }, { kind: 'say', text: 'Bombas a la deriva. Una está en tu isla. Tienes seis rondas antes de que te despierte.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 2 }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: ['El Coleccionista ha sembrado bombas entre las islas.', 'Cada una lleva su cuenta atrás. Una bomba bien disparada vale por tres.'],
  hint: 'Dispara a la bomba que esté junto a un artillero: estalla al momento con mucho radio. Aleja a tu equipo de la bomba de tu isla antes de la ronda 6.',
  outro: 'Fuegos artificiales en el mar. Precioso. El Almirante no opina lo mismo.',
};

export const LEVEL_8_5: StoryLevelDef = {
  id: '8-5',
  chapter: 8,
  code: '8-5',
  title: 'El Almirante',
  tagline: 'Salta entre islas, siembra bombas y al final, tsunami.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'rain',
  seed: 850606,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 610], [320, 590], [480, 600], [620, 640]], shore: 80 },
      { points: [[860, 700], [980, 650], [1120, 640], [1260, 670]], shore: 70 },
      { points: [[1480, 690], [1580, 640], [1700, 630], [1800, 660]], shore: 70 },
      { points: [[1960, 640], [2060, 600], [2160, 610], [2240, 640]], shore: 60 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'El Almirante',
    color: '#1E40AF',
    controller: 'ai_lv4',
    ammo: { hydro_pump: Infinity, flamethrower: Infinity, iron_tail: Infinity, thunder: 2, rolling_voltorb: 1 },
    members: [
      { skinId: 'greniworm', name: 'Almirante', x: 1700, hpMul: 2.5, boss: true },
      { skinId: 'psyduworm', name: 'Marinero', x: 1120, hpMul: 0.6 },
      { skinId: 'amphaworm', name: 'Marinero', x: 2100, hpMul: 0.6 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 980, timer: 2, hidden: true },
    { id: 'b2', kind: 'bomb', x: 1580, timer: 2, hidden: true },
    { id: 'b3', kind: 'bomb', x: 460, timer: 3, hidden: true },
  ],
  boss: {
    name: 'El Almirante',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Salta de isla en isla: la próxima está marcada',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'boss_hop', spots: [1120, 1700, 2060, 980] },
        { kind: 'tide', amplitude: 40 },
        { kind: 'say', text: 'El Almirante del Coleccionista. Salta de isla en isla. Planta y Eléctrico le escuecen.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'banner', text: '¡MINADO EL ARCHIPIÉLAGO!', color: DANGER },
        { kind: 'say', text: 'Ha sembrado bombas. Una en tu isla. Revienta las suyas antes de que revienten las tuyas.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'water_rise', perRound: 30, maxLevel: 540 },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡TSUNAMI!', color: SEA },
        { kind: 'say', text: 'Tsunami. Este tipo no sabe perder. Me recuerda a alguien.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Almirante gobierna el archipiélago para el Coleccionista.', 'Apunta adonde va a saltar. Las burbujas te lo chivan.'],
  hint: 'La marca de burbujas indica su próxima isla. En la fase 2, dispara primero a la bomba de tu isla para que no te pille al final de la ronda.',
  outro: 'El Almirante arría su bandera y se une a nosotros. El volcán helado es lo siguiente. Abrígate.',
};

export const CHAPTER_8_LEVELS: readonly StoryLevelDef[] = [LEVEL_8_1, LEVEL_8_2, LEVEL_8_3A, LEVEL_8_3B, LEVEL_8_4, LEVEL_8_5];
