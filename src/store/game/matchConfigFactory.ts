import { BIOMES, TOPOGRAPHIES } from '../../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../../data/heldItems';
import { POKEMON_SKINS, PokemonSkinDef, PokemonSkinId, teamBudget, teamCost } from '../../data/pokemonSkins';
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

/** Roster entries for a set of ids (all of them when no set is given), in roster order. */
export function skinsIn(available?: ReadonlySet<PokemonSkinId>): PokemonSkinDef[] {
  const list = available ? POKEMON_SKINS.filter((s) => available.has(s.id)) : [...POKEMON_SKINS];
  return list.length > 0 ? list : [...POKEMON_SKINS];
}

/**
 * `count` random Poké-Worms from `available` (different ones while there are enough) whose total cost
 * fits the team budget. Falls back to the cheapest ones if no shuffle fits.
 */
export function pickRandomTeam(
  count: number,
  available: readonly PokemonSkinDef[],
  exclude: ReadonlySet<PokemonSkinId> = new Set(),
): PokemonSkinDef[] {
  const fresh = available.filter((s) => !exclude.has(s.id));
  const pool = fresh.length >= count ? fresh : available;
  const fill = (picked: PokemonSkinDef[]) => {
    for (let i = 0; picked.length < count; i++) picked.push(pool[i % pool.length]);
    return picked;
  };
  const budget = teamBudget(count);
  for (let attempt = 0; attempt < 60; attempt++) {
    const team = fill(fisherYatesShuffle(pool).slice(0, count));
    if (teamCost(team.map((s) => ({ skinId: s.id }))) <= budget) return team;
  }
  return fill([...pool].sort((a, b) => a.cost - b.cost).slice(0, count));
}

export function buildRandomMembers(
  count: number,
  available?: ReadonlySet<PokemonSkinId>,
  exclude?: ReadonlySet<PokemonSkinId>,
): TeamConfig['members'] {
  return pickRandomTeam(count, skinsIn(available), exclude).map((s) => ({ name: s.name, skinId: s.id }));
}

/** Swaps every locked Poké-Worm of a setup (old saves, the previous default) for an unlocked one. */
export function replaceLockedMembers(cfg: MatchConfig, unlocked: ReadonlySet<PokemonSkinId>): MatchConfig {
  if (cfg.teams.every((t) => t.members.every((m) => unlocked.has(m.skinId)))) return cfg;
  const available = skinsIn(unlocked);
  return {
    ...cfg,
    teams: cfg.teams.map((t) => {
      const used = new Set(t.members.map((m) => m.skinId));
      return {
        ...t,
        members: t.members.map((m) => {
          if (unlocked.has(m.skinId)) return m;
          // Cheapest unused unlocked one, so the swap never pushes the team over budget
          const swap =
            [...available].sort((a, b) => a.cost - b.cost).find((s) => !used.has(s.id)) ?? available[0];
          used.add(swap.id);
          const keepName = m.name && m.name !== POKEMON_SKINS.find((s) => s.id === m.skinId)?.name;
          return { ...m, skinId: swap.id, name: keepName ? m.name : swap.name };
        }),
      };
    }),
  };
}

export interface SetupIssue {
  teamIdx: number;
  kind: 'over_budget' | 'locked';
  message: string;
}

