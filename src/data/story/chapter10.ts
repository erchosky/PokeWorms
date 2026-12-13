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
  title: 'Galería PSA 10',
  tagline: 'Tus colegas metidos en vitrinas de plástico a oscuras como cromos de especulador.',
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
    { skinId: 'eeveeworm', name: 'El Notario', x: 1240, cageId: 'jaula_2', joinsRoster: false },
    { skinId: 'pikaworm', name: 'El Cartógrafo', x: 1600, cageId: 'jaula_3', joinsRoster: false },
  ],
  enemies: {
    name: 'Tasadores de Élite',
    color: '#6D28D9',
    controller: 'ai_lv3',
    ammo: ELITE,
    members: [
      { skinId: 'metaworm', name: 'Meta el Tasador', x: 1780 },
      { skinId: 'mimiworm', name: 'Mimi el Falso', x: 1960 },
      { skinId: 'alakaworm', name: 'Alaka el Subastas', x: 2120 },
    ],
  },
  props: [
    { id: 'jaula_1', kind: 'cage', x: 880 },
    { id: 'jaula_2', kind: 'cage', x: 1240 },
    { id: 'jaula_3', kind: 'cage', x: 1600 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Bienvenidos a la galería privada del Coleccionista: tiene a nuestros colegas plastificados en vitrinas PSA 10 y con la luz apagada pa ahorrar en Iberdrola.' }] },
    { trigger: { cagesBroken: 3 }, actions: [{ kind: 'say', text: '¡Todos libres! Le acabas de hundir el valor de mercado a su colección. Verás qué berrinche de criptobro le va a dar.' }] },
  ],
  stars: [{ kind: 'free_all_by_round', round: 3 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Por fin en la Cumbre del Tablero. Primera sala: la galería pija donde el Coleccionista expone gusanos como NFTs.',
    'Revienta las vitrinas a oscuras y rescata al equipo antes de que sus tasadores os etiqueten.',
  ],
  hint: 'Las tres vitrinas están en tu camino: cualquier explosión cercana las abre. Además, cada colega liberado ilumina su zona y delata a los tasadores en la oscuridad.',
  outro: 'Galería saqueada y vitrinas hechas añicos. El Coleccionista lo ha visto por las cámaras y se está riendo. Mal rollo.',
};

export const LEVEL_10_2: StoryLevelDef = {
  id: '10-2',
  chapter: 10,
  code: '10-2',
  title: 'Todas las trampas',
  tagline: 'Marea, grietas de lava y viento mentiroso a la vez. El muy copión no inventa ni una.',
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
    name: 'Árbitros Comprados',
    color: '#5B21B6',
    controller: 'ai_lv3',
    ammo: ELITE,
    members: [
      { skinId: 'gardeworm', name: 'Garde la VAR', x: 1240 },
      { skinId: 'metaworm', name: 'Meta el Algoritmo', x: 1900 },
      { skinId: 'rayquaworm', name: 'Rayqua el Fichaje', x: 2080 },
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
        { kind: 'say', text: 'Sus árbitros comprados han activado todas mis viejas trampas a la vez: marea, grietas y viento amañado. Qué tío más rata, ni los derechos de autor me paga.' },
      ],
    },
  ],
  stars: [{ kind: 'eruption_kos', count: 1 }, { kind: 'win_by_round', round: 10 }],
  reward: 'none',
  intro: [
    'El Coleccionista ha copiado todas mis viejas reglas de jefe y las ha juntado como un cryptobro plagiando un whitepaper.',
    'Tú ya sobreviviste a cada una por separado: ahora demuéstrale quién manda en este circo.',
  ],
  hint: 'Revisa los tres avisos (marea, viento y grietas) antes de tirar, y recuerda que el viento miente en la ronda 4. Cruza el islote central solo con marea baja.',
  outro: 'Todas mis reglas superadas de golpe. Joder, casi me emociono… y me siento más viejo que un cartucho de Game Boy.',
};

