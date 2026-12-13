import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 15 · Taller de la Arquitecta · «Planos». The Architect rebuilds the board in her
 * workshop inside the volcano. Every new rule of chapters 11-14 comes back, and the final fight
 * mixes weightlessness, glitches, turrets, erosion, gas and the roulette.
 * See docs/modo-historia.md §19.
 */

const DANGER = '#F43F5E';
const SKY = '#A5B4FC';

const WORKSHOP = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2, rolling_voltorb: 1 } as const;

export const LEVEL_15_1: StoryLevelDef = {
  id: '15-1',
  chapter: 15,
  code: '15-1',
  title: 'Los planos',
  tagline: 'Tres planos con sobrecoste en un estudio sin peso y vigilado por torretas.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1510101,
  turnTime: 45,
  gravity: 0.55,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 620], [880, 580], [1060, 560], [1240, 580],
          [1420, 620], [1600, 600], [1780, 560], [1960, 540], [2140, 560],
        ],
      },
    ],
    platforms: [{ x: 1060, y: 400, w: 160, h: 24, rock: true }, { x: 1780, y: 380, w: 160, h: 24, rock: true }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Delineantes en Prácticas',
    color: '#B91C1C',
    controller: 'ai_lv3',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Becario CAD', x: 1600 },
      { skinId: 'blaziworm', name: 'Pollo de Maquetas', x: 2100 },
    ],
  },
  props: [
    { id: 'plano_1', kind: 'flag', x: 880, label: 'Plano: salas' },
    { id: 'plano_2', kind: 'flag', x: 1060, fromY: 340, label: 'Plano: reglas' },
    { id: 'plano_3', kind: 'flag', x: 1780, fromY: 320, label: 'Plano: dueño' },
    { id: 't1', kind: 'turret', x: 1420 },
    { id: 't2', kind: 'turret', x: 1960 },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El estudio de la Arquitecta: aquí diseñó hasta las facturas falsas del aeropuerto fantasma. Lee sus tres planos aprovechando que casi no pesas.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Letra pequeña del último plano: «Quien acabe el Tablero 2.0 se queda los derechos y el chiringuito.» Ni de coña, hoy le cerramos la obra.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 5 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Llegamos al último capítulo: el taller volcánico de la Arquitecta. Huele a azufre, café rancio y sobrecoste de obra pública.',
    'Roba los tres planos (dos están en las repisas altas) usando la baja gravedad.',
  ],
  hint: 'Con poca gravedad llegas de un salto desde la ladera a las repisas de roca. Tira una torreta antes de subir pa que no te fría arriba.',
  outro: 'Planos fusilados. Ya sabemos qué maquetas está montando; ahora vamos a pasar la apisonadora.',
};

export const LEVEL_15_2: StoryLevelDef = {
  id: '15-2',
  chapter: 15,
  code: '15-2',
  title: 'Piezas del tablero',
  tagline: 'Revienta las maquetas del Tablero 2.0 con la tragaperras de armas.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1520202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 660], [1060, 640], [1240, 610],
          [1420, 630], [1600, 660], [1780, 630], [1960, 600], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Cuadrilla de Montaje',
    color: '#991B1B',
    controller: 'ai_lv3',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Encargado Meta', x: 1600 },
      { skinId: 'scizoworm', name: 'Radial Scizo', x: 1820 },
      { skinId: 'blaziworm', name: 'Soldador Pollo', x: 2060 },
    ],
  },
  props: [
    { id: 'pieza_1', kind: 'bellows', x: 1060, hp: 40 },
    { id: 'pieza_2', kind: 'bellows', x: 1420, hp: 40 },
    { id: 'pieza_3', kind: 'bellows', x: 1960, hp: 40 },
  ],
  objectives: [{ kind: 'destroy_kind', prop: 'bellows', label: 'Revienta las piezas del tablero' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'Esas tres máquinas están montando el Tablero 2.0 sin permiso de obra. Reviéntalas antes de la ronda 5 con lo que escupa la ruleta.' },
      ],
    },
    {
      trigger: { round: 5 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 25, text: 'Montaje' },
        { kind: 'banner', text: '¡LAS PIEZAS ENCAJAN AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: '¡Ojo, que si queda una pieza en pie al final de la ronda pega un petardazo pa todos! A correr.' },
      ],
    },
  ],
  stars: [{ kind: 'props_before_round', prop: 'bellows', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Tres módulos de Ikea gigante montando el tablero nuevo. Y falta la llave Allen.',
    'Reviéntalos con la ruleta antes de que encajen y nos dejen tiesos.',
  ],
  hint: 'Cada pieza aguanta unos 40 de daño. Si te sale Voltorb o Súper Pokéball en la ruleta, límpialas junto a la cuadrilla.',
  outro: 'Maquetas hechas serrín. La Arquitecta va a tener que pedir otra prórroga de cuatro años.',
};

