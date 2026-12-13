import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { musicSequencer } from '../../src/audio/MusicSequencer';
import { soundEngine } from '../../src/audio/SoundEngine';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { getUnlockedOfflineSkins } from '../../src/data/progression';
import { GameEngine } from '../../src/engine/GameEngine';
import * as saves from '../../src/engine/MatchPersistence';
import { type MatchSummary } from '../../src/engine/types';
import { createDefaultSetup, sanitizeMatchConfig, useGameStore } from '../../src/store/useGameStore';

const state = useGameStore.getState;
beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  vi.spyOn(soundEngine, 'unlock').mockReturnValue(null);
  vi.spyOn(musicSequencer, 'notifyUserGesture').mockImplementation(() => {});
  vi.spyOn(saves, 'clearLocalMatch').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the previous save when a custom match fails validation', () => {
  const setupConfig = createDefaultSetup();
  const unlocked = getUnlockedOfflineSkins(state().trainerProfile);
  setupConfig.teams[0].members[0].skinId = POKEMON_SKINS.find(s => !unlocked.has(s.id))!.id;
  useGameStore.setState({ setupConfig, screen: 'setup' });
  state().startConfiguredMatch();
  expect(state().screen).toBe('setup');
  expect(saves.clearLocalMatch).not.toHaveBeenCalled();
});

it('preserves the daily seed and keeps challenge rules out of custom matches', () => {
  const setup = state().setupConfig;
  state().startDailyChallenge();
  const daily = state().activeMatchConfig!;
  state().rematch();
  expect(state().activeMatchConfig).toEqual(daily);
  expect(state().setupConfig).toBe(setup);
  expect(sanitizeMatchConfig(daily).isDailyChallenge).toBeUndefined();
  expect(sanitizeMatchConfig(daily).dailyDateKey).toBeUndefined();
});

it('leaves custom teams intact after quick play and restarts with a clean screen', () => {
  const setup = state().setupConfig;
  state().startQuickMatch();
  const cfg = state().activeMatchConfig!;
  useGameStore.setState({ achievementsOpen: true, pauseOpen: true, typeChartOpen: true });
  state().restartSameSeed();
  expect(state().activeMatchConfig).toEqual(cfg);
  expect(state().setupConfig).toBe(setup);
  expect(state()).toMatchObject({ matchRunId: 2, achievementsOpen: false, pauseOpen: false, typeChartOpen: false });
  expect(saves.clearLocalMatch).toHaveBeenCalledTimes(2);
});

it('never deletes a local save during practice', () => {
  state().startPractice();
  state().restartSameSeed();
  state().rematch();
  expect(saves.clearLocalMatch).not.toHaveBeenCalled();
});

it('can resume the same local game after watching an online match', () => {
  vi.mocked(saves.clearLocalMatch).mockRestore();
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  const local = new GameEngine({ ...createDefaultSetup(), seed: 12345 });
  const saved = local.exportLocalSaveState();
  expect(saves.saveLocalMatch(saved)).toBe(true);
  const online = new GameEngine({ ...createDefaultSetup(), seed: 67890 });
  state().startOnlineMatch(online.config, online.getHudSnapshot());
  state().finishMatch({ teamStats: [], awards: [], survivorSkins: [] } as unknown as MatchSummary, 'spectator');
  expect(state().lastProgressionReward).toBeNull();
  state().returnToMenu();
  expect(state().resumeSavedLocalMatch()).toBe(true);
  expect(state().activeMatchConfig?.seed).toBe(12345);
  expect(state().pendingResumeSave).toEqual(JSON.parse(JSON.stringify(saved)));
});
