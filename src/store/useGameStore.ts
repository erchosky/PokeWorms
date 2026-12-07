import { create } from 'zustand';
import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
import {
  buildDailyChallengeConfig,
  MissionDef,
  recordMissionMatchResult,
} from '../data/missions';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from '../data/pokemonSkins';
import { getSchemeById } from '../data/schemes';
import { createTutorialConfig } from '../data/tutorial';
import {
  ControllerType,
  HudSnapshot,
  MatchConfig,
  MatchSchemeId,
  MatchSummary,
  TeamConfig,
} from '../engine/types';
import { musicSequencer } from '../audio/MusicSequencer';
import { soundEngine } from '../audio/SoundEngine';

const SETTINGS_STORAGE_KEY = 'pokeworms_settings_v1';

interface PersistedSettings {
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  particleQuality: 'high' | 'low';
  showFps: boolean;
}

function loadSettings(): PersistedSettings {
  const defaults: PersistedSettings = {
    sfxVolume: 0.72,
    musicVolume: 0.28,
    musicEnabled: false,
    particleQuality: 'high',
    showFps: false,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaults;
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const merged: PersistedSettings = {
      sfxVolume: typeof parsed.sfxVolume === 'number' ? Math.max(0, Math.min(1, parsed.sfxVolume)) : defaults.sfxVolume,
      musicVolume: typeof parsed.musicVolume === 'number' ? Math.max(0, Math.min(1, parsed.musicVolume)) : defaults.musicVolume,
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : defaults.musicEnabled,
      particleQuality: parsed.particleQuality === 'low' ? 'low' : 'high',
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : defaults.showFps,
    };
    soundEngine.setVolume(merged.sfxVolume);
    musicSequencer.setVolume(merged.musicVolume);
    return merged;
  } catch {
    return defaults;
  }
}

let settingsSaveTimer: number | null = null;
let pendingSettingsPatch: PersistedSettings | null = null;
function flushPendingSettings(): void {
  if (!pendingSettingsPatch || typeof window === 'undefined' || !window.localStorage) return;
  const patch = pendingSettingsPatch;
  pendingSettingsPatch = null;
  if (settingsSaveTimer !== null) {
    window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
  }
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(patch));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingSettings);
}

function saveSettings(patch: PersistedSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  pendingSettingsPatch = patch;
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = window.setTimeout(() => {
    flushPendingSettings();
  }, 200);
}

function cloneMatchConfig(cfg: MatchConfig): MatchConfig {
  return {
    ...cfg,
    teams: cfg.teams.map((t) => ({
      ...t,
      members: t.members.map((m) => ({ ...m })),
    })),
  };
}

const initialSettings = loadSettings();

export type AppScreen = 'menu' | 'setup' | 'online' | 'playing' | 'victory';

export const TEAM_PALETTE = ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'] as const;

export function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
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

