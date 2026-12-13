import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 11 · Fragmento Ingrávido · «Sin peso». The broken board scattered into fragments and
 * the Architect who built it wants it back. The room's rule: worms feel a fraction of gravity:
 * huge jumps and knockbacks that send you off the map (shots fly as usual).
 * See docs/modo-historia.md §15.
 */

const DANGER = '#F43F5E';
const SKY = '#A5B4FC';

const DRIFTERS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, rolling_voltorb: 1 } as const;

export const LEVEL_11_1: StoryLevelDef = {
  id: '11-1',
  chapter: 11,
  code: '11-1',
  title: 'Primer salto',
  tagline: 'Islas flotando y gusanos que pesan la mitad. Llegad todos a la última.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1110101,
  turnTime: 45,
  gravity: 0.45,
  terrain: {
    islands: [{ points: [[180, 640], [320, 610], [460, 620], [580, 660]], shore: 70 }],
    platforms: [
      { x: 800, y: 560, w: 180, h: 34 },
      { x: 1080, y: 470, w: 160, h: 34 },
      { x: 1360, y: 520, w: 170, h: 34 },
      { x: 1640, y: 430, w: 160, h: 34 },
      { x: 1980, y: 470, w: 280, h: 40 },
    ],
  },
  playerSpawns: [300, 380, 460, 240, 520, 560],
  enemies: {
    name: 'Flotadores',
    color: '#6366F1',
    controller: 'ai_lv2',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Flotador', x: 1360, fromY: 470 },
      { skinId: 'zapworm', name: 'Flotador', x: 2040, fromY: 420 },
    ],
  },
  props: [{ id: 'meta', kind: 'flag', x: 2060, fromY: 420, label: 'Isla firme' }],
  objectives: [{ kind: 'reach_flag', count: 'all' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Rompiste el tablero y se ha hecho pedazos. En este fragmento no pesas casi nada. Los saltos llegan lejísimos. Los golpes, también.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: ['¿Te acuerdas de mí? Sigo de tu lado. Ahora hay alguien nuevo: la Arquitecta. Construyó el tablero y lo quiere entero otra vez.', 'Primero, aprende a moverte sin peso.'],
  hint: 'Con la mitad de gravedad, un salto normal te lleva a la isla siguiente. Cuidado: un golpe te puede mandar fuera del mapa.',
  outro: 'Habéis aprendido a flotar. La Arquitecta lo ha visto. Y no le ha gustado.',
};

export const LEVEL_11_2: StoryLevelDef = {
  id: '11-2',
  chapter: 11,
  code: '11-2',
  title: 'Fuera del mapa',
  tagline: 'Sin peso, cualquier golpe saca a un gusano del mapa. Úsalo antes que ellos.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1120202,
  turnTime: 45,
  gravity: 0.4,
  terrain: {
    islands: [
      { points: [[260, 640], [380, 610], [520, 620], [640, 660]], shore: 60 },
      { points: [[1760, 640], [1880, 610], [2020, 620], [2140, 660]], shore: 60 },
    ],
    platforms: [
      { x: 960, y: 560, w: 200, h: 36 },
      { x: 1440, y: 560, w: 200, h: 36 },
      { x: 1200, y: 430, w: 160, h: 30 },
    ],
  },
  playerSpawns: [360, 440, 520, 300, 580, 600],
  enemies: {
    name: 'Equilibristas',
    color: '#4F46E5',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Equilibrista', x: 1880 },
      { skinId: 'blaziworm', name: 'Equilibrista', x: 2000 },
      { skinId: 'zapworm', name: 'Equilibrista', x: 1440, fromY: 500 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [40, -40] },
        { kind: 'say', text: 'Aquí ganar es fácil: un buen golpe y vuelan fuera del mapa. Perder también.' },
      ],
    },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Islas pequeñas y nada de peso.', 'No hace falta quitarles toda la vida: basta con sacarlos del mapa.'],
  hint: 'Dispara a sus pies desde abajo o de lado: con tan poca gravedad, el empujón los lanza al agua. Mantén a los tuyos lejos de los bordes.',
  outro: 'Has mandado a sus equilibristas a dar un paseo largo. Muy largo.',
};

