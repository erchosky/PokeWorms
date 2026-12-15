/**
 * Cloud save: which local saves travel with the account and how two copies merge.
 *
 * The payload is the raw JSON of a whitelist of localStorage keys, so every save keeps its own
 * versioning and sanitising (it is re-read through its normal loader after a merge). Merging never
 * loses progress: counters and XP take the larger value, unlock lists are joined, stars are OR-ed
 * and a finished story run wins over an unfinished one. Preferences (cosmetics chosen, shinies
 * switched off, adaptive difficulty) stay as they are on the device being used.
 */

export const CLOUD_SAVE_VERSION = 1;

export const CLOUD_KEYS = {
  profile: 'pokeworms_trainer_profile_v2',
  story: 'pokeworms_story_v1',
  practice: 'pokeworms_practice_best_v1',
  tutorial: 'pokeworms_tutorial_done_v1',
  schemes: 'pokeworms_custom_schemes_v1',
  fossils: 'pokeworms_story_fossils_v1',
  missions: 'pokeworms_missions_v1',
  daily: 'pokeworms_daily_v1',
  dailyStreak: 'pokeworms_daily_streak_v1',
  nemesis: 'pokeworms_nemesis_v1',
} as const;

const dirtyListeners = new Set<() => void>();

/**
 * Saves that are not the trainer profile or story (missions, daily records, streak, nemesis) call
 * this after writing, so the signed-in account uploads them too (cloudSync listens).
 */
export function markLocalSaveDirty(): void {
  for (const l of dirtyListeners) {
    try {
      l();
    } catch {
      // a listener must never break a save
    }
  }
}

export function onLocalSaveDirty(listener: () => void): () => void {
  dirtyListeners.add(listener);
  return () => dirtyListeners.delete(listener);
}

type CloudKey = (typeof CLOUD_KEYS)[keyof typeof CLOUD_KEYS];

export interface CloudSavePayload {
  v: number;
  /** Parsed JSON of each localStorage key (absent = nothing saved on that device). */
  keys: Partial<Record<CloudKey, unknown>>;
}

const ALL_KEYS = Object.values(CLOUD_KEYS) as CloudKey[];

/** Profile fields that are a choice of this device, not progress. */
const PROFILE_LOCAL_FIELDS = new Set([
  'offlineStreak',
  'adaptiveAiDelta',
  'unlockAllOfflineOverride',
  'cosmetics',
  'shinyDisabled',
]);

/** Story fields that describe the current attempt, not progress. */
const STORY_LOCAL_FIELDS = new Set(['defeatStreak']);

export function readLocalSave(storage: Pick<Storage, 'getItem'> = localStorage): CloudSavePayload {
  const keys: CloudSavePayload['keys'] = {};
  for (const key of ALL_KEYS) {
    try {
      const raw = storage.getItem(key);
      if (raw == null) continue;
      keys[key] = key === CLOUD_KEYS.practice || key === CLOUD_KEYS.tutorial ? raw : JSON.parse(raw);
    } catch {
      // A corrupt key simply does not travel
    }
  }
  return { v: CLOUD_SAVE_VERSION, keys };
}

