import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 10 · Cumbre del Tablero · «El Coleccionista». The real owner of the board. Every room's
 * rule comes back, the cages from the first level return, and the final fight mixes them all.
 * Beating him breaks the board. See docs/modo-historia.md §14.
 */

const DANGER = '#F43F5E';
const GHOST = '#C084FC';

const ELITE = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2, shadow_ball: 2, draco_meteor: 1 } as const;

export const LEVEL_10_1: StoryLevelDef = {
  id: '10-1',
  chapter: 10,
  code: '10-1',
  title: 'La galería',
  tagline: 'Jaulas otra vez, como el primer día. Pero esta vez a oscuras.',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 1010101,
  turnTime: 45,
  darkness: 250,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 600], [520, 610], [700, 650], [880, 680], [1060, 660], [1240, 640],
          [1420, 660], [1600, 640], [1780, 600], [1960, 610], [2140, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  captives: [
    { skinId: 'jigglyworm', name: 'Jigglyworm', x: 880, cageId: 'jaula_1', joinsRoster: false },
    { skinId: 'eeveeworm', name: 'Notario', x: 1240, cageId: 'jaula_2', joinsRoster: false },
    { skinId: 'pikaworm', name: 'Cartógrafo', x: 1600, cageId: 'jaula_3', joinsRoster: false },
  ],
  enemies: {
    name: 'Conservadores',
    color: '#6D28D9',
    controller: 'ai_lv3',
    ammo: ELITE,
    members: [
      { skinId: 'metaworm', name: 'Conservador', x: 1780 },
      { skinId: 'mimiworm', name: 'Conservador', x: 1960 },
      { skinId: 'alakaworm', name: 'Conservador', x: 2120 },
    ],
  },
  props: [
    { id: 'jaula_1', kind: 'cage', x: 880 },
    { id: 'jaula_2', kind: 'cage', x: 1240 },
    { id: 'jaula_3', kind: 'cage', x: 1600 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La galería del Coleccionista. Tiene a nuestros amigos en vitrinas. Como el primer día… pero a oscuras. ¿Te acuerdas de mis jaulas? Éstas son peores.' }] },
    { trigger: { cagesBroken: 3 }, actions: [{ kind: 'say', text: 'Todos fuera. El Coleccionista acaba de perder tres piezas de su colección. Se va a poner insoportable.' }] },
  ],
  stars: [{ kind: 'free_all_by_round', round: 3 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Hemos llegado a la Cumbre del Tablero. Primera sala: su galería.', 'Libera a los nuestros. Los conservadores vigilan en la oscuridad.'],
  hint: 'Las jaulas están en tu camino: ábrelas con cualquier explosión cercana. Los liberados iluminan su zona y te ayudan a ver a los conservadores.',
  outro: 'La galería está vacía. El Coleccionista lo ha visto. Y se ha reído. Eso me preocupa.',
};

export const LEVEL_10_2: StoryLevelDef = {
  id: '10-2',
  chapter: 10,
  code: '10-2',
  title: 'Todas las reglas',
  tagline: 'Marea, grietas y viento anunciado. A la vez.',
  biome: 'viridian_ruins',
  timeOfDay: 'dawn',
  seed: 1020202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 600], [340, 570], [520, 580], [700, 620], [800, 720]], shore: 80 },
      { points: [[960, 860], [1100, 820], [1240, 810], [1380, 830], [1480, 870]], shore: 70 },
      { points: [[1640, 720], [1740, 600], [1900, 570], [2060, 580], [2200, 610]], shore: 80 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  enemies: {
    name: 'Árbitros',
    color: '#5B21B6',
    controller: 'ai_lv3',
    ammo: ELITE,
    members: [
      { skinId: 'gardeworm', name: 'Árbitro', x: 1240 },
      { skinId: 'metaworm', name: 'Árbitro', x: 1900 },
      { skinId: 'rayquaworm', name: 'Árbitro', x: 2080 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 60 },
        { kind: 'wind_cycle', values: [80, -60, 100, -80], lieAtRound: 4 },
        { kind: 'eruptions', count: 2, radius: 55, damage: 26, style: 'lava', nearPlayer: false },
        { kind: 'say', text: 'Sus árbitros aplican todas mis viejas reglas a la vez. Marea, viento mentiroso y grietas. Copión.' },
      ],
    },
  ],
  stars: [{ kind: 'eruption_kos', count: 1 }, { kind: 'win_by_round', round: 10 }],
  reward: 'none',
  intro: ['El Coleccionista ha copiado mis reglas. Todas.', 'Tú ya las conoces. Úsalas mejor que él.'],
  hint: 'Mira los tres avisos (marea, viento y grietas) antes de cada turno. El islote central se inunda con marea alta: cruza solo con marea baja.',
  outro: 'Has superado todas mis reglas juntas. Me siento orgulloso. Y viejo.',
};

