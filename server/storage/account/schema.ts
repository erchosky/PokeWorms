import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { securityLogger } from '../../security/SecurityLogger';
import { MAX_BACKUPS_RETAINED } from './accountShared';
import type { AccountStore } from '../AccountStore';

export function initSchema(store: AccountStore): void {
  if (store.dbPath) {
    store.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA mmap_size = 67108864;
      PRAGMA journal_size_limit = 67108864;
    `);
  }
  store.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      PRAGMA temp_store = MEMORY;
      PRAGMA cache_size = -16000;

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        friend_code TEXT NOT NULL UNIQUE,
        skin_id TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        elo_1v1 INTEGER NOT NULL DEFAULT 1000,
        wins_1v1 INTEGER NOT NULL DEFAULT 0,
        losses_1v1 INTEGER NOT NULL DEFAULT 0,
        draws_1v1 INTEGER NOT NULL DEFAULT 0,
        elo_4v4 INTEGER NOT NULL DEFAULT 1000,
        wins_4v4 INTEGER NOT NULL DEFAULT 0,
        losses_4v4 INTEGER NOT NULL DEFAULT 0,
        draws_4v4 INTEGER NOT NULL DEFAULT 0,
        total_damage INTEGER NOT NULL DEFAULT 0,
        total_kos INTEGER NOT NULL DEFAULT 0,
        matches_played INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL
      );
      DROP INDEX IF EXISTS idx_accounts_elo_1v1;
      DROP INDEX IF EXISTS idx_accounts_elo_4v4;
      CREATE INDEX IF NOT EXISTS idx_accounts_elo_1v1_rank ON accounts(elo_1v1 DESC, wins_1v1 DESC, total_kos DESC, display_name ASC);
      CREATE INDEX IF NOT EXISTS idx_accounts_elo_4v4_rank ON accounts(elo_4v4 DESC, wins_4v4 DESC, total_kos DESC, display_name ASC);
      CREATE INDEX IF NOT EXISTS idx_accounts_last_seen ON accounts(last_seen_at DESC);
      CREATE INDEX IF NOT EXISTS idx_accounts_decay ON accounts(last_seen_at) WHERE elo_1v1 > 1500 OR elo_4v4 > 1500;

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS friends (
        user_id TEXT NOT NULL,
        friend_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, friend_id),
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (friend_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_friends_friend ON friends(friend_id);

      CREATE TABLE IF NOT EXISTS friend_requests (
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (from_user_id, to_user_id),
        FOREIGN KEY (from_user_id) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_friend_requests_to ON friend_requests(to_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_friend_requests_from ON friend_requests(from_user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS match_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        outcome TEXT NOT NULL,
        elo_before INTEGER NOT NULL,
        elo_after INTEGER NOT NULL,
        elo_delta INTEGER NOT NULL,
        damage_dealt INTEGER NOT NULL,
        kos INTEGER NOT NULL,
        played_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_match_history_user ON match_history(user_id, played_at DESC);
      CREATE INDEX IF NOT EXISTS idx_match_history_played ON match_history(played_at DESC);

      CREATE TABLE IF NOT EXISTS pair_daily_matches (
        day_utc TEXT NOT NULL,
        user_a TEXT NOT NULL,
        user_b TEXT NOT NULL,
        match_count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day_utc, user_a, user_b)
      );

      CREATE TABLE IF NOT EXISTS bans (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_value TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_bans_lookup ON bans(target_type, target_value);

      CREATE TABLE IF NOT EXISTS account_progress (
        user_id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        revision INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS season_results (
        user_id TEXT NOT NULL,
        season_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        elo INTEGER NOT NULL,
        tier_id TEXT NOT NULL,
        recorded_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, season_id, mode),
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_season_results_user ON season_results(user_id, recorded_at DESC, mode ASC);

      CREATE TABLE IF NOT EXISTS server_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        target_player_id TEXT,
        target_name TEXT NOT NULL,
        reason TEXT NOT NULL,
        room_id TEXT,
        ip TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);

      CREATE TABLE IF NOT EXISTS player_activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_player_activity_created ON player_activity(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_player_activity_user ON player_activity(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_player_activity_user_kind ON player_activity(user_id, kind);

      CREATE TABLE IF NOT EXISTS daily_scores (
        date_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        score INTEGER NOT NULL,
        won INTEGER NOT NULL DEFAULT 0,
        turns INTEGER NOT NULL DEFAULT 0,
        mutator_id TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (date_key, user_id),
        FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      DROP INDEX IF EXISTS idx_daily_scores_rank;
      CREATE INDEX IF NOT EXISTS idx_daily_scores_rank_v2 ON daily_scores(date_key, score DESC, turns ASC, updated_at ASC);
    `);
}

