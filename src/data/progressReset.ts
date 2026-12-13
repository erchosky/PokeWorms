/**
 * Server-wide fresh start. When the owner wipes every account, the server publishes a new
 * "progress epoch" (see server/storage/account/wipe.ts). A device whose saved progress predates it
 * clears its progress here, so nobody keeps an old level, unlocks or story through the reset
 * (the cloud merge would otherwise upload them again into a new account).
 *
 * Settings stay: graphics, sound, language, controls, the tutorial-done flag, custom rule schemes,
 * team presets and the online display name.
 */

export const PROGRESS_EPOCH_KEY = 'pokeworms_progress_epoch_v1';
/** Shown once on the next start, after the page reloads with clean progress. */
export const PROGRESS_RESET_NOTICE_KEY = 'pokeworms_progress_reset_notice_v1';

export const PROGRESS_KEYS = [
  'pokeworms_trainer_profile_v2',
  'pokeworms_story_v1',
  'pokeworms_story_fossils_v1',
  'pokeworms_story_scenes_seen',
  'pokeworms_practice_best_v1',
  'pokeworms_missions_v1',
  'pokeworms_daily_v1',
  'pokeworms_saved_local_match_v1',
  'pokeworms_last_replay_v1',
  'pokeworms_cloud_owner_v1',
  // The account behind this token no longer exists
  'pokeworms_global_auth_token',
] as const;

/** Parked per-account copies of the device save (cloudSync account switching). */
const PROGRESS_KEY_PREFIXES = ['pokeworms_cloud_slot_v1:'];
/** Per-tab session keys. */
const SESSION_KEYS = ['pokeworms_tab_auth_token'];

type KeyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export function storedProgressEpoch(storage: KeyStore): number {
  try {
    const n = Number(storage.getItem(PROGRESS_EPOCH_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** Removes every progress key from this device. */
export function clearDeviceProgress(storage: KeyStore, session?: Pick<Storage, 'removeItem'>): void {
  try {
    for (const key of PROGRESS_KEYS) storage.removeItem(key);
    const prefixed: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && PROGRESS_KEY_PREFIXES.some((p) => key.startsWith(p))) prefixed.push(key);
    }
    for (const key of prefixed) storage.removeItem(key);
    for (const key of SESSION_KEYS) session?.removeItem(key);
  } catch {
    // Storage blocked: nothing persisted to reset
  }
}

/**
 * Compares the server's epoch with this device's. Returns true when the device was reset (the
 * caller reloads so every store starts from the clean saves). A server that never wiped (0) or an
 * epoch already applied changes nothing.
 */
export function applyProgressEpoch(
  serverEpoch: number | undefined,
  storage: KeyStore,
  session?: Pick<Storage, 'removeItem'>,
): boolean {
  if (!serverEpoch || !Number.isFinite(serverEpoch) || serverEpoch <= 0) return false;
  if (storedProgressEpoch(storage) >= serverEpoch) return false;
  const hadProgress = hasDeviceProgress(storage);
  if (hadProgress) clearDeviceProgress(storage, session);
  try {
    storage.setItem(PROGRESS_EPOCH_KEY, String(serverEpoch));
    // A brand-new device just records the epoch: nothing to reset, nothing to announce
    if (hadProgress) storage.setItem(PROGRESS_RESET_NOTICE_KEY, '1');
  } catch {
    // ignore
  }
  return hadProgress;
}

function hasDeviceProgress(storage: KeyStore): boolean {
  try {
    if (PROGRESS_KEYS.some((key) => storage.getItem(key) !== null)) return true;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && PROGRESS_KEY_PREFIXES.some((p) => key.startsWith(p))) return true;
    }
  } catch {
    // ignore
  }
  return false;
}
