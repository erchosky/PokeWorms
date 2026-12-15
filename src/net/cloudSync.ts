import {
  clearLocalSave,
  CloudSavePayload,
  hasAnyProgress,
  isCloudSavePayload,
  mergeCloudSaves,
  onLocalSaveDirty,
  readLocalSave,
  saveFingerprint,
  writeLocalSave,
} from '../data/cloudSave';
import { loadTrainerProfile } from '../data/progression';
import { loadStoryProgress } from '../data/story/storyProgress';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { AUTH_GLOBAL_TOKEN_STORAGE_KEY, AUTH_TAB_TOKEN_STORAGE_KEY, isRememberSessionEnabled } from './onlineStorage';
import { getOnlineClient } from './onlineRuntime';

/**
 * Keeps the local saves (trainer profile, story, practice, tutorial, schemes) in step with the
 * signed-in account. Pull + merge on sign-in, debounced push after every change, and a last push
 * when the page goes away. Guests keep playing exactly as before, offline only.
 */

export type CloudSyncState = 'off' | 'syncing' | 'synced' | 'error';

export interface CloudSeasonBadge {
  seasonId: string;
  mode: '1v1' | '4v4';
  elo: number;
  tierId: string;
}

export interface CloudSyncStatus {
  state: CloudSyncState;
  lastSyncedAt: number;
  /** Final ranks of past ranked seasons (only tiers above Bronze). */
  seasons: CloudSeasonBadge[];
}

let status: CloudSyncStatus = { state: 'off', lastSyncedAt: 0, seasons: [] };
const listeners = new Set<() => void>();

let retryTimer: ReturnType<typeof setTimeout> | null = null;

function setStatus(patch: Partial<CloudSyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
  // A failed save tries again a little later (and as soon as the connection is back)
  if (patch.state === 'error' && !retryTimer && typeof window !== 'undefined') {
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void syncNow();
    }, 30_000);
  }
}

export function getCloudSyncStatus(): CloudSyncStatus {
  return status;
}

export function subscribeCloudSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const PUSH_DELAY_MS = 4000;

let revision = 0;
let syncedAccountId: string | null = null;
let lastPushedFingerprint = '';
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;

interface ProgressResponse {
  data: unknown;
  revision: number;
  updatedAt: number;
  seasons?: CloudSeasonBadge[];
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const client = await getOnlineClient();
  const { apiJson } = await import('./client/httpApi');
  return apiJson<T>(client, path, init);
}

/** Re-reads the merged saves through their own loaders so the menus show them at once. */
function refreshStores() {
  useGameStore.setState((st) => ({
    trainerProfile: loadTrainerProfile(),
    storyProgress: loadStoryProgress(),
    localSaveRevision: st.localSaveRevision + 1,
  }));
}

async function push(payload: CloudSavePayload, attempt = 0): Promise<void> {
  try {
    const res = await api<{ revision: number }>('/api/progress', {
      method: 'PUT',
      body: JSON.stringify({ data: payload, baseRevision: revision }),
    });
    revision = res.revision;
    lastPushedFingerprint = saveFingerprint(payload);
    setStatus({ state: 'synced', lastSyncedAt: Date.now() });
  } catch (err) {
    const httpStatus = (err as { status?: number } | null)?.status;
    if (httpStatus === 409 && attempt < 2) {
      // Another device saved first: pull its copy, merge, try again on top of it
      await pullAndMerge();
      await push(readLocalSave(), attempt + 1);
      return;
    }
    setStatus({ state: 'error' });
  }
}

const OWNER_KEY = 'pokeworms_cloud_owner_v1';
const SLOT_PREFIX = 'pokeworms_cloud_slot_v1:';

/**
 * Each account keeps its own copy of the device saves: signing in with a different account parks
 * the previous one's saves in a slot (and brings back the new one's), so progress never leaks from
 * one account to another. A guest's progress is adopted by the first account that signs in.
 */
