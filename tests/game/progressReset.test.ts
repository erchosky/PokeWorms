import { describe, expect, it } from 'vitest';
import {
  applyProgressEpoch,
  PROGRESS_EPOCH_KEY,
  PROGRESS_RESET_NOTICE_KEY,
} from '../../src/data/progressReset';

function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('server-wide progress reset', () => {
  it('clears progress older than the server epoch and keeps settings', () => {
    const storage = memoryStorage({
      pokeworms_trainer_profile_v2: '{"xp":9000}',
      pokeworms_story_v1: '{}',
      pokeworms_missions_v1: '{}',
      'pokeworms_cloud_slot_v1:acc_1': '{}',
      pokeworms_global_auth_token: 'tok',
      pokeworms_settings_v2: '{"quality":"ultra"}',
      pokeworms_tutorial_done_v1: '1',
      pokeworms_custom_schemes_v1: '[]',
    });
    const session = memoryStorage({ pokeworms_tab_auth_token: 'tab' });

    expect(applyProgressEpoch(1_000, storage, session)).toBe(true);
    expect([...storage.map.keys()].sort()).toEqual(
      [
        PROGRESS_EPOCH_KEY,
        PROGRESS_RESET_NOTICE_KEY,
        'pokeworms_custom_schemes_v1',
        'pokeworms_settings_v2',
        'pokeworms_tutorial_done_v1',
      ].sort(),
    );
    expect(session.map.size).toBe(0);

    // Applied once: progress made after the reset survives later starts
    storage.setItem('pokeworms_trainer_profile_v2', '{"xp":10}');
    expect(applyProgressEpoch(1_000, storage, session)).toBe(false);
    expect(storage.getItem('pokeworms_trainer_profile_v2')).toBe('{"xp":10}');
    // A later wipe resets again
    expect(applyProgressEpoch(2_000, storage, session)).toBe(true);
    expect(storage.getItem('pokeworms_trainer_profile_v2')).toBeNull();
  });

  it('does nothing without an epoch and only records it on a fresh device', () => {
    const storage = memoryStorage({ pokeworms_trainer_profile_v2: '{}' });
    expect(applyProgressEpoch(undefined, storage)).toBe(false);
    expect(applyProgressEpoch(0, storage)).toBe(false);
    expect(storage.getItem('pokeworms_trainer_profile_v2')).toBe('{}');

    const fresh = memoryStorage({ pokeworms_settings_v2: '{}' });
    expect(applyProgressEpoch(5, fresh)).toBe(false);
    expect(fresh.getItem(PROGRESS_EPOCH_KEY)).toBe('5');
    expect(fresh.getItem(PROGRESS_RESET_NOTICE_KEY)).toBeNull();
  });
});