export const LEVEL_11_3A: StoryLevelDef = {
  id: '11-3A',
  chapter: 11,
  code: '11-3A',
  title: 'Viento solar',
  tagline: 'Casi sin peso, con viento loco y oleadas de flotadores.',
  branch: 'hard',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  weather: 'gale',
  seed: 1130303,
  turnTime: 45,
  gravity: 0.35,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 600], [1240, 620], [1420, 650], [1600, 620], [1780, 600], [1960, 610], [2140, 640]] }],
    platforms: [{ x: 1060, y: 440, w: 160, h: 30 }, { x: 1600, y: 450, w: 160, h: 30 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  enemies: {
    name: 'Corrientes',
    color: '#4338CA',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Corriente', x: 1780 },
      { skinId: 'gompworm', name: 'Corriente', x: 1960 },
      { skinId: 'zapworm', name: 'Ráfaga', x: 1600, fromY: 390, dormant: 'rafaga' },
      { skinId: 'amphaworm', name: 'Ráfaga', x: 2100, dormant: 'rafaga' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'wild_wind' }, { kind: 'say', text: 'Viento solar. Con este peso, cada ráfaga te lleva a otra parte. Anclaos con el Látigo Cepa.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'rafaga' }, { kind: 'say', text: 'Llegan más, flotando. Qué envidia, tan ligeros.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: { item: 'air_balloon', label: 'Globo para tu equipo (perfecto sin peso)' },
  intro: ['Viento loco y casi nada de peso: la combinación más divertida. Para mí.', 'Si te empujan, lo notarás.'],
  hint: 'No acabes el turno en un borde: con viento loco y poco peso, cualquier golpe te saca. Engánchate con el Látigo Cepa a una repisa.',
  outro: 'Sobreviviste al viento solar. Un Globo: aquí casi no lo necesitas, pero queda mono.',
};

export const LEVEL_11_3B: StoryLevelDef = {
  id: '11-3B',
  chapter: 11,
  code: '11-3B',
  title: 'Lluvia de estrellas',
  tagline: 'Cajas en islas flotantes. Sin enemigos y sin prisa… salvo seis rondas.',
  branch: 'easy',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 1130404,
  turnTime: 60,
  untimed: true,
  gravity: 0.4,
  initialWind: 0,
  roundLimit: 6,
  terrain: {
    islands: [{ points: [[180, 660], [340, 640], [500, 650], [640, 690]], shore: 70 }],
    platforms: [
      { x: 880, y: 560, w: 150, h: 30 },
      { x: 1180, y: 450, w: 150, h: 30 },
      { x: 1500, y: 380, w: 150, h: 30 },
      { x: 1840, y: 470, w: 160, h: 30 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { vine_whip: 3, rock_girder: 1 },
  crates: [
    { x: 880, kind: 'berry' },
    { x: 1500, kind: 'medkit' },
    { x: 1840, kind: 'ammo', weaponId: 'super_pokeball' },
  ],
  objectives: [{ kind: 'collect_crates', count: 2 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Una lluvia de estrellas… bueno, de cajas. Están en islas flotantes. Sin peso, saltar es un paseo.' }] }],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 3 }],
  reward: 'heal_team',
  intro: ['Cajas flotando en el cielo. Nadie te dispara. Por una vez.', 'Coge dos en seis rondas.'],
  hint: 'Las cajas caen sobre sus islas. Salta de isla en isla: con tan poco peso, un salto hacia delante cubre todo el hueco.',
  outro: 'Has cazado estrellas. Tu equipo descansa en una nube. Literalmente.',
};

export const LEVEL_11_4: StoryLevelDef = {
  id: '11-4',
  chapter: 11,
  code: '11-4',
  title: 'Gravedad intermitente',
  tagline: 'La gravedad va y viene cada dos rondas. Controla la isla central.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1140505,
  turnTime: 45,
  gravity: 0.4,
  terrain: {
    islands: [
      { points: [[180, 660], [320, 630], [480, 640], [620, 680]], shore: 60 },
      { points: [[1780, 680], [1920, 640], [2060, 630], [2200, 660]], shore: 60 },
    ],
    platforms: [
      { x: 1200, y: 520, w: 300, h: 44 },
      { x: 880, y: 620, w: 140, h: 28 },
      { x: 1520, y: 620, w: 140, h: 28 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  enemies: {
    name: 'Ingenieros de la Arquitecta',
    color: '#4F46E5',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'metaworm', name: 'Ingeniero', x: 1920 },
      { skinId: 'flygaworm', name: 'Ingeniero', x: 2060 },
      { skinId: 'zapworm', name: 'Ingeniero', x: 2140 },
    ],
  },
  props: [{ id: 'centro', kind: 'zone', x: 1200, fromY: 460 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Sus ingenieros juegan con la gravedad. Ahora flotas. Dentro de dos rondas… ya veremos.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'gravity', scale: 1 }, { kind: 'banner', text: '¡VUELVE LA GRAVEDAD!', color: DANGER }, { kind: 'say', text: 'Gravedad normal. Quien estuviera en el aire… que se agarre.' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'gravity', scale: 0.35 }, { kind: 'banner', text: '¡SIN PESO OTRA VEZ!', color: SKY }] },
    { trigger: { round: 7 }, actions: [{ kind: 'gravity', scale: 1.4 }, { kind: 'banner', text: '¡GRAVEDAD DOBLE!', color: DANGER }, { kind: 'say', text: 'Y ahora pesas el doble. Los saltos, cortitos.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['La isla central es la zona. La gravedad cambia cada dos rondas.', 'Salta con poco peso. Pelea con peso normal.'],
  hint: 'Aprovecha las rondas sin peso (1-2 y 5-6) para saltar a la isla central desde las plataformas bajas. Con la gravedad normal, quédate quieto dentro.',
  outro: 'Rey de la isla que flota. La Arquitecta nos manda a su Equilibrista. Ya era hora.',
};

export const LEVEL_11_5: StoryLevelDef = {
  id: '11-5',
  chapter: 11,
  code: '11-5',
  title: 'El Equilibrista',
  tagline: 'Salta de isla flotante en isla flotante y cambia la gravedad a su antojo.',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  seed: 1150606,
  turnTime: 45,
  gravity: 0.5,
  terrain: {
    islands: [{ points: [[180, 650], [320, 620], [480, 630], [640, 670]], shore: 60 }],
    platforms: [
      { x: 960, y: 560, w: 200, h: 40 },
      { x: 1300, y: 460, w: 200, h: 40 },
      { x: 1640, y: 540, w: 200, h: 40 },
      { x: 1980, y: 450, w: 240, h: 40 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'El Equilibrista',
    color: '#3730A3',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, draco_meteor: 2, thunder: 2, seed_bomb: Infinity },
    members: [
      { skinId: 'flygaworm', name: 'Equilibrista', x: 1980, fromY: 400, hpMul: 2.5, boss: true },
      { skinId: 'zapworm', name: 'Acróbata', x: 1640, fromY: 490, hpMul: 0.6 },
      { skinId: 'gompworm', name: 'Acróbata', x: 1300, fromY: 410, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'El Equilibrista',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Salta entre islas flotantes: la próxima está marcada',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El Equilibrista de la Arquitecta. Dragón contra Dragón le duele. Y odia la gravedad: la cambia cuando se pone nervioso.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_hop', spots: [1300, 1980, 960, 1640] },
        { kind: 'gravity', scale: 0.3 },
        { kind: 'banner', text: '¡CASI SIN PESO!', color: SKY },
        { kind: 'say', text: 'Ahora salta de isla en isla y quita casi todo el peso. Que nadie se acerque a un borde.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gravity', scale: 1.5 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡GRAVEDAD APLASTANTE!', color: DANGER },
        { kind: 'say', text: '¡Gravedad aplastante y minas! Se ha cansado de hacer equilibrios.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Equilibrista guarda este fragmento. Nunca toca el suelo.', 'Cometa Draco contra él. Y cuidado con los bordes.'],
  hint: 'Sigue la marca de su próxima isla. En la fase 2, apenas pesas: no te asomes a los bordes. En la fase 3 pesas mucho: no saltes, dispara.',
  outro: 'El Equilibrista pierde el equilibrio… y se une a nosotros. Siguiente fragmento: uno que no funciona bien.',
};

export const CHAPTER_11_LEVELS: readonly StoryLevelDef[] = [LEVEL_11_1, LEVEL_11_2, LEVEL_11_3A, LEVEL_11_3B, LEVEL_11_4, LEVEL_11_5];