export const LEVEL_10_3A: StoryLevelDef = {
  id: '10-3A',
  chapter: 10,
  code: '10-3A',
  title: 'La última oleada',
  tagline: 'Aguanta siete rondas contra todo lo que le queda al Coleccionista.',
  branch: 'hard',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 1030303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 720], [340, 690], [520, 640], [700, 570], [880, 520], [1060, 500], [1200, 490],
          [1340, 500], [1520, 520], [1700, 570], [1880, 640], [2060, 690], [2200, 720],
        ],
      },
    ],
    rocks: [{ x: 1200, y: 540, r: 42 }],
  },
  playerSpawns: [1060, 1140, 1260, 1000, 1340, 1400],
  enemies: {
    name: 'Colección viviente',
    color: '#4C1D95',
    controller: 'ai_lv4',
    ammo: ELITE,
    members: [
      { skinId: 'scizoworm', name: 'Pieza', x: 300 },
      { skinId: 'lucaworm', name: 'Pieza', x: 2100 },
      { skinId: 'snorworm', name: 'Pieza', x: 250, dormant: 'w2' },
      { skinId: 'gompworm', name: 'Pieza', x: 2150, dormant: 'w2' },
      { skinId: 'mimiworm', name: 'Pieza', x: 400, dormant: 'w3' },
      { skinId: 'sylveworm', name: 'Pieza', x: 2000, dormant: 'w3' },
      { skinId: 'rayquaworm', name: 'Pieza rara', x: 1900, dormant: 'w4' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 7 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Toda su colección viene a por nosotros. Siete rondas. Lo hemos hecho antes. Más o menos.' }] },
    { trigger: { round: 2 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'mines_near_player', count: 2 }, { kind: 'say', text: 'Ahora también minas. Qué detallista.' }] },
    { trigger: { round: 6 }, actions: [{ kind: 'wake', group: 'w4' }, { kind: 'say', text: 'Su pieza rara. Una ronda más.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 25 }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: ['La última oleada. Después solo queda él.', 'No hace falta ganar: aguanta siete rondas.'],
  hint: 'Agrupad al equipo detrás de la roca dura del centro y empujad a los que suban por las laderas. Las oleadas llegan por los dos lados en las rondas 2, 4 y 6.',
  outro: 'Siete rondas. Su colección está rota. Un Pañuelo Elección, por si quieres huir. No vas a querer.',
};

export const LEVEL_10_3B: StoryLevelDef = {
  id: '10-3B',
  chapter: 10,
  code: '10-3B',
  title: 'El archivo secreto',
  tagline: 'Tres documentos del Coleccionista unidos por portales, a oscuras.',
  branch: 'easy',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 1030404,
  turnTime: 60,
  untimed: true,
  darkness: 300,
  terrain: {
    islands: [
      { points: [[180, 640], [340, 620], [500, 630], [660, 660]], shore: 70 },
      { points: [[900, 560], [1020, 530], [1140, 540], [1260, 570]], shore: 70 },
      { points: [[1520, 700], [1640, 680], [1760, 690], [1880, 720]], shore: 70 },
      { points: [[2040, 480], [2120, 450], [2220, 470]], shore: 60 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: 2, rock_girder: 1 },
  initialWind: 0,
  roundLimit: 6,
  props: [
    { id: 'p1', kind: 'portal', x: 600, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 940, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 1220, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1560, pair: 'p3' },
    { id: 'p5', kind: 'portal', x: 1840, pair: 'p6' },
    { id: 'p6', kind: 'portal', x: 2080, pair: 'p5' },
    { id: 'doc_1', kind: 'flag', x: 1080, label: 'Inventario' },
    { id: 'doc_2', kind: 'flag', x: 1700, label: 'Diario' },
    { id: 'doc_3', kind: 'flag', x: 2160, label: 'Escritura del tablero' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Su archivo secreto. Si leemos sus papeles, sabremos cómo romper el tablero.' }] },
    { trigger: { flagsReached: 1 }, actions: [{ kind: 'say', text: 'Inventario: «Pieza 1: Gloomworm, gusano planta, bandana roja. Estado: fugado.» Qué foto más mala me han sacado.' }] },
    { trigger: { flagsReached: 2 }, actions: [{ kind: 'say', text: 'Diario: «Nadie ha ganado nunca dos veces seguidas en mi tablero.» Pues prepárate.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Escritura: «El tablero pertenece a quien venza a su dueño en la Cumbre.» O sea, a ti. En breve.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 0 }],
  reward: 'heal_team',
  intro: ['El archivo del Coleccionista. Oscuro, ordenado y lleno de secretos.', 'Tres documentos en tres islas. Los portales los unen.'],
  hint: 'Reparte el equipo: un gusano por documento. Cada pareja de portales lleva a la isla siguiente; el último documento está en la isla alta de la derecha.',
  outro: 'Ya sabemos cómo romper el tablero. El archivo cura a tu equipo. La Cumbre nos espera.',
};

export const LEVEL_10_4: StoryLevelDef = {
  id: '10-4',
  chapter: 10,
  code: '10-4',
  title: 'Rey del tablero',
  tagline: 'Controla el centro del tablero cuatro rondas. Gas, bombas y la colección en contra.',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  seed: 1040505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 760], [340, 730], [520, 680], [700, 620], [880, 560], [1060, 520], [1200, 510],
          [1340, 520], [1520, 560], [1700, 620], [1880, 680], [2060, 730], [2200, 760],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Guardia de la Cumbre',
    color: '#3B0764',
    controller: 'ai_lv4',
    ammo: ELITE,
    members: [
      { skinId: 'metaworm', name: 'Guardia', x: 1800 },
      { skinId: 'rayquaworm', name: 'Guardia', x: 1960 },
      { skinId: 'gardeworm', name: 'Guardia', x: 2100 },
      { skinId: 'mimiworm', name: 'Refuerzo', x: 2150, dormant: 'oleada' },
    ],
  },
  props: [
    { id: 'centro', kind: 'zone', x: 1200 },
    { id: 'b1', kind: 'bomb', x: 960, timer: 4 },
    { id: 'b2', kind: 'bomb', x: 1440, timer: 4 },
  ],
  objectives: [{ kind: 'hold_zone', rounds: 4 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 40, maxLevel: 540, damage: 10 },
        { kind: 'say', text: 'El centro del tablero. Quien lo controle cuatro rondas, lo controla todo. El gas sube desde los bordes y hay dos bombas al lado.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'oleada' }, { kind: 'say', text: 'Le quedan pocos. Pero los que le quedan son buenos.' }] },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'bomb_kos', count: 1 }],
  reward: 'none',
  intro: ['El centro del tablero. Un círculo en la cima.', 'Cuatro rondas dentro sin rivales. Y dos bombas que estallan en la ronda 4.'],
  hint: 'Las bombas junto al círculo estallan al final de la ronda 4: o las detonas antes cuando haya guardias cerca, o sacas a tu equipo del círculo esa ronda.',
  outro: 'El centro es tuyo. Solo queda él. Y está muy, muy callado.',
};

export const LEVEL_10_5: StoryLevelDef = {
  id: '10-5',
  chapter: 10,
  code: '10-5',
  title: 'El Coleccionista',
  tagline: 'El dueño del tablero. Escudo que solo cede al Fantasma, su colección y todos los trucos.',
  biome: 'viridian_ruins',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 1050606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 620], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
    platforms: [
      { x: 880, y: 470, w: 160, h: 20, rock: true },
      { x: 1600, y: 470, w: 160, h: 20, rock: true },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'El Coleccionista',
    color: '#2E1065',
    controller: 'ai_lv5',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, shadow_ball: 4, thunder: 2, teleport: 2, hyper_beam: 1 },
    members: [
      { skinId: 'mewtworm', name: 'El Coleccionista', x: 1800, hpMul: 3, boss: true },
      { skinId: 'torterworm', name: 'Copia de Guardián', x: 1240, hpMul: 0.5, dormant: 'coleccion' },
      { skinId: 'gyaraworm', name: 'Copia de Serpiente', x: 1960, hpMul: 0.5, dormant: 'coleccion' },
      { skinId: 'incineworm', name: 'Copia de Herrero', x: 1600, hpMul: 0.5, dormant: 'coleccion' },
    ],
  },
  crates: [
    { x: 880, kind: 'ammo', weaponId: 'shadow_ball' },
    { x: 1420, kind: 'ammo', weaponId: 'shadow_ball' },
  ],
  props: [
    { id: 'b1', kind: 'bomb', x: 700, timer: 2, hidden: true },
    { id: 'b2', kind: 'bomb', x: 1240, timer: 3, hidden: true },
    { id: 'b3', kind: 'bomb', x: 1960, timer: 2, hidden: true },
  ],
  boss: {
    name: 'El Coleccionista',
    phase2At: 0.66,
    phase3At: 0.33,
    shield: true,
    shieldLabel: 'Vitrina psíquica: solo el Fantasma (Bola Sombra) la atraviesa',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ahí lo tienes. El Coleccionista. Su vitrina psíquica solo cede al Fantasma: Bola Sombra. Hay dos cajas con más en el campo.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 230 },
        { kind: 'wake', group: 'coleccion' },
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡SU COLECCIÓN DESPIERTA!', color: GHOST },
        { kind: 'say', text: 'Apaga las luces y saca copias de nuestros guardianes. Y se cambia de sitio con los tuyos. Tramposo. Lo aprendió de mí.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 40, maxLevel: 440, damage: 12 },
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡TODO O NADA!', color: DANGER },
        { kind: 'say', text: 'Gas, bombas y viento loco. Está desesperado. Un empujón más y el tablero es nuestro. ¡Sube a las repisas!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 14 }],
  reward: 'recruit_boss',
  intro: ['El Coleccionista. Dueño del tablero, de las salas y de mí durante demasiado tiempo.', 'Si cae, el tablero se rompe. De verdad, esta vez.'],
  hint: 'Fase 1: solo la Bola Sombra le hace daño (coge las cajas del campo). Fase 2: elimina las copias de lejos y vigila con quién se cambia. Fase 3: sube a las repisas de roca para librarte del gas y detona las bombas cerca de él.',
  outro: 'El tablero se rompe. Las salas se abren. Somos libres. Gracias, gusano. Ha sido… el mejor juego de mi vida.',
};

export const CHAPTER_10_LEVELS: readonly StoryLevelDef[] = [LEVEL_10_1, LEVEL_10_2, LEVEL_10_3A, LEVEL_10_3B, LEVEL_10_4, LEVEL_10_5];
