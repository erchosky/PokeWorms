import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 18 · Plató de Duelos · «Uno contra uno». The room's rule: your team is limited (one,
 * two or three worms), turns are short and script twists set everyone's HP. Every worm counts.
 * See docs/modo-historia.md §22.
 */

const DANGER = '#F43F5E';
const SHOW = '#FACC15';

const DUELISTS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2 } as const;

export const LEVEL_18_1: StoryLevelDef = {
  id: '18-1',
  chapter: 18,
  code: '18-1',
  title: 'Uno contra uno',
  tagline: 'Pelear en la puerta del after: tu primer gusano solo contra su pollo macarra.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1810101,
  turnTime: 45,
  turnTimeCap: 30,
  squadLimit: 1,
  terrain: {
    islands: [{ points: [[300, 640], [460, 610], [640, 620], [820, 650], [1000, 630], [1200, 600], [1400, 630], [1580, 650], [1760, 620], [1940, 610], [2100, 640]] }],
    rocks: [{ x: 1200, y: 640, r: 40 }],
  },
  playerSpawns: [500],
  enemies: {
    name: 'Macarras de Late Night',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: DUELISTS,
    members: [{ skinId: 'blaziworm', name: 'Pollo Macarra', x: 1900, hpMul: 1.2 }],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Duelo a las cuatro de la mañana sin camiseta: solo sale tu primer gusano y el reloj corre a treinta segundos. ¡A partirse la cara!' }] }],
  stars: [{ kind: 'min_hp', hp: 50 }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: [
    'El plató de duelos clandestinos: aquí no hay equipo que te salve el culo ni árbitro que pare la pelea.',
    'Tu titular contra un pollo pasado de suplementos del gimnasio. Usa la roca central de escudo.',
  ],
  hint: 'Cúbrete tras la roca dura del centro y dispara en arco. El rival tiene +20 % de vida: sácale partido a la tabla de tipos.',
  outro: '¡Vaya repaso! El público corea el nombre de tu gusano tirando vasos de plástico al escenario.',
};

export const LEVEL_18_2: StoryLevelDef = {
  id: '18-2',
  chapter: 18,
  code: '18-2',
  title: 'Dos contra dos',
  tagline: 'Duelo por parejas con guionazo en la ronda 3: todos a 50 PV por la cara.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1820202,
  turnTime: 45,
  squadLimit: 2,
  terrain: {
    islands: [
      { points: [[220, 620], [380, 590], [560, 600], [720, 640], [820, 720]], shore: 70 },
      { points: [[1580, 720], [1680, 640], [1840, 600], [2020, 590], [2180, 620]], shore: 70 },
    ],
    platforms: [{ x: 1200, y: 600, w: 260, h: 36 }],
  },
  playerSpawns: [400, 520],
  enemies: {
    name: 'Pareja de Polígono',
    color: '#6B21A8',
    controller: 'ai_lv3',
    ammo: DUELISTS,
    members: [
      { skinId: 'lucaworm', name: 'Luca el Ciclao', x: 1840 },
      { skinId: 'gardeworm', name: 'Garde la Fina', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Dos contra dos con plataforma en medio pa los chulitos. A ver quién aguanta sin pedir tiempo muerto.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'set_hp_all', hp: 50 },
        { kind: 'banner', text: '¡GIRO DE GUION: TODOS A 50 PV!', color: DANGER },
        { kind: 'say', text: '¡Giro barato de telebasura! Todos a 50 PV porque realización quiere drama antes de anuncios.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: [
    'Duelo por parejas como una pelea de discoteca a las seis de la mañana.',
    'En la ronda 3 ponen a todo el mundo a 50 PV por decreto de la productora.',
  ],
  hint: 'Antes de la ronda 3 colócate bien (la plataforma central da altura). Tras el ajuste a 50 PV, un golpe súper eficaz decide.',
  outro: '¡Pareja ganadora y el plató entero aplaudiendo con las orejas!',
};

export const LEVEL_18_3A: StoryLevelDef = {
  id: '18-3A',
  chapter: 18,
  code: '18-3A',
  title: 'Duelo a ciegas',
  tagline: 'Dos contra tres a oscuras como un garito sin licencia. Guíate por los fogonazos.',
  branch: 'hard',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 1830303,
  turnTime: 45,
  squadLimit: 2,
  darkness: 200,
  terrain: {
    islands: [{ points: [[220, 640], [380, 610], [560, 620], [740, 650], [920, 630], [1100, 600], [1280, 620], [1460, 650], [1640, 620], [1820, 600], [2000, 610], [2160, 640]] }],
  },
  playerSpawns: [400, 520],
  enemies: {
    name: 'Sombras del After',
    color: '#581C87',
    controller: 'ai_lv3',
    ammo: DUELISTS,
    members: [
      { skinId: 'mimiworm', name: 'Mimi la Sombra', x: 1640 },
      { skinId: 'cerulworm', name: 'Cerul el Oscuro', x: 1840 },
      { skinId: 'alakaworm', name: 'Alaka el Mirón', x: 2040 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Focos apagados y niebla de máquina barata: dos de los tuyos contra tres sombras. Tira en cuanto veas un fogonazo.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: { item: 'assault_vest', label: 'Chaleco Asalto para tu equipo' },
  intro: [
    'Duelo a oscuras y en inferioridad: parece un cuarto oscuro de polígono industrial.',
    'Junta a tus dos gusanos para ver más y no te comas un susto.',
  ],
  hint: 'Si tus dos gusanos van juntos su radio de luz se suma. Cada enemigo queda iluminado unos segundos justo tras disparar.',
  outro: '¡Duelo a ciegas reventado! Un Chaleco Asalto para tu pareja de chulitos.',
};

export const LEVEL_18_3B: StoryLevelDef = {
  id: '18-3B',
  chapter: 18,
  code: '18-3B',
  title: 'Duelo de honor',
  tagline: 'Tres contra una vieja gloria del IMSERSO. Dale espectáculo al público pa curarte.',
  branch: 'easy',
  biome: 'lavender_tower',
  timeOfDay: 'dawn',
  seed: 1830404,
  turnTime: 45,
  squadLimit: 3,
  terrain: {
    islands: [{ points: [[220, 620], [380, 600], [560, 610], [740, 640], [920, 620], [1100, 600], [1280, 610], [1460, 640], [1640, 620], [1820, 600], [2000, 610], [2160, 630]] }],
  },
  playerSpawns: [400, 500, 600],
  enemies: {
    name: 'Vieja Gloria',
    color: '#9333EA',
    controller: 'ai_lv2',
    ammo: { seed_bomb: Infinity, iron_tail: Infinity },
    members: [{ skinId: 'snorworm', name: 'Snor el Jubilado', x: 1800, hpMul: 1.6 }],
  },
  objectives: [{ kind: 'hype', amount: 150 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Un veterano de la tele que salió en el Un, Dos, Tres pide su último homenaje. Sube el aplausómetro a 150 y te vas curado.' }] }],
  stars: [{ kind: 'win_by_round', round: 4 }, { kind: 'no_losses' }],
  reward: 'heal_team',
  intro: [
    'Una leyenda jubilada que solo quiere un último combate antes de volverse a dormir la siesta.',
    'Llena el aplausómetro hasta 150 con estilo y tu equipo descansa en el camerino.',
  ],
  hint: 'Es tipo Normal: la Cola Férrea (Lucha) es súper eficaz y dispara los aplausos. Tirarlo al agua te da 55 puntos del tirón.',
  outro: 'El abuelo se retira entre ovaciones y tu equipo sale nuevo del camerino.',
};

export const LEVEL_18_4: StoryLevelDef = {
  id: '18-4',
  chapter: 18,
  code: '18-4',
  title: 'Todo o nada',
  tagline: 'Todos a 30 PV y turnos de 20 segundos: ruleta rusa en horario infantil.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1840505,
  turnTime: 45,
  turnTimeCap: 20,
  squadLimit: 3,
  terrain: {
    islands: [{ points: [[220, 640], [380, 610], [560, 620], [740, 600], [920, 570], [1100, 560], [1280, 570], [1460, 600], [1640, 620], [1820, 610], [2000, 600], [2160, 630]] }],
    rocks: [{ x: 920, y: 600, r: 30 }, { x: 1460, y: 630, r: 30 }],
  },
  playerSpawns: [400, 500, 600],
  enemies: {
    name: 'Kamikazes de Madrugada',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: DUELISTS,
    members: [
      { skinId: 'scizoworm', name: 'Scizo el Chispas', x: 1700 },
      { skinId: 'blaziworm', name: 'Pollo Kamikaze', x: 1880 },
      { skinId: 'zapworm', name: 'Zap el Tenso', x: 2060 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'set_hp_all', hp: 30 },
        { kind: 'banner', text: '¡TODOS A 30 PV!', color: DANGER },
        { kind: 'say', text: 'Todo o nada: todos a 30 de vida y 20 segundos por turno. Como falles un tiro haces un Kenny en directo.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 5 }],
  reward: 'none',
  intro: [
    'Tres contra tres con 30 de vida cada uno: un estornudo mal tirao y vuelas al cementerio.',
    'Empiezas tú, así que clava el primer petardazo antes de que respiren.',
  ],
  hint: 'Asegura una baja en el turno 1 y esconde a los tuyos detrás de las rocas duras para no regalar muertes tontas.',
  outro: '¡Pleno al quince! Ya baja El Duelista oliendo a batido de proteínas ilegal.',
};

export const LEVEL_18_5: StoryLevelDef = {
  id: '18-5',
  chapter: 18,
  code: '18-5',
  title: 'El Duelista',
  tagline: 'Lucaworm hasta las cejas de suplementos, turnos de 15 s y apagón de plató.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1850606,
  turnTime: 45,
  squadLimit: 3,
  terrain: {
    islands: [{ points: [[220, 640], [380, 610], [560, 620], [740, 650], [920, 620], [1100, 590], [1280, 610], [1460, 640], [1640, 610], [1820, 580], [2000, 590], [2160, 620]] }],
    platforms: [{ x: 1100, y: 450, w: 160, h: 22, rock: true }],
  },
  playerSpawns: [400, 500, 600],
  enemies: {
    name: 'El Duelista',
    color: '#4C1D95',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, thunder: 2, shadow_ball: 2, rolling_voltorb: 1 },
    members: [
      { skinId: 'lucaworm', name: 'El Duelista', x: 1820, hpMul: 2.4, boss: true },
      { skinId: 'scizoworm', name: 'Padrino Scizo', x: 2050, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'El Duelista',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Invicto en mil duelos. Tú solo llevas tres gusanos',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Lucaworm, El Duelista: lleva un complejo de protagonista y unos batidos del gimnasio de Machworm que dan miedo. Tres contra él.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'turn_time', seconds: 15 },
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡DUELO RELÁMPAGO!', color: SHOW },
        { kind: 'say', text: '¡Le ha subido la creatina! Quince segundos por turno y cambia de sitio con los tuyos: ojo con el fuego amigo.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'darkness', radius: 200 },
        { kind: 'mines_near_player', count: 2 },
        { kind: 'banner', text: '¡APAGÓN EN EL PLATÓ!', color: DANGER },
        { kind: 'say', text: 'Apagón en directo y minas en el suelo: mucho honor marcial pero juega más sucio que yo.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Duelista presume de honor marcial pero se mete suplementos sin etiquetar entre rondas.',
    'Solo puedes sacar tres gusanos: bájale el ego a base de Psíquico.',
  ],
  hint: 'Es tipo Lucha: los golpes Psíquicos (Súper Pokéball desde ronda 3) le hacen pupa de verdad. En fase 2 elige el arma antes del reloj de 15 s.',
  outro: '¡El Duelista muerde el polvo por primera vez y ficha por tu equipo! Ahora al prime time de madrugada.',
};

export const CHAPTER_18_LEVELS: readonly StoryLevelDef[] = [LEVEL_18_1, LEVEL_18_2, LEVEL_18_3A, LEVEL_18_3B, LEVEL_18_4, LEVEL_18_5];
