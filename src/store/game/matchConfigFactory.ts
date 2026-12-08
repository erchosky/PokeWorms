import { BIOMES, TOPOGRAPHIES } from '../../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../../data/heldItems';
import { POKEMON_SKINS } from '../../data/pokemonSkins';
import { MATCH_SCHEMES } from '../../data/schemes';
import { ControllerType, MatchConfig, TeamConfig } from '../../engine/types';

export function cloneMatchConfig(cfg: MatchConfig): MatchConfig {
  return {
    ...cfg,
    teams: cfg.teams.map((t) => ({
      ...t,
      members: t.members.map((m) => ({ ...m })),
    })),
  };
}

export const TEAM_PALETTE = ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'] as const;

export function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildRandomMembers(count: number, offset: number = 0): TeamConfig['members'] {
  const shuffled = fisherYatesShuffle(POKEMON_SKINS).slice(0, count);
  while (shuffled.length < count) {
    shuffled.push(POKEMON_SKINS[(shuffled.length + offset) % POKEMON_SKINS.length]);
  }
  return shuffled.map((s) => ({ name: s.name, skinId: s.id }));
}

export const VALID_CONTROLLERS: ReadonlySet<string> = new Set([
  'human',
  'ai_novice',
  'ai_trainer',
  'ai_champion',
  'ai_lv1',
  'ai_lv2',
  'ai_lv3',
  'ai_lv4',
  'ai_lv5',
]);

export const VALID_SD_VARIANTS: ReadonlySet<string> = new Set(['water_rise', 'terrain_crumble', 'storm_fury']);

export const VALID_TIMES_OF_DAY: ReadonlySet<string> = new Set(['day', 'dawn', 'night']);

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

export function sanitizeMatchConfig(raw: MatchConfig): MatchConfig {
  // Saved setups come from localStorage (older versions, manual edits): validate every id
  // so a removed biome/item/scheme can never crash match start.
  const defaults = createDefaultSetup();
  const base = raw && Array.isArray(raw.teams) && raw.teams.length >= 2 ? raw : defaults;
  const cfg = cloneMatchConfig(base);
  cfg.biome = BIOMES.some((b) => b.id === cfg.biome) ? cfg.biome : defaults.biome;
  cfg.topography = TOPOGRAPHIES.some((t) => t.id === cfg.topography) ? cfg.topography : defaults.topography;
  if (cfg.scheme !== undefined && !MATCH_SCHEMES.some((sc) => sc.id === cfg.scheme)) cfg.scheme = undefined;
  cfg.turnTime = clampInt(cfg.turnTime, 10, 120, defaults.turnTime);
  cfg.suddenDeathTurn = clampInt(cfg.suddenDeathTurn, 0, 60, defaults.suddenDeathTurn);
  cfg.crateFrequency = clampInt(cfg.crateFrequency, 0, 10, defaults.crateFrequency);
  if (cfg.suddenDeathVariant !== undefined && !VALID_SD_VARIANTS.has(cfg.suddenDeathVariant)) {
    cfg.suddenDeathVariant = undefined;
  }
  if (cfg.timeOfDay !== undefined && !VALID_TIMES_OF_DAY.has(cfg.timeOfDay)) cfg.timeOfDay = undefined;
  const usedColors = new Set<string>();
  cfg.teams = cfg.teams.slice(0, 4).map((t, idx) => {
    let color = t.color;
    if (usedColors.has(color)) {
      color =
        TEAM_PALETTE.find((c) => !usedColors.has(c)) ??
        TEAM_PALETTE[idx % TEAM_PALETTE.length];
    }
    usedColors.add(color);
    const name = (typeof t.name === 'string' ? t.name.trim() : '') || `Equipo ${idx + 1}`;
    const controller = VALID_CONTROLLERS.has(t.controller) ? t.controller : idx === 0 ? 'human' : 'ai_lv3';
    const rawMembers = Array.isArray(t.members) && t.members.length > 0 ? t.members : defaults.teams[0].members;
    const members = rawMembers.slice(0, 5).map((m) => {
      const skin = POKEMON_SKINS.find((s) => s.id === m?.skinId) ?? POKEMON_SKINS[0];
      const heldItem: HeldItemId = HELD_ITEMS.some((h) => h.id === m?.heldItem) ? m.heldItem! : 'none';
      return {
        skinId: skin.id,
        name: (typeof m?.name === 'string' ? m.name.trim() : '') || skin.name,
        heldItem,
      };
    });
    return { ...t, id: typeof t.id === 'string' && t.id ? t.id : `team_${idx + 1}`, name, color, controller, members };
  });
  cfg.seed = Math.max(0, Math.floor(Math.abs(Number(cfg.seed) || 0)));
  return cfg;
}

export function createDefaultSetup(): MatchConfig {
  return {
    teams: [
      {
        id: 'team_1',
        name: 'Equipo Kanto',
        color: TEAM_PALETTE[0],
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', heldItem: 'focus_sash' },
          { name: 'Pikaworm', skinId: 'pikaworm', heldItem: 'air_balloon' },
          { name: 'Blastworm', skinId: 'blastworm', heldItem: 'heavy_boots' },
        ],
      },
      {
        id: 'team_2',
        name: 'Equipo Rocket',
        color: TEAM_PALETTE[1],
        controller: 'ai_lv3',
        members: [
          { name: 'Gengworm', skinId: 'gengworm', heldItem: 'focus_sash' },
          { name: 'Tyranworm', skinId: 'tyranworm', heldItem: 'heavy_boots' },
          { name: 'Venuworm', skinId: 'venuworm', heldItem: 'leftovers' },
        ],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: randomSeed(),
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    scheme: 'classic',
    legendaryEventEnabled: true,
    weatherEnabled: true,
  };
}

export function aiLevelToController(lv: number): ControllerType {
  const clamped = Math.max(1, Math.min(5, Math.round(lv)));
  return `ai_lv${clamped}` as ControllerType;
}

export function createQuickMatchConfig(adaptiveDelta: number = 0): MatchConfig {
  const biome = BIOMES[Math.floor(Math.random() * BIOMES.length)].id;
  const topography = TOPOGRAPHIES[Math.floor(Math.random() * TOPOGRAPHIES.length)].id;
  const pool = fisherYatesShuffle(POKEMON_SKINS);
  const aiController = aiLevelToController(3 + adaptiveDelta);
  return {
    teams: [
      {
        id: 'team_1',
        name: 'Tus Poké-Worms',
        color: TEAM_PALETTE[0],
        controller: 'human',
        members: pool.slice(0, 3).map((s) => ({ name: s.name, skinId: s.id })),
      },
      {
        id: 'team_2',
        name: 'Rivales CPU',
        color: TEAM_PALETTE[1],
        controller: aiController,
        members: pool.slice(3, 6).map((s) => ({ name: s.name, skinId: s.id })),
      },
    ],
    biome,
    topography,
    seed: randomSeed(),
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    scheme: 'classic',
    humanFirst: true,
  };
}