function switchLocalOwner(accountId: string) {
  try {
    const owner = window.localStorage.getItem(OWNER_KEY);
    if (owner && owner !== accountId) {
      window.localStorage.setItem(SLOT_PREFIX + owner, JSON.stringify(readLocalSave()));
      const slotRaw = window.localStorage.getItem(SLOT_PREFIX + accountId);
      const slot = slotRaw ? (JSON.parse(slotRaw) as unknown) : null;
      clearLocalSave();
      if (isCloudSavePayload(slot)) writeLocalSave(slot);
      window.localStorage.removeItem(SLOT_PREFIX + accountId);
      refreshStores();
    }
    window.localStorage.setItem(OWNER_KEY, accountId);
  } catch {
    // storage blocked: plain merge
  }
}

async function pullAndMerge(): Promise<void> {
  const res = await api<ProgressResponse>('/api/progress');
  revision = res.revision;
  const seasons = Array.isArray(res.seasons) ? res.seasons : [];
  setStatus({ seasons });
  // Past ranked seasons pay their league trails (kept for good, even after a reset)
  for (const s of seasons) useGameStore.getState().grantRankedRewards(s.tierId);
  const remote = isCloudSavePayload(res.data) ? res.data : null;
  const local = readLocalSave();
  const merged = mergeCloudSaves(local, remote);
  if (saveFingerprint(merged) !== saveFingerprint(local)) {
    writeLocalSave(merged);
    refreshStores();
  }
  lastPushedFingerprint = remote ? saveFingerprint(remote) : '';
}

/** Full sync: pull, merge into this device, upload the union if the cloud lacks anything. */
export function syncNow(): Promise<void> {
  if (inFlight) return inFlight;
  if (!useOnlineStore.getState().account) {
    setStatus({ state: 'off' });
    return Promise.resolve();
  }
  setStatus({ state: 'syncing' });
  inFlight = (async () => {
    try {
      await pullAndMerge();
      const local = readLocalSave();
      if (hasAnyProgress(local) && saveFingerprint(local) !== lastPushedFingerprint) {
        await push(local);
      } else {
        setStatus({ state: 'synced', lastSyncedAt: Date.now() });
      }
    } catch {
      setStatus({ state: 'error' });
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function schedulePush() {
  if (!syncedAccountId) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    const local = readLocalSave();
    if (saveFingerprint(local) === lastPushedFingerprint) return;
    if (inFlight) {
      schedulePush();
      return;
    }
    setStatus({ state: 'syncing' });
    inFlight = push(local).finally(() => {
      inFlight = null;
    });
  }, PUSH_DELAY_MS);
}

function hasStoredAuthToken(): boolean {
  try {
    if (window.sessionStorage.getItem(AUTH_TAB_TOKEN_STORAGE_KEY)) return true;
    return isRememberSessionEnabled() && Boolean(window.localStorage.getItem(AUTH_GLOBAL_TOKEN_STORAGE_KEY));
  } catch {
    return false;
  }
}

let started = false;

/** Wires the sync to the stores. Call once at start-up. */
export function startCloudSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  useOnlineStore.subscribe((s, prev) => {
    const id = s.account?.id ?? null;
    if (id === (prev.account?.id ?? null)) return;
    syncedAccountId = id;
    revision = 0;
    lastPushedFingerprint = '';
    if (id) {
      switchLocalOwner(id);
      void syncNow();
    }
    else setStatus({ state: 'off', seasons: [] });
  });

  useGameStore.subscribe((s, prev) => {
    if (s.trainerProfile !== prev.trainerProfile || s.storyProgress !== prev.storyProgress) schedulePush();
  });
  // Missions, daily records/streak and nemesis write their own keys: upload those changes too
  onLocalSaveDirty(schedulePush);

  window.addEventListener('online', () => {
    if (status.state === 'error') void syncNow();
  });

  // Leaving the page: upload whatever the debounce was still holding
  window.addEventListener('pagehide', () => {
    if (!pushTimer || !syncedAccountId) return;
    clearTimeout(pushTimer);
    pushTimer = null;
    const local = readLocalSave();
    if (saveFingerprint(local) !== lastPushedFingerprint) void push(local);
  });

  // A session kept from last time: sign in quietly so the menu shows it and the save syncs
  if (hasStoredAuthToken()) {
    const restore = () => {
      void getOnlineClient().then(() => useOnlineStore.getState().hydrateAccount());
    };
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(restore, { timeout: 4000 });
    else setTimeout(restore, 1500);
  }
}
