import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 16 · Plató de Audiciones · «Audiciones». Arc IV: a TV producer, the Presenter, invites
 * the worms who broke the board to a live contest… that is one more trap. Gloomworm comments live.
 * The room's rule: the applause meter. You win by putting on a show (damage, super-effective hits,
 * KOs, ring-outs, combos), not only by clearing the stage. See docs/modo-historia.md §20.
 */

const DANGER = '#F43F5E';
const SHOW = '#FACC15';

const CONTESTANTS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 1 } as const;

export const LEVEL_16_1: StoryLevelDef = {
  id: '16-1',
  chapter: 16,
  code: '16-1',
  title: 'Primera audición',
  tagline: 'Llena el aplausómetro de la telebasura. Los súper eficaces y los KO dan audiencia.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  weather: 'sun',
  seed: 1610101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 590], [1240, 600],
          [1420, 630], [1600, 610], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Triunfitos de Plató',
    color: '#DB2777',
    controller: 'ai_lv2',
    ammo: CONTESTANTS,
    members: [
      { skinId: 'ludicoworm', name: 'Ludico el Fumao', x: 1700 },
      { skinId: 'psyduworm', name: 'Psydu de Resaca', x: 1900 },
      { skinId: 'eeveeworm', name: 'Eevee el Casting', x: 2080 },
    ],
  },
  objectives: [{ kind: 'hype', amount: 200 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Buenas noches, España! Soy Gloomworm en la cabina con un cubata de garrafón. Aquí no vale ganar soso: revienta el aplausómetro.' }] },
    { trigger: { hype: 100 }, actions: [{ kind: 'say', text: '¡El público de la grada está más subido que tras tres Caramelos Raros caducados! Mete un súper eficaz y rompemos el share.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 6 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Íbamos de cabeza a Benidorm y nos ha cazado una productora de telebasura pa un concurso amañado en directo.',
    'Sube el aplausómetro a 200 a base de combos, KO y súper eficaces; si te dan, la audiencia cambia de canal.',
  ],
  hint: 'Tira con ventaja de tipo: suma un 60 % más de aplausos. Mandar a un concursante al agua da más audiencia que un KO normal.',
  outro: '¡Casting pasado con récord de share! La Presentadora sonríe desde realización con los ojos como platos… mala señal.',
};

export const LEVEL_16_2: StoryLevelDef = {
  id: '16-2',
  chapter: 16,
  code: '16-2',
  title: 'Número de riesgo',
  tagline: 'Humor Amarillo sin seguro médico: el público quiere chapuzones y te lanza regalos.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1620202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[200, 600], [340, 580], [500, 590], [640, 630]], shore: 70 },
      { points: [[880, 720], [1000, 690], [1140, 680], [1280, 700], [1400, 740]], shore: 70 },
      { points: [[1640, 620], [1760, 590], [1920, 580], [2080, 600], [2200, 630]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 250, 560, 600],
  enemies: {
    name: 'Especialistas sin Seguro',
    color: '#BE185D',
    controller: 'ai_lv3',
    ammo: CONTESTANTS,
    members: [
      { skinId: 'blaziworm', name: 'Pollo Acróbata', x: 1140 },
      { skinId: 'zapworm', name: 'Zap el Calambres', x: 1880 },
      { skinId: 'amphaworm', name: 'Ampha el Focos', x: 2060 },
    ],
  },
  objectives: [{ kind: 'hype', amount: 250 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Número de riesgo sin prevención laboral: islotes minúsculos y piscina abajo. Tira a uno al agua y el público se vuelve loco.' }] },
    { trigger: { hype: 100 }, actions: [{ kind: 'gift_crate', crate: 'medkit' }, { kind: 'say', text: '¡La grada te tira un botiquín de ibuprofeno de 800! Aprovéchalo, que hoy te quieren.' }] },
    { trigger: { hype: 180 }, actions: [{ kind: 'gift_crate', crate: 'ammo', weaponId: 'super_pokeball' }, { kind: 'say', text: '¡Un fan pasado de rosca te lanza una Súper Pokéball! Hazla brillar en prime time.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Puro Humor Amarillo patrocinado por un chiringuito dudoso: la grada solo quiere ver a alguien ahogarse.',
    'Cuanto más subas el aplausómetro, más cajas te llueven desde el público.',
  ],
  hint: 'Empuja al acróbata del islote central al mar: un KO por agua suma 55 puntos de golpe. Las cajas regaladas caen junto a los tuyos.',
  outro: '¡Ovación de gala y tres ambulancias esperando fuera! Así se hace televisión de calidad.',
};

export const LEVEL_16_3A: StoryLevelDef = {
  id: '16-3A',
  chapter: 16,
  code: '16-3A',
  title: 'El jurado enchufao',
  tagline: 'Trescientos cincuenta de audiencia con turnos de veinte segundos y tongo descarado.',
  branch: 'hard',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  seed: 1630303,
  turnTime: 45,
  turnTimeCap: 20,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 600], [520, 610], [700, 650], [880, 680], [1060, 690], [1240, 680],
          [1420, 650], [1600, 610], [1780, 590], [1960, 600], [2140, 630],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Enchufados del Jurado',
    color: '#9D174D',
    controller: 'ai_lv3',
    ammo: CONTESTANTS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Diva', x: 1600 },
      { skinId: 'scizoworm', name: 'Scizo el Guapo', x: 1800 },
      { skinId: 'blaziworm', name: 'Pollo de Gala', x: 2000 },
      { skinId: 'zapworm', name: 'Sobrino del Jefe', x: 2120, dormant: 'enchufe' },
    ],
  },
  objectives: [{ kind: 'hype', amount: 350 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El jurado va aceleradísimo tras pasar por el camerino VIP: veinte segundos por turno y sus favoritos con carta blanca.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'enchufe' }, { kind: 'say', text: '¡Anda, el sobrino del productor! Otro enchufao que entra sin hacer cola, qué sorpresa en este país.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 8 }],
  reward: { item: 'life_orb', label: 'Vidasfera para tu equipo' },
  intro: [
    'El jurado más snob de la tele española: se creen la élite y llevan tres días sin dormir en el camerino.',
    'Veinte segundos por turno para callarles la boca y llegar a 350 puntos.',
  ],
  hint: 'Con solo 20 segundos decide el arma antes de tu turno. Los combos elementales meten +30 de golpe en el aplausómetro.',
  outro: '¡Hasta el enchufado te aplaude de pie! Toma una Vidasfera requisada del camerino VIP.',
};

export const LEVEL_16_3B: StoryLevelDef = {
  id: '16-3B',
  chapter: 16,
  code: '16-3B',
  title: 'Ensayo general',
  tagline: 'Cuatro maniquíes de cartón piedra y cinco tiros. Cámaras apagadas, cero estrés.',
  branch: 'easy',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1630404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  terrain: {
    islands: [{ points: [[180, 640], [340, 620], [520, 630], [700, 660], [900, 690], [1100, 700], [1300, 690], [1500, 650], [1700, 610], [1900, 600], [2100, 620]] }],
    platforms: [{ x: 1500, y: 520, w: 150, h: 20 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { seed_bomb: 2, hydro_pump: 1, shadow_ball: 1, thunder: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'maniqui_1', kind: 'effigy', x: 1060 },
    { id: 'maniqui_2', kind: 'effigy', x: 1125 },
    { id: 'maniqui_3', kind: 'effigy', x: 1500, fromY: 460 },
    { id: 'maniqui_4', kind: 'effigy', x: 1900 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ensayo a puerta cerrada: cuatro maniquíes con el careto de la Presentadora. Rómpelos en paz mientras los técnicos fuman fuera.' }] }],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: [
    'Sin cámaras, sin público y sin gritos de realización: cuatro maniquíes y cinco disparos contados.',
    'Dos están pegaditos para ahorrarte pólvora y luego al camerino a curarte.',
  ],
  hint: 'Una Bomba Germen entre los dos maniquíes pegados liquida ambos de un tiro. El Trueno cae desde arriba: clavado para el de la repisa.',
  outro: 'Ensayo niquelado y barra libre de agua mineral en el camerino. Equipo curado a tope.',
};

export const LEVEL_16_4: StoryLevelDef = {
  id: '16-4',
  chapter: 16,
  code: '16-4',
  title: 'Gala de nominación',
  tagline: 'Tongo telefónico en directo: en la ronda 4, guionazo y todos a 40 PV.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 1640505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 570], [520, 580], [700, 620], [880, 650], [1060, 640], [1240, 610],
          [1420, 630], [1600, 650], [1780, 620], [1960, 590], [2140, 600],
        ],
      },
    ],
    platforms: [{ x: 1240, y: 470, w: 180, h: 22 }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Nominados de Sálvame',
    color: '#C026D3',
    controller: 'ai_lv3',
    ammo: CONTESTANTS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Pija', x: 1600 },
      { skinId: 'lucaworm', name: 'Luca el Drama', x: 1800 },
      { skinId: 'psyduworm', name: 'Psydu el Tongo', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Gala de nominaciones con SMS a 1,80 € más IVA: el público vota y la Presentadora hace el tongo que le da la gana.' }] },
    {
      trigger: { round: 4 },
      actions: [
        { kind: 'set_hp_all', hp: 40 },
        { kind: 'banner', text: '¡GIRO DE GUION: TODOS A 40 PV!', color: DANGER },
        { kind: 'say', text: '¡GUIONAZO DE REALIZACIÓN! Todos a 40 de vida pa dar morbo. Lo de antes no vale ni pa limpiarse.' },
      ],
    },
    { trigger: { hype: 150 }, actions: [{ kind: 'gift_crate', crate: 'medkit' }, { kind: 'say', text: 'Un espectador trasnochado te manda un botiquín. Guárdalo pa después del guionazo.' }] },
  ],
  stars: [{ kind: 'hype', amount: 200 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Gala de expulsión más amañada que las llamadas de madrugada: aquí todo vale por dos décimas de share.',
    'En la ronda 4 igualan la vida de todos a 40 PV por la cara. Que no te pille vendido.',
  ],
  hint: 'Antes de la ronda 4 no te obsesiones con la vida: colócate bien y suma aplausos. Tras el giro a 40 PV, el que pega primero remata.',
  outro: '¡Nominados expulsados a la calle con su maletita de cartón! Ahora baja El Jurado en persona.',
};

export const LEVEL_16_5: StoryLevelDef = {
  id: '16-5',
  chapter: 16,
  code: '16-5',
  title: 'El Jurado',
  tagline: 'Alakaworm con 5.000 de IQ, cucharas y el camerino lleno de polvos de Ruta 5.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 1650606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610],
          [1420, 640], [1600, 610], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'El Jurado',
    color: '#831843',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, shadow_ball: 2, thunder: 2, teleport: 2, seed_bomb: Infinity },
    members: [
      { skinId: 'alakaworm', name: 'El Jurado', x: 1800, hpMul: 2.6, boss: true },
      { skinId: 'eeveeworm', name: 'Becario sin Sueldo', x: 1600, hpMul: 0.7 },
      { skinId: 'psyduworm', name: 'Becario con Jaqueca', x: 2000, hpMul: 0.7 },
    ],
  },
  boss: {
    name: 'El Jurado',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Inmune hasta que el aplausómetro llegue a 150',
    hypeGate: 150,
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Alakaworm, El Jurado: lleva cuatro cafés cargados y un ego del tamaño de su cabezón. Sin 150 de aplausos ni se inmuta: dale primero a sus becarios.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'turn_time', seconds: 20 },
        { kind: 'mines_near_player', count: 2 },
        { kind: 'banner', text: '¡TURNOS EXPRÉS!', color: SHOW },
        { kind: 'say', text: '¡Le ha dado el bajón al jurado! Turnos de veinte segundos y minas en el plató pa que no respires.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'wild_wind' },
        { kind: 'gift_crate', crate: 'medkit' },
        { kind: 'banner', text: '¡VEREDICTO FINAL!', color: DANGER },
        { kind: 'say', text: 'Veredicto final con vendaval desatado. La grada te lanza un botiquín porque el cabezón les cae fatal.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'hype', amount: 400 }],
  reward: 'recruit_boss',
  intro: [
    'El Jurado decide quién cobra y quién se va al paro mientras dobla cucharas del catering.',
    'Gánate al público (150 de aplausómetro) zurrando a sus becarios o tus tiros le rebotarán.',
  ],
  hint: 'Sube el aplausómetro a 150 con sus becarios (súper eficaces y caídas al mar). Antes de 150 no desperdicies munición buena en el jefe.',
  outro: '¡El Jurado rompe el botón dorado y ficha por tu banda! Siguiente barbaridad: la Gran Carrera del plató.',
};

export const CHAPTER_16_LEVELS: readonly StoryLevelDef[] = [LEVEL_16_1, LEVEL_16_2, LEVEL_16_3A, LEVEL_16_3B, LEVEL_16_4, LEVEL_16_5];