/** Additive, idempotent column migrations for databases created by older versions. */
export function migrateSchema(store: AccountStore): void {
  const cols = new Set(
    (store.db.prepare('PRAGMA table_info(accounts)').all() as Array<{ name: string }>).map((c) => c.name),
  );
  if (!cols.has('recovery_hash')) store.db.exec('ALTER TABLE accounts ADD COLUMN recovery_hash TEXT');
  if (!cols.has('recovery_salt')) store.db.exec('ALTER TABLE accounts ADD COLUMN recovery_salt TEXT');
}

export function createBackup(store: AccountStore): string | null {
  if (!store.dbPath) return null;
  try {
    const backupsDir = path.join(path.dirname(store.dbPath), 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dest = path.join(backupsDir, `pokeworms-${stamp}.sqlite`);
    const escaped = dest.replace(/'/g, "''");
    store.db.exec(`VACUUM INTO '${escaped}'`);
    try {
      fs.chmodSync(dest, 0o600);
    } catch {
      // Ignore on filesystems that don't support POSIX chmod
    }

    // Prune older backups beyond MAX_BACKUPS_RETAINED
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('pokeworms-') && f.endsWith('.sqlite'))
      .sort();
    while (files.length > MAX_BACKUPS_RETAINED) {
      const oldest = files.shift();
      if (oldest) {
        fs.rmSync(path.join(backupsDir, oldest), { force: true });
      }
    }

    store.lastBackupAt = Date.now();
    securityLogger.log('DB_BACKUP', 'info', { dest });
    return dest;
  } catch (err) {
    console.error('Error creando copia de seguridad SQLite:', err);
    return null;
  }
}

/**
 * Non-blocking SQLite backup executed on a dedicated worker_threads Worker
 * so VACUUM INTO never freezes active 60 Hz match simulation ticks.
 */
export function createBackupAsync(store: AccountStore): Promise<string | null> {
  if (!store.dbPath || store.backupInProgress) return Promise.resolve(null);
  store.backupInProgress = true;
  const dbPath = store.dbPath;
  const backupsDir = path.join(path.dirname(dbPath), 'backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dest = path.join(backupsDir, `pokeworms-${stamp}.sqlite`);

  const workerScript = `
      const fs = require('node:fs');
      const path = require('node:path');
      const { DatabaseSync } = require('node:sqlite');
      const { parentPort, workerData } = require('node:worker_threads');
      try {
        fs.mkdirSync(workerData.backupsDir, { recursive: true });
        const db = new DatabaseSync(workerData.dbPath);
        try {
          db.exec('PRAGMA busy_timeout = 5000;');
          const escaped = workerData.dest.replace(/'/g, "''");
          db.exec("VACUUM INTO '" + escaped + "'");
        } finally {
          db.close();
        }
        try { fs.chmodSync(workerData.dest, 0o600); } catch {}
        const files = fs.readdirSync(workerData.backupsDir)
          .filter((f) => f.startsWith('pokeworms-') && f.endsWith('.sqlite'))
          .sort();
        while (files.length > workerData.maxRetained) {
          const oldest = files.shift();
          if (oldest) fs.rmSync(path.join(workerData.backupsDir, oldest), { force: true });
        }
        parentPort.postMessage({ ok: true, dest: workerData.dest });
      } catch (err) {
        parentPort.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
      }
    `;

  return new Promise((resolve) => {
    try {
      const worker = new Worker(workerScript, {
        eval: true,
        workerData: {
          dbPath,
          backupsDir,
          dest,
          maxRetained: MAX_BACKUPS_RETAINED,
        },
      });
      let settled = false;
      const finish = (result: string | null) => {
        if (settled) return;
        settled = true;
        store.backupInProgress = false;
        resolve(result);
      };
      worker.on('message', (msg: { ok?: boolean; dest?: string; error?: string }) => {
        if (msg?.ok && msg.dest) {
          store.lastBackupAt = Date.now();
          securityLogger.log('DB_BACKUP', 'info', { dest: msg.dest, async: true });
          finish(msg.dest);
        } else {
          console.error('Error en backup SQLite en segundo plano:', msg?.error);
          finish(null);
        }
      });
      worker.on('error', (err) => {
        console.error('Error en worker de backup SQLite:', err);
        finish(null);
      });
      worker.on('exit', () => {
        finish(null);
      });
    } catch (err) {
      console.error('No se pudo lanzar el worker de backup SQLite:', err);
      store.backupInProgress = false;
      resolve(null);
    }
  });
}

export function resetForTesting(store: AccountStore): void {
  if (!process.env.VITEST) {
    throw new Error('resetForTesting is only permitted under VITEST.');
  }
  store.db.exec(`
      DELETE FROM sessions;
      DELETE FROM friends;
      DELETE FROM friend_requests;
      DELETE FROM match_history;
      DELETE FROM pair_daily_matches;
      DELETE FROM bans;
      DELETE FROM reports;
      DELETE FROM player_activity;
      DELETE FROM account_progress;
      DELETE FROM season_results;
      DELETE FROM daily_scores;
      DELETE FROM accounts;
    `);
  store.leaderboardVersion++;
  store.invalidateAllCaches();
}
