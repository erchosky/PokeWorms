import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from './biomes';
import { markLocalSaveDirty } from './cloudSave';
import { HELD_ITEMS, HeldItemId } from './heldItems';
import { POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { grantBonusTickets, grantTrainerXp, loadTrainerProfile, saveTrainerProfile, TrainerProfile } from './progression';
import { ElementType, TYPE_META } from './typeChart';
import { PRNG } from '../engine/PRNG';
import { MatchConfig } from '../engine/types';

export type MissionKind =
  | 'win_with_type'
  | 'trigger_combos'
  | 'drown_enemy'
  | 'win_daily'
  | 'deal_damage'
  | 'story_level'
  | 'story_stars'
  | 'get_kos'
  | 'super_effective'
  | 'use_signature'
  | 'win_matches'
  | 'weapon_variety'
  | 'daily_played';

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  cadence: 'daily' | 'weekly';
  target: number;
  xpReward: number;
  /** Capture Tickets paid on claim (weekly missions). */
  ticketReward?: number;
  rewardLabel: string;
  kind: MissionKind;
  elementFilter?: ElementType;
}

export interface MissionProgress {
  missionId: string;
  current: number;
  completed: boolean;
  claimed?: boolean;
}

export interface DailyChallengeRecord {
  dateKey: string;
  seed: number;
  biome: BiomeId;
  topography: TopographyId;
  bestScore: number;
  bestTurns: number;
  completed: boolean;
  /** Mutator of that day (see DAILY_MUTATORS). */
  mutatorId?: string;
}

/** Consecutive days with a finished Daily Challenge (any result counts, a win is not required). */
export interface DailyStreak {
  current: number;
  best: number;
  lastDateKey: string;
  totalPlayed: number;
}

export const MISSIONS_STORAGE_KEY = 'pokeworms_missions_v1';
export const DAILY_STORAGE_KEY = 'pokeworms_daily_v1';
export const DAILY_STREAK_STORAGE_KEY = 'pokeworms_daily_streak_v1';

const DAILY_RECORDS_KEPT = 30;

interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getBrowserStorage(): SimpleStorage | null {
  const g = globalThis as unknown as { localStorage?: SimpleStorage };
  return g.localStorage ?? null;
}

