import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { roomRegistry } from '../roomRegistry';
import { POKEMON_SKINS, PokemonSkinId } from '../../src/data/pokemonSkins';
import {
  AccountPublicProfile,
  AuthSessionResponse,
  CURRENT_SEASON_ID,
  FriendEntry,
  FriendRequestEntry,
  FriendsOverviewResponse,
  GameInviteEntry,
  getRankTierForElo,
  LeaderboardEntry,
  MatchHistoryRecord,
  MatchRankingDelta,
  OnlineGameMode,
  OnlineTeamSide,
  PresenceStatus,
} from '../../src/net/protocol';
import { securityLogger } from '../security/SecurityLogger';
import { guestSessionManager } from '../security/GuestSessionManager';
import {
  isReservedDisplayName,
  sanitizeDisplayName,
  validatePasswordStrength,
} from '../security/textSanitizer';
import { resolveServerDataDir } from './dataDir';

interface AccountRow {
  id: string;
  username: string;
  display_name: string;
  friend_code: string;
  skin_id: string;
  password_hash: string;
  password_salt: string;
  elo_1v1: number;
  wins_1v1: number;
  losses_1v1: number;
  draws_1v1: number;
  elo_4v4: number;
  wins_4v4: number;
  losses_4v4: number;
  draws_4v4: number;
  total_damage: number;
  total_kos: number;
  matches_played: number;
  created_at: number;
  last_seen_at: number;
}

export interface RankedParticipantInput {
  playerId: string;
  displayName: string;
  teamIndex: OnlineTeamSide;
  damageDealt: number;
  kos: number;
  abandoned?: boolean;
  /** No ELO change at all for this player (e.g. dropped, but their team still won with CPU cover). */
  excluded?: boolean;
}

export interface RankedMatchOptions {
  totalTurns: number;
  durationSec: number;
  minTurns?: number;
  minDurationSec?: number;
  /**
   * Players of this team never LOSE ELO in this match (their opponents were partly covered by the CPU
   * after a disconnect / AFK takeover, so a loss would be a loss against a bot).
   */
  noLossTeamIndex?: OnlineTeamSide;
  /**
   * Only apply losses (winners/draws unchanged, no daily pair counting, no min length gate).
   * Used for early surrenders: the quitter still loses ELO, but nobody can farm wins from it.
   */
  lossesOnly?: boolean;
}

const VALID_SKINS = new Set<string>(POKEMON_SKINS.map((s) => s.id));
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const MAX_SESSIONS_PER_ACCOUNT = 5;
const MAX_DAILY_PAIR_RANKED = 3;
const INITIAL_ELO = 1000;
const ELO_K_FACTOR_PROVISIONAL = 48; // First 10 matches in a mode
const ELO_K_FACTOR = 32;
const ELO_K_FACTOR_MASTER = 24; // Master tier (>= 1800)
const ABANDON_ELO_PENALTY = 24;

export function getDynamicEloKFactor(elo: number, modeMatchesPlayed: number): number {
  if (modeMatchesPlayed < 10) return ELO_K_FACTOR_PROVISIONAL;
  if (elo >= 1800) return ELO_K_FACTOR_MASTER;
  return ELO_K_FACTOR;
}

/**
 * Seasonal soft-reset: pulls ELO 50% back toward 1000 between ranked seasons.
 */
export function applySeasonSoftReset(elo: number): number {
  return Math.max(100, Math.round(INITIAL_ELO + (elo - INITIAL_ELO) * 0.5));
}

/**
 * Gentle inactivity decay for high-elo players (>1500) inactive for more than 21 days.
 */
export function applyInactivityDecay(elo: number, inactiveDays: number): number {
  if (elo <= 1500 || inactiveDays <= 21) return elo;
  const weeksOver = Math.floor((inactiveDays - 21) / 7);
  if (weeksOver <= 0) return elo;
  return Math.max(1500, elo - weeksOver * 10);
}
const MAX_BACKUPS_RETAINED = 7;
const DUMMY_LOGIN_SALT = 'a9f3e7b1c5d2048613579bdf02468ace';
/** Statements slower than this are logged (they block every room's simulation tick). */
const SLOW_QUERY_MS = 8;
const MAX_BACKUP_DEFER_MS = 24 * 60 * 60_000;

function sanitizeSkin(raw: unknown): PokemonSkinId {
  if (typeof raw === 'string' && VALID_SKINS.has(raw)) {
    return raw as PokemonSkinId;
  }
  return 'charizorm';
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function scryptAsync(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString('hex'));
    });
  });
}

