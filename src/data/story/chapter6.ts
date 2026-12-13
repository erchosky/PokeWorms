import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 6 · Cueva Celeste · «Fin del juego». Gloomworm in person, in his crystal cave: crystal
 * portals, time bombs and the rules of every earlier room. Beating him does not break the board:
 * he was never its owner. See docs/modo-historia.md §10.
 */

const DANGER = '#F43F5E';

const LOYALS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2 } as const;

export const LEVEL_6_1: StoryLevelDef = {
  id: '6-1',
  chapter: 6,
  code: '6-1',
  title: 'Ecos del chiringuito',
  tagline: 'Marea y viento trucado a la vez en la guarida de Gloomworm. Cuatro cajas en la arena: dos curan y dos te vuelan los piños.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 610101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [300, 590], [460, 600], [620, 650], [720, 760]], shore: 80 },
      { points: [[860, 900], [960, 880], [1080, 870], [1200, 880], [1320, 900]], shore: 60 },
      { points: [[1460, 760], [1560, 650], [1720, 600], [1880, 590], [2040, 610], [2200, 640]], shore: 80 },
    ],
    platforms: [{ x: 1090, y: 700, w: 160, h: 20, rock: true }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Pelotas de Gloomworm',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'alakaworm', name: 'Alaka el Pelota', x: 1700 },
      { skinId: 'metaworm', name: 'Meta el Enchufao', x: 1880 },
      { skinId: 'zapworm', name: 'Zap el Cobrador', x: 2060 },
    ],
  },
  crates: [
    { x: 960, kind: 'medkit' },
    { x: 1200, kind: 'trap' },
    { x: 1090, kind: 'trap' },
    { x: 1260, kind: 'medkit' },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 60 },
        { kind: 'wind_cycle', values: [60, -80, 40, -60], lieAtRound: 5 },
        { kind: 'say', text: 'Bienvenidos a mi cueva de cristal: grandes éxitos de todos mis timos juntos. Ah, y dos de esas cajas llevan sorpresa.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'Lleváis cinco capítulos arruinándome el negocio. Aquí juego en casa y el árbitro me debe pasta.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Cueva Celeste, mi sede central clandestina: eco de cristal, marea y viento mentiroso en pack ahorro.',
    'En el banco de arena hay cuatro cajas idénticas. Dos son botiquines de verdad y dos son bombas con lazo. ¡A jugar!',
  ],
  hint: 'Cruza al banco de arena con marea baja mirando el aviso. Las cajas trampa son las dos pegadas a la repisa central: quédate con las de los extremos.',
  outro: 'Os habéis ventilado a mis pelotas de oficina. Muy bien, pasad a los portales, a ver si os perdéis pa siempre.',
};