export const LEVEL_15_3A: StoryLevelDef = {
  id: '15-3A',
  chapter: 15,
  code: '15-3A',
  title: 'Prueba de carga',
  tagline: 'Gravedad de siesta tras fabada, grietas de lava y siete rondas de oleadas.',
  branch: 'hard',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1530303,
  turnTime: 45,
  gravity: 1.5,
  terrain: {
    islands: [
      {
        points: [
          [180, 700], [340, 680], [520, 640], [700, 590], [880, 550], [1060, 530], [1200, 520],
          [1340, 530], [1520, 550], [1700, 590], [1880, 640], [2060, 680], [2220, 700],
        ],
      },
    ],
  },
  playerSpawns: [1060, 1140, 1220, 1000, 1300, 1360],
  enemies: {
    name: 'Inspectores de Carga',
    color: '#7F1D1D',
    controller: 'ai_lv4',
    ammo: WORKSHOP,
    members: [
      { skinId: 'snorworm', name: 'Peso Pesado', x: 300 },
      { skinId: 'onixworm', name: 'Pedrusco Test', x: 2100 },
      { skinId: 'metaworm', name: 'Inspector Meta', x: 400, dormant: 'w2' },
      { skinId: 'scizoworm', name: 'Inspector Pinza', x: 2000, dormant: 'w2' },
      { skinId: 'rayquaworm', name: 'Capataz Ozono', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 7 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 55, damage: 24, style: 'lava', nearPlayer: true },
        { kind: 'say', text: 'Prueba de carga ilegal contigo de conejillo de Indias: pesas como una paella pa diez, hay grietas de lava y siete rondas de hostias.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 6 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Ha bajado hasta Rayquaworm de la capa de ozono. Aguanta una ronda y le pasamos la factura.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'eruption_kos', count: 1 }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: [
    'La Arquitecta comprueba si el forjado aguanta usando a tu equipo de sacos de cemento.',
    'Pesas una barbaridad: olvídate de saltar lejos y céntrate en esquivar las grietas.',
  ],
  hint: 'Con gravedad aplastante nadie sale volando: pelea de desgaste. Sal de las grietas al acabar tu turno y haz que se las coman los inspectores.',
  outro: 'Prueba de carga aprobada con nota y Pañuelo Elección gratis. La Arquitecta está rabiando.',
};

export const LEVEL_15_3B: StoryLevelDef = {
  id: '15-3B',
  chapter: 15,
  code: '15-3B',
  title: 'Inspección ITV',
  tagline: 'Tres campanas de auditoría entre portales y sin peso. Tócalas en orden.',
  branch: 'easy',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1530404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  gravity: 0.5,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [620, 660]], shore: 70 },
      { points: [[900, 600], [1020, 570], [1140, 580], [1260, 610]], shore: 70 },
      { points: [[1560, 560], [1680, 520], [1820, 520], [1940, 560]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1200, pair: 'p1' },
    { id: 'c1', kind: 'bell', x: 1760, order: 1 },
    { id: 'c2', kind: 'bell', x: 1020, order: 2 },
    { id: 'c3', kind: 'bell', x: 400, order: 3 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Toca pasar la ITV del taller sin sobornar al técnico: dale a las campanas en orden. La 1 está al fondo y la 3 a tu espalda.' }] }],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 4 }],
  reward: 'heal_team',
  intro: [
    'Inspección técnica antes del combate final: tres campanas, seis tiros y cero enemigos.',
    'Sigue el orden numérico si no quieres empezar de cero como un trámite en el Ayuntamiento.',
  ],
  hint: 'Cruza el portal para ponerte a tiro de la 1 al fondo. Desde la isla central das a la 2 y luego vuelves a rematar la 3 en tu salida.',
  outro: 'Pegatina de la ITV puesta y equipo curado hasta las trancas. Ya huele a traca final.',
};

export const LEVEL_15_4: StoryLevelDef = {
  id: '15-4',
  chapter: 15,
  code: '15-4',
  title: 'El tablero se recompone',
  tagline: 'Okupa el núcleo cuatro rondas con gas, torretas y glitch para tumbarle la obra.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1540505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 720], [340, 690], [520, 640], [700, 590], [880, 550], [1060, 520], [1200, 510],
          [1340, 520], [1520, 550], [1700, 590], [1880, 640], [2060, 690], [2220, 720],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Directivos del Núcleo',
    color: '#7F1D1D',
    controller: 'ai_lv4',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Director de Obra', x: 1800 },
      { skinId: 'rayquaworm', name: 'Rayqua el Jefe', x: 1960 },
      { skinId: 'snorworm', name: 'Snor el Aval', x: 2100 },
    ],
  },
  props: [
    { id: 'nucleo', kind: 'zone', x: 1200 },
    { id: 't1', kind: 'turret', x: 900 },
    { id: 't2', kind: 'turret', x: 1500 },
  ],
  objectives: [{ kind: 'hold_zone', rounds: 4 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 560, damage: 10 },
        { kind: 'glitch', every: 3 },
        { kind: 'say', text: 'El corazón del Tablero 2.0: cuatro rondas dentro y le paralizamos la licencia de obra. Ojo al gas, las torretas y el glitch cada tres rondas.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: [
    'El núcleo donde se está ensamblando su obra faraónica. Si lo controlas cuatro rondas, se le cae el chiringuito.',
    'Gas, torretas y glitch cada tres turnos: el pack completo de chapuza.',
  ],
  hint: 'Como el glitch os baraja cada tres rondas, reparte varios gusanos cerca del núcleo para volver rápido. Tumba una torreta para respirar.',
  outro: '¡Núcleo reventado! La Arquitecta ha tirado la tablet al suelo y baja ella en persona. ¡A por el cierre, tronco!',
};

export const LEVEL_15_5: StoryLevelDef = {
  id: '15-5',
  chapter: 15,
  code: '15-5',
  title: 'La Arquitecta',
  tagline: 'Metaworm con cuatro cerebros, andamiaje sin homologar y todas sus chapuzas a la vez.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1550606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 610], [1780, 570], [1960, 580], [2140, 620],
        ],
      },
    ],
    platforms: [
      { x: 880, y: 450, w: 160, h: 22, rock: true },
      { x: 1420, y: 450, w: 160, h: 22, rock: true },
      { x: 1960, y: 420, w: 160, h: 22, rock: true },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'La Arquitecta',
    color: '#450A0A',
    controller: 'ai_lv5',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, thunder: 2, shadow_ball: 3, rolling_voltorb: 2, hyper_beam: 1, teleport: 2 },
    members: [
      { skinId: 'metaworm', name: 'La Arquitecta', x: 1780, hpMul: 3, boss: true },
      { skinId: 'rayquaworm', name: 'Capataz Rayqua', x: 2080, hpMul: 0.6 },
      { skinId: 'flygaworm', name: 'Copia Equilibrista', x: 1240, hpMul: 0.5, dormant: 'copias' },
      { skinId: 'mimiworm', name: 'Copia del Error', x: 1600, hpMul: 0.5, dormant: 'copias' },
      { skinId: 'cerulworm', name: 'Copia de la Grieta', x: 2000, hpMul: 0.5, dormant: 'copias' },
    ],
  },
  props: [
    { id: 't1', kind: 'turret', x: 1240 },
    { id: 't2', kind: 'turret', x: 2140 },
  ],
  crates: [
    { x: 700, kind: 'ammo', weaponId: 'hydro_pump' },
    { x: 1420, kind: 'ammo', weaponId: 'thunder' },
  ],
  boss: {
    name: 'La Arquitecta',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Andamiaje metálico: solo el Agua y el Eléctrico lo oxidan',
    armor: { hp: 120, types: ['water', 'electric'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Metaworm, La Arquitecta: cuatro cerebros, cero empatía y un andamiaje sin homologar que solo oxidan Agua y Eléctrico. Pilla las cajas.' }] },
    { trigger: { armorBroken: true }, actions: [{ kind: 'banner', text: '¡ANDAMIAJE OXIDADO!', color: '#7DD3FC' }, { kind: 'say', text: '¡Andamiaje hecho chatarra! Se acabó la subvención pública, ahora le entra hasta una pedrada.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'gravity', scale: 0.4 },
        { kind: 'boss_hop', spots: [880, 1960, 1420, 1240] },
        { kind: 'glitch', every: 2 },
        { kind: 'wake', group: 'copias' },
        { kind: 'banner', text: '¡REDISEÑO!', color: SKY },
        { kind: 'say', text: '«¡No pierdo, rediseño!», suelta la flipada. Quita la gravedad, salta de repisa en repisa, mete glitch y clona a nuestros colegas.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gravity', scale: 1 },
        { kind: 'erode', perRound: 110 },
        { kind: 'gas_rise', perRound: 34, maxLevel: 470, damage: 10 },
        { kind: 'roulette', count: 3 },
        { kind: 'banner', text: '¡DEMOLICIÓN!', color: DANGER },
        { kind: 'say', text: '¡Demolición controlada a lo bestia! Caen los bordes, sube el gas y salta la ruleta. ¡Reviéntale el último plano, campeón!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 14 }],
  reward: 'recruit_boss',
  intro: [
    'La Arquitecta: la mente maestra que cobró tres veces por construir este tablero, cada trampa y cada jaula sin ITV.',
    'Si la tumbamos hoy, el juego se cierra para siempre y por fin cobramos las vacaciones.',
  ],
  hint: 'Fase 1: oxida su andamiaje con Agua y Eléctrico (coge las cajas). Fase 2: apunta a la repisa marcada. Fase 3: aguanta en las repisas de roca y exprime la ruleta.',
  outro: '¡SE ACABÓ! La Arquitecta rompe los planos, firma el finiquito y se viene de cañas con nosotros. Sin dueño, sin tablero y sin Hacienda detrás… ¡a Benidorm con el IMSERSO, cabrones!',
};

export const CHAPTER_15_LEVELS: readonly StoryLevelDef[] = [LEVEL_15_1, LEVEL_15_2, LEVEL_15_3A, LEVEL_15_3B, LEVEL_15_4, LEVEL_15_5];
