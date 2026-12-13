import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 17 · Circuito del Plató · «La Gran Carrera». The room's rule: numbered checkpoints that
 * only count in order, short turns and a zone that keeps moving. See docs/modo-historia.md §21.
 */

const DANGER = '#F43F5E';
const SHOW = '#FACC15';

const RIVALS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2 } as const;

export const LEVEL_17_1: StoryLevelDef = {
  id: '17-1',
  chapter: 17,
  code: '17-1',
  title: 'Salida',
  tagline: 'Grand Prix sin vaquilla: cuatro puntos en orden y turnos de 25 segundos.',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  seed: 1710101,
  turnTime: 45,
  turnTimeCap: 25,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 610], [620, 650], [720, 720]], shore: 70 },
      { points: [[860, 760], [980, 720], [1120, 710], [1260, 740]], shore: 60 },
      { points: [[1440, 700], [1560, 650], [1700, 640], [1840, 660]], shore: 60 },
      { points: [[1980, 620], [2080, 590], [2200, 600]], shore: 60 },
    ],
  },
  playerSpawns: [260, 330, 400, 200, 460, 520],
  enemies: {
    name: 'Atletas sin Antidoping',
    color: '#0EA5E9',
    controller: 'ai_lv2',
    ammo: RIVALS,
    members: [
      { skinId: 'zapworm', name: 'Zap el Acelerao', x: 1120 },
      { skinId: 'flygaworm', name: 'Flyga el Turbo', x: 1700 },
    ],
  },
  props: [
    { id: 'pc_1', kind: 'flag', x: 560, order: 1, label: 'Punto 1' },
    { id: 'pc_2', kind: 'flag', x: 1080, order: 2, label: 'Punto 2' },
    { id: 'pc_3', kind: 'flag', x: 1640, order: 3, label: 'Punto 3' },
    { id: 'pc_4', kind: 'flag', x: 2120, order: 4, label: 'Meta' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Arranca el Grand Prix del Plató! Cuatro puntos en orden y 25 segundos por turno. Estos rivales van pasadísimos de bebidas energéticas.' }] }],
  stars: [{ kind: 'win_by_round', round: 6 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'La Gran Carrera: ni una prueba de orina limpia entre todos los corredores del circuito.',
    'Toca los cuatro puntos en orden (vale cualquier gusano tuyo) antes de que te coma el reloj.',
  ],
  hint: 'No hace falta que corra solo un gusano: adelanta a uno hasta el siguiente punto mientras otro ficha el actual.',
  outro: '¡Primera etapa pa la saca! Los rivales están sudando bebidas isotónicas caducadas.',
};

export const LEVEL_17_2: StoryLevelDef = {
  id: '17-2',
  chapter: 17,
  code: '17-2',
  title: 'Contrarreloj',
  tagline: 'Cinco puntos en seis rondas con marea traicionera. Ni el último Cercanías corre tanto.',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  seed: 1720202,
  turnTime: 45,
  roundLimit: 6,
  terrain: {
    islands: [
      { points: [[180, 640], [300, 610], [440, 620], [560, 660]], shore: 60 },
      { points: [[720, 900], [800, 890], [880, 900]], shore: 40 },
      { points: [[1040, 700], [1140, 660], [1260, 670], [1360, 710]], shore: 60 },
      { points: [[1520, 900], [1600, 888], [1680, 900]], shore: 40 },
      { points: [[1860, 650], [1980, 610], [2100, 620], [2220, 650]], shore: 60 },
    ],
  },
  playerSpawns: [280, 340, 400, 220, 460, 500],
  enemies: {
    name: 'Árbitros Vendidos',
    color: '#0284C7',
    controller: 'ai_lv3',
    ammo: RIVALS,
    members: [
      { skinId: 'greniworm', name: 'Greni el Crono', x: 1200 },
      { skinId: 'zapworm', name: 'Zap el Chivato', x: 2000 },
    ],
  },
  props: [
    { id: 'pc_1', kind: 'flag', x: 800, order: 1, label: 'Punto 1' },
    { id: 'pc_2', kind: 'flag', x: 1100, order: 2, label: 'Punto 2' },
    { id: 'pc_3', kind: 'flag', x: 1600, order: 3, label: 'Punto 3' },
    { id: 'pc_4', kind: 'flag', x: 1920, order: 4, label: 'Punto 4' },
    { id: 'pc_5', kind: 'flag', x: 2160, order: 5, label: 'Meta' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 120 },
        { kind: 'say', text: 'Contrarreloj a lo bestia: cinco puntos en seis rondas y dos bancos de arena que desaparecen con pleamar. Espabila.' },
      ],
    },
  ],
  stars: [{ kind: 'win_by_round', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Cinco puntos, seis rondas y una marea más traicionera que el reloj de fichar un lunes.',
    'Si se agota el tiempo te mandan a la calle sin dieta ni kilometraje.',
  ],
  hint: 'Los puntos 1 y 3 solo asoman en marea baja: mira el aviso de marea y usa el Látigo Cepa para saltar entre islas sin ahogarte.',
  outro: '¡Récord del circuito sin dopaje oficial! Bueno… sin que nos pillen.',
};

export const LEVEL_17_3A: StoryLevelDef = {
  id: '17-3A',
  chapter: 17,
  code: '17-3A',
  title: 'Obstáculos en B',
  tagline: 'Bombas pirotécnicas en la pista y una cámara-torreta buscando sangre en HD.',
  branch: 'hard',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  seed: 1730303,
  turnTime: 45,
  turnTimeCap: 25,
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
  playerSpawns: [260, 330, 400, 200, 460, 520],
  enemies: {
    name: 'Saboteadores de Plató',
    color: '#1D4ED8',
    controller: 'ai_lv3',
    ammo: RIVALS,
    members: [
      { skinId: 'zapworm', name: 'Zap el Tramposo', x: 1300 },
      { skinId: 'blaziworm', name: 'Pollo Kamikaze', x: 2000 },
    ],
  },
  props: [
    { id: 'pc_1', kind: 'flag', x: 700, order: 1, label: 'Punto 1' },
    { id: 'pc_2', kind: 'flag', x: 1240, order: 2, label: 'Punto 2' },
    { id: 'pc_3', kind: 'flag', x: 1780, order: 3, label: 'Punto 3' },
    { id: 'pc_4', kind: 'flag', x: 2120, order: 4, label: 'Meta' },
    { id: 'b1', kind: 'bomb', x: 900, timer: 3 },
    { id: 'b2', kind: 'bomb', x: 1420, timer: 4 },
    { id: 'b3', kind: 'bomb', x: 1960, timer: 5 },
    { id: 'camara', kind: 'turret', x: 1600 },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Pirotecnia ilegal en la pista y una cámara-torreta que dispara al primero pa sacar primer plano del hostión.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: { item: 'heavy_boots', label: 'Botas Pesadas para tu equipo' },
  intro: [
    'La productora ha puesto petardos de Valencia en la pista y una grúa de cámara que pega tiros.',
    'O revientas la cámara o esquivas sus marcas rojas mientras fichas los cuatro puntos.',
  ],
  hint: 'Vuela las bombas desde lejos antes de pasar al lado. La cámara marca al gusano más cercano: avanza escalonado pa no regalar bajas.',
  outro: 'Has esquivado más trampas que un autónomo en abril. Botas Pesadas pa tu equipo.',
};

export const LEVEL_17_3B: StoryLevelDef = {
  id: '17-3B',
  chapter: 17,
  code: '17-3B',
  title: 'Vuelta de chill',
  tagline: 'Circuito sin enemigos, gravedad suave y portales. Puro paseo de domingo.',
  branch: 'easy',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  seed: 1730404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  gravity: 0.6,
  roundLimit: 6,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [620, 660]], shore: 70 },
      { points: [[900, 640], [1020, 610], [1140, 620], [1260, 650]], shore: 70 },
      { points: [[1560, 620], [1680, 580], [1820, 580], [1940, 620]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { vine_whip: 2 },
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 940, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 1200, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1600, pair: 'p3' },
    { id: 'pc_1', kind: 'flag', x: 1080, order: 1, label: 'Punto 1' },
    { id: 'pc_2', kind: 'flag', x: 1880, order: 2, label: 'Meta' },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Vuelta de calentamiento mientras el público está en el bar pidiendo cañas. Sin enemigos, con portales y gravedad suave.' }] }],
  stars: [{ kind: 'win_by_round', round: 2 }, { kind: 'max_shots', shots: 0 }],
  reward: 'heal_team',
  intro: [
    'Un paseíto tranquilo sin tiros para estirar las… bueno, lo que tengan los gusanos.',
    'Cruza los portales, toca los dos puntos y curamos al equipo entero.',
  ],
  hint: 'Métete en el portal de tu isla al centro, toca el punto 1 y salta al segundo portal que te planta al lado de la meta.',
  outro: 'Calentamiento listo y equipo curado a tope. Ahora vuelve el jaleo en los relevos.',
};

export const LEVEL_17_4: StoryLevelDef = {
  id: '17-4',
  chapter: 17,
  code: '17-4',
  title: 'Relevos',
  tagline: 'Okupa la zona mientras el becario de luces la mueve cada dos rondas.',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  seed: 1740505,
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
    name: 'Relevistas Pasados',
    color: '#0369A1',
    controller: 'ai_lv3',
    ammo: RIVALS,
    members: [
      { skinId: 'zapworm', name: 'Zap el Sprint', x: 1600 },
      { skinId: 'flygaworm', name: 'Flyga el Relevo', x: 1800 },
      { skinId: 'greniworm', name: 'Greni el Rana', x: 2000 },
    ],
  },
  props: [{ id: 'relevo', kind: 'zone', x: 900 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Relevos! La zona se mueve cada dos rondas como si el técnico llevara cuatro chupitos de orujo. Corre que vuela.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'move_prop', id: 'relevo', x: 1500 }, { kind: 'banner', text: '¡LA ZONA SE MUEVE!', color: SHOW }] },
    { trigger: { round: 5 }, actions: [{ kind: 'move_prop', id: 'relevo', x: 1200 }, { kind: 'banner', text: '¡LA ZONA SE MUEVE!', color: SHOW }] },
    { trigger: { round: 7 }, actions: [{ kind: 'move_prop', id: 'relevo', x: 1800 }, { kind: 'banner', text: '¡ZONA EN CAMPO RIVAL!', color: DANGER }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Una zona más inquieta que tu cuñado después del tercer carajillo.',
    'Rondas 1-2 a tu izquierda, 3-4 a la derecha, 5-6 en el centro… adelántate o te comes los mocos.',
  ],
  hint: 'Puntúa las dos primeras rondas en tu lado y manda ya un gusano hacia 1500 antes de que salte la zona.',
  outro: '¡Relevo de oro! Baja La Campeona del circuito echando chispas por los ojos.',
};