export const LEVEL_6_2: StoryLevelDef = {
  id: '6-2',
  chapter: 6,
  code: '6-2',
  title: 'Portales de estraperlo',
  tagline: 'Portales de cristal sin manual de instrucciones. Mete a dos gusanos en la salida alta antes de que rompa el centro.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 620202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [640, 680]], shore: 70 },
      { points: [[880, 760], [1000, 720], [1140, 710], [1280, 740]], shore: 70 },
      { points: [[1500, 640], [1620, 520], [1760, 420], [1900, 380], [2060, 400], [2200, 460]], shore: 80 },
    ],
  },
  playerSpawns: [300, 380, 460, 230, 540, 600],
  enemies: {
    name: 'Porteros de Cristal',
    color: '#0891B2',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Estirada', x: 1080 },
      { skinId: 'metaworm', name: 'Meta el Tanque', x: 1760 },
      { skinId: 'alakaworm', name: 'Alaka el Listillo', x: 2080 },
    ],
  },
  props: [
    { id: 'portal_a', kind: 'portal', x: 560, pair: 'portal_b' },
    { id: 'portal_b', kind: 'portal', x: 1200, pair: 'portal_a' },
    { id: 'portal_c', kind: 'portal', x: 960, pair: 'portal_d' },
    { id: 'portal_d', kind: 'portal', x: 1920, pair: 'portal_c' },
    { id: 'salida', kind: 'flag', x: 2000, label: 'Salida de cristal' },
  ],
  objectives: [{ kind: 'reach_flag', count: 2 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Portales de cristal comprados sin garantía ni manual. Mis porteros también los cruzan, así que no te duermas mirando las paredes.' }] },
    {
      trigger: { flagsReached: 1 },
      actions: [
        { kind: 'collapse', points: [{ x: 1140, y: 712, r: 50 }], damage: 12 },
        { kind: 'banner', text: '¡EL ISLOTE CENTRAL SE AGRIETA!', color: DANGER },
        { kind: 'say', text: '¡Uno ya se coló! Pues te parto el islote del medio al final de la ronda, a ver cómo coño pasa el segundo.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Laberinto de cristal sin paso de peatones: a pata no llegas a la salida ni saltando con pértiga.',
    'Hay dos parejas de portales. Averigua cuál te sube a lo alto y mete ahí a dos de los tuyos.',
  ],
  hint: 'El portal de tu izquierda te planta en el islote central; desde ahí, el otro portal te teletransporta directo junto a la salida alta.',
  outro: 'Has cruzado mis portales sin perder ningún órgano por el camino. Qué pena, que la salida da directa a mi polvorín.',
};

export const LEVEL_6_3A: StoryLevelDef = {
  id: '6-3A',
  chapter: 6,
  code: '6-3A',
  title: 'Fallas en la cueva',
  tagline: 'Pirotecnia ilegal con cuenta atrás por toda la galería. Detónalas en su cara antes de que te estallen en el zapato.',
  branch: 'hard',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 630303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 660], [1600, 640], [1780, 600], [1960, 610], [2140, 650],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Pirotécnicos sin Permiso',
    color: '#155E75',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'zapworm', name: 'Zap el Petardo', x: 1600 },
      { skinId: 'amphaworm', name: 'Ampha el Chispas', x: 1820 },
      { skinId: 'blaziworm', name: 'Blazi el Cohete', x: 2040 },
    ],
  },
  props: [
    { id: 'bomba_1', kind: 'bomb', x: 640, timer: 3 },
    { id: 'bomba_2', kind: 'bomb', x: 1060, timer: 4 },
    { id: 'bomba_3', kind: 'bomb', x: 1560, timer: 2 },
    { id: 'bomba_4', kind: 'bomb', x: 1900, timer: 5 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Cuatro bombas con temporizador chino: si las rozas, petan en el acto; si no, cuando les llegue el cero. ¡Que empiecen las Fallas!' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 1 }, { kind: 'no_losses' }],
  reward: { item: 'rocky_helmet', label: 'Casco Dentado para tu equipo' },
  intro: [
    'Mi almacén de pirotecnia clandestina sin permiso municipal. Cada bomba lleva su cuenta atrás bien visible.',
    'Aprovecha y hazlas saltar pegadas a mis artificieros antes de que te explote la tuya al lado de la oreja.',
  ],
  hint: 'Cualquier impacto detona una bomba al instante: dispara a las que están cerca de los rivales y aléjate de tu bomba izquierda antes de la ronda 3.',
  outro: 'Ni una ceja chamuscada entre tanta pólvora. Toma un Casco Dentado: pincha casi tanto como vuestra existencia.',
};

export const LEVEL_6_3B: StoryLevelDef = {
  id: '6-3B',
  chapter: 6,
  code: '6-3B',
  title: 'Lago del garito',
  tagline: 'Islotes, portales y tres cajas en mi piscina cubierta ilegal. Una lleva explosivo y el agua sube despacito.',
  branch: 'easy',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 630404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [620, 660]], shore: 80 },
      { points: [[880, 900], [960, 888], [1040, 900]], shore: 40 },
      { points: [[1300, 890], [1380, 880], [1460, 890]], shore: 40 },
      { points: [[1720, 900], [1800, 886], [1880, 900]], shore: 40 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: Infinity, rock_girder: 2 },
  initialWind: 0,
  roundLimit: 6,
  props: [
    { id: 'p1', kind: 'portal', x: 540, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 980, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 1400, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1840, pair: 'p3' },
  ],
  crates: [
    { x: 940, kind: 'berry' },
    { x: 1360, kind: 'trap' },
    { x: 1780, kind: 'medkit' },
  ],
  objectives: [{ kind: 'collect_crates', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 14, maxLevel: 860 },
        { kind: 'say', text: 'Mi piscina clandestina con portales y tres cajas. Una tiene regalito explosivo y el agua sube despacito. Tú eliges.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 4 }],
  reward: 'heal_team',
  intro: [
    'El lago privado de mi cueva. Un remanso de paz y silencio… salvo por la caja bomba que te he escondido en medio.',
    'Usa los portales y pilla las dos cajas buenas antes de que el nivel del agua te arruine el chapuzón.',
  ],
  hint: 'Pasa de la caja del islote central, que es la trampa. Combina los portales y el Látigo Cepa para recoger las dos cajas de los extremos.',
  outro: 'Baño relajante y curita pal equipo. Disfrutad el respiro, porque arriba está mi silla… y no pienso cederla.',
};

export const LEVEL_6_4: StoryLevelDef = {
  id: '6-4',
  chapter: 6,
  code: '6-4',
  title: 'El trono cutre',
  tagline: 'Okupa mi silla gaming clandestina al cierre de tres rondas mientras mis últimos seguratas intentan echarte a palos.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 640505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 620], [880, 560], [1060, 500], [1200, 480],
          [1340, 500], [1520, 560], [1700, 620], [1880, 650], [2060, 640], [2200, 660],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Seguratas del Trono',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Portera', x: 1700 },
      { skinId: 'metaworm', name: 'Meta el Gorila', x: 1900 },
      { skinId: 'alakaworm', name: 'Alaka de Guardia', x: 2100, dormant: 'oleada' },
      { skinId: 'sylveworm', name: 'Sylve la Psicópata', x: 1880, dormant: 'oleada' },
    ],
  },
  props: [{ id: 'trono', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ahí tienes mi trono: una silla gaming sin reposabrazos sobre cristal puro. Aguanta tres rondas ahí dentro si tienes huevos.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'oleada' },
        { kind: 'say', text: '¡Quieto parao, que me manchas el cojín! ¡Seguratas de refuerzo, sacad a estos gorrones del reservado!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: [
    'Mi salón del trono clandestino. Controla el círculo al final de tres rondas para echarme de mi propia silla.',
    'Si solo hay gusanos tuyos dentro, sumas; si se quedan solos mis porteros, restas. Nada de hacerse el sueco en la puerta.',
  ],
  hint: 'Planta dos gusanos duros en el círculo y usa al resto para barrer a los guardias. En la ronda 3 entran refuerzos por la derecha.',
  outro: 'Vale, te has sentado en mi silla y hasta me has quitado la manta. Levanta el culo, que ahora bajas a pegarte conmigo en persona.',
};

