import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from './biomes';
import { HELD_ITEMS, HeldItemId } from './heldItems';
import { POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { grantTrainerXp, TrainerProfile } from './progression';
import { ElementType } from './typeChart';
import { PRNG } from '../engine/PRNG';
import { MatchConfig } from '../engine/types';

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  cadence: 'daily' | 'weekly';
  target: number;
  xpReward: number;
  rewardLabel: string;
  kind:
    | 'win_with_type'
    | 'trigger_combos'
    | 'drown_enemy'
    | 'evolve_worm'
    | 'win_daily'
    | 'deal_damage'
    | 'story_level'
    | 'story_stars';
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
}

const MISSIONS_STORAGE_KEY = 'pokeworms_missions_v1';
const DAILY_STORAGE_KEY = 'pokeworms_daily_v1';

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

function writeJson(key: string, value: unknown): void {
  try {
    getBrowserStorage()?.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota / privacy-mode errors
  }
}

export function getTodayDateKey(date: Date = new Date()): string {
  // Always use UTC date so every player worldwide gets the exact same Daily Challenge
  return date.toISOString().slice(0, 10);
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

export function buildDailyMissions(date: Date = new Date()): MissionDef[] {
  const dateKey = getTodayDateKey(date);
  const rng = new PRNG(hashDateToSeed(`missions-${dateKey}`));
  const elementChoices: { type: ElementType; label: string }[] = [
    { type: 'water', label: 'Agua' },
    { type: 'fire', label: 'Fuego' },
    { type: 'grass', label: 'Planta' },
    { type: 'electric', label: 'Eléctrico' },
    { type: 'ghost', label: 'Fantasma' },
    { type: 'dragon', label: 'Dragón' },
  ];
  const pickedEl = rng.pick(elementChoices);

  return [
    {
      id: `daily_type_${dateKey}`,
      title: `Maestro ${pickedEl.label}`,
      description: `Gana 1 partida llevando un worm tipo ${pickedEl.label}`,
      cadence: 'daily',
      target: 1,
      xpReward: 150,
      rewardLabel: '+150 XP',
      kind: 'win_with_type',
      elementFilter: pickedEl.type,
    },
    {
      id: `daily_combos_${dateKey}`,
      title: 'Alquimista Elemental',
      description: 'Provoca 3 combos elementales en el terreno',
      cadence: 'daily',
      target: 3,
      xpReward: 120,
      rewardLabel: '+120 XP',
      kind: 'trigger_combos',
    },
    {
      id: `daily_drown_${dateKey}`,
      title: '¡Al Agua Patos!',
      description: 'Tira a un enemigo al agua, lava o niebla',
      cadence: 'daily',
      target: 1,
      xpReward: 100,
      rewardLabel: '+100 XP',
      kind: 'drown_enemy',
    },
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
      id: `weekly_story_stars_${getWeekKey(date)}`,
      title: 'Cazaestrellas',
      description: 'Consigue 9 estrellas en niveles de historia esta semana',
      cadence: 'weekly',
      target: 9,
      xpReward: 350,
      rewardLabel: '+350 XP',
      kind: 'story_stars',
    },
    {
      id: `weekly_damage_${getWeekKey(date)}`,
      title: 'Lluvia de Golpes',
      description: 'Inflige 1.000 de daño en total esta semana',
      cadence: 'weekly',
      target: 1000,
      xpReward: 400,
      rewardLabel: '+400 XP',
      kind: 'deal_damage',
    },
  ];
}

export function buildDailyChallengeConfig(date: Date = new Date()): {
  dateKey: string;
  config: MatchConfig;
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

  return { dateKey, config };
}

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

export function recordMissionMatchResult(params: {
  won: boolean;
  playerTypes: readonly ElementType[];
  combosTriggered: number;
  enemiesDrowned: number;
  wormsEvolved: number;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  turnsPlayed?: number;
  totalDamage?: number;
  biome?: BiomeId;
  topography?: TopographyId;
  seed?: number;
}): { newlyCompleted: MissionDef[]; dailyScore?: number } {
  const newlyCompleted = advanceMissions((m) => {
    let delta = 0;
    if (m.kind === 'win_with_type' && params.won && m.elementFilter) {
      if (params.playerTypes.includes(m.elementFilter)) delta = 1;
    } else if (m.kind === 'trigger_combos') {
      delta = params.combosTriggered;
    } else if (m.kind === 'drown_enemy') {
      delta = params.enemiesDrowned;
    } else if (m.kind === 'evolve_worm') {
      delta = params.wormsEvolved;
    } else if (m.kind === 'deal_damage') {
      delta = Math.max(0, Math.round(params.totalDamage ?? 0));
    } else if (m.kind === 'win_daily' && params.won && params.isDailyChallenge) {
      delta = 1;
    }
    return delta;
  });

  let dailyScore: number | undefined;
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
      };
      // Keep only the most recent records (date keys sort lexicographically).
      const keep = Object.keys(existing).sort().slice(-DAILY_RECORDS_KEPT);
      writeJson(
        DAILY_STORAGE_KEY,
        Object.fromEntries(keep.map((k) => [k, existing[k]])),
      );
    }
  }

  return { newlyCompleted, dailyScore };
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

/** A won story level (replays count too) and the stars it earned this time. */
export function recordStoryMissionProgress(params: { won: boolean; stars: number }): MissionDef[] {
  if (!params.won) return [];
  return advanceMissions((m) => {
    if (m.kind === 'story_level') return 1;
    if (m.kind === 'story_stars') return Math.max(0, Math.floor(params.stars));
    return 0;
  });
}

export function getTodayDailyRecord(): DailyChallengeRecord | null {
  return readJsonRecord<DailyChallengeRecord>(DAILY_STORAGE_KEY)[getTodayDateKey()] ?? null;
}

export function claimMissionReward(missionId: string): {
  claimed: boolean;
  xpAwarded: number;
  leveledUp: boolean;
  profile: TrainerProfile | null;
} {
  const missions = buildDailyMissions();
  const def = missions.find((m) => m.id === missionId);
  const progress = loadMissionProgress();
  const entry = progress[missionId];
  if (!def || !entry || !entry.completed || entry.claimed) {
    return { claimed: false, xpAwarded: 0, leveledUp: false, profile: null };
  }
  progress[missionId] = { ...entry, claimed: true };
  saveMissionProgress(progress);
  const res = grantTrainerXp(def.xpReward);
  return {
    claimed: true,
    xpAwarded: def.xpReward,
    leveledUp: res.leveledUp,
    profile: res.profile,
  };
}
