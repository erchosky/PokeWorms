import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { roomRegistry } from '../roomRegistry';
import { PokemonSkinId } from '../../src/data/pokemonSkins';
import {
  AccountPublicProfile,
  AuthSessionResponse,
  CURRENT_SEASON_ID,
  FriendsOverviewResponse,
  GameInviteEntry,
  LeaderboardEntry,
  MatchHistoryRecord,
  MatchRankingDelta,
  OnlineGameMode,
  OnlineTeamSide,
  PresenceStatus,
} from '../../src/net/protocol';
import { resolveServerDataDir } from './dataDir';
import {
  AccountRow,
  RankedParticipantInput,
  RankedMatchOptions,
  SLOW_QUERY_MS,
  MAX_BACKUP_DEFER_MS,
  sanitizeSkin,
} from './account/accountShared';
import * as schemaSys from './account/schema';
import * as authSys from './account/auth';
import * as moderationSys from './account/moderation';
import * as socialSys from './account/social';
import * as rankedSys from './account/ranked';
import * as progressSys from './account/progress';
import * as wipeSys from './account/wipe';
import * as dailySys from './account/daily';
import type { AdminAccountRow, AdminActivityRow } from '../../src/net/protocol';
import type { ActiveBanRow, PlayerReportRow } from './account/moderation';
export type { RankedParticipantInput, RankedMatchOptions } from './account/accountShared';
export { getDynamicEloKFactor, applySeasonSoftReset, applyInactivityDecay } from './account/accountShared';

export interface CachedSessionEntry {
  profile: AccountPublicProfile;
  expiresAt: number;
  lastSeenAt: number;
}

export interface CachedBanEntry {
  reason: string;
  expiresAt: number | null;
}

export interface CachedFriendsStatic {
  friends: Array<{
    id: string;
    displayName: string;
    friendCode: string;
    skinId: PokemonSkinId;
    elo1v1: number;
    elo4v4: number;
  }>;
  incomingRequests: Array<{
    userId: string;
    username: string;
    displayName: string;
    skinId: PokemonSkinId;
    createdAt: number;
  }>;
  outgoingRequests: Array<{
    userId: string;
    username: string;
    displayName: string;
    skinId: PokemonSkinId;
    createdAt: number;
  }>;
}

const MAX_SESSION_CACHE = 2000;
const MAX_USER_CACHE = 1000;

export class AccountStore {
  dbPath: string | null;
  db: DatabaseSync;
  private prepareRaw: (sql: string) => StatementSync;
  private stmts = new Map<string, StatementSync>();
  private sessionCleanupTimer: ReturnType<typeof setInterval>;
  private backupTimer: ReturnType<typeof setInterval> | null = null;
  lastBackupAt: number = 0;
  backupInProgress: boolean = false;
  leaderboardVersion: number = 1;
  dailyLeaderboardVersion: number = 1;

  // Exact write-through in-memory caches (single-process SQLite: zero staleness, zero SQLite on hot reads)
  activeIpBans = new Map<string, CachedBanEntry>();
  activeAccountBans = new Map<string, CachedBanEntry>();
  sessionCache = new Map<string, CachedSessionEntry>();
  recentMatchesCache = new Map<string, MatchHistoryRecord[]>();
  friendsStaticCache = new Map<string, CachedFriendsStatic>();
  progressEpochCache: number | null = null;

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
    this.prepareRaw = this.db.prepare.bind(this.db);
    schemaSys.initSchema(this);
    schemaSys.migrateSchema(this);
    rankedSys.ensureCurrentSeason(this);
    this.hydrateBanCache();
    this.installDirectDbHook();

    // Periodic cleanup of expired sessions & daily inactivity decay sweep
    this.sessionCleanupTimer = setInterval(() => {
      try {
        authSys.cleanupExpiredSessions(this);
        rankedSys.applyInactivityDecaySweep(this);
        rankedSys.pruneDailyPairCounts(this);
        dailySys.pruneOldDailyScores(this);
        // Keeps query-planner statistics fresh as tables grow (cheap no-op when nothing changed)
        this.db.exec('PRAGMA optimize');
      } catch (err) {
        console.error('[AccountStore] Periodic maintenance failed:', err);
      }
    }, 15 * 60_000);
    this.sessionCleanupTimer.unref();