export const LEVEL_6_5: StoryLevelDef = {
  id: '6-5',
  chapter: 6,
  code: '6-5',
  title: 'Gloomworm',
  tagline: 'El anfitrión chapucero en persona: coraza de mugre de Ruta 5, apagón, gas tóxico y una verdad que te va a dejar loco.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 650606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 620], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
    platforms: [
      { x: 1060, y: 440, w: 160, h: 20, rock: true },
      { x: 1780, y: 430, w: 160, h: 20, rock: true },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Gloomworm',
    color: '#4D7C0F',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, sludge_bomb: 4, iron_tail: Infinity, shadow_ball: 2 },
    members: [
      { skinId: 'gloomworm', name: 'Gloomworm', x: 1900, hpMul: 2.4, boss: true },
      { skinId: 'alakaworm', name: 'Alaka el Fiel', x: 1700, hpMul: 0.6 },
      { skinId: 'metaworm', name: 'Meta el Fiel', x: 1240, hpMul: 0.6, dormant: 'leales' },
      { skinId: 'zapworm', name: 'Zap el Fiel', x: 2100, hpMul: 0.6, dormant: 'leales' },
    ],
  },
  props: [
    { id: 'bomba_a', kind: 'bomb', x: 700, timer: 3, hidden: true },
    { id: 'bomba_b', kind: 'bomb', x: 1420, timer: 3, hidden: true },
  ],
  boss: {
    name: 'Gloomworm',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Coraza de mugre: solo el Fuego la quema',
    armor: { hp: 80, types: ['fire'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Por fin cara a cara! Llevo coraza de mugre curada en Ruta 5: solo el Fuego la derrite. ¡A ver si puedes con el jefe!' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡CORAZA QUEMADA!', color: '#FB923C' },
        { kind: 'say', text: '¡Hijos de puta, me habéis quemado la costra! ¡Llevaba tres años sin ducharme pa sacarla adelante!' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 240 },
        { kind: 'boss_hop', spots: [1060, 1780, 1240, 1960] },
        { kind: 'wake', group: 'leales' },
        { kind: 'banner', text: '¡APAGÓN EN LA CUEVA!', color: DANGER },
        { kind: 'say', text: '¡Bajo los plomos, llamo a los míos y salto de cristal en cristal! A ver si me pillas a oscuras, chuloplaya.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 40, maxLevel: 520, damage: 10 },
        { kind: 'activate_props', ids: ['bomba_a', 'bomba_b'] },
        { kind: 'banner', text: '¡GAS Y BOMBAS!', color: DANGER },
        { kind: 'say', text: '¡A la mierda todo, final de temporada! Ambientador natural de Ruta 5 a tope y mis dos últimas bombas. ¡O gano o volamos juntos!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'Se acabaron los becarios y las excusas: aquí estoy yo, con mi bandana mugrienta, mi tufo de Ruta 5 y todos los trucos de la casa.',
    'El mural decía que si me ganas se rompe el tablero y os vais libres. Pues venga, demuestra si tienes huevos… ¿o es que hay truco?',
  ],
  hint: 'Quema su coraza con Lanzallamas (barra azul). En fase 2 salta entre cristales marcados; en fase 3 súbete a las repisas de roca para esquivar el gas tóxico.',
  outro: '…¡Hostia, que el tablero NO se rompe! Vale, lo confieso: yo no soy el dueño, solo era un falso autónomo explotado por EL COLECCIONISTA. Seis años sin vacaciones ni Seguridad Social… ¡fíchame en tu bando y vamos a reclamarle el finiquito a bazookazos!',
};

export const CHAPTER_6_LEVELS: readonly StoryLevelDef[] = [LEVEL_6_1, LEVEL_6_2, LEVEL_6_3A, LEVEL_6_3B, LEVEL_6_4, LEVEL_6_5];