/** What stops a custom setup from starting: a team over its budget or a Poké-Worm still locked. */
export function getSetupIssues(cfg: MatchConfig, unlocked: ReadonlySet<PokemonSkinId>): SetupIssue[] {
  const issues: SetupIssue[] = [];
  cfg.teams.forEach((t, teamIdx) => {
    const cost = teamCost(t.members);
    const budget = teamBudget(t.members.length);
    if (cost > budget) {
      issues.push({ teamIdx, kind: 'over_budget', message: `${t.name} se pasa del presupuesto (${cost}/${budget} pts)` });
    }
    const locked = t.members.filter((m) => !unlocked.has(m.skinId));
    if (locked.length > 0) {
      const names = locked.map((m) => POKEMON_SKINS.find((s) => s.id === m.skinId)?.name ?? m.skinId).join(', ');
      issues.push({ teamIdx, kind: 'locked', message: `${t.name} lleva Poké-Worms bloqueados: ${names}` });
    }
  });
  return issues;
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
  // This is the custom editor boundary. A previous run cannot grant special mode rules.
  const cfg = { ...base };
  delete cfg.isDailyChallenge;
  delete cfg.dailyDateKey;
  delete cfg.dailyMutatorId;
  delete cfg.tutorial;
  delete cfg.practice;
  delete cfg.demoMode;
  delete cfg.humanFirst;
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
    t ??= defaults.teams[idx % defaults.teams.length];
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
          { name: 'Onixworm', skinId: 'onixworm', heldItem: 'heavy_boots' },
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

/**
 * Instant 3v3 against the CPU. Both teams come from the player's unlocked Poké-Worms and fit the team
 * budget, the same rules as a custom match (no free legendaries).
 */
export interface QuickMatchOptions {
  /** «Mi Equipo Titular»: play with this saved team instead of a random one. */
  starter?: { name: string; members: { name: string; skinId: PokemonSkinId; heldItem?: string }[] };
  /** First quick matches of a new player: the friendly Focus Sash / Balloon / Boots kit. */
  newcomer?: boolean;
}

/** Held items that suit each role (a random team still gets a sensible tactical layer). */
const ROLE_ITEMS: Record<PokemonSkinDef['role'], readonly HeldItemId[]> = {
  tank: ['leftovers', 'assault_vest', 'rocky_helmet'],
  agile: ['air_balloon', 'choice_scarf', 'focus_sash'],
  artillery: ['life_orb', 'focus_sash', 'heavy_boots'],
  brawler: ['rocky_helmet', 'heavy_boots', 'life_orb'],
  support: ['leftovers', 'focus_sash', 'assault_vest'],
  hybrid: ['focus_sash', 'life_orb', 'air_balloon'],
};

/** The beginner kit: easy to read and forgiving (survive one hit, float once, don't fly off). */
const NEWCOMER_ITEMS: readonly HeldItemId[] = ['focus_sash', 'air_balloon', 'heavy_boots'];

/** One item per member, by role, never repeating an item inside the team while there are options. */
export function assignRoleItems(team: readonly PokemonSkinDef[], newcomer = false): HeldItemId[] {
  if (newcomer) return team.map((_, i) => NEWCOMER_ITEMS[i % NEWCOMER_ITEMS.length]);
  const used = new Set<HeldItemId>();
  return team.map((s) => {
    const options = ROLE_ITEMS[s.role] ?? ROLE_ITEMS.hybrid;
    const fresh = options.filter((id) => !used.has(id));
    const pick = (fresh.length > 0 ? fresh : options)[Math.floor(Math.random() * (fresh.length > 0 ? fresh.length : options.length))];
    used.add(pick);
    return pick;
  });
}

export function createQuickMatchConfig(
  adaptiveDelta: number = 0,
  unlocked?: ReadonlySet<PokemonSkinId>,
  options: QuickMatchOptions = {},
): MatchConfig {
  const biome = BIOMES[Math.floor(Math.random() * BIOMES.length)].id;
  const topography = TOPOGRAPHIES[Math.floor(Math.random() * TOPOGRAPHIES.length)].id;
  const available = skinsIn(unlocked);
  const starter = options.starter
    ? options.starter.members
        .slice(0, 5)
        .map((m) => ({ ...m, def: POKEMON_SKINS.find((s) => s.id === m.skinId) }))
        .filter((m) => m.def && (!unlocked || unlocked.has(m.def.id)))
    : [];
  const useStarter = starter.length >= 1;
  const teamSize = useStarter ? starter.length : 3;
  const playerTeam = useStarter ? starter.map((m) => m.def!) : pickRandomTeam(3, available);
  const cpuTeam = pickRandomTeam(teamSize, available, new Set(playerTeam.map((s) => s.id)));
  const aiController = aiLevelToController(3 + adaptiveDelta);
  const playerItems = assignRoleItems(playerTeam, options.newcomer);
  const cpuItems = assignRoleItems(cpuTeam, options.newcomer);
  return {
    teams: [
      {
        id: 'team_1',
        name: useStarter ? options.starter!.name : 'Tus Poké-Worms',
        color: TEAM_PALETTE[0],
        controller: 'human',
        members: useStarter
          ? starter.map((m, i) => ({
              name: m.name || m.def!.name,
              skinId: m.def!.id,
              // A saved team keeps its own items; empty slots still get a role item
              heldItem: HELD_ITEMS.some((h) => h.id === m.heldItem && h.id !== 'none') ? (m.heldItem as HeldItemId) : playerItems[i],
            }))
          : playerTeam.map((s, i) => ({ name: s.name, skinId: s.id, heldItem: playerItems[i] })),
      },
      {
        id: 'team_2',
        name: 'Rivales CPU',
        color: TEAM_PALETTE[1],
        controller: aiController,
        members: cpuTeam.map((s, i) => ({ name: s.name, skinId: s.id, heldItem: cpuItems[i] })),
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
    aimAssistArc: true,
  };
}