export function writeLocalSave(payload: CloudSavePayload, storage: Pick<Storage, 'setItem'> = localStorage): void {
  for (const key of ALL_KEYS) {
    const value = payload.keys[key];
    if (value === undefined) continue;
    try {
      storage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch {
      // Quota or private mode: the in-memory state still has the merged progress
    }
  }
}

/** Removes every synced key (before loading another account's saves). */
export function clearLocalSave(storage: Pick<Storage, 'removeItem'> = localStorage): void {
  for (const key of ALL_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

/** True when the payload carries any key (an empty cloud save is "never synced"). */
export function hasAnyProgress(payload: CloudSavePayload | null | undefined): boolean {
  return Boolean(payload && Object.keys(payload.keys ?? {}).length > 0);
}

export function isCloudSavePayload(raw: unknown): raw is CloudSavePayload {
  return Boolean(raw && typeof raw === 'object' && 'keys' in raw && typeof (raw as CloudSavePayload).keys === 'object');
}

/** Merges two saves; `local` wins every preference, the union of both wins every piece of progress. */
export function mergeCloudSaves(local: CloudSavePayload, remote: CloudSavePayload | null): CloudSavePayload {
  if (!remote || !isCloudSavePayload(remote)) return local;
  const keys: CloudSavePayload['keys'] = {};
  for (const key of ALL_KEYS) {
    const a = local.keys[key];
    const b = remote.keys[key];
    if (a === undefined) {
      if (b !== undefined) keys[key] = b;
      continue;
    }
    if (b === undefined) {
      keys[key] = a;
      continue;
    }
    keys[key] = mergeKey(key, a, b);
  }
  return { v: CLOUD_SAVE_VERSION, keys };
}

function mergeKey(key: CloudKey, local: unknown, remote: unknown): unknown {
  switch (key) {
    case CLOUD_KEYS.practice:
      return String(Math.max(Number(local) || 0, Number(remote) || 0));
    case CLOUD_KEYS.tutorial:
      return local === '1' || remote === '1' ? '1' : local;
    case CLOUD_KEYS.schemes:
      return mergeById(local, remote);
    case CLOUD_KEYS.fossils:
      return Array.isArray(local) && Array.isArray(remote) ? [...new Set([...local, ...remote])] : local;
    case CLOUD_KEYS.profile:
      return mergeEnvelope(local, remote, (a, b) => {
        const out = mergeProgressObject(a, b, PROFILE_LOCAL_FIELDS);
        // Saved teams travel with the account: the union by id (this device's copy wins a clash)
        if (Array.isArray(a.savedTeamPresets) || Array.isArray(b.savedTeamPresets)) {
          out.savedTeamPresets = mergeById(a.savedTeamPresets ?? [], b.savedTeamPresets ?? []);
        }
        return out;
      });
    case CLOUD_KEYS.dailyStreak:
      return mergeStreak(local, remote);
    case CLOUD_KEYS.missions:
    case CLOUD_KEYS.daily:
    case CLOUD_KEYS.nemesis:
      // Counters take the max, completed/claimed flags are OR-ed
      return isObj(local) && isObj(remote) ? mergeProgressObject(local, remote) : local;
    case CLOUD_KEYS.story:
      return mergeEnvelope(local, remote, mergeStory);
    default:
      return local;
  }
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** Saves written with saveVersioned are `{ schemaVersion, data }`: merge the data, keep the newer version. */
function mergeEnvelope(local: unknown, remote: unknown, merge: (a: Obj, b: Obj) => Obj): unknown {
  const env = (v: unknown) => (isObj(v) && 'data' in v && isObj(v.data) ? v : null);
  const a = env(local);
  const b = env(remote);
  if (!a) return remote;
  if (!b) return local;
  return {
    schemaVersion: Math.max(Number(a.schemaVersion) || 1, Number(b.schemaVersion) || 1),
    data: merge(a.data as Obj, b.data as Obj),
  };
}

/**
 * Generic progress merge: numbers take the max, string/number lists are joined, boolean lists of
 * the same length are OR-ed (star tuples), nested objects merge field by field. Anything else, and
 * every field in `localFields`, keeps the local value.
 */
export function mergeProgressObject(local: Obj, remote: Obj, localFields: ReadonlySet<string> = new Set()): Obj {
  const out: Obj = { ...remote, ...local };
  for (const k of Object.keys(remote)) {
    if (!(k in local) || localFields.has(k)) continue;
    out[k] = mergeValue(local[k], remote[k]);
  }
  return out;
}

function mergeValue(a: unknown, b: unknown): unknown {
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === b.length && a.every((x) => typeof x === 'boolean') && b.every((x) => typeof x === 'boolean')) {
      return a.map((x, i) => x || Boolean(b[i]));
    }
    if ([...a, ...b].every((x) => typeof x === 'string' || typeof x === 'number')) {
      return [...new Set([...a, ...b])];
    }
    return a.length >= b.length ? a : b;
  }
  if (isObj(a) && isObj(b)) return mergeProgressObject(a, b);
  return a;
}

/** Story: generic merge for stars, tokens, recruits and milestones; chapter runs pick the further one. */
function mergeStory(local: Obj, remote: Obj): Obj {
  const { runs: localRuns, ...a } = local;
  const { runs: remoteRuns, ...b } = remote;
  const out = mergeProgressObject(a, b, STORY_LOCAL_FIELDS);
  const ra = isObj(localRuns) ? localRuns : {};
  const rb = isObj(remoteRuns) ? remoteRuns : {};
  const runs: Obj = { ...rb, ...ra };
  for (const id of Object.keys(rb)) {
    if (!(id in ra)) continue;
    runs[id] = furtherRun(ra[id], rb[id]);
  }
  out.runs = runs;
  return out;
}

function furtherRun(a: unknown, b: unknown): unknown {
  if (!isObj(a)) return b;
  if (!isObj(b)) return a;
  if (Boolean(a.finished) !== Boolean(b.finished)) return a.finished ? a : b;
  const len = (r: Obj) => (Array.isArray(r.completed) ? r.completed.length : 0);
  return len(b) > len(a) ? b : a;
}

/** Daily streak: the copy that played most recently wins the streak; the best ever is kept. */
function mergeStreak(local: unknown, remote: unknown): unknown {
  if (!isObj(local)) return remote;
  if (!isObj(remote)) return local;
  const la = String(local.lastDateKey ?? '');
  const lb = String(remote.lastDateKey ?? '');
  const newer = lb > la ? remote : la > lb ? local : Number(remote.current) > Number(local.current) ? remote : local;
  return {
    ...newer,
    best: Math.max(Number(local.best) || 0, Number(remote.best) || 0),
    totalPlayed: Math.max(Number(local.totalPlayed) || 0, Number(remote.totalPlayed) || 0),
  };
}

function mergeById(local: unknown, remote: unknown): unknown {
  if (!Array.isArray(local) || !Array.isArray(remote)) return local;
  const seen = new Set(local.map((x) => (isObj(x) ? x.id : undefined)));
  return [...local, ...remote.filter((x) => isObj(x) && !seen.has(x.id))];
}

/** Stable comparison so an unchanged save is not uploaded again. */
export function saveFingerprint(payload: CloudSavePayload): string {
  const sorted: Obj = {};
  for (const k of Object.keys(payload.keys).sort()) sorted[k] = (payload.keys as Obj)[k];
  return JSON.stringify(sorted);
}
