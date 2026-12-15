import fs from 'node:fs';
import path from 'node:path';
import type { AccountStore } from '../AccountStore';

/**
 * Full account wipe ("everybody starts again"): a dedicated backup first, then every account and
 * everything hanging from it goes, and a new progress epoch is published so each device also
 * clears its local progress the next time it opens the game (see src/data/progressReset.ts).
 *
 * Kept: moderation (bans, reports), the ranked season id and the global weapon-balance telemetry.
 */

export const PROGRESS_EPOCH_META_KEY = 'progress_epoch';
export const WIPE_CONFIRM_PHRASE = 'BORRAR TODAS LAS CUENTAS';

export interface WipeResult {
  /** The pre-wipe copy (never rotated away by the automatic backups). Null for in-memory DBs. */
  backupPath: string | null;
  accountsDeleted: number;
  progressEpoch: number;
}

export function readProgressEpoch(store: AccountStore): number {
  const raw = store.readMeta(PROGRESS_EPOCH_META_KEY);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Copy of the whole database named `prewipe-*`, outside the `pokeworms-*` rotation. Throws on failure. */
function backupBeforeWipe(store: AccountStore, now: number): string | null {
  if (!store.dbPath) return null;
  const backupsDir = path.join(path.dirname(store.dbPath), 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dest = path.join(backupsDir, `prewipe-${stamp}.sqlite`);
  store.db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  try {
    fs.chmodSync(dest, 0o600);
  } catch {
    // Filesystems without POSIX permissions
  }
  if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) throw new Error('La copia previa al borrado está vacía.');
  return dest;
}

export function wipeAllAccounts(store: AccountStore, now: number = Date.now()): WipeResult {
  // No backup, no wipe
  const backupPath = backupBeforeWipe(store, now);
  const progressEpoch = Math.max(now, readProgressEpoch(store) + 1);
  const accountsDeleted = store.transaction(() => {
    const { n } = store.db.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number };
    // Children first: does not depend on foreign keys being enforced on this connection
    for (const table of [
      'sessions',
      'friends',
      'friend_requests',
      'match_history',
      'pair_daily_matches',
      'account_progress',
      'season_results',
      'player_activity',
      'accounts',
    ]) {
      store.db.exec(`DELETE FROM ${table}`);
    }
    store.writeMeta(PROGRESS_EPOCH_META_KEY, String(progressEpoch));
    return n;
  });
  store.leaderboardVersion++;
  store.sessionCache.clear();
  store.recentMatchesCache.clear();
  store.friendsStaticCache.clear();
  store.dailyLeaderboardVersion++;
  store.progressEpochCache = progressEpoch;
  return { backupPath, accountsDeleted, progressEpoch };
}