async function verifyPasswordAsync(
  password: string,
  salt: string,
  expectedHex: string,
): Promise<boolean> {
  const actualHex = await scryptAsync(password, salt);
  const actual = Buffer.from(actualHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 20 random chars (≈100 bits) shown as XXXXX-XXXXX-XXXXX-XXXXX. */
function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(20);
  let out = '';
  for (let i = 0; i < 20; i++) {
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    if (i % 5 === 4 && i < 19) out += '-';
  }
  return out;
}

function normalizeRecoveryCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function utcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export class AccountStore {
  private dbPath: string | null;
  private db: DatabaseSync;
  private stmts = new Map<string, StatementSync>();
  private sessionCleanupTimer: ReturnType<typeof setInterval>;
  private backupTimer: ReturnType<typeof setInterval> | null = null;
  private lastBackupAt: number = 0;
  private backupInProgress: boolean = false;
  leaderboardVersion: number = 1;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ??
      process.env.POKEWORMS_DB_PATH ??
      (process.env.VITEST
        ? ':memory:'
        : path.join(resolveServerDataDir(), 'pokeworms.sqlite'));

    this.dbPath = resolved === ':memory:' ? null : resolved;
    if (this.dbPath) {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath ?? ':memory:');
    this.initSchema();
    this.migrateSchema();
    this.ensureCurrentSeason();

    // Periodic cleanup of expired sessions & daily inactivity decay sweep
    this.sessionCleanupTimer = setInterval(() => {
      this.cleanupExpiredSessions();
      this.applyInactivityDecaySweep();
    }, 15 * 60_000);
    this.sessionCleanupTimer.unref();

    // Automated SQLite backups every 6 hours on a background Worker thread (never blocks match ticks!)
    if (this.dbPath) {
      this.lastBackupAt = Date.now();
      this.backupTimer = setInterval(() => {
        const idle = roomRegistry.getStats().activeRooms === 0;
        const overdue = Date.now() - this.lastBackupAt >= MAX_BACKUP_DEFER_MS;
        if ((idle || overdue) && !this.backupInProgress) {
          void this.createBackupAsync();
        }
      }, 6 * 60 * 60_000);
      this.backupTimer.unref();
    }
  }

  private stmt(sql: string): StatementSync {
    let s = this.stmts.get(sql);
    if (!s) {
      s = this.instrumentStatement(sql, this.db.prepare(sql));
      this.stmts.set(sql, s);
    }
    return s;
  }

  /**
   * SQLite runs synchronously on the same thread as every room's 60 Hz simulation, so any slow
   * statement stalls ALL matches. Time every run/get/all and keep a slow-query log for /api/health.
   */
  private instrumentStatement(sql: string, statement: StatementSync): StatementSync {
    const onSlow = (ms: number) => this.recordSlowQuery(sql, ms);
    return new Proxy(statement, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (prop !== 'run' && prop !== 'get' && prop !== 'all') {
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (...args: unknown[]) => {
          const t0 = performance.now();
          try {
            return (value as (...a: unknown[]) => unknown).apply(target, args);
          } finally {
            const ms = performance.now() - t0;
            if (ms >= SLOW_QUERY_MS) onSlow(ms);
          }
        };
      },
    });
  }

  private slowQueries: Array<{ ts: number; ms: number; sql: string }> = [];
  private slowQueryCount: number = 0;

  private recordSlowQuery(sql: string, ms: number): void {
    this.slowQueryCount++;
    this.slowQueries.push({ ts: Date.now(), ms: Math.round(ms * 10) / 10, sql: sql.replace(/\s+/g, ' ').slice(0, 160) });
    if (this.slowQueries.length > 50) this.slowQueries.shift();
    if (ms >= SLOW_QUERY_MS * 4) {
      console.warn(`[AccountStore] Slow SQLite statement ${ms.toFixed(1)} ms: ${sql.replace(/\s+/g, ' ').slice(0, 120)}`);
    }
  }

  /** Slow-statement diagnostics (admin-only in /api/health). */
  getDbDiagnostics(): { slowQueryCount: number; recentSlowQueries: ReadonlyArray<{ ts: number; ms: number; sql: string }> } {
    return { slowQueryCount: this.slowQueryCount, recentSlowQueries: this.slowQueries.slice(-20) };
  }

  /** Additive, idempotent column migrations for databases created by older versions. */
  private migrateSchema(): void {
    const cols = new Set(
      (this.db.prepare('PRAGMA table_info(accounts)').all() as Array<{ name: string }>).map((c) => c.name),
    );
    if (!cols.has('recovery_hash')) this.db.exec('ALTER TABLE accounts ADD COLUMN recovery_hash TEXT');
    if (!cols.has('recovery_salt')) this.db.exec('ALTER TABLE accounts ADD COLUMN recovery_salt TEXT');
  }

  /** Creates (or rotates) the account's recovery code and stores only its scrypt hash. */
  private async issueRecoveryCode(userId: string): Promise<string> {
    const code = generateRecoveryCode();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scryptAsync(normalizeRecoveryCode(code), salt);
    this.stmt('UPDATE accounts SET recovery_hash = ?, recovery_salt = ? WHERE id = ?').run(hash, salt, userId);
    return code;
  }

  /** Authenticated: re-confirm the password, then show a brand-new recovery code (old one stops working). */
  async regenerateRecoveryCode(userId: string, password: string): Promise<string> {
    const acc = this.getAccountRowById(userId);
    if (!acc) throw new Error('Cuenta no encontrada.');
    const ok = await verifyPasswordAsync(String(password ?? ''), acc.password_salt, acc.password_hash);
    if (!ok) throw new Error('Contraseña incorrecta.');
    securityLogger.log('RECOVERY_CODE_ROTATED', 'info', {}, { userId });
    return this.issueRecoveryCode(userId);
  }

  /**
   * Forgotten password: username + recovery code set a new password, revoke every session
   * and rotate the recovery code (the used one can never be replayed).
   */
  async recoverWithCode(
    rawUsername: string,
    rawCode: string,
    newPassword: string,
    ip?: string,
  ): Promise<AuthSessionResponse> {
    const generic = 'Usuario o código de recuperación incorrectos.';
    const account = this.getAccountRowByUsername(rawUsername) as
      | (ReturnType<AccountStore['getAccountRowByUsername']> & { recovery_hash?: string | null; recovery_salt?: string | null })
      | undefined;
    const code = normalizeRecoveryCode(rawCode);
    if (!account || !account.recovery_hash || !account.recovery_salt || code.length !== 20) {
      // Same scrypt cost on every path so the response time does not reveal which accounts exist
      await scryptAsync(code || 'dummy', DUMMY_LOGIN_SALT);
      securityLogger.log('RECOVERY_FAILED', 'warn', { username: rawUsername }, { ip });
      throw new Error(generic);
    }
    const ok = await verifyPasswordAsync(code, account.recovery_salt, account.recovery_hash);
    if (!ok) {
      securityLogger.log('RECOVERY_FAILED', 'warn', { username: rawUsername }, { ip });
      throw new Error(generic);
    }
    const pwErr = validatePasswordStrength(newPassword, account.username);
    if (pwErr) throw new Error(pwErr);

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHash = await scryptAsync(newPassword, newSalt);
    this.stmt('UPDATE accounts SET password_hash = ?, password_salt = ?, last_seen_at = ? WHERE id = ?').run(
      newHash,
      newSalt,
      Date.now(),
      account.id,
    );
    this.logoutAllSessions(account.id);
    const recoveryCode = await this.issueRecoveryCode(account.id);
    const token = this.createSession(account.id);
    securityLogger.log('PASSWORD_RECOVERED', 'info', {}, { userId: account.id, ip });
    return { token, account: this.toPublicProfile(this.getAccountRowById(account.id)!), recoveryCode };
  }

  private initSchema(): void {
    if (this.dbPath) {
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    }
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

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

      CREATE TABLE IF NOT EXISTS friend_requests (
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (from_user_id, to_user_id),
        FOREIGN KEY (from_user_id) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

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
    `);
  }

  createBackup(): string | null {
    if (!this.dbPath) return null;
    try {
      const backupsDir = path.join(path.dirname(this.dbPath), 'backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const dest = path.join(backupsDir, `pokeworms-${stamp}.sqlite`);
      const escaped = dest.replace(/'/g, "''");
      this.db.exec(`VACUUM INTO '${escaped}'`);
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

      this.lastBackupAt = Date.now();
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
  createBackupAsync(): Promise<string | null> {
    if (!this.dbPath || this.backupInProgress) return Promise.resolve(null);
    this.backupInProgress = true;
    const dbPath = this.dbPath;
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
          this.backupInProgress = false;
          resolve(result);
        };
        worker.on('message', (msg: { ok?: boolean; dest?: string; error?: string }) => {
          if (msg?.ok && msg.dest) {
            this.lastBackupAt = Date.now();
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
        this.backupInProgress = false;
        resolve(null);
      }
    });
  }

  resetForTesting(): void {
    if (!process.env.VITEST) {
      throw new Error('resetForTesting is only permitted under VITEST.');
    }
    this.db.exec(`
      DELETE FROM sessions;
      DELETE FROM friends;
      DELETE FROM friend_requests;
      DELETE FROM match_history;
      DELETE FROM pair_daily_matches;
      DELETE FROM bans;
      DELETE FROM reports;
      DELETE FROM player_activity;
      DELETE FROM accounts;
    `);
    this.leaderboardVersion++;
  }

  recordPlayerReport(params: {
    reporterId: string;
    targetPlayerId?: string;
    targetName: string;
    reason: string;
    roomId?: string;
    ip?: string;
  }): void {
    this.stmt(
      'INSERT INTO reports (id, reporter_id, target_player_id, target_name, reason, room_id, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      `rep_${crypto.randomBytes(6).toString('hex')}`,
      params.reporterId,
      params.targetPlayerId ?? null,
      params.targetName.slice(0, 32),
      params.reason.slice(0, 160),
      params.roomId ?? null,
      params.ip ?? null,
      Date.now(),
    );
  }

  listPlayerReports(limit: number = 100): {
    id: string;
    reporterId: string;
    targetPlayerId: string | null;
    targetName: string;
    reason: string;
    roomId: string | null;
    createdAt: number;
  }[] {
    return this.stmt(
      'SELECT id, reporter_id as reporterId, target_player_id as targetPlayerId, target_name as targetName, reason, room_id as roomId, created_at as createdAt FROM reports ORDER BY created_at DESC LIMIT ?',
    ).all(Math.max(1, Math.min(200, limit))) as {
      id: string;
      reporterId: string;
      targetPlayerId: string | null;
      targetName: string;
      reason: string;
      roomId: string | null;
      createdAt: number;
    }[];
  }

  private toPublicProfile(row: AccountRow): AccountPublicProfile {
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      friendCode: row.friend_code,
      skinId: sanitizeSkin(row.skin_id),
      stats1v1: {
        elo: row.elo_1v1,
        wins: row.wins_1v1,
        losses: row.losses_1v1,
        draws: row.draws_1v1,
      },
      stats4v4: {
        elo: row.elo_4v4,
        wins: row.wins_4v4,
        losses: row.losses_4v4,
        draws: row.draws_4v4,
      },
      totalDamage: row.total_damage,
      totalKos: row.total_kos,
      matchesPlayed: row.matches_played,
      createdAt: row.created_at,
    };
  }

  private getAccountRowById(id: string): AccountRow | undefined {
    return this.stmt('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined;
  }

  private getAccountRowByUsername(username: string): AccountRow | undefined {
    const clean = String(username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    if (!clean) return undefined;
    return this.stmt('SELECT * FROM accounts WHERE username = ?').get(clean) as
      | AccountRow
      | undefined;
  }

  private getAccountRowByFriendCode(code: string): AccountRow | undefined {
    const clean = code.trim().toUpperCase();
    return this.stmt('SELECT * FROM accounts WHERE friend_code = ?').get(clean) as
      | AccountRow
      | undefined;
  }

  private generateFriendCode(): string {
    for (let attempt = 0; attempt < 30; attempt++) {
      let body = '';
      const bytes = crypto.randomBytes(6);
      for (let i = 0; i < 6; i++) {
        body += FRIEND_CODE_ALPHABET[bytes[i] % FRIEND_CODE_ALPHABET.length];
      }
      const code = `PKW-${body}`;
      if (!this.getAccountRowByFriendCode(code)) {
        return code;
      }
    }
    return `PKW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  // ==================== SESSIONS (SHA-256 HASHED, MAX 5/ACCOUNT) ====================

  private createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    // Prune expired sessions for this user first
    this.stmt('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(userId, now);

    // Enforce max sessions per account (evict oldest)
    const existing = this.stmt(
      'SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC',
    ).all(userId) as { token_hash: string }[];

    if (existing.length >= MAX_SESSIONS_PER_ACCOUNT) {
      const toEvict = existing.slice(MAX_SESSIONS_PER_ACCOUNT - 1);
      const delStmt = this.stmt('DELETE FROM sessions WHERE token_hash = ?');
      for (const row of toEvict) {
        delStmt.run(row.token_hash);
      }
    }

    this.stmt(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    ).run(tokenHash, userId, now, expiresAt);

    return rawToken;
  }

  cleanupExpiredSessions(): number {
    const res = this.stmt('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    return Number(res.changes ?? 0);
  }

  countActiveSessions(userId: string): number {
    const row = this.stmt(
      'SELECT COUNT(*) as cnt FROM sessions WHERE user_id = ? AND expires_at > ?',
    ).get(userId, Date.now()) as { cnt: number } | undefined;
    return row?.cnt ?? 0;
  }

  // ==================== BANS (ACCOUNT & IP) ====================

  banAccount(userId: string, reason: string, durationMs?: number): void {
    const now = Date.now();
    const expiresAt = durationMs ? now + durationMs : null;
    this.stmt(
      'INSERT INTO bans (id, target_type, target_value, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      `ban_${crypto.randomBytes(6).toString('hex')}`,
      'account',
      userId,
      reason,
      now,
      expiresAt,
    );
    // Revoke all active sessions & immediately kick from any open WebSocket room/party!
    this.logoutAllSessions(userId);
    if (userId.startsWith('guest_')) {
      guestSessionManager.revokeGuest(userId);
    }
    roomRegistry.kickPlayerEverywhere(userId, 'Tu cuenta ha sido suspendida.');
    securityLogger.log('BAN_APPLIED', 'high', { targetType: 'account', userId, reason });
  }

  banIp(ip: string, reason: string, durationMs?: number): void {
    const now = Date.now();
    const expiresAt = durationMs ? now + durationMs : null;
    this.stmt(
      'INSERT INTO bans (id, target_type, target_value, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      `ban_${crypto.randomBytes(6).toString('hex')}`,
      'ip',
      ip.trim(),
      reason,
      now,
      expiresAt,
    );
    roomRegistry.kickIpEverywhere(ip.trim(), 'Acceso denegado: red suspendida.');
    securityLogger.log('BAN_APPLIED', 'high', { targetType: 'ip', ip, reason });
  }

  unban(targetType: 'account' | 'ip', targetValue: string): void {
    this.stmt('DELETE FROM bans WHERE target_type = ? AND target_value = ?').run(
      targetType,
      targetValue.trim(),
    );
  }

  listActiveBans(): {
    id: string;
    targetType: string;
    targetValue: string;
    reason: string;
    createdAt: number;
    expiresAt: number | null;
  }[] {
    const now = Date.now();
    return this.stmt(
      'SELECT id, target_type as targetType, target_value as targetValue, reason, created_at as createdAt, expires_at as expiresAt FROM bans WHERE expires_at IS NULL OR expires_at > ? ORDER BY created_at DESC LIMIT 200',
    ).all(now) as {
      id: string;
      targetType: string;
      targetValue: string;
      reason: string;
      createdAt: number;
      expiresAt: number | null;
    }[];
  }

  getActiveBan(
    accountId?: string | null,
    ip?: string | null,
  ): { targetType: 'account' | 'ip'; reason: string } | null {
    const now = Date.now();
    if (accountId) {
      const row = this.stmt(
        'SELECT reason FROM bans WHERE target_type = ? AND target_value = ? AND (expires_at IS NULL OR expires_at > ?) LIMIT 1',
      ).get('account', accountId, now) as { reason: string } | undefined;
      if (row) return { targetType: 'account', reason: row.reason };
    }
    if (ip) {
      const row = this.stmt(
        'SELECT reason FROM bans WHERE target_type = ? AND target_value = ? AND (expires_at IS NULL OR expires_at > ?) LIMIT 1',
      ).get('ip', ip.trim(), now) as { reason: string } | undefined;
      if (row) return { targetType: 'ip', reason: row.reason };
    }
    return null;
  }

  // ==================== AUTH (ASYNC SCRYPT + STRONG PASSWORDS) ====================

  async register(
    rawUsername: string,
    password: string,
    rawDisplayName?: string,
    skinId?: PokemonSkinId,
  ): Promise<AuthSessionResponse> {
    const username = String(rawUsername || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');

    if (username.length < 3 || username.length > 18 || isReservedDisplayName(username)) {
      throw new Error('No se pudo completar el registro con esos datos.');
    }
    const pwErr = validatePasswordStrength(password, username);
    if (pwErr) {
      throw new Error(pwErr);
    }

    const friendCode = this.generateFriendCode();
    // Never default public displayName to the private login username!
    const fallbackDisplay = `Entrenador_${friendCode.slice(-4)}`;
    const displayName = sanitizeDisplayName(
      rawDisplayName && rawDisplayName.trim() ? rawDisplayName : fallbackDisplay,
      fallbackDisplay,
    );
    if (isReservedDisplayName(displayName)) {
      throw new Error('Ese nombre visible está reservado por el sistema.');
    }

    // Generic error to prevent username enumeration!
    if (this.getAccountRowByUsername(username)) {
      // Perform dummy scrypt work to mitigate timing side-channel
      await scryptAsync(password, crypto.randomBytes(16).toString('hex'));
      throw new Error('No se pudo completar el registro con esos datos.');
    }

    const id = `acc_${crypto.randomBytes(8).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = await scryptAsync(password, salt);
    const cleanSkin = sanitizeSkin(skinId);
    const now = Date.now();

    try {
      this.stmt(
        `INSERT INTO accounts (
          id, username, display_name, friend_code, skin_id, password_hash, password_salt,
          elo_1v1, wins_1v1, losses_1v1, draws_1v1,
          elo_4v4, wins_4v4, losses_4v4, draws_4v4,
          total_damage, total_kos, matches_played, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, 0, 0, 0, 1000, 0, 0, 0, 0, 0, 0, ?, ?)`,
      ).run(
        id,
        username,
        displayName,
        friendCode,
        cleanSkin,
        passwordHash,
        salt,
        now,
        now,
      );
    } catch {
      throw new Error('No se pudo completar el registro con esos datos.');
    }

    const token = this.createSession(id);
    const recoveryCode = await this.issueRecoveryCode(id);
    this.leaderboardVersion++;
    const row = this.getAccountRowById(id)!;
    return {
      token,
      account: this.toPublicProfile(row),
      recoveryCode,
    };
  }

  async login(
    rawUsername: string,
    password: string,
    ip?: string,
  ): Promise<AuthSessionResponse> {
    const account = this.getAccountRowByUsername(rawUsername);
    if (!account || typeof password !== 'string') {
      // Constant-time timing oracle mitigation: perform full scrypt work even when account doesn't exist!
      await scryptAsync(typeof password === 'string' ? password : 'dummy', DUMMY_LOGIN_SALT);
      securityLogger.log('AUTH_LOGIN_FAILED', 'warn', { username: rawUsername }, { ip });
      throw new Error('Usuario o contraseña incorrectos.');
    }

    // Verify password BEFORE checking ban status so unauthenticated attackers cannot probe
    // whether an account exists or is suspended (fixes M1 ban-enumeration oracle)!
    const ok = await verifyPasswordAsync(
      password,
      account.password_salt,
      account.password_hash,
    );
    if (!ok) {
      securityLogger.log(
        'AUTH_LOGIN_FAILED',
        'warn',
        { username: account.username },
        { ip, userId: account.id },
      );
      throw new Error('Usuario o contraseña incorrectos.');
    }

    const ban = this.getActiveBan(account.id, ip);
    if (ban) {
      securityLogger.log(
        'AUTH_BANNED_BLOCKED',
        'high',
        { reason: ban.reason, targetType: ban.targetType },
        { ip, userId: account.id },
      );
      throw new Error('Acceso denegado: cuenta o red suspendida.');
    }

    const now = Date.now();
    this.stmt('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(now, account.id);

    const token = this.createSession(account.id);
    return {
      token,
      account: this.toPublicProfile({ ...account, last_seen_at: now }),
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthSessionResponse> {
    const account = this.getAccountRowById(userId);
    if (!account) {
      throw new Error('Cuenta no encontrada.');
    }
    const currentOk = await verifyPasswordAsync(
      currentPassword,
      account.password_salt,
      account.password_hash,
    );
    if (!currentOk) {
      throw new Error('La contraseña actual no es correcta.');
    }

    const pwErr = validatePasswordStrength(newPassword, account.username);
    if (pwErr) {
      throw new Error(pwErr);
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHash = await scryptAsync(newPassword, newSalt);
    const now = Date.now();

    this.stmt(
      'UPDATE accounts SET password_hash = ?, password_salt = ?, last_seen_at = ? WHERE id = ?',
    ).run(newHash, newSalt, now, userId);

    // Revoke ALL active sessions, kick existing live sockets, and issue a fresh token for this device!
    this.logoutAllSessions(userId);
    roomRegistry.kickPlayerEverywhere(userId, 'Contraseña actualizada: vuelve a iniciar sesión.');
    const freshToken = this.createSession(userId);
    securityLogger.log('PASSWORD_CHANGED', 'info', {}, { userId });

    const updated = this.getAccountRowById(userId)!;
    return {
      token: freshToken,
      account: this.toPublicProfile(updated),
    };
  }

  logout(rawToken: string): void {
    const tokenHash = sha256Hex(rawToken);
    this.stmt('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  logoutAllSessions(userId: string): void {
    this.stmt('DELETE FROM sessions WHERE user_id = ?').run(userId);
    roomRegistry.kickPlayerEverywhere(userId, 'Se han cerrado todas tus sesiones.');
  }

  /**
   * GDPR-compliant permanent account deletion (requires current password verification).
   * Commits DB deletion BEFORE kicking active sessions, and cleans reports (including IP) + pair_daily_matches.
   */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const acc = this.getAccountRowById(userId);
    if (!acc) throw new Error('Cuenta no encontrada.');
    const ok = await verifyPasswordAsync(password, acc.password_salt, acc.password_hash);
    if (!ok) throw new Error('Contraseña incorrecta.');

    this.db.exec('BEGIN');
    try {
      this.stmt('DELETE FROM sessions WHERE user_id = ?').run(userId);
      this.stmt('DELETE FROM friends WHERE user_id = ? OR friend_id = ?').run(userId, userId);
      this.stmt('DELETE FROM friend_requests WHERE from_user_id = ? OR to_user_id = ?').run(userId, userId);
      this.stmt('DELETE FROM match_history WHERE user_id = ?').run(userId);
      this.stmt('DELETE FROM reports WHERE reporter_id = ? OR target_player_id = ?').run(userId, userId);
      this.stmt('DELETE FROM pair_daily_matches WHERE user_a = ? OR user_b = ?').run(userId, userId);
      this.stmt('DELETE FROM accounts WHERE id = ?').run(userId);
      this.db.exec('COMMIT');
      this.leaderboardVersion++;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    roomRegistry.kickPlayerEverywhere(userId, 'Tu cuenta ha sido eliminada.');
  }

  /**
   * Checks stored season id and executes soft-reset automatically when transitioning to a new season.
   */
  ensureCurrentSeason(targetSeasonId: string = CURRENT_SEASON_ID): boolean {
    const row = this.stmt("SELECT value FROM server_meta WHERE key = 'current_season_id'").get() as
      | { value: string }
      | undefined;
    if (!row) {
      this.stmt(
        "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('current_season_id', ?)",
      ).run(targetSeasonId);
      return false;
    }
    if (row.value === targetSeasonId) return false;
    const accounts = this.stmt('SELECT id, elo_1v1, elo_4v4 FROM accounts').all() as Array<{
      id: string;
      elo_1v1: number;
      elo_4v4: number;
    }>;
    this.db.exec('BEGIN');
    try {
      const upd = this.stmt('UPDATE accounts SET elo_1v1 = ?, elo_4v4 = ? WHERE id = ?');
      for (const a of accounts) {
        upd.run(applySeasonSoftReset(a.elo_1v1), applySeasonSoftReset(a.elo_4v4), a.id);
      }
      this.stmt(
        "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('current_season_id', ?)",
      ).run(targetSeasonId);
      this.db.exec('COMMIT');
      this.leaderboardVersion++;
      return true;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Applies gentle inactivity decay to high-ELO accounts (>1500) inactive >21 days (runs at most once per 24h).
   */
  applyInactivityDecaySweep(nowMs: number = Date.now()): number {
    const row = this.stmt("SELECT value FROM server_meta WHERE key = 'last_decay_sweep_at'").get() as
      | { value: string }
      | undefined;
    const lastSweep = row ? Number(row.value) : 0;
    if (Number.isFinite(lastSweep) && nowMs - lastSweep < 24 * 60 * 60_000) return 0;

    const cutoff = nowMs - 21 * 24 * 60 * 60_000;
    const candidates = this.stmt(
      'SELECT id, elo_1v1, elo_4v4, last_seen_at FROM accounts WHERE last_seen_at < ? AND (elo_1v1 > 1500 OR elo_4v4 > 1500)',
    ).all(cutoff) as Array<{ id: string; elo_1v1: number; elo_4v4: number; last_seen_at: number }>;

    let updatedCount = 0;
    this.db.exec('BEGIN');
    try {
      const upd = this.stmt('UPDATE accounts SET elo_1v1 = ?, elo_4v4 = ? WHERE id = ?');
      for (const c of candidates) {
        const inactiveDays = Math.floor((nowMs - c.last_seen_at) / (24 * 60 * 60_000));
        const next1 = applyInactivityDecay(c.elo_1v1, inactiveDays);
        const next4 = applyInactivityDecay(c.elo_4v4, inactiveDays);
        if (next1 !== c.elo_1v1 || next4 !== c.elo_4v4) {
          upd.run(next1, next4, c.id);
          updatedCount++;
        }
      }
      this.stmt(
        "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('last_decay_sweep_at', ?)",
      ).run(String(nowMs));
      this.db.exec('COMMIT');
      if (updatedCount > 0) this.leaderboardVersion++;
      return updatedCount;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Rotates a valid session token: revokes the old token and issues a fresh 30-day token.
   */
  refreshSessionToken(rawToken: string): AuthSessionResponse | null {
    const account = this.authenticateToken(rawToken);
    if (!account) return null;
    this.logout(rawToken);
    const nextToken = this.createSession(account.id);
    securityLogger.log('TOKEN_ROTATED', 'info', {}, { userId: account.id });
    return { token: nextToken, account };
  }

  authenticateToken(rawToken: string | undefined): AccountPublicProfile | null {
    if (!rawToken || typeof rawToken !== 'string') return null;
    const tokenHash = sha256Hex(rawToken);
    const sess = this.stmt('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(
      tokenHash,
    ) as { user_id: string; expires_at: number } | undefined;
    if (!sess) return null;

    const now = Date.now();
    if (now > sess.expires_at) {
      this.stmt('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    const ban = this.getActiveBan(sess.user_id, null);
    if (ban) {
      return null;
    }

    const acc = this.getAccountRowById(sess.user_id);
    if (!acc) return null;

    // Throttle SQLite write: only refresh last_seen_at every 5 minutes (avoids DB write on every 10s hub poll)
    if (now - acc.last_seen_at > 5 * 60_000) {
      this.stmt('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(now, acc.id);
    }
    return this.toPublicProfile(acc);
  }

  authenticateAnyToken(rawToken: string | undefined): {
    playerId: string;
    isAccount: boolean;
    account?: AccountPublicProfile;
  } | null {
    if (!rawToken || typeof rawToken !== 'string') return null;
    if (rawToken.startsWith('gst_')) {
      const guestId = guestSessionManager.verifyGuestToken(rawToken);
      if (!guestId) return null;
      return { playerId: guestId, isAccount: false };
    }
    const account = this.authenticateToken(rawToken);
    if (!account) return null;
    return { playerId: account.id, isAccount: true, account };
  }

  getPlayerElo(playerId: string, mode: OnlineGameMode): number {
    const acc = this.getAccountRowById(playerId);
    if (!acc) return INITIAL_ELO;
    return mode === '1v1' ? acc.elo_1v1 : acc.elo_4v4;
  }

  getPublicProfile(userId: string): AccountPublicProfile | null {
    const acc = this.getAccountRowById(userId);
    return acc ? this.toPublicProfile(acc) : null;
  }

  updateProfile(
    userId: string,
    patch: { displayName?: string; skinId?: PokemonSkinId },
  ): AccountPublicProfile {
    const acc = this.getAccountRowById(userId);
    if (!acc) throw new Error('Cuenta no encontrada.');
    const nextName =
      patch.displayName !== undefined
        ? sanitizeDisplayName(patch.displayName, acc.display_name)
        : acc.display_name;
    if (patch.displayName !== undefined && isReservedDisplayName(nextName)) {
      throw new Error('Ese nombre visible está reservado por el sistema.');
    }
    const nextSkin =
      patch.skinId !== undefined ? sanitizeSkin(patch.skinId) : sanitizeSkin(acc.skin_id);
    const now = Date.now();

    this.stmt(
      'UPDATE accounts SET display_name = ?, skin_id = ?, last_seen_at = ? WHERE id = ?',
    ).run(nextName, nextSkin, now, userId);
    this.leaderboardVersion++;

    return this.toPublicProfile(this.getAccountRowById(userId)!);
  }

  // ==================== FRIENDS (GENERIC NON-ENUMERATING ERRORS) ====================

  sendFriendRequest(
    fromUserId: string,
    targetRaw: string,
  ): { message: string } {
    const sender = this.getAccountRowById(fromUserId);
    if (!sender) throw new Error('Inicia sesión para añadir amigos.');

    const clean = String(targetRaw || '').trim();
    if (!clean || clean.length > 24) {
      throw new Error('Introduce un usuario o código de amigo válido.');
    }

    const genericMessage =
      'Si el entrenador existe y acepta solicitudes, recibirá tu petición.';

    const target =
      this.getAccountRowByFriendCode(clean) ?? this.getAccountRowByUsername(clean);
    if (!target || target.id === sender.id) {
      return { message: genericMessage };
    }

    if (this.areFriends(sender.id, target.id)) {
      return { message: genericMessage };
    }

    // If the target already sent us a request, accept mutually!
    const reciprocal = this.stmt(
      'SELECT 1 FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?',
    ).get(target.id, sender.id);

    if (reciprocal) {
      this.respondFriendRequest(sender.id, target.id, true);
      return { message: genericMessage };
    }

    const now = Date.now();
    this.stmt(
      'INSERT OR IGNORE INTO friend_requests (from_user_id, to_user_id, created_at) VALUES (?, ?, ?)',
    ).run(sender.id, target.id, now);

    return { message: genericMessage };
  }

  respondFriendRequest(userId: string, fromUserId: string, accept: boolean): void {
    const exists = this.stmt(
      'SELECT 1 FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?',
    ).get(fromUserId, userId);
    if (!exists) {
      throw new Error('Solicitud no encontrada.');
    }

    this.stmt('DELETE FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?').run(
      fromUserId,
      userId,
    );

    if (accept) {
      const now = Date.now();
      const ins = this.stmt(
        'INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)',
      );
      ins.run(userId, fromUserId, now);
      ins.run(fromUserId, userId, now);
    }
  }

  removeFriend(userId: string, friendId: string): void {
    this.stmt(
      'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
    ).run(userId, friendId, friendId, userId);
  }

  areFriends(userIdA: string, userIdB: string): boolean {
    const row = this.stmt('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?').get(
      userIdA,
      userIdB,
    );
    return Boolean(row);
  }

  getFriendsOverview(
    userId: string,
    getPresence: (uid: string) => {
      status: PresenceStatus;
      detail?: string;
      joinableKind?: 'party' | 'room';
      joinableCode?: string;
    },
    invites: GameInviteEntry[],
  ): FriendsOverviewResponse {
    const friendRows = this.stmt(
      `SELECT a.* FROM accounts a
       INNER JOIN friends f ON f.friend_id = a.id
       WHERE f.user_id = ?`,
    ).all(userId) as unknown as AccountRow[];

    const friends: FriendEntry[] = friendRows.map((f) => {
      const pres = getPresence(f.id);
      return {
        id: f.id,
        username: '', // Privacy (M5): never reveal login usernames on friend lists!
        displayName: f.display_name,
        friendCode: f.friend_code,
        skinId: sanitizeSkin(f.skin_id),
        elo1v1: f.elo_1v1,
        elo4v4: f.elo_4v4,
        presence: pres.status,
        presenceDetail: pres.detail,
        joinableKind: pres.joinableKind,
        joinableCode: pres.joinableCode,
      };
    });

    const presenceWeight: Record<PresenceStatus, number> = {
      in_match: 0,
      in_lobby: 1,
      in_party: 2,
      online: 3,
      offline: 4,
    };
    friends.sort(
      (a, b) =>
        presenceWeight[a.presence] - presenceWeight[b.presence] ||
        a.displayName.localeCompare(b.displayName),
    );

    const incomingRows = this.stmt(
      `SELECT a.id, a.username, a.display_name, a.skin_id, r.created_at
       FROM friend_requests r
       INNER JOIN accounts a ON a.id = r.from_user_id
       WHERE r.to_user_id = ?
       ORDER BY r.created_at DESC`,
    ).all(userId) as {
      id: string;
      username: string;
      display_name: string;
      skin_id: string;
      created_at: number;
    }[];

    const outgoingRows = this.stmt(
      `SELECT a.id, a.username, a.display_name, a.skin_id, r.created_at
       FROM friend_requests r
       INNER JOIN accounts a ON a.id = r.to_user_id
       WHERE r.from_user_id = ?
       ORDER BY r.created_at DESC`,
    ).all(userId) as {
      id: string;
      username: string;
      display_name: string;
      skin_id: string;
      created_at: number;
    }[];

    const incomingRequests: FriendRequestEntry[] = incomingRows.map((r) => ({
      userId: r.id,
      username: '', // Privacy: never reveal another player's login username!
      displayName: r.display_name,
      skinId: sanitizeSkin(r.skin_id),
      createdAt: r.created_at,
    }));

    const outgoingRequests: FriendRequestEntry[] = outgoingRows.map((r) => ({
      userId: r.id,
      username: '', // Privacy: never reveal another player's login username!
      displayName: r.display_name,
      skinId: sanitizeSkin(r.skin_id),
      createdAt: r.created_at,
    }));

    return {
      friends,
      incomingRequests,
      outgoingRequests,
      invites,
    };
  }

  // ==================== ELO RANKING (ANTI-BOOST, SHORT-MATCH FILTER, ABANDON PENALTY) ====================

  private getDailyPairCount(day: string, a: string, b: string): number {
    const [u1, u2] = a < b ? [a, b] : [b, a];
    const row = this.stmt(
      'SELECT match_count FROM pair_daily_matches WHERE day_utc = ? AND user_a = ? AND user_b = ?',
    ).get(day, u1, u2) as { match_count: number } | undefined;
    return row?.match_count ?? 0;
  }

  private incrementDailyPairCount(day: string, a: string, b: string): number {
    const [u1, u2] = a < b ? [a, b] : [b, a];
    const cur = this.getDailyPairCount(day, u1, u2);
    const next = cur + 1;
    this.stmt(
      `INSERT INTO pair_daily_matches (day_utc, user_a, user_b, match_count)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(day_utc, user_a, user_b) DO UPDATE SET match_count = excluded.match_count`,
    ).run(day, u1, u2, next);
    return next;
  }

  applyAbandonPenalty(
    playerId: string,
    mode: OnlineGameMode,
  ): MatchRankingDelta | null {
    const acc = this.getAccountRowById(playerId);
    if (!acc) return null;

    const is1v1 = mode === '1v1';
    const eloBefore = is1v1 ? acc.elo_1v1 : acc.elo_4v4;
    const eloAfter = Math.max(100, eloBefore - ABANDON_ELO_PENALTY);
    const eloDelta = eloAfter - eloBefore;
    const now = Date.now();

    if (is1v1) {
      this.stmt(
        'UPDATE accounts SET elo_1v1 = ?, losses_1v1 = losses_1v1 + 1, matches_played = matches_played + 1, last_seen_at = ? WHERE id = ?',
      ).run(eloAfter, now, acc.id);
    } else {
      this.stmt(
        'UPDATE accounts SET elo_4v4 = ?, losses_4v4 = losses_4v4 + 1, matches_played = matches_played + 1, last_seen_at = ? WHERE id = ?',
      ).run(eloAfter, now, acc.id);
    }

    this.stmt(
      `INSERT INTO match_history (id, user_id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at)
       VALUES (?, ?, ?, 'loss', ?, ?, ?, 0, 0, ?)`,
    ).run(
      `abn_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      acc.id,
      mode,
      eloBefore,
      eloAfter,
      eloDelta,
      now,
    );

    this.leaderboardVersion++;
    securityLogger.log(
      'ABANDON_PENALTY',
      'warn',
      { mode, eloBefore, eloAfter, eloDelta },
      { userId: acc.id },
    );

    return {
      playerId: acc.id,
      displayName: acc.display_name,
      mode,
      outcome: 'loss',
      eloBefore,
      eloAfter,
      eloDelta,
      tier: getRankTierForElo(eloAfter),
    };
  }

  recordRankedMatch(
    mode: OnlineGameMode,
    participants: RankedParticipantInput[],
    winnerTeamIndex: OnlineTeamSide | null,
    isDraw: boolean,
    opts?: RankedMatchOptions,
  ): MatchRankingDelta[] {
    const minTurns = opts?.minTurns ?? 3;
    const minDurationSec = opts?.minDurationSec ?? 30;
    const totalTurns = opts?.totalTurns ?? minTurns;
    const durationSec = opts?.durationSec ?? minDurationSec;

    const lossesOnly = opts?.lossesOnly === true;
    const noLossTeamIndex = opts?.noLossTeamIndex;

    // Ignore ELO for ultra-short matches (prevents instant-forfeit win trading)
    if (!lossesOnly && (totalTurns < minTurns || durationSec < minDurationSec)) {
      return [];
    }

    const day = utcDayKey();
    const is1v1 = mode === '1v1';
    const accCache = new Map<string, AccountRow>();
    for (const p of participants) {
      const row = this.getAccountRowById(p.playerId);
      if (row) accCache.set(p.playerId, row);
    }

    // Check daily opponent pair limits (max 3 ranked matches/day per pair)
    const team0Auth = participants.filter(
      (p) => p.teamIndex === 0 && accCache.has(p.playerId),
    );
    const team1Auth = participants.filter(
      (p) => p.teamIndex === 1 && accCache.has(p.playerId),
    );

    // SECURITY FIX (anti-guest ELO farming): Ranked ELO requires authenticated accounts on BOTH teams!
    // Beating disposable guest accounts NEVER awards Ranked ELO.
    if (team0Auth.length === 0 || team1Auth.length === 0) {
      return [];
    }

    // Per-pair daily limit: in 4v4 only exclude the players in the repeated pair (don't punish all 8!)
    // (Losses-only results can't be farmed, so the pair cap never shields a quitter.)
    const cappedPlayerIds = new Set<string>();
    for (const a of lossesOnly ? [] : team0Auth) {
      for (const b of team1Auth) {
        if (this.getDailyPairCount(day, a.playerId, b.playerId) >= MAX_DAILY_PAIR_RANKED) {
          cappedPlayerIds.add(a.playerId);
          cappedPlayerIds.add(b.playerId);
          securityLogger.log(
            'ELO_ANOMALY',
            'warn',
            {
              reason: 'daily_pair_limit_exceeded',
              day,
              pair: [a.playerId, b.playerId],
              mode,
            },
            { userId: a.playerId },
          );
        }
      }
    }

    if (is1v1 && cappedPlayerIds.size > 0) {
      return [];
    }

    const avgTeamElo = (teamIdx: OnlineTeamSide): number => {
      const members = participants.filter((p) => p.teamIndex === teamIdx);
      if (members.length === 0) return INITIAL_ELO;
      const sum = members.reduce((acc, m) => {
        const stored = accCache.get(m.playerId);
        const elo = stored ? (is1v1 ? stored.elo_1v1 : stored.elo_4v4) : INITIAL_ELO;
        return acc + elo;
      }, 0);
      return sum / members.length;
    };

    const team0Avg = avgTeamElo(0);
    const team1Avg = avgTeamElo(1);
    const deltas: MatchRankingDelta[] = [];
    const now = Date.now();

    // Wrap all pair increments, ELO updates, and match_history inserts in an atomic SQLite transaction!
    this.db.exec('BEGIN');
    try {
      if (!lossesOnly) {
        for (const a of team0Auth) {
          for (const b of team1Auth) {
            if (!cappedPlayerIds.has(a.playerId) || !cappedPlayerIds.has(b.playerId)) {
              this.incrementDailyPairCount(day, a.playerId, b.playerId);
            }
          }
        }
      }

      for (const p of participants) {
        // Abandoned players were already penalized immediately upon leaving / AFK takeover
        if (p.abandoned || p.excluded || cappedPlayerIds.has(p.playerId)) continue;

        const acc = accCache.get(p.playerId);
        if (!acc) continue;

        const eloBefore = is1v1 ? acc.elo_1v1 : acc.elo_4v4;
        const myTeamAvg = p.teamIndex === 0 ? team0Avg : team1Avg;
        const oppTeamAvg = p.teamIndex === 0 ? team1Avg : team0Avg;

        const outcome: 'win' | 'loss' | 'draw' = isDraw
          ? 'draw'
          : winnerTeamIndex === p.teamIndex
            ? 'win'
            : 'loss';
        if (lossesOnly && outcome !== 'loss') continue;
        if (outcome === 'loss' && noLossTeamIndex === p.teamIndex) continue;

        const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
        const expected = expectedScore(myTeamAvg, oppTeamAvg);
        const modeMatches = is1v1
          ? acc.wins_1v1 + acc.losses_1v1 + acc.draws_1v1
          : acc.wins_4v4 + acc.losses_4v4 + acc.draws_4v4;
        const kFactor = getDynamicEloKFactor(eloBefore, modeMatches);
        const rawDelta = Math.round(kFactor * (actual - expected));
        const eloDelta =
          outcome === 'win'
            ? Math.max(4, rawDelta)
            : outcome === 'loss'
              ? Math.min(-4, rawDelta)
              : rawDelta;

        const eloAfter = Math.max(100, eloBefore + eloDelta);
        const finalDelta = eloAfter - eloBefore;
        const dmg = Math.max(0, Math.round(p.damageDealt));
        const kos = Math.max(0, Math.round(p.kos));

        const wInc = outcome === 'win' ? 1 : 0;
        const lInc = outcome === 'loss' ? 1 : 0;
        const dInc = outcome === 'draw' ? 1 : 0;

        if (is1v1) {
          this.stmt(
            `UPDATE accounts
             SET elo_1v1 = ?, wins_1v1 = wins_1v1 + ?, losses_1v1 = losses_1v1 + ?, draws_1v1 = draws_1v1 + ?,
                 total_damage = total_damage + ?, total_kos = total_kos + ?, matches_played = matches_played + 1, last_seen_at = ?
             WHERE id = ?`,
          ).run(eloAfter, wInc, lInc, dInc, dmg, kos, now, acc.id);
        } else {
          this.stmt(
            `UPDATE accounts
             SET elo_4v4 = ?, wins_4v4 = wins_4v4 + ?, losses_4v4 = losses_4v4 + ?, draws_4v4 = draws_4v4 + ?,
                 total_damage = total_damage + ?, total_kos = total_kos + ?, matches_played = matches_played + 1, last_seen_at = ?
             WHERE id = ?`,
          ).run(eloAfter, wInc, lInc, dInc, dmg, kos, now, acc.id);
        }

        this.stmt(
          `INSERT INTO match_history (id, user_id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          `m_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          acc.id,
          mode,
          outcome,
          eloBefore,
          eloAfter,
          finalDelta,
          dmg,
          kos,
          now,
        );

        const recentGainRow = this.stmt(
          'SELECT COALESCE(SUM(elo_delta), 0) as gain FROM match_history WHERE user_id = ? AND played_at > ?',
        ).get(acc.id, now - 3600_000) as { gain: number } | undefined;
        if ((recentGainRow?.gain ?? 0) >= 150) {
          securityLogger.log(
            'ELO_ANOMALY',
            'high',
            { reason: 'rapid_elo_spike', hourlyGain: recentGainRow?.gain, mode },
            { userId: acc.id },
          );
        }

        deltas.push({
          playerId: acc.id,
          displayName: acc.display_name,
          mode,
          outcome,
          eloBefore,
          eloAfter,
          eloDelta: finalDelta,
          tier: getRankTierForElo(eloAfter),
        });
      }
      this.db.exec('COMMIT');
      this.leaderboardVersion++;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return deltas;
  }

  /**
   * Raw leaderboard rows for server-side caching (internal `id` is NEVER sent over the wire;
   * callers project to LeaderboardEntry and compute `isMe` in memory for any logged-in viewer!).
   */
  getLeaderboardCacheRows(
    mode: OnlineGameMode,
    limit: number = 100,
  ): { userId: string; entry: LeaderboardEntry }[] {
    const is1v1 = mode === '1v1';
    const rows = this.stmt(
      is1v1
        ? `SELECT id, display_name, skin_id, elo_1v1 as elo, wins_1v1 as wins, losses_1v1 as losses, draws_1v1 as draws, total_kos
           FROM accounts
           ORDER BY elo_1v1 DESC, wins_1v1 DESC, total_kos DESC, display_name ASC
           LIMIT ?`
        : `SELECT id, display_name, skin_id, elo_4v4 as elo, wins_4v4 as wins, losses_4v4 as losses, draws_4v4 as draws, total_kos
           FROM accounts
           ORDER BY elo_4v4 DESC, wins_4v4 DESC, total_kos DESC, display_name ASC
           LIMIT ?`,
    ).all(limit) as {
      id: string;
      display_name: string;
      skin_id: string;
      elo: number;
      wins: number;
      losses: number;
      draws: number;
      total_kos: number;
    }[];

    return rows.map((row, idx) => {
      const total = row.wins + row.losses + row.draws;
      return {
        userId: row.id,
        entry: {
          rank: idx + 1,
          displayName: row.display_name,
          skinId: sanitizeSkin(row.skin_id),
          elo: row.elo,
          tier: getRankTierForElo(row.elo),
          wins: row.wins,
          losses: row.losses,
          draws: row.draws,
          winRate: total > 0 ? Math.round((row.wins / total) * 100) : 0,
          totalKos: row.total_kos,
        },
      };
    });
  }

  /**
   * Public leaderboard — deliberately omits `userId` and login `username`!
   */
  getLeaderboard(
    mode: OnlineGameMode,
    limit: number = 50,
    viewerUserId?: string | null,
  ): LeaderboardEntry[] {
    const rows = this.getLeaderboardCacheRows(mode, limit);
    if (!viewerUserId) return rows.map((r) => r.entry);
    return rows.map((r) =>
      r.userId === viewerUserId ? { ...r.entry, isMe: true } : r.entry,
    );
  }

  getRecentMatches(userId: string, limit: number = 15): MatchHistoryRecord[] {
    const rows = this.stmt(
      `SELECT id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at
       FROM match_history
       WHERE user_id = ?
       ORDER BY played_at DESC
       LIMIT ?`,
    ).all(userId, limit) as {
      id: string;
      mode: string;
      outcome: string;
      elo_before: number;
      elo_after: number;
      elo_delta: number;
      damage_dealt: number;
      kos: number;
      played_at: number;
    }[];

    return rows.map((r) => ({
      id: r.id,
      mode: r.mode === '4v4' ? '4v4' : '1v1',
      outcome:
        r.outcome === 'win'
          ? 'win'
          : r.outcome === 'draw'
            ? 'draw'
            : 'loss',
      eloBefore: r.elo_before,
      eloAfter: r.elo_after,
      eloDelta: r.elo_delta,
      damageDealt: r.damage_dealt,
      kos: r.kos,
      playedAt: r.played_at,
    }));
  }

  // ==================== ADMIN TOOLS (owner of the server) ====================

  /** Small key/value persistence for server-wide state (e.g. balance telemetry totals). */
  readMeta(key: string): string | null {
    const row = this.stmt('SELECT value FROM server_meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  writeMeta(key: string, value: string): void {
    this.stmt('INSERT OR REPLACE INTO server_meta (key, value) VALUES (?, ?)').run(key, value);
  }

  /** Logs what a registered player did (e.g. an offline match) so the server owner can follow it. */
  recordActivity(userId: string, kind: string, detail: Record<string, unknown>): void {
    const json = JSON.stringify(detail).slice(0, 2000);
    this.stmt('INSERT INTO player_activity (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').run(
      userId,
      kind.slice(0, 32),
      json,
      Date.now(),
    );
    // Keep the table bounded (newest 20k rows)
    if (Math.random() < 0.02) {
      this.stmt(
        'DELETE FROM player_activity WHERE id NOT IN (SELECT id FROM player_activity ORDER BY created_at DESC LIMIT 20000)',
      ).run();
    }
  }

  /** Newest activity first: offline matches reported by clients + online ranked/casual matches. */
  adminListActivity(limit: number = 100, username?: string): {
    username: string;
    displayName: string;
    kind: string;
    detail: Record<string, unknown>;
    at: number;
  }[] {
    const lim = Math.max(1, Math.min(500, Math.floor(limit)));
    const user = username ? this.getAccountRowByUsername(username) : undefined;
    if (username && !user) return [];
    const where = user ? 'WHERE a.id = ?' : '';
    const args = user ? [user.id, lim] : [lim];
    const offline = this.stmt(
      `SELECT a.username, a.display_name, p.kind, p.detail, p.created_at AS at
       FROM player_activity p JOIN accounts a ON a.id = p.user_id ${where}
       ORDER BY p.created_at DESC LIMIT ?`,
    ).all(...args) as { username: string; display_name: string; kind: string; detail: string; at: number }[];
    const online = this.stmt(
      `SELECT a.username, a.display_name, m.mode, m.outcome, m.elo_delta, m.damage_dealt, m.kos, m.played_at AS at
       FROM match_history m JOIN accounts a ON a.id = m.user_id ${where}
       ORDER BY m.played_at DESC LIMIT ?`,
    ).all(...args) as {
      username: string;
      display_name: string;
      mode: string;
      outcome: string;
      elo_delta: number;
      damage_dealt: number;
      kos: number;
      at: number;
    }[];
    const parse = (raw: string): Record<string, unknown> => {
      try {
        const v = JSON.parse(raw) as unknown;
        return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    };
    return [
      ...offline.map((r) => ({ username: r.username, displayName: r.display_name, kind: r.kind, detail: parse(r.detail), at: r.at })),
      ...online.map((r) => ({
        username: r.username,
        displayName: r.display_name,
        kind: `online_${r.mode}`,
        detail: { outcome: r.outcome, eloDelta: r.elo_delta, damage: r.damage_dealt, kos: r.kos },
        at: r.at,
      })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, lim);
  }

  /** Every registered account with its headline numbers (no secrets). */
  adminListAccounts(limit: number = 200): {
    username: string;
    displayName: string;
    createdAt: number;
    lastSeenAt: number;
    matchesPlayed: number;
    totalKos: number;
    elo1v1: number;
    elo4v4: number;
    hasRecoveryCode: boolean;
    offlineMatches: number;
  }[] {
    const lim = Math.max(1, Math.min(1000, Math.floor(limit)));
    const rows = this.stmt(
      `SELECT a.username, a.display_name, a.created_at, a.last_seen_at, a.matches_played, a.total_kos,
              a.elo_1v1, a.elo_4v4, a.recovery_hash,
              (SELECT COUNT(*) FROM player_activity p WHERE p.user_id = a.id AND p.kind = 'offline_match') AS offline_matches
       FROM accounts a ORDER BY a.last_seen_at DESC LIMIT ?`,
    ).all(lim) as {
      username: string;
      display_name: string;
      created_at: number;
      last_seen_at: number;
      matches_played: number;
      total_kos: number;
      elo_1v1: number;
      elo_4v4: number;
      recovery_hash: string | null;
      offline_matches: number;
    }[];
    return rows.map((r) => ({
      username: r.username,
      displayName: r.display_name,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      matchesPlayed: r.matches_played,
      totalKos: r.total_kos,
      elo1v1: r.elo_1v1,
      elo4v4: r.elo_4v4,
      hasRecoveryCode: Boolean(r.recovery_hash),
      offlineMatches: Number(r.offline_matches) || 0,
    }));
  }

  /**
   * Server owner helps a player who lost both password and recovery code: issues a NEW one-time
   * recovery code (the old one stops working). The player then uses "¿Olvidaste tu contraseña?".
   */
  async adminIssueRecoveryCode(username: string): Promise<{ username: string; recoveryCode: string }> {
    const acc = this.getAccountRowByUsername(username);
    if (!acc) throw new Error('No existe ninguna cuenta con ese usuario.');
    const recoveryCode = await this.issueRecoveryCode(acc.id);
    securityLogger.log('RECOVERY_CODE_ADMIN_ISSUED', 'warn', { username: acc.username }, { userId: acc.id });
    return { username: acc.username, recoveryCode };
  }

  close(): void {
    clearInterval(this.sessionCleanupTimer);
    if (this.backupTimer) clearInterval(this.backupTimer);
    this.stmts.clear();
    this.db.close();
  }
}

export const accountStore = new AccountStore();