    // Automated SQLite backups every 6 hours on a background Worker thread (never blocks match ticks!)
    if (this.dbPath) {
      this.lastBackupAt = Date.now();
      this.backupTimer = setInterval(() => {
        const idle = roomRegistry.getStats().activeRooms === 0;
        const overdue = Date.now() - this.lastBackupAt >= MAX_BACKUP_DEFER_MS;
        if ((idle || overdue) && !this.backupInProgress) {
          void schemaSys.createBackupAsync(this);
        }
      }, 6 * 60 * 60_000);
      this.backupTimer.unref();
    }
  }

  stmt(sql: string): StatementSync {
    let s = this.stmts.get(sql);
    if (!s) {
      s = this.instrumentStatement(sql, this.prepareRaw(sql));
      this.stmts.set(sql, s);
    }
    return s;
  }

  /**
   * Keeps in-memory caches coherent if external code (e.g., tests) mutates SQLite directly via
   * `store.db.prepare(...).run(...)` bypassing AccountStore methods. Zero cost on normal `stmt()` calls.
   */
  private installDirectDbHook(): void {
    const rawPrepare = this.prepareRaw;
    this.db.prepare = ((sql: string) => {
      const statement = rawPrepare(sql);
      if (/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
        const lower = sql.toLowerCase();
        const origRun = statement.run.bind(statement);
        statement.run = ((...args: Parameters<StatementSync['run']>) => {
          const res = origRun(...args);
          if (lower.includes('bans')) this.hydrateBanCache();
          if (lower.includes('sessions') || lower.includes('accounts')) this.sessionCache.clear();
          if (lower.includes('accounts')) {
            this.leaderboardVersion++;
            this.friendsStaticCache.clear();
          }
          if (lower.includes('friends') || lower.includes('friend_requests')) this.friendsStaticCache.clear();
          if (lower.includes('match_history')) this.recentMatchesCache.clear();
          if (lower.includes('daily_scores')) this.dailyLeaderboardVersion++;
          if (lower.includes('server_meta')) this.progressEpochCache = null;
          return res;
        }) as StatementSync['run'];
      }
      return statement;
    }) as DatabaseSync['prepare'];
  }

  hydrateBanCache(): void {
    this.activeIpBans.clear();
    this.activeAccountBans.clear();
    const now = Date.now();
    const rows = this.stmt(
      'SELECT target_type, target_value, reason, expires_at FROM bans WHERE expires_at IS NULL OR expires_at > ? ORDER BY created_at DESC',
    ).all(now) as Array<{ target_type: string; target_value: string; reason: string; expires_at: number | null }>;
    for (const r of rows) {
      const targetMap = r.target_type === 'ip' ? this.activeIpBans : r.target_type === 'account' ? this.activeAccountBans : null;
      if (!targetMap) continue;
      // Keep the most permanent / latest expiry when multiple ban rows exist for the same target
      const prev = targetMap.get(r.target_value);
      if (!prev || (prev.expiresAt !== null && (r.expires_at === null || r.expires_at > prev.expiresAt))) {
        targetMap.set(r.target_value, { reason: r.reason, expiresAt: r.expires_at });
      }
    }
  }

  setCachedSession(tokenHash: string, entry: CachedSessionEntry): void {
    this.sessionCache.delete(tokenHash);
    this.sessionCache.set(tokenHash, entry);
    if (this.sessionCache.size > MAX_SESSION_CACHE) {
      const oldest = this.sessionCache.keys().next().value;
      if (oldest !== undefined) this.sessionCache.delete(oldest);
    }
  }

  invalidateUserSessions(userId: string): void {
    for (const [hash, entry] of this.sessionCache) {
      if (entry.profile.id === userId) this.sessionCache.delete(hash);
    }
  }

  setCachedRecentMatches(userId: string, rows: MatchHistoryRecord[]): void {
    this.recentMatchesCache.delete(userId);
    this.recentMatchesCache.set(userId, rows);
    if (this.recentMatchesCache.size > MAX_USER_CACHE) {
      const oldest = this.recentMatchesCache.keys().next().value;
      if (oldest !== undefined) this.recentMatchesCache.delete(oldest);
    }
  }

  setCachedFriendsStatic(userId: string, data: CachedFriendsStatic): void {
    this.friendsStaticCache.delete(userId);
    this.friendsStaticCache.set(userId, data);
    if (this.friendsStaticCache.size > MAX_USER_CACHE) {
      const oldest = this.friendsStaticCache.keys().next().value;
      if (oldest !== undefined) this.friendsStaticCache.delete(oldest);
    }
  }

  invalidateAllCaches(): void {
    this.activeIpBans.clear();
    this.activeAccountBans.clear();
    this.sessionCache.clear();
    this.recentMatchesCache.clear();
    this.friendsStaticCache.clear();
    this.progressEpochCache = null;
    this.dailyLeaderboardVersion++;
  }

  /**
   * Runs `fn` inside one SQLite transaction (single commit/fsync instead of one per statement).
   * Rolls back and rethrows on error. Nested calls simply join the outer transaction.
   */
  transaction<T>(fn: () => T): T {
    // Own flag instead of db.isTransaction (only available from Node 22.16; engines allow 22.13)
    if (this.inTransaction) return fn();
    this.db.exec('BEGIN');
    this.inTransaction = true;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // SQLite may already have rolled back on its own (e.g. SQLITE_FULL)
      }
      throw err;
    } finally {
      this.inTransaction = false;
    }
  }
  private inTransaction = false;

  /**
   * SQLite runs synchronously on the same thread as every room's 60 Hz simulation, so any slow
   * statement stalls ALL matches. Time every run/get/all and keep a slow-query log for /api/health.
   *
   * The timed wrappers are installed once per prepared statement (own properties shadowing the
   * prototype methods) instead of a Proxy, so a query allocates no per-call closures.
   */
  private instrumentStatement(sql: string, statement: StatementSync): StatementSync {
    const timed = statement as unknown as Record<'run' | 'get' | 'all', (...a: unknown[]) => unknown>;
    const record = (ms: number) => {
      if (ms >= SLOW_QUERY_MS) this.recordSlowQuery(sql, ms);
    };
    for (const method of ['run', 'get', 'all'] as const) {
      const original = timed[method];
      timed[method] = function (a?: unknown, b?: unknown, c?: unknown) {
        const t0 = performance.now();
        try {
          switch (arguments.length) {
            case 0:
              return original.call(statement);
            case 1:
              return original.call(statement, a);
            case 2:
              return original.call(statement, a, b);
            case 3:
              return original.call(statement, a, b, c);
            default:
              // eslint-disable-next-line prefer-rest-params
              return original.apply(statement, arguments as unknown as unknown[]);
          }
        } finally {
          record(performance.now() - t0);
        }
      };
    }
    return statement;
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

  /** Authenticated: re-confirm the password, then show a brand-new recovery code (old one stops working). */
  regenerateRecoveryCode(userId: string, password: string): Promise<string> {
    return authSys.regenerateRecoveryCode(this, userId, password);
  }

  /**
   * Forgotten password: username + recovery code set a new password, revoke every session
   * and rotate the recovery code (the used one can never be replayed).
   */
  recoverWithCode(
    rawUsername: string,
    rawCode: string,
    newPassword: string,
    ip?: string,
  ): Promise<AuthSessionResponse> {
    return authSys.recoverWithCode(this, rawUsername, rawCode, newPassword, ip);
  }

  createBackup(): string | null {
    return schemaSys.createBackup(this);
  }

  /**
   * Non-blocking SQLite backup executed on a dedicated worker_threads Worker
   * so VACUUM INTO never freezes active 60 Hz match simulation ticks.
   */
  createBackupAsync(): Promise<string | null> {
    return schemaSys.createBackupAsync(this);
  }

  resetForTesting(): void {
    return schemaSys.resetForTesting(this);
  }

  recordPlayerReport(
    params: {
    reporterId: string;
    targetPlayerId?: string;
    targetName: string;
    reason: string;
    roomId?: string;
    ip?: string;
  },
  ): void {
    return moderationSys.recordPlayerReport(this, params);
  }

  listPlayerReports(
    limit: number = 100,
  ): PlayerReportRow[] {
    return moderationSys.listPlayerReports(this, limit);
  }

  toPublicProfile(row: Omit<AccountRow, 'password_hash' | 'password_salt'>): AccountPublicProfile {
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

  getAccountRowById(id: string): AccountRow | undefined {
    return this.stmt('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined;
  }

  getAccountRowByUsername(username: string): AccountRow | undefined {
    const clean = String(username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    if (!clean) return undefined;
    return this.stmt('SELECT * FROM accounts WHERE username = ?').get(clean) as
      | AccountRow
      | undefined;
  }

  getAccountRowByFriendCode(code: string): AccountRow | undefined {
    const clean = code.trim().toUpperCase();
    return this.stmt('SELECT * FROM accounts WHERE friend_code = ?').get(clean) as
      | AccountRow
      | undefined;
  }

  cleanupExpiredSessions(): number {
    return authSys.cleanupExpiredSessions(this);
  }

  countActiveSessions(userId: string): number {
    return authSys.countActiveSessions(this, userId);
  }

  // ==================== BANS (ACCOUNT & IP) ====================
  banAccount(userId: string, reason: string, durationMs?: number): void {
    return moderationSys.banAccount(this, userId, reason, durationMs);
  }

  banIp(ip: string, reason: string, durationMs?: number): void {
    return moderationSys.banIp(this, ip, reason, durationMs);
  }

  unban(targetType: 'account' | 'ip', targetValue: string): void {
    return moderationSys.unban(this, targetType, targetValue);
  }

  listActiveBans(): ActiveBanRow[] {
    return moderationSys.listActiveBans(this);
  }

  getActiveBan(
    accountId?: string | null,
    ip?: string | null,
  ): { targetType: 'account' | 'ip'; reason: string } | null {
    return moderationSys.getActiveBan(this, accountId, ip);
  }

  // ==================== AUTH (ASYNC SCRYPT + STRONG PASSWORDS) ====================
  register(
    rawUsername: string,
    password: string,
    rawDisplayName?: string,
    skinId?: PokemonSkinId,
  ): Promise<AuthSessionResponse> {
    return authSys.register(this, rawUsername, password, rawDisplayName, skinId);
  }

  login(rawUsername: string, password: string, ip?: string): Promise<AuthSessionResponse> {
    return authSys.login(this, rawUsername, password, ip);
  }

  changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthSessionResponse> {
    return authSys.changePassword(this, userId, currentPassword, newPassword);
  }

  logout(rawToken: string): void {
    return authSys.logout(this, rawToken);
  }

  logoutAllSessions(userId: string): void {
    return authSys.logoutAllSessions(this, userId);
  }

  /**
   * GDPR-compliant permanent account deletion (requires current password verification).
   * Commits DB deletion BEFORE kicking active sessions, and cleans reports (including IP) + pair_daily_matches.
   */
  deleteAccount(userId: string, password: string): Promise<void> {
    return authSys.deleteAccount(this, userId, password);
  }

  /**
   * Checks stored season id and executes soft-reset automatically when transitioning to a new season.
   */
  ensureCurrentSeason(targetSeasonId: string = CURRENT_SEASON_ID): boolean {
    return rankedSys.ensureCurrentSeason(this, targetSeasonId);
  }

  /**
   * Applies gentle inactivity decay to high-ELO accounts (>1500) inactive >21 days (runs at most once per 24h).
   */
  applyInactivityDecaySweep(nowMs: number = Date.now()): number {
    return rankedSys.applyInactivityDecaySweep(this, nowMs);
  }

  /**
   * Rotates a valid session token: revokes the old token and issues a fresh 30-day token.
   */
  refreshSessionToken(rawToken: string): AuthSessionResponse | null {
    return authSys.refreshSessionToken(this, rawToken);
  }

  authenticateToken(rawToken: string | undefined): AccountPublicProfile | null {
    return authSys.authenticateToken(this, rawToken);
  }

  authenticateAnyToken(
    rawToken: string | undefined,
  ): {
    playerId: string;
    isAccount: boolean;
    account?: AccountPublicProfile;
  } | null {
    return authSys.authenticateAnyToken(this, rawToken);
  }

  getPlayerElo(playerId: string, mode: OnlineGameMode): number {
    return rankedSys.getPlayerElo(this, playerId, mode);
  }

  getPublicProfile(userId: string): AccountPublicProfile | null {
    return socialSys.getPublicProfile(this, userId);
  }

  updateProfile(
    userId: string,
    patch: { displayName?: string; skinId?: PokemonSkinId },
  ): AccountPublicProfile {
    return socialSys.updateProfile(this, userId, patch);
  }

  // ==================== FRIENDS (GENERIC NON-ENUMERATING ERRORS) ====================
  sendFriendRequest(fromUserId: string, targetRaw: string): { message: string } {
    return socialSys.sendFriendRequest(this, fromUserId, targetRaw);
  }

  respondFriendRequest(userId: string, fromUserId: string, accept: boolean): void {
    return socialSys.respondFriendRequest(this, userId, fromUserId, accept);
  }

  removeFriend(userId: string, friendId: string): void {
    return socialSys.removeFriend(this, userId, friendId);
  }

  areFriends(userIdA: string, userIdB: string): boolean {
    return socialSys.areFriends(this, userIdA, userIdB);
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
    return socialSys.getFriendsOverview(this, userId, getPresence, invites);
  }

  applyAbandonPenalty(playerId: string, mode: OnlineGameMode): MatchRankingDelta | null {
    return rankedSys.applyAbandonPenalty(this, playerId, mode);
  }

  recordRankedMatch(
    mode: OnlineGameMode,
    participants: RankedParticipantInput[],
    winnerTeamIndex: OnlineTeamSide | null,
    isDraw: boolean,
    opts?: RankedMatchOptions,
  ): MatchRankingDelta[] {
    return rankedSys.recordRankedMatch(this, mode, participants, winnerTeamIndex, isDraw, opts);
  }

  /**
   * Raw leaderboard rows for server-side caching (internal `id` is NEVER sent over the wire;
   * callers project to LeaderboardEntry and compute `isMe` in memory for any logged-in viewer!).
   */
  getLeaderboardCacheRows(
    mode: OnlineGameMode,
    limit: number = 100,
  ): { userId: string; entry: LeaderboardEntry }[] {
    return rankedSys.getLeaderboardCacheRows(this, mode, limit);
  }

  /**
   * Public leaderboard — deliberately omits `userId` and login `username`!
   */
  getLeaderboard(
    mode: OnlineGameMode,
    limit: number = 50,
    viewerUserId?: string | null,
  ): LeaderboardEntry[] {
    return rankedSys.getLeaderboard(this, mode, limit, viewerUserId);
  }

  getRecentMatches(userId: string, limit: number = 15): MatchHistoryRecord[] {
    return rankedSys.getRecentMatches(this, userId, limit);
  }

  // ==================== ADMIN TOOLS (owner of the server) ====================

  /** Small key/value persistence for server-wide state (e.g. balance telemetry totals). */
  getProgress(userId: string): progressSys.StoredProgress | null {
    return progressSys.getProgress(this, userId);
  }

  getProgressRaw(userId: string): progressSys.StoredProgressRaw | null {
    return progressSys.getProgressRaw(this, userId);
  }

  saveProgress(userId: string, data: unknown, baseRevision: number): progressSys.SaveProgressResult {
    return progressSys.saveProgress(this, userId, data, baseRevision);
  }

  submitDailyScore(
    userId: string,
    entry: { dateKey: string; score: number; won: boolean; turns: number; mutatorId?: string },
  ): { ok: boolean; best: number } {
    return dailySys.submitDailyScore(this, userId, entry);
  }

  getDailyLeaderboard(dateKey: string, limit?: number, userId?: string): dailySys.DailyLeaderboard {
    return dailySys.getDailyLeaderboard(this, dateKey, limit, userId);
  }

  getSeasonResults(userId: string): progressSys.SeasonResult[] {
    return progressSys.getSeasonResults(this, userId);
  }

  readMeta(key: string): string | null {
    const row = this.stmt('SELECT value FROM server_meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  writeMeta(key: string, value: string): void {
    this.stmt('INSERT OR REPLACE INTO server_meta (key, value) VALUES (?, ?)').run(key, value);
  }

  /** Last full account wipe (ms), published to clients so they reset their local progress too. 0 = never. */
  getProgressEpoch(): number {
    if (this.progressEpochCache === null) {
      this.progressEpochCache = wipeSys.readProgressEpoch(this);
    }
    return this.progressEpochCache;
  }

  /** Backs up, deletes every account and publishes a new progress epoch. See account/wipe.ts. */
  wipeAllAccounts(now?: number): wipeSys.WipeResult {
    return wipeSys.wipeAllAccounts(this, now);
  }

  /** Logs what a registered player did (e.g. an offline match) so the server owner can follow it. */
  recordActivity(userId: string, kind: string, detail: Record<string, unknown>): void {
    return moderationSys.recordActivity(this, userId, kind, detail);
  }

  /** Newest activity first: offline matches reported by clients + online ranked/casual matches. */
  adminListActivity(
    limit: number = 100,
    username?: string,
  ): AdminActivityRow[] {
    return moderationSys.adminListActivity(this, limit, username);
  }

  /** Every registered account with its headline numbers (no secrets). */
  adminListAccounts(
    limit: number = 200,
  ): AdminAccountRow[] {
    return moderationSys.adminListAccounts(this, limit);
  }

  /**
   * Server owner helps a player who lost both password and recovery code: issues a NEW one-time
   * recovery code (the old one stops working). The player then uses "¿Olvidaste tu contraseña?".
   */
  adminIssueRecoveryCode(username: string): Promise<{ username: string; recoveryCode: string }> {
    return moderationSys.adminIssueRecoveryCode(this, username);
  }

  close(): void {
    clearInterval(this.sessionCleanupTimer);
    if (this.backupTimer) clearInterval(this.backupTimer);
    try {
      this.db.exec('PRAGMA optimize');
    } catch {
      // Best effort only
    }
    this.stmts.clear();
    this.db.close();
  }
}

export const accountStore = new AccountStore();
