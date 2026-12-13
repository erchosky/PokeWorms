import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 12 · Fragmento Glitch · «Error de lectura». A broken fragment: every few rounds every
 * worm is shuffled to a random spot, and the roulette swaps your arsenal each round.
 * See docs/modo-historia.md §16.
 */

const GLITCH = '#22D3EE';
const DANGER = '#F43F5E';

const BUGS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, shadow_ball: 2, thunder: 2, teleport: 1 } as const;

export const LEVEL_12_1: StoryLevelDef = {
  id: '12-1',
  chapter: 12,
  code: '12-1',
  title: 'Barajados',
  tagline: 'Cada dos rondas todos aparecen en un sitio al azar. Ellos también.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1210101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 660], [880, 630], [1060, 590], [1240, 610],
          [1420, 650], [1600, 620], [1780, 590], [1960, 600], [2140, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Bugs',
    color: '#0891B2',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Bug', x: 1700 },
      { skinId: 'alakaworm', name: 'Bug', x: 1900 },
      { skinId: 'zapworm', name: 'Bug', x: 2080 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 2 },
        { kind: 'say', text: 'Este fragmento está roto de verdad. Cada dos rondas nos baraja a todos. Mira el mapa antes de cada disparo.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: ['Un fragmento con fallos. Las posiciones no duran.', 'El aviso dice cuándo llega el próximo glitch. Prepárate.'],
  hint: 'La ronda anterior al glitch, no te cubras: lo que cuenta es disparar fuerte. Tras el glitch, busca primero a quién tienes más cerca.',
  outro: 'Bugs aplastados. Este fragmento sigue roto, pero por lo menos está limpio.',
};

export const LEVEL_12_2: StoryLevelDef = {
  id: '12-2',
  chapter: 12,
  code: '12-2',
  title: 'Ruleta',
  tagline: 'Cada ronda tu arsenal son tres armas al azar más la Cola Férrea.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1220202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 590], [480, 600], [640, 640], [760, 720]], shore: 80 },
      { points: [[900, 780], [1040, 740], [1200, 730], [1360, 740], [1500, 780]], shore: 70 },
      { points: [[1640, 720], [1760, 620], [1920, 590], [2080, 600], [2200, 630]], shore: 80 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Crupieres',
    color: '#155E75',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'metaworm', name: 'Crupier', x: 1200 },
      { skinId: 'mimiworm', name: 'Crupier', x: 1920 },
      { skinId: 'blaziworm', name: 'Crupier', x: 2080 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'Tu arsenal es una ruleta: cada ronda, tres armas al azar y la Cola Férrea. Improvisa.' },
      ],
    },
  ],
  stars: [{ kind: 'combo', }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['La ruleta de los crupieres de la Arquitecta.', 'No elijas tu arma favorita: elige la mejor de las que te tocan.'],
  hint: 'Mira las tres armas en el aviso de la derecha al empezar tu turno. Las de mucho radio (Voltorb, Súper Pokéball) valen para el islote central lleno de enemigos.',
  outro: 'Has ganado a la ruleta. La casa no siempre gana.',
};