export const LEVEL_10_3A: StoryLevelDef = {
  id: '10-3A',
  chapter: 10,
  code: '10-3A',
  title: 'La colección entera',
  tagline: 'Siete rondas contra todo su catálogo de cromos vivientes, minas y su pieza legendaria.',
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
    name: 'Catálogo Viviente',
    color: '#4C1D95',
    controller: 'ai_lv4',
    ammo: ELITE,
    members: [
      { skinId: 'scizoworm', name: 'Cromo Scizo', x: 300 },
      { skinId: 'lucaworm', name: 'Cromo Luca', x: 2100 },
      { skinId: 'snorworm', name: 'Edición Snor', x: 250, dormant: 'w2' },
      { skinId: 'gompworm', name: 'Edición Gomp', x: 2150, dormant: 'w2' },
      { skinId: 'mimiworm', name: 'Foil Mimi', x: 400, dormant: 'w3' },
      { skinId: 'sylveworm', name: 'Foil Sylve', x: 2000, dormant: 'w3' },
      { skinId: 'rayquaworm', name: 'Holográfico Rayqua', x: 1900, dormant: 'w4' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 7 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ha abierto las vitrinas y te manda el catálogo entero para salvar su inversión. Siete rondas de aguante, como en las rebajas.' }] },
    { trigger: { round: 2 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'mines_near_player', count: 2 }, { kind: 'say', text: 'Tercera oleada y encima minas en los pies. Qué detallista el especulador de mierda.' }] },
    { trigger: { round: 6 }, actions: [{ kind: 'wake', group: 'w4' }, { kind: 'say', text: '¡Ojo, que saca su carta holográfica rara! Una rondita más y se queda en bancarrota.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 25 }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: [
    'El Coleccionista está sudando tanto que ha soltado toda su cartera de piezas raras a la vez.',
    'No hace falta coleccionarlos tú: aguanta siete rondas de pie y después solo queda el calvo.',
  ],
  hint: 'Agrupa al equipo detrás de la roca dura del centro y empuja ladera abajo a quien suba. Las oleadas entran por ambos flancos en las rondas 2, 4 y 6.',
  outro: 'Siete rondas y su cartera de inversión ha quebrado. Toma un Pañuelo Elección por si te entra canguelo, aunque sé que vas a por él.',
};

export const LEVEL_10_3B: StoryLevelDef = {
  id: '10-3B',
  chapter: 10,
  code: '10-3B',
  title: 'Papeles de Andorra',
  tagline: 'Tres archivos fiscales del Coleccionista unidos por portales, a oscuras y en seis rondas.',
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
    { id: 'doc_2', kind: 'flag', x: 1700, label: 'Caja B' },
    { id: 'doc_3', kind: 'flag', x: 2160, label: 'Escritura del tablero' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Su archivo secreto de chanchullos fiscales. Si pillamos esos tres papeles, sabremos exactamente cómo reventarle el chiringuito.' }] },
    { trigger: { flagsReached: 1 }, actions: [{ kind: 'say', text: 'Inventario: «Pieza 1: Gloomworm, falso autónomo, bandana roja, fuga laboral.» ¡Hijo de puta, qué foto de DNI más mala me ha puesto!' }] },
    { trigger: { flagsReached: 2 }, actions: [{ kind: 'say', text: 'Caja B: pisos turísticos, cartas infladas en subasta y «Nadie me ha ganado jamás en mi tablero». Pues hoy te comes una inspección.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Escritura del tablero: «Quien derrote al dueño en la Cumbre se queda el tablero… o lo rompe.» ¡Bingo, chaval, vamos a darle!' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 0 }],
  reward: 'heal_team',
  intro: [
    'El archivo fiscal del Coleccionista: oscuro, blindado y con más sociedades pantalla que un youtuber en Andorra.',
    'Visita los tres documentos en seis rondas usando los portales y destapamos todo su chiringuito.',
  ],
  hint: 'Reparte el equipo para cubrir cada isla a la vez. Cada par de portales te lleva al siguiente documento; la escritura está en la isla alta de la derecha.',
  outro: 'Chanchullos al descubierto y tu equipo curado del subidón. Con la escritura en mano, toca subir a la Cumbre.',
};

export const LEVEL_10_4: StoryLevelDef = {
  id: '10-4',
  chapter: 10,
  code: '10-4',
  title: 'Rey del tablero',
  tagline: 'Controla el centro cuatro rondas entre gas tóxico, dos bombas y su guardia personal.',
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
    name: 'Seguridad Privada',
    color: '#3B0764',
    controller: 'ai_lv4',
    ammo: ELITE,
    members: [
      { skinId: 'metaworm', name: 'Escolta Meta', x: 1800 },
      { skinId: 'rayquaworm', name: 'Escolta Rayqua', x: 1960 },
      { skinId: 'gardeworm', name: 'Escolta Garde', x: 2100 },
      { skinId: 'mimiworm', name: 'Sicario Mimi', x: 2150, dormant: 'oleada' },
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
        { kind: 'say', text: 'El centro exacto del tablero: quien aguante cuatro rondas aquí, manda. El gas sube por los bordes y esas dos bombas saltan en la ronda 4.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'oleada' }, { kind: 'say', text: 'Le quedan pocos guardaespaldas, pero cobra bien este último. No le dejes entrar al círculo.' }] },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'bomb_kos', count: 1 }],
  reward: 'none',
  intro: [
    'El trono del tablero: un círculo en la cima rodeado de gas tóxico y dos bombas con mecha corta.',
    'Aguanta cuatro rondas dentro sin que pisen tus rivales y le quitamos el último seguro al jefe.',
  ],
  hint: 'Las dos bombas pegadas al círculo revientan al final de la ronda 4: detónalas antes cuando haya guardias cerca o sal del círculo esa ronda para no hacerte papilla.',
  outro: 'El centro es nuestro. Ya solo queda el Coleccionista… y se ha quedado callado como cuando cae el Bitcoin.',
};

export const LEVEL_10_5: StoryLevelDef = {
  id: '10-5',
  chapter: 10,
  code: '10-5',
  title: 'El Coleccionista',
  tagline: 'Clon calvo especulador en vitrina PSA 10. Solo el Fantasma la rompe; luego saca todo su arsenal.',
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
      { skinId: 'torterworm', name: 'Clon de Guardián', x: 1240, hpMul: 0.5, dormant: 'coleccion' },
      { skinId: 'gyaraworm', name: 'Clon de Serpiente', x: 1960, hpMul: 0.5, dormant: 'coleccion' },
      { skinId: 'incineworm', name: 'Clon de Herrero', x: 1600, hpMul: 0.5, dormant: 'coleccion' },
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ahí está el calvo de laboratorio metido a fondo buitre. Su vitrina psíquica PSA 10 solo cede al Fantasma: dale con Bola Sombra y pilla las cajas del suelo.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 230 },
        { kind: 'wake', group: 'coleccion' },
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡APAGÓN Y CLONES DE SU COLECCIÓN!', color: GHOST },
        { kind: 'say', text: '¡Corta la luz, saca copias pirata de nuestros viejos jefes y se cambia el sitio contigo! Qué puto tramposo, y eso que lo aprendió de mí.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 40, maxLevel: 440, damage: 12 },
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡BURBUJA ROTA! GAS, BOMBAS Y VIENTO', color: DANGER },
        { kind: 'say', text: '¡Gas, bombas y viento loco! Ha entrado en pánico como un criptobro en rojo. ¡Sube a las repisas de roca y remátalo ya!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 14 }],
  reward: 'recruit_boss',
  intro: [
    'El Coleccionista: un clon calvo amargado que compró el tablero para especular con todos nosotros.',
    'Rompe su vitrina psíquica con Bola Sombra y haz saltar este negocio de mierda por los aires.',
  ],
  hint: 'Fase 1: solo la Bola Sombra atraviesa su vitrina (coge las cajas del suelo). Fase 2: barre sus clones de lejos y vigila sus cambios de sitio. Fase 3: sube a las repisas de roca para evitar el gas.',
  outro: '¡El tablero estalla en mil fragmentos y somos libres! Espera… ¿quién coño es esa tía en el horizonte recogiendo los pedazos? Mierda: La Arquitecta viene a montar un Tablero 2.0.',
};

export const CHAPTER_10_LEVELS: readonly StoryLevelDef[] = [LEVEL_10_1, LEVEL_10_2, LEVEL_10_3A, LEVEL_10_3B, LEVEL_10_4, LEVEL_10_5];