export const LEVEL_17_5: StoryLevelDef = {
  id: '17-5',
  chapter: 17,
  code: '17-5',
  title: 'La Campeona',
  tagline: 'Zapworm a 200.000 voltios, cero control antidoping y turnos de quince segundos.',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  weather: 'gale',
  seed: 1750606,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 590], [480, 600], [620, 640]], shore: 70 },
      { points: [[860, 680], [980, 640], [1120, 630], [1260, 660]], shore: 70 },
      { points: [[1460, 660], [1580, 610], [1720, 600], [1860, 630]], shore: 70 },
      { points: [[2020, 620], [2120, 590], [2230, 610]], shore: 60 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 580],
  enemies: {
    name: 'La Campeona',
    color: '#075985',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, thunder: 3, rolling_voltorb: 2, hydro_pump: 3 },
    members: [
      { skinId: 'zapworm', name: 'La Campeona', x: 1720, hpMul: 2.6, boss: true },
      { skinId: 'amphaworm', name: 'Mecánico Ampha', x: 1120, hpMul: 0.6 },
      { skinId: 'flygaworm', name: 'Mecánico Flyga', x: 2120, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'La Campeona',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Corre de isla en isla: la próxima está marcada',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'boss_hop', spots: [1120, 1720, 2120, 980] }, { kind: 'say', text: 'Zapworm, La Campeona: lleva 14 latas de bebida energética prohibida y ni se está quieta un segundo. Apunta a su próxima isla.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'turn_time', seconds: 15 },
        { kind: 'banner', text: '¡TURNOS DE 15 SEGUNDOS!', color: SHOW },
        { kind: 'say', text: '¡Le ha subido el café con polvos de Ruta 5! Quince segundos por turno, dispara sin parpadear.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'tide', amplitude: 90 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡ÚLTIMA VUELTA!', color: DANGER },
        { kind: 'say', text: 'Última vuelta con marea bestial y minas en la pista. ¡A por la bandera a cuadros, cabrones!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'La Campeona lleva invicta desde que prohibieron los análisis de sangre en el circuito.',
    'Salta de isla en isla a todo gas: sigue la marca y bájale los humos.',
  ],
  hint: 'Las burbujas marcan la isla adonde salta en la siguiente ronda. En fase 2 decide el arma antes de que arranque tu reloj de 15 segundos.',
  outro: '¡La Campeona derrapa, tira las bebidas prohibidas y se apunta a tu banda! Ahora toca el plató de duelos.',
};

export const CHAPTER_17_LEVELS: readonly StoryLevelDef[] = [LEVEL_17_1, LEVEL_17_2, LEVEL_17_3A, LEVEL_17_3B, LEVEL_17_4, LEVEL_17_5];