export const LEVEL_12_3A: StoryLevelDef = {
  id: '12-3A',
  chapter: 12,
  code: '12-3A',
  title: 'Pantallazo azul',
  tagline: 'A oscuras y con glitch cada ronda. Nadie sabe dónde está nadie.',
  branch: 'hard',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1230303,
  turnTime: 45,
  darkness: 230,
  terrain: {
    islands: [
      {
        points: [
          [180, 650], [340, 620], [520, 630], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 650], [1600, 630], [1780, 600], [1960, 610], [2140, 650],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Pantallazos',
    color: '#1D4ED8',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Pantallazo', x: 1600 },
      { skinId: 'cerulworm', name: 'Pantallazo', x: 1820 },
      { skinId: 'alakaworm', name: 'Pantallazo', x: 2040 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 1 },
        { kind: 'say', text: 'Pantallazo azul. Apagón y glitch en cada ronda. Si ves un destello, dispara.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: { item: 'focus_sash', label: 'Banda Focus para tu equipo' },
  intro: ['Lo peor de dos mundos: oscuridad y posiciones que cambian cada ronda.', 'Lo único fijo es tu puntería.'],
  hint: 'Tras cada glitch, el aviso de la derecha y los destellos enemigos te dicen dónde están. Los ataques de mucho radio perdonan errores en la oscuridad.',
  outro: 'Reiniciado con éxito. Toma una Banda Focus: aguanta un error fatal. Como este fragmento.',
};

export const LEVEL_12_3B: StoryLevelDef = {
  id: '12-3B',
  chapter: 12,
  code: '12-3B',
  title: 'Depuración',
  tagline: 'Cuatro bugs con forma de efigie. Portales averiados y cinco disparos.',
  branch: 'easy',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1230404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [640, 660]], shore: 70 },
      { points: [[900, 620], [1020, 590], [1140, 600], [1260, 640]], shore: 70 },
      { points: [[1520, 600], [1640, 560], [1780, 560], [1900, 600]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { seed_bomb: 2, hydro_pump: 1, shadow_ball: 1, thunder: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'p1', kind: 'portal', x: 580, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1540, pair: 'p1' },
    { id: 'bug_1', kind: 'effigy', x: 1020 },
    { id: 'bug_2', kind: 'effigy', x: 1080 },
    { id: 'bug_3', kind: 'effigy', x: 1700 },
    { id: 'bug_4', kind: 'effigy', x: 1860 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Depuración: cuatro bugs con la cara de la Arquitecta. El portal te acerca a los dos del fondo.' }] }],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: ['Hora de depurar. Sin enemigos, solo errores que romper.', 'Cinco disparos. Dos bugs están pegados.'],
  hint: 'Rompe los dos bugs pegados del islote central con una Bomba Germen desde tu isla. Cruza el portal para los otros dos.',
  outro: 'Código limpio. Tu equipo descansa. El fragmento… sigue fallando. Es su encanto.',
};

export const LEVEL_12_4: StoryLevelDef = {
  id: '12-4',
  chapter: 12,
  code: '12-4',
  title: 'Partida guardada',
  tagline: 'Aguanta seis rondas con glitch, ruleta y oleadas. Si sobrevives, se guarda la partida.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1240505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 600], [700, 560], [880, 530], [1060, 520], [1240, 530],
          [1420, 560], [1600, 600], [1780, 640], [1960, 660], [2140, 670],
        ],
      },
    ],
  },
  playerSpawns: [880, 960, 1040, 820, 1120, 1180],
  enemies: {
    name: 'Corrupción',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Corrupto', x: 300 },
      { skinId: 'alakaworm', name: 'Corrupto', x: 2100 },
      { skinId: 'zapworm', name: 'Corrupto', x: 250, dormant: 'w2' },
      { skinId: 'cerulworm', name: 'Corrupto', x: 2050, dormant: 'w2' },
      { skinId: 'metaworm', name: 'Corrupto', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 3 },
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'Aguanta seis rondas y el fragmento guarda la partida. Glitch cada tres rondas y ruleta en cada una. Fácil.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Una más. Guardando… no apagues la consola.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 30 }],
  reward: 'none',
  intro: ['Partida guardada… si aguantas.', 'No hace falta vencerlos. Hace falta no caer.'],
  hint: 'Tras cada glitch, agrupad a los vuestros lejos de los enemigos. La Cola Férrea siempre está en la ruleta: úsala para echar a quien se acerque.',
  outro: 'Partida guardada. Ahora a por El Error que causa todo esto.',
};

export const LEVEL_12_5: StoryLevelDef = {
  id: '12-5',
  chapter: 12,
  code: '12-5',
  title: 'El Error',
  tagline: 'Copias corruptas, glitch cada ronda y la ruleta para rematar.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1250606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610],
          [1420, 640], [1600, 620], [1780, 590], [1960, 600], [2140, 630],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'El Error',
    color: '#164E63',
    controller: 'ai_lv4',
    ammo: { shadow_ball: 6, flamethrower: Infinity, iron_tail: Infinity, teleport: 2, thunder: 2 },
    members: [
      { skinId: 'mimiworm', name: 'El Error', x: 1800, hpMul: 2.6, boss: true },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 1600, hpMul: 0.3 },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 2000, hpMul: 0.3 },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 1240, hpMul: 0.3, dormant: 'copias' },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 2100, hpMul: 0.3, dormant: 'copias' },
    ],
  },
  boss: {
    name: 'El Error',
    phase2At: 0.6,
    phase3At: 0.3,
    shield: true,
    shieldLabel: 'Excepción no controlada: solo el Fantasma (Bola Sombra) le afecta',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El Error. Solo el Fantasma le afecta al principio. Sus copias corruptas revientan al caer.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'glitch', every: 1 },
        { kind: 'wake', group: 'copias' },
        { kind: 'banner', text: '¡ERROR FATAL!', color: GLITCH },
        { kind: 'say', text: '¡Glitch en cada ronda y más copias! El fragmento se cae a pedazos.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'darkness', radius: 220 },
        { kind: 'banner', text: '¡PANTALLA NEGRA!', color: DANGER },
        { kind: 'say', text: 'Pantalla negra y tu arsenal en ruleta. Si te toca una Bola Sombra, no la sueltes.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Error es lo que rompe este fragmento.', 'Al principio, solo la Bola Sombra le hace daño. Úsalas bien: tienes pocas.'],
  hint: 'Guarda las Bolas Sombra para el jefe. Las copias tienen poca vida: elimínalas de lejos. En la fase 3 la ruleta decide: aprovecha cada arma de mucho daño.',
  outro: 'El Error se corrige solo… y se une a nosotros. Siguiente: la Fortaleza de la Arquitecta.',
};

export const CHAPTER_12_LEVELS: readonly StoryLevelDef[] = [LEVEL_12_1, LEVEL_12_2, LEVEL_12_3A, LEVEL_12_3B, LEVEL_12_4, LEVEL_12_5];
