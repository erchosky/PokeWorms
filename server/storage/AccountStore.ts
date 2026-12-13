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
export type { RankedParticipantInput, RankedMatchOptions } from './account/accountShared';
export { getDynamicEloKFactor, applySeasonSoftReset, applyInactivityDecay } from './account/accountShared';

export class AccountStore {
  dbPath: string | null;
  db: DatabaseSync;
  private stmts = new Map<string, StatementSync>();
  private sessionCleanupTimer: ReturnType<typeof setInterval>;
  private backupTimer: ReturnType<typeof setInterval> | null = null;
  lastBackupAt: number = 0;
  backupInProgress: boolean = false;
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
    schemaSys.initSchema(this);
    schemaSys.migrateSchema(this);
    rankedSys.ensureCurrentSeason(this);

    // Periodic cleanup of expired sessions & daily inactivity decay sweep
    this.sessionCleanupTimer = setInterval(() => {
      try {
        authSys.cleanupExpiredSessions(this);
        rankedSys.applyInactivityDecaySweep(this);
        rankedSys.pruneDailyPairCounts(this);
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
      s = this.instrumentStatement(sql, this.db.prepare(sql));
      this.stmts.set(sql, s);
    }
    return s;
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
    for (const method of ['run', 'get', 'all'] as const) {
      const original = timed[method];
      timed[method] = (...args: unknown[]) => {
        const t0 = performance.now();
        try {
          return original.apply(statement, args);
        } finally {
          const ms = performance.now() - t0;
          if (ms >= SLOW_QUERY_MS) this.recordSlowQuery(sql, ms);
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
  ): {
    id: string;
    reporterId: string;
    targetPlayerId: string | null;
    targetName: string;
    reason: string;
    roomId: string | null;
    createdAt: number;
  }[] {
    return moderationSys.listPlayerReports(this, limit);
  }

  toPublicProfile(row: AccountRow): AccountPublicProfile {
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

  listActiveBans(): {
    id: string;
    targetType: string;
    targetValue: string;
    reason: string;
    createdAt: number;
    expiresAt: number | null;
  }[] {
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

  saveProgress(userId: string, data: unknown, baseRevision: number): progressSys.SaveProgressResult {
    return progressSys.saveProgress(this, userId, data, baseRevision);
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
    return wipeSys.readProgressEpoch(this);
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
  ): {
    username: string;
    displayName: string;
    kind: string;
    detail: Record<string, unknown>;
    at: number;
  }[] {
    return moderationSys.adminListActivity(this, limit, username);
  }

  /** Every registered account with its headline numbers (no secrets). */
  adminListAccounts(
    limit: number = 200,
  ): {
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
