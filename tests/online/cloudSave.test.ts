import { describe, expect, it } from 'vitest';
import { CLOUD_KEYS, CloudSavePayload, mergeCloudSaves, readLocalSave, saveFingerprint } from '../../src/data/cloudSave';

const env = (data: unknown) => ({ schemaVersion: 2, data });

function payload(keys: CloudSavePayload['keys']): CloudSavePayload {
  return { v: 1, keys };
}

describe('cloud save merge', () => {
  it('keeps the progress of both devices and the preferences of this one', () => {
    const local = payload({
      [CLOUD_KEYS.profile]: env({
        xp: 900,
        level: 4,
        totalKos: 10,
        unlockedAchievements: ['first_blood'],
        cosmetics: { tombstoneStyle: 'crown' },
        offlineStreak: -2,
        creatureMastery: { charizorm: { matches: 3, kos: 1, damage: 100 } },
      }),
      [CLOUD_KEYS.practice]: '1',
    });
    const remote = payload({
      [CLOUD_KEYS.profile]: env({
        xp: 1500,
        level: 6,
        totalKos: 4,
        unlockedAchievements: ['kos_25'],
        cosmetics: { tombstoneStyle: 'skull' },
        offlineStreak: 5,
        creatureMastery: { charizorm: { matches: 1, kos: 6, damage: 50 }, pikaworm: { matches: 2, kos: 0, damage: 10 } },
      }),
      [CLOUD_KEYS.practice]: '3',
      [CLOUD_KEYS.tutorial]: '1',
    });
    const merged = mergeCloudSaves(local, remote);
    const data = (merged.keys[CLOUD_KEYS.profile] as { data: Record<string, unknown> }).data;
    expect(data.xp).toBe(1500);
    expect(data.level).toBe(6);
    expect(data.totalKos).toBe(10);
    expect(data.unlockedAchievements).toEqual(['first_blood', 'kos_25']);
    expect(data.cosmetics).toEqual({ tombstoneStyle: 'crown' });
    expect(data.offlineStreak).toBe(-2);
    expect(data.creatureMastery).toEqual({
      charizorm: { matches: 3, kos: 6, damage: 100 },
      pikaworm: { matches: 2, kos: 0, damage: 10 },
    });
    expect(merged.keys[CLOUD_KEYS.practice]).toBe('3');
    expect(merged.keys[CLOUD_KEYS.tutorial]).toBe('1');
  });

  it('ORs story stars, joins recruits and keeps the further chapter run', () => {
    const local = payload({
      [CLOUD_KEYS.story]: env({
        bestStars: { '1-1': [true, false, false], '1-2': [true, true, false] },
        recruits: ['torterworm'],
        tokens: 2,
        defeatStreak: { '1-3A': 1 },
        runs: { '1': { roster: [], completed: ['1-1'], finished: false }, '2': { roster: [], completed: ['2-1', '2-2'], finished: false } },
      }),
    });
    const remote = payload({
      [CLOUD_KEYS.story]: env({
        bestStars: { '1-1': [true, false, true], '2-1': [true, false, false] },
        recruits: ['gyaraworm'],
        tokens: 5,
        defeatStreak: { '1-3A': 4 },
        runs: { '1': { roster: [], completed: ['1-1'], finished: true }, '2': { roster: [], completed: ['2-1'], finished: false } },
      }),
    });
    const data = (mergeCloudSaves(local, remote).keys[CLOUD_KEYS.story] as { data: Record<string, unknown> }).data;
    expect(data.bestStars).toEqual({
      '1-1': [true, false, true],
      '1-2': [true, true, false],
      '2-1': [true, false, false],
    });
    expect(data.recruits).toEqual(['torterworm', 'gyaraworm']);
    expect(data.tokens).toBe(5);
    expect(data.defeatStreak).toEqual({ '1-3A': 1 });
    const runs = data.runs as Record<string, { finished: boolean; completed: string[] }>;
    expect(runs['1'].finished).toBe(true);
    expect(runs['2'].completed).toEqual(['2-1', '2-2']);
  });

  it('adopts the cloud when this device has nothing, and is stable', () => {
    const remote = payload({ [CLOUD_KEYS.tutorial]: '1' });
    const merged = mergeCloudSaves(payload({}), remote);
    expect(merged.keys).toEqual(remote.keys);
    expect(saveFingerprint(mergeCloudSaves(merged, remote))).toBe(saveFingerprint(merged));
  });

  it('reads only the whitelisted keys', () => {
    const store = new Map<string, string>([
      [CLOUD_KEYS.tutorial, '1'],
      [CLOUD_KEYS.profile, JSON.stringify(env({ xp: 1 }))],
      ['pokeworms_global_auth_token', 'secret'],
    ]);
    const read = readLocalSave({ getItem: (k: string) => store.get(k) ?? null });
    expect(Object.keys(read.keys).sort()).toEqual([CLOUD_KEYS.tutorial, CLOUD_KEYS.profile].sort());
  });
});