export function sanitizeMatchConfig(raw: MatchConfig): MatchConfig {
  const cfg = cloneMatchConfig(raw);
  const usedColors = new Set<string>();
  cfg.teams = cfg.teams.slice(0, 4).map((t, idx) => {
    let color = t.color;
    if (usedColors.has(color)) {
      color =
        TEAM_PALETTE.find((c) => !usedColors.has(c)) ??
        TEAM_PALETTE[idx % TEAM_PALETTE.length];
    }
    usedColors.add(color);
    const name = t.name.trim() || `Equipo ${idx + 1}`;
    const members = t.members.slice(0, 5).map((m) => {
      const skin = POKEMON_SKINS.find((s) => s.id === m.skinId) ?? POKEMON_SKINS[0];
      return {
        skinId: skin.id,
        name: m.name.trim() || skin.name,
        heldItem: m.heldItem ?? 'none',
      };
    });
    return { ...t, name, color, members };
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

export function createQuickMatchConfig(): MatchConfig {
  const biome = BIOMES[Math.floor(Math.random() * BIOMES.length)].id;
  const topography = TOPOGRAPHIES[Math.floor(Math.random() * TOPOGRAPHIES.length)].id;
  const pool = fisherYatesShuffle(POKEMON_SKINS);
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
        controller: 'ai_trainer',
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
  };
}

interface GameStoreState {
  screen: AppScreen;
  setupConfig: MatchConfig;
  activeMatchConfig: MatchConfig | null;
  matchRunId: number;
  hud: HudSnapshot | null;
  lastSummary: MatchSummary | null;
  recentlyCompletedMissions: MissionDef[];

  // Modals & settings
  arsenalOpen: boolean;
  typeChartOpen: boolean;
  pauseOpen: boolean;
  settingsOpen: boolean;
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  particleQuality: 'high' | 'low';
  showFps: boolean;

  // Actions
  setScreen: (screen: AppScreen) => void;
  startQuickMatch: () => void;
  startDailyChallenge: () => void;
  startTutorial: () => void;
  startConfiguredMatch: () => void;
  startOnlineMatch: (config: MatchConfig, initialHud: HudSnapshot) => void;
  rematch: () => void;
  restartSameSeed: () => void;
  returnToMenu: () => void;

  // Setup mutations
  setTeamCount: (count: number) => void;
  setTeamSize: (size: number) => void;
  updateTeam: (
    teamIdx: number,
    patch: Partial<{ name: string; color: string; controller: ControllerType }>,
  ) => void;
  setTeamMember: (
    teamIdx: number,
    memberIdx: number,
    patch: Partial<{ name: string; skinId: PokemonSkinId; heldItem: HeldItemId }>,
  ) => void;
  randomizeTeam: (teamIdx: number) => void;
  setBiome: (biome: BiomeId) => void;
  setTopography: (topography: TopographyId) => void;
  setSeed: (seed: number) => void;
  setTurnTime: (seconds: number) => void;
  setSuddenDeathTurn: (turn: number) => void;
  setCrateFrequency: (freq: number) => void;
  applyScheme: (scheme: MatchSchemeId) => void;
  setLegendaryEventEnabled: (enabled: boolean) => void;
  setWeatherEnabled: (enabled: boolean) => void;

  // Live HUD & modals
  setHud: (snapshot: HudSnapshot) => void;
  finishMatch: (summary: MatchSummary) => void;
  setArsenalOpen: (open: boolean) => void;
  setTypeChartOpen: (open: boolean) => void;
  setPauseOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;

  // Audio & visuals settings
  setSfxVolume: (v: number) => void;
  setMusicVolume: (v: number) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setParticleQuality: (q: 'high' | 'low') => void;
  setShowFps: (show: boolean) => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  setupConfig: createDefaultSetup(),
  activeMatchConfig: null,
  matchRunId: 0,
  hud: null,
  lastSummary: null,
  recentlyCompletedMissions: [],

  arsenalOpen: false,
  typeChartOpen: false,
  pauseOpen: false,
  settingsOpen: false,
  sfxVolume: initialSettings.sfxVolume,
  musicVolume: initialSettings.musicVolume,
  musicEnabled: initialSettings.musicEnabled,
  particleQuality: initialSettings.particleQuality,
  showFps: initialSettings.showFps,

  setScreen: (screen) =>
    set({
      screen,
      arsenalOpen: false,
      pauseOpen: false,
    }),

  startQuickMatch: () => {
    soundEngine.unlock();
    const cfg = createQuickMatchConfig();
    set((s) => ({
      setupConfig: cfg,
      activeMatchConfig: cfg,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }));
  },

  startDailyChallenge: () => {
    soundEngine.unlock();
    const { config } = buildDailyChallengeConfig();
    set((s) => ({
      activeMatchConfig: config,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      recentlyCompletedMissions: [],
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }));
  },

  startTutorial: () => {
    soundEngine.unlock();
    const cfg = createTutorialConfig();
    set((s) => ({
      activeMatchConfig: cfg,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }));
  },

  startConfiguredMatch: () => {
    soundEngine.unlock();
    const cfg = sanitizeMatchConfig(get().setupConfig);
    set((s) => ({
      setupConfig: cfg,
      activeMatchConfig: cfg,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }));
  },

  startOnlineMatch: (cfg, initialHud) => {
    soundEngine.unlock();
    set((s) => ({
      activeMatchConfig: cfg,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: initialHud,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }));
  },

  rematch: () => {
    soundEngine.unlock();
    const prev = get().activeMatchConfig ?? get().setupConfig;
    const nextCfg: MatchConfig = {
      ...cloneMatchConfig(prev),
      seed: randomSeed(),
    };
    set((s) => ({
      setupConfig: nextCfg,
      activeMatchConfig: nextCfg,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
    }));
  },

  restartSameSeed: () => {
    soundEngine.unlock();
    const prev = get().activeMatchConfig ?? get().setupConfig;
    set((s) => ({
      activeMatchConfig: cloneMatchConfig(prev),
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: null,
      lastSummary: null,
      arsenalOpen: false,
      pauseOpen: false,
    }));
  },

  returnToMenu: () =>
    set({
      screen: 'menu',
      activeMatchConfig: null,
      hud: null,
      arsenalOpen: false,
      pauseOpen: false,
      typeChartOpen: false,
      settingsOpen: false,
    }),

  setTeamCount: (count) =>
    set((s) => {
      const clamped = Math.max(2, Math.min(4, count));
      const teamSize = s.setupConfig.teams[0]?.members.length ?? 3;
      const teams = [...s.setupConfig.teams];
      const defaultNames = ['Equipo Kanto', 'Equipo Rocket', 'Equipo Johto', 'Equipo Liga'];
      while (teams.length < clamped) {
        const idx = teams.length;
        teams.push({
          id: `team_${idx + 1}`,
          name: defaultNames[idx] ?? `Equipo ${idx + 1}`,
          color: TEAM_PALETTE[idx % TEAM_PALETTE.length],
          controller: 'ai_trainer',
          members: buildRandomMembers(teamSize, idx * 2),
        });
      }
      return {
        setupConfig: {
          ...s.setupConfig,
          teams: teams.slice(0, clamped),
        },
      };
    }),

  setTeamSize: (size) =>
    set((s) => {
      const clamped = Math.max(2, Math.min(5, size));
      const teams = s.setupConfig.teams.map((t, tIdx) => {
        const members = [...t.members];
        while (members.length < clamped) {
          const skin = POKEMON_SKINS[(members.length + tIdx * 3) % POKEMON_SKINS.length];
          members.push({ name: skin.name, skinId: skin.id });
        }
        return { ...t, members: members.slice(0, clamped) };
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  updateTeam: (teamIdx, patch) =>
    set((s) => {
      const current = s.setupConfig.teams[teamIdx];
      const teams = s.setupConfig.teams.map((t, i) => {
        if (i === teamIdx) return { ...t, ...patch };
        // Swap color cleanly if another team already uses the newly chosen color
        if (patch.color && t.color === patch.color && current) {
          return { ...t, color: current.color };
        }
        return t;
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  setTeamMember: (teamIdx, memberIdx, patch) =>
    set((s) => {
      const teams = s.setupConfig.teams.map((t, i) => {
        if (i !== teamIdx) return t;
        const members = t.members.map((m, j) => {
          if (j !== memberIdx) return m;
          const nextSkinId = patch.skinId ?? m.skinId;
          const nextName =
            patch.name !== undefined
              ? patch.name
              : patch.skinId && m.name === POKEMON_SKINS.find((sk) => sk.id === m.skinId)?.name
                ? POKEMON_SKINS.find((sk) => sk.id === patch.skinId)?.name ?? m.name
                : m.name;
          return { name: nextName, skinId: nextSkinId };
        });
        return { ...t, members };
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  randomizeTeam: (teamIdx) =>
    set((s) => {
      const teams = s.setupConfig.teams.map((t, i) =>
        i === teamIdx
          ? { ...t, members: buildRandomMembers(t.members.length, teamIdx) }
          : t,
      );
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  setBiome: (biome) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, biome } })),
  setTopography: (topography) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, topography } })),
  setSeed: (seed) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, seed } })),
  setTurnTime: (turnTime) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, turnTime } })),
  setSuddenDeathTurn: (suddenDeathTurn) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, suddenDeathTurn } })),
  setCrateFrequency: (crateFrequency) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, crateFrequency } })),
  applyScheme: (schemeId) =>
    set((s) => {
      const def = getSchemeById(schemeId);
      return {
        setupConfig: {
          ...s.setupConfig,
          scheme: schemeId,
          turnTime: def.turnTime,
          suddenDeathTurn: def.suddenDeathTurn,
          crateFrequency: def.crateFrequency,
        },
      };
    }),

  setLegendaryEventEnabled: (legendaryEventEnabled) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, legendaryEventEnabled } })),
  setWeatherEnabled: (weatherEnabled) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, weatherEnabled } })),

  setHud: (snapshot) => set({ hud: snapshot }),

  finishMatch: (summary) => {
    const cfg = get().activeMatchConfig;
    const humanTeam = cfg?.teams.find((t) => t.controller === 'human') ?? cfg?.teams[0];
    const won = Boolean(humanTeam && summary.winnerTeamId === humanTeam.id);
    const playerTypes = (humanTeam?.members ?? []).map((m) => getSkinById(m.skinId).type);
    const enemyDrownings = summary.teamStats
      .filter((ts) => ts.teamId !== humanTeam?.id)
      .reduce((acc, ts) => acc + ts.drownings, 0);
    const humanDmg =
      summary.teamStats.find((ts) => ts.teamId === humanTeam?.id)?.totalDamageDealt ?? 0;

    const missionOutcome = recordMissionMatchResult({
      won,
      playerTypes,
      combosTriggered: summary.combosTriggered ?? 0,
      enemiesDrowned: enemyDrownings,
      wormsEvolved: summary.wormsEvolved ?? 0,
      isDailyChallenge: summary.isDailyChallenge ?? cfg?.isDailyChallenge,
      dailyDateKey: summary.dailyDateKey ?? cfg?.dailyDateKey,
      turnsPlayed: summary.totalTurns,
      totalDamage: humanDmg,
      biome: cfg?.biome,
      topography: cfg?.topography,
      seed: cfg?.seed,
    });

    const enrichedSummary: MatchSummary =
      missionOutcome.dailyScore !== undefined
        ? { ...summary, dailyScore: missionOutcome.dailyScore }
        : summary;

    set({
      lastSummary: enrichedSummary,
      recentlyCompletedMissions: missionOutcome.newlyCompleted,
      screen: 'victory',
      arsenalOpen: false,
      pauseOpen: false,
    });
  },

  setArsenalOpen: (arsenalOpen) => set({ arsenalOpen }),
  setTypeChartOpen: (typeChartOpen) => set({ typeChartOpen }),
  setPauseOpen: (pauseOpen) => set({ pauseOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  setSfxVolume: (v) => {
    soundEngine.setVolume(v);
    set((s) => {
      const next = { sfxVolume: v };
      saveSettings({
        sfxVolume: v,
        musicVolume: s.musicVolume,
        musicEnabled: s.musicEnabled,
        particleQuality: s.particleQuality,
        showFps: s.showFps,
      });
      return next;
    });
  },
  setMusicVolume: (v) => {
    musicSequencer.setVolume(v);
    set((s) => {
      saveSettings({
        sfxVolume: s.sfxVolume,
        musicVolume: v,
        musicEnabled: s.musicEnabled,
        particleQuality: s.particleQuality,
        showFps: s.showFps,
      });
      return { musicVolume: v };
    });
  },
  setMusicEnabled: (enabled) => {
    musicSequencer.setEnabled(enabled);
    set((s) => {
      saveSettings({
        sfxVolume: s.sfxVolume,
        musicVolume: s.musicVolume,
        musicEnabled: enabled,
        particleQuality: s.particleQuality,
        showFps: s.showFps,
      });
      return { musicEnabled: enabled };
    });
  },
  setParticleQuality: (particleQuality) =>
    set((s) => {
      saveSettings({
        sfxVolume: s.sfxVolume,
        musicVolume: s.musicVolume,
        musicEnabled: s.musicEnabled,
        particleQuality,
        showFps: s.showFps,
      });
      return { particleQuality };
    }),
  setShowFps: (showFps) =>
    set((s) => {
      saveSettings({
        sfxVolume: s.sfxVolume,
        musicVolume: s.musicVolume,
        musicEnabled: s.musicEnabled,
        particleQuality: s.particleQuality,
        showFps,
      });
      return { showFps };
    }),
}));