/** Reads a JSON object map from storage; corrupt/non-object payloads yield `{}`. */
function readJsonRecord<T>(key: string): Record<string, T> {
  try {
    const raw = getBrowserStorage()?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

/** Writes a save that travels with the account (cloud sync picks the change up). */
function writeJson(key: string, value: unknown): void {
  try {
    getBrowserStorage()?.setItem(key, JSON.stringify(value));
    markLocalSaveDirty();
  } catch {
    // ignore storage quota / privacy-mode errors
  }
}

export function getTodayDateKey(date: Date = new Date()): string {
  // Always use UTC date so every player worldwide gets the exact same Daily Challenge
  return date.toISOString().slice(0, 10);
}

/** The UTC day before `dateKey` (YYYY-MM-DD). */
export function previousDateKey(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return getTodayDateKey(d);
}

export function hashDateToSeed(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 899999) + 100000;
}

/** ISO-8601 week key in UTC, consistent with the UTC daily key so all players roll over together. */
export function getWeekKey(date: Date = new Date()): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(copy.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((copy.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${copy.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

// ==================== MISSIONS ====================

const ELEMENT_CHOICES: readonly ElementType[] = ['water', 'fire', 'grass', 'electric', 'ghost', 'dragon', 'psychic', 'fighting', 'rock'];

type MissionTemplate = (key: string, rng: PRNG) => MissionDef;

/** Daily pool: two are drawn each day (seeded by the date, same for everyone). */
const DAILY_POOL: readonly MissionTemplate[] = [
  (key, rng) => {
    const el = rng.pick(ELEMENT_CHOICES);
    const label = TYPE_META[el].label;
    return { id: `daily_type_${key}`, title: `Maestro ${label}`, description: `Gana 1 partida llevando un Poké-Worm tipo ${label}`, cadence: 'daily', target: 1, xpReward: 150, rewardLabel: '+150 XP', kind: 'win_with_type', elementFilter: el };
  },
  (key) => ({ id: `daily_combos_${key}`, title: 'Alquimista Elemental', description: 'Provoca 3 combos elementales en el terreno', cadence: 'daily', target: 3, xpReward: 120, rewardLabel: '+120 XP', kind: 'trigger_combos' }),
  (key) => ({ id: `daily_drown_${key}`, title: '¡Al Agua Patos!', description: 'Tira a un enemigo al agua, lava o niebla', cadence: 'daily', target: 1, xpReward: 100, rewardLabel: '+100 XP', kind: 'drown_enemy' }),
  (key) => ({ id: `daily_kos_${key}`, title: 'Cazador de KOs', description: 'Consigue 3 KOs', cadence: 'daily', target: 3, xpReward: 120, rewardLabel: '+120 XP', kind: 'get_kos' }),
  (key) => ({ id: `daily_super_${key}`, title: 'Profesor de Tipos', description: 'Acierta 4 golpes súper eficaces', cadence: 'daily', target: 4, xpReward: 120, rewardLabel: '+120 XP', kind: 'super_effective' }),
  (key) => ({ id: `daily_signature_${key}`, title: 'Movimiento Firma', description: 'Usa el movimiento firma de 2 Poké-Worms', cadence: 'daily', target: 2, xpReward: 110, rewardLabel: '+110 XP', kind: 'use_signature' }),
  (key) => ({ id: `daily_win_${key}`, title: 'Victoria del Día', description: 'Gana 2 partidas', cadence: 'daily', target: 2, xpReward: 130, rewardLabel: '+130 XP', kind: 'win_matches' }),
  (key) => ({ id: `daily_arsenal_${key}`, title: 'Navaja Suiza', description: 'Usa 5 armas distintas en una partida', cadence: 'daily', target: 1, xpReward: 110, rewardLabel: '+110 XP', kind: 'weapon_variety' }),
];

/** Weekly pool: one is drawn each week, next to the fixed story-stars mission. Both pay a ticket. */
const WEEKLY_POOL: readonly MissionTemplate[] = [
  (key) => ({ id: `weekly_damage_${key}`, title: 'Lluvia de Golpes', description: 'Inflige 1.000 de daño en total esta semana (historia incluida)', cadence: 'weekly', target: 1000, xpReward: 400, ticketReward: 1, rewardLabel: '+400 XP · 🎟️', kind: 'deal_damage' }),
  (key) => ({ id: `weekly_wins_${key}`, title: 'Racha Ganadora', description: 'Gana 5 partidas esta semana', cadence: 'weekly', target: 5, xpReward: 400, ticketReward: 1, rewardLabel: '+400 XP · 🎟️', kind: 'win_matches' }),
  (key) => ({ id: `weekly_kos_${key}`, title: 'Temporada de Caza', description: 'Consigue 15 KOs esta semana', cadence: 'weekly', target: 15, xpReward: 400, ticketReward: 1, rewardLabel: '+400 XP · 🎟️', kind: 'get_kos' }),
  (key) => ({ id: `weekly_daily_${key}`, title: 'Fiel al Reto', description: 'Juega 3 Retos Diarios esta semana', cadence: 'weekly', target: 3, xpReward: 450, ticketReward: 1, rewardLabel: '+450 XP · 🎟️', kind: 'daily_played' }),
];

/**
 * Today's missions: «gana el Reto Diario», two from the daily pool, the story daily, the weekly
 * story stars and one from the weekly pool. Seeded by date/week, so every player gets the same.
 */
export function buildDailyMissions(date: Date = new Date()): MissionDef[] {
  const dateKey = getTodayDateKey(date);
  const weekKey = getWeekKey(date);
  const rng = new PRNG(hashDateToSeed(`missions-${dateKey}`));
  const pool = [...DAILY_POOL];
  const picks: MissionTemplate[] = [];
  for (let i = 0; i < 2 && pool.length > 0; i++) picks.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  const weekRng = new PRNG(hashDateToSeed(`weekly-${weekKey}`));
  const weekly = WEEKLY_POOL[weekRng.int(0, WEEKLY_POOL.length - 1)];

  return [
    {
      id: `daily_challenge_${dateKey}`,
      title: 'Campeón del Día',
      description: 'Gana el Reto Diario de hoy (con su mutador)',
      cadence: 'daily',
      target: 1,
      xpReward: 150,
      rewardLabel: '+150 XP',
      kind: 'win_daily',
    },
    ...picks.map((t) => t(dateKey, rng)),
    {
      id: `daily_story_${dateKey}`,
      title: 'Capítulo a Capítulo',
      description: 'Supera 1 nivel del modo historia (vale repetir)',
      cadence: 'daily',
      target: 1,
      xpReward: 120,
      rewardLabel: '+120 XP',
      kind: 'story_level',
    },
    {
      id: `weekly_story_stars_${weekKey}`,
      title: 'Cazaestrellas',
      description: 'Consigue 9 estrellas en niveles de historia esta semana',
      cadence: 'weekly',
      target: 9,
      xpReward: 350,
      ticketReward: 1,
      rewardLabel: '+350 XP · 🎟️',
      kind: 'story_stars',
    },
    weekly(weekKey, weekRng),
  ];
}

// ==================== DAILY CHALLENGE ====================

export interface DailyMutator {
  id: string;
  name: string;
  emoji: string;
  description: string;
  apply: (cfg: MatchConfig, rng: PRNG) => void;
}

/**
 * The crazy rule of the day. Built only from levers the match already supports (schemes, sudden
 * death variants, time of day, crates, items, team composition), so every mutator is tested
 * simulation and plays identically for everyone on that date.
 */
export const DAILY_MUTATORS: readonly DailyMutator[] = [
  {
    id: 'latigo_loco', name: 'Látigo Loco', emoji: '🌿',
    description: 'Látigo Cepa infinito, cajas cada ronda y 45 s por turno.',
    apply: (cfg) => Object.assign(cfg, { scheme: 'roper', turnTime: 45, crateFrequency: 1 }),
  },
  {
    id: 'un_hp', name: '1 HP Caos', emoji: '💀',
    description: 'Todos empiezan con 1 HP: cada rasguño es KO.',
    apply: (cfg) => Object.assign(cfg, { scheme: 'chaos_1hp', turnTime: 20, suddenDeathTurn: 8, crateFrequency: 1 }),
  },
  {
    id: 'lluvia_super', name: 'Lluvia Súper', emoji: '☄️',
    description: 'Súper Armas desde el turno 1 y cajas cada ronda.',
    apply: (cfg) => Object.assign(cfg, { scheme: 'super_rain', crateFrequency: 1, suddenDeathTurn: 8 }),
  },
  {
    id: 'blitz', name: 'Blitz', emoji: '⏱️',
    description: 'Turnos de 18 s y Muerte Súbita en la ronda 6.',
    apply: (cfg) => Object.assign(cfg, { turnTime: 18, suddenDeathTurn: 6 }),
  },
  {
    id: 'tormenta_nocturna', name: 'Tormenta Nocturna', emoji: '🌩️',
    description: 'De noche, y en la ronda 7 llega la tormenta de la Muerte Súbita.',
    apply: (cfg) => Object.assign(cfg, { timeOfDay: 'night', suddenDeathVariant: 'storm_fury', suddenDeathTurn: 7 }),
  },
  {
    id: 'marea_alta', name: 'Marea Alta', emoji: '🌊',
    description: 'El agua empieza a subir en la ronda 5: pelea por el terreno alto.',
    apply: (cfg) => Object.assign(cfg, { suddenDeathVariant: 'water_rise', suddenDeathTurn: 5 }),
  },
  {
    id: 'derrumbe', name: 'Derrumbe', emoji: '🪨',
    description: 'Desde la ronda 6 el terreno se desmorona solo.',
    apply: (cfg) => Object.assign(cfg, { suddenDeathVariant: 'terrain_crumble', suddenDeathTurn: 6 }),
  },
  {
    id: 'cristal', name: 'Cañón de Cristal', emoji: '🔮',
    description: 'Todos llevan Vidasfera: +25% de daño y retroceso al disparar.',
    apply: (cfg) => {
      for (const t of cfg.teams) for (const m of t.members) m.heldItem = 'life_orb';
    },
  },
  {
    id: 'monotipo', name: 'Monotipo', emoji: '🧪',
    description: 'Tu equipo es de un solo tipo: busca combos y cuida tus debilidades.',
    apply: (cfg, rng) => {
      const byType = new Map<ElementType, PokemonSkinId[]>();
      for (const s of POKEMON_SKINS) {
        if (s.isLegendary) continue;
        byType.set(s.type, [...(byType.get(s.type) ?? []), s.id]);
      }
      const options = [...byType.entries()].filter(([, ids]) => ids.length >= 3);
      if (options.length === 0) return;
      const [, ids] = options[rng.int(0, options.length - 1)];
      const pool = [...ids];
      cfg.teams[0].members = cfg.teams[0].members.map((m) => {
        const skinId = pool.splice(rng.int(0, pool.length - 1), 1)[0];
        return { ...m, skinId, name: POKEMON_SKINS.find((s) => s.id === skinId)?.name ?? m.name };
      });
    },
  },
  {
    id: 'lluvia_cajas', name: 'Lluvia de Cajas', emoji: '📦',
    description: 'Cae una caja cada turno: arriesga para conseguirlas.',
    apply: (cfg) => Object.assign(cfg, { crateFrequency: 1 }),
  },
];

export function getDailyMutator(date: Date = new Date()): DailyMutator {
  const rng = new PRNG(hashDateToSeed(`daily-mutator-${getTodayDateKey(date)}`));
  return DAILY_MUTATORS[rng.int(0, DAILY_MUTATORS.length - 1)];
}

export function getDailyMutatorById(id: string | undefined): DailyMutator | undefined {
  return id ? DAILY_MUTATORS.find((m) => m.id === id) : undefined;
}

export function buildDailyChallengeConfig(date: Date = new Date()): {
  dateKey: string;
  config: MatchConfig;
  mutator: DailyMutator;
} {
  const dateKey = getTodayDateKey(date);
  const seed = hashDateToSeed(`daily-challenge-${dateKey}`);
  const rng = new PRNG(seed);
  const biome = rng.pick(BIOMES).id;
  const topography = rng.pick(TOPOGRAPHIES).id;

  const nonLegendaries = POKEMON_SKINS.filter((s) => !s.isLegendary);
  const pickUnique = (count: number): PokemonSkinId[] => {
    const pool = [...nonLegendaries];
    const picked: PokemonSkinId[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
      const idx = rng.int(0, pool.length - 1);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    return picked;
  };
  const equipItems: HeldItemId[] = HELD_ITEMS.filter((i) => i.id !== 'none').map((i) => i.id);

  const playerSkins = pickUnique(3);
  const enemySkins = pickUnique(3);

  const config: MatchConfig = {
    biome,
    topography,
    seed,
    turnTime: 30,
    suddenDeathTurn: 10,
    crateFrequency: 2,
    scheme: 'classic',
    isDailyChallenge: true,
    dailyDateKey: dateKey,
    legendaryEventEnabled: true,
    teams: [
      {
        id: 'team_1',
        name: 'Reto Diario',
        color: '#EF4444',
        controller: 'human',
        members: playerSkins.map((skinId, idx) => {
          const skin = POKEMON_SKINS.find((s) => s.id === skinId)!;
          return {
            name: skin.name,
            skinId,
            heldItem: equipItems[idx % equipItems.length],
          };
        }),
      },
      {
        id: 'team_2',
        name: 'Guardia Diaria CPU',
        color: '#3B82F6',
        controller: 'ai_lv4',
        members: enemySkins.map((skinId, idx) => {
          const skin = POKEMON_SKINS.find((s) => s.id === skinId)!;
          return {
            name: skin.name,
            skinId,
            heldItem: equipItems[(idx + 1) % equipItems.length],
          };
        }),
      },
    ],
  };

  // The mutator gets its own seeded stream so it never shifts the map/team picks above
  const mutator = getDailyMutator(date);
  mutator.apply(config, new PRNG(hashDateToSeed(`daily-mutator-apply-${dateKey}`)));

  return { dateKey, config, mutator };
}

// ==================== PROGRESS ====================

export function loadMissionProgress(): Record<string, MissionProgress> {
  return readJsonRecord<MissionProgress>(MISSIONS_STORAGE_KEY);
}

/**
 * Persists progress, keeping only the currently active missions. Expired daily/weekly
 * entries can never be claimed again, so they are dropped instead of growing forever.
 */
export function saveMissionProgress(map: Record<string, MissionProgress>): void {
  const activeIds = new Set(buildDailyMissions().map((m) => m.id));
  const pruned: Record<string, MissionProgress> = {};
  for (const [id, entry] of Object.entries(map)) {
    if (activeIds.has(id)) pruned[id] = entry;
  }
  writeJson(MISSIONS_STORAGE_KEY, pruned);
}

export function loadDailyStreak(): DailyStreak {
  const raw = readJsonRecord<unknown>(DAILY_STREAK_STORAGE_KEY) as Partial<DailyStreak>;
  return {
    current: Math.max(0, Math.floor(Number(raw.current) || 0)),
    best: Math.max(0, Math.floor(Number(raw.best) || 0)),
    lastDateKey: typeof raw.lastDateKey === 'string' ? raw.lastDateKey : '',
    totalPlayed: Math.max(0, Math.floor(Number(raw.totalPlayed) || 0)),
  };
}

/**
 * The streak as it stands today: still alive if the last finished Daily was today or yesterday,
 * otherwise 0 (it will restart at 1 with the next one).
 */
export function getActiveDailyStreak(today: string = getTodayDateKey()): DailyStreak {
  const s = loadDailyStreak();
  if (s.lastDateKey === today || s.lastDateKey === previousDateKey(today)) return s;
  return { ...s, current: 0 };
}

/** Days of streak that pay a Capture Ticket (paid by applyMatchProgression). */
export const STREAK_TICKET_MILESTONES: readonly number[] = [3, 7, 14, 21, 30];

/** Bonus XP for finishing a Daily on day `streak` of a streak. */
export function streakXpBonus(streak: number): number {
  return Math.min(70, Math.max(0, streak) * 10);
}

/** First finished Daily of a day: extends (or restarts) the streak. Same-day replays change nothing. */
function advanceDailyStreak(dateKey: string): { streak: DailyStreak; firstToday: boolean } {
  const prev = loadDailyStreak();
  if (prev.lastDateKey === dateKey) return { streak: prev, firstToday: false };
  const current = prev.lastDateKey === previousDateKey(dateKey) ? prev.current + 1 : 1;
  const streak: DailyStreak = {
    current,
    best: Math.max(prev.best, current),
    lastDateKey: dateKey,
    totalPlayed: prev.totalPlayed + 1,
  };
  writeJson(DAILY_STREAK_STORAGE_KEY, streak);
  return { streak, firstToday: true };
}

export interface MissionMatchParams {
  won: boolean;
  playerTypes: readonly ElementType[];
  combosTriggered: number;
  enemiesDrowned: number;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  turnsPlayed?: number;
  totalDamage?: number;
  kos?: number;
  superEffectiveHits?: number;
  signaturesUsed?: number;
  distinctWeapons?: number;
  biome?: BiomeId;
  topography?: TopographyId;
  seed?: number;
  mutatorId?: string;
}

export interface MissionMatchOutcome {
  newlyCompleted: MissionDef[];
  dailyScore?: number;
  /** Streak after this Daily (only set the first time a Daily is finished that day). */
  dailyStreak?: number;
}

export function recordMissionMatchResult(params: MissionMatchParams): MissionMatchOutcome {
  const newlyCompleted = advanceMissions((m) => {
    switch (m.kind) {
      case 'win_with_type':
        return params.won && m.elementFilter && params.playerTypes.includes(m.elementFilter) ? 1 : 0;
      case 'trigger_combos':
        return params.combosTriggered;
      case 'drown_enemy':
        return params.enemiesDrowned;
      case 'deal_damage':
        return Math.max(0, Math.round(params.totalDamage ?? 0));
      case 'win_daily':
        return params.won && params.isDailyChallenge ? 1 : 0;
      case 'get_kos':
        return Math.max(0, params.kos ?? 0);
      case 'super_effective':
        return Math.max(0, params.superEffectiveHits ?? 0);
      case 'use_signature':
        return Math.max(0, params.signaturesUsed ?? 0);
      case 'win_matches':
        return params.won ? 1 : 0;
      case 'weapon_variety':
        return (params.distinctWeapons ?? 0) >= 5 ? 1 : 0;
      case 'daily_played':
        return params.isDailyChallenge && params.dailyDateKey && loadDailyStreak().lastDateKey !== params.dailyDateKey ? 1 : 0;
      default:
        return 0;
    }
  });

  let dailyScore: number | undefined;
  let dailyStreak: number | undefined;
  if (params.isDailyChallenge && params.dailyDateKey) {
    const turns = Math.max(1, params.turnsPlayed ?? 1);
    const dmg = Math.max(0, params.totalDamage ?? 0);
    dailyScore = params.won
      ? Math.round(1000 + dmg * 2 + params.combosTriggered * 120 - turns * 28)
      : Math.round(dmg + params.combosTriggered * 60);
    dailyScore = Math.max(50, dailyScore);

    const existing = readJsonRecord<DailyChallengeRecord>(DAILY_STORAGE_KEY);
    const prevRec = existing[params.dailyDateKey];
    if (!prevRec || dailyScore > prevRec.bestScore || (params.won && !prevRec.completed)) {
      // Best turns only counts winning runs; a loss must never "improve" it.
      const bestTurns = params.won
        ? prevRec?.completed
          ? Math.min(prevRec.bestTurns, turns)
          : turns
        : (prevRec?.bestTurns ?? turns);
      existing[params.dailyDateKey] = {
        dateKey: params.dailyDateKey,
        seed: params.seed ?? hashDateToSeed(`daily-challenge-${params.dailyDateKey}`),
        biome: params.biome ?? 'kanto_meadow',
        topography: params.topography ?? 'islands',
        bestScore: Math.max(dailyScore, prevRec?.bestScore ?? 0),
        bestTurns,
        completed: Boolean(params.won || prevRec?.completed),
        mutatorId: params.mutatorId ?? prevRec?.mutatorId,
      };
      // Keep only the most recent records (date keys sort lexicographically).
      const keep = Object.keys(existing).sort().slice(-DAILY_RECORDS_KEPT);
      writeJson(
        DAILY_STORAGE_KEY,
        Object.fromEntries(keep.map((k) => [k, existing[k]])),
      );
    }
    const adv = advanceDailyStreak(params.dailyDateKey);
    if (adv.firstToday) dailyStreak = adv.streak.current;
  }

  return { newlyCompleted, dailyScore, dailyStreak };
}

/** Adds each active mission's delta to its saved progress; returns the missions it completed. */
function advanceMissions(deltaFor: (m: MissionDef) => number): MissionDef[] {
  const progress = loadMissionProgress();
  const newlyCompleted: MissionDef[] = [];
  for (const m of buildDailyMissions()) {
    const delta = deltaFor(m);
    if (delta <= 0) continue;
    const prev = progress[m.id] ?? { missionId: m.id, current: 0, completed: false };
    const nextVal = Math.min(m.target, prev.current + delta);
    const nowComplete = nextVal >= m.target;
    if (nowComplete && !prev.completed) newlyCompleted.push(m);
    progress[m.id] = { missionId: m.id, current: nextVal, completed: nowComplete, claimed: prev.claimed };
  }
  saveMissionProgress(progress);
  return newlyCompleted;
}

/** A won story level (replays count too), the stars it earned and the damage dealt. */
export function recordStoryMissionProgress(params: { won: boolean; stars: number; damage?: number }): MissionDef[] {
  const dmg = Math.max(0, Math.round(params.damage ?? 0));
  if (!params.won && dmg <= 0) return [];
  return advanceMissions((m) => {
    if (m.kind === 'deal_damage') return dmg;
    if (!params.won) return 0;
    if (m.kind === 'story_level') return 1;
    if (m.kind === 'story_stars') return Math.max(0, Math.floor(params.stars));
    return 0;
  });
}

export function getTodayDailyRecord(): DailyChallengeRecord | null {
  return readJsonRecord<DailyChallengeRecord>(DAILY_STORAGE_KEY)[getTodayDateKey()] ?? null;
}

/** Missions ready to claim right now. */
export function getClaimableMissions(): MissionDef[] {
  const progress = loadMissionProgress();
  return buildDailyMissions().filter((m) => progress[m.id]?.completed && !progress[m.id]?.claimed);
}

export function claimMissionReward(missionId: string): {
  claimed: boolean;
  xpAwarded: number;
  ticketsAwarded: number;
  leveledUp: boolean;
  profile: TrainerProfile | null;
} {
  const missions = buildDailyMissions();
  const def = missions.find((m) => m.id === missionId);
  const progress = loadMissionProgress();
  const entry = progress[missionId];
  if (!def || !entry || !entry.completed || entry.claimed) {
    return { claimed: false, xpAwarded: 0, ticketsAwarded: 0, leveledUp: false, profile: null };
  }
  progress[missionId] = { ...entry, claimed: true };
  saveMissionProgress(progress);
  const tickets = Math.max(0, def.ticketReward ?? 0);
  const base = tickets > 0 ? grantBonusTickets(loadTrainerProfile(), tickets) : undefined;
  if (base) saveTrainerProfile(base);
  const res = grantTrainerXp(def.xpReward, base);
  return {
    claimed: true,
    xpAwarded: def.xpReward,
    ticketsAwarded: tickets,
    leveledUp: res.leveledUp,
    profile: res.profile,
  };
}
