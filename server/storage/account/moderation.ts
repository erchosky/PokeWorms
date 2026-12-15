import crypto from 'node:crypto';
import { roomRegistry } from '../../roomRegistry';
import { securityLogger } from '../../security/SecurityLogger';
import { guestSessionManager } from '../../security/GuestSessionManager';
import type { AccountStore } from '../AccountStore';
import * as authSys from './auth';
import type { AdminAccountRow, AdminActivityRow } from '../../../src/net/protocol';

export type PlayerReportRow = {
  id: string;
  reporterId: string;
  targetPlayerId: string | null;
  targetName: string;
  reason: string;
  roomId: string | null;
  createdAt: number;
};

export type ActiveBanRow = {
  id: string;
  targetType: string;
  targetValue: string;
  reason: string;
  createdAt: number;
  expiresAt: number | null;
};

export function recordPlayerReport(
  store: AccountStore,
  params: {
    reporterId: string;
    targetPlayerId?: string;
    targetName: string;
    reason: string;
    roomId?: string;
    ip?: string;
  },
): void {
  store.stmt(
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

export function listPlayerReports(
  store: AccountStore,
  limit: number = 100,
): PlayerReportRow[] {
  return store.stmt(
    'SELECT id, reporter_id as reporterId, target_player_id as targetPlayerId, target_name as targetName, reason, room_id as roomId, created_at as createdAt FROM reports ORDER BY created_at DESC LIMIT ?',
  ).all(Math.max(1, Math.min(200, limit))) as PlayerReportRow[];
}

// ==================== BANS (ACCOUNT & IP) ====================
export function banAccount(
  store: AccountStore,
  userId: string,
  reason: string,
  durationMs?: number,
): void {
  const now = Date.now();
  const expiresAt = durationMs ? now + durationMs : null;
  store.stmt(
    'INSERT INTO bans (id, target_type, target_value, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    `ban_${crypto.randomBytes(6).toString('hex')}`,
    'account',
    userId,
    reason,
    now,
    expiresAt,
  );
  // Update in-memory ban cache immediately before revoking sessions
  const prev = store.activeAccountBans.get(userId);
  if (!prev || (prev.expiresAt !== null && (expiresAt === null || expiresAt > prev.expiresAt))) {
    store.activeAccountBans.set(userId, { reason, expiresAt });
  }
  // Revoke all active sessions & immediately kick from any open WebSocket room/party!
  authSys.logoutAllSessions(store, userId);
  if (userId.startsWith('guest_')) {
    guestSessionManager.revokeGuest(userId);
  }
  roomRegistry.kickPlayerEverywhere(userId, 'Tu cuenta ha sido suspendida.');
  securityLogger.log('BAN_APPLIED', 'high', { targetType: 'account', userId, reason });
}

export function banIp(store: AccountStore, ip: string, reason: string, durationMs?: number): void {
  const now = Date.now();
  const expiresAt = durationMs ? now + durationMs : null;
  store.stmt(
    'INSERT INTO bans (id, target_type, target_value, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    `ban_${crypto.randomBytes(6).toString('hex')}`,
    'ip',
    ip.trim(),
    reason,
    now,
    expiresAt,
  );
  const cleanIp = ip.trim();
  const prev = store.activeIpBans.get(cleanIp);
  if (!prev || (prev.expiresAt !== null && (expiresAt === null || expiresAt > prev.expiresAt))) {
    store.activeIpBans.set(cleanIp, { reason, expiresAt });
  }
  roomRegistry.kickIpEverywhere(cleanIp, 'Acceso denegado: red suspendida.');
  securityLogger.log('BAN_APPLIED', 'high', { targetType: 'ip', ip, reason });
}

export function unban(
  store: AccountStore,
  targetType: 'account' | 'ip',
  targetValue: string,
): void {
  const clean = targetValue.trim();
  store.stmt('DELETE FROM bans WHERE target_type = ? AND target_value = ?').run(
    targetType,
    clean,
  );
  if (targetType === 'ip') store.activeIpBans.delete(clean);
  else store.activeAccountBans.delete(clean);
}

export function listActiveBans(store: AccountStore): ActiveBanRow[] {
  const now = Date.now();
  return store.stmt(
    'SELECT id, target_type as targetType, target_value as targetValue, reason, created_at as createdAt, expires_at as expiresAt FROM bans WHERE expires_at IS NULL OR expires_at > ? ORDER BY created_at DESC LIMIT 200',
  ).all(now) as ActiveBanRow[];
}

export function getActiveBan(
  store: AccountStore,
  accountId?: string | null,
  ip?: string | null,
): { targetType: 'account' | 'ip'; reason: string } | null {
  const now = Date.now();
  if (accountId) {
    const cached = store.activeAccountBans.get(accountId);
    if (cached) {
      if (cached.expiresAt === null || cached.expiresAt > now) {
        return { targetType: 'account', reason: cached.reason };
      }
      store.activeAccountBans.delete(accountId);
    }
  }
  if (ip) {
    const cleanIp = ip.trim();
    const cached = store.activeIpBans.get(cleanIp);
    if (cached) {
      if (cached.expiresAt === null || cached.expiresAt > now) {
        return { targetType: 'ip', reason: cached.reason };
      }
      store.activeIpBans.delete(cleanIp);
    }
  }
  return null;
}

/** Logs what a registered player did (e.g. an offline match) so the server owner can follow it. */
export function recordActivity(
  store: AccountStore,
  userId: string,
  kind: string,
  detail: Record<string, unknown>,
): void {
  const json = JSON.stringify(detail).slice(0, 2000);
  store.stmt('INSERT INTO player_activity (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').run(
    userId,
    kind.slice(0, 32),
    json,
    Date.now(),
  );
  // Keep the table bounded (newest 20k rows). AUTOINCREMENT ids grow with insertion time, so a
  // rowid range delete replaces the old NOT IN (sorted 20k-row subquery) on the game thread.
  if (Math.random() < 0.02) {
    store.stmt(
      'DELETE FROM player_activity WHERE id <= (SELECT id FROM player_activity ORDER BY id DESC LIMIT 1 OFFSET 20000)',
    ).run();
  }
}

/** Newest activity first: offline matches reported by clients + online ranked/casual matches. */
export function adminListActivity(
  store: AccountStore,
  limit: number = 100,
  username?: string,
): AdminActivityRow[] {
  const lim = Math.max(1, Math.min(500, Math.floor(limit)));
  const user = username ? store.getAccountRowByUsername(username) : undefined;
  if (username && !user) return [];
  const where = user ? 'WHERE a.id = ?' : '';
  const args = user ? [user.id, lim] : [lim];
  const offline = store.stmt(
    `SELECT a.username, a.display_name, p.kind, p.detail, p.created_at AS at
       FROM player_activity p JOIN accounts a ON a.id = p.user_id ${where}
       ORDER BY p.created_at DESC LIMIT ?`,
  ).all(...args) as { username: string; display_name: string; kind: string; detail: string; at: number }[];
  const online = store.stmt(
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
export function adminListAccounts(
  store: AccountStore,
  limit: number = 200,
): AdminAccountRow[] {
  const lim = Math.max(1, Math.min(1000, Math.floor(limit)));
  const rows = store.stmt(
    `SELECT a.username, a.display_name, a.created_at, a.last_seen_at, a.matches_played, a.total_kos,
              a.elo_1v1, a.elo_4v4, a.recovery_hash,
              COALESCE(pa.cnt, 0) AS offline_matches
       FROM accounts a
       LEFT JOIN (
         SELECT user_id, COUNT(*) AS cnt
           FROM player_activity
          WHERE kind = 'offline_match'
          GROUP BY user_id
       ) pa ON pa.user_id = a.id
       ORDER BY a.last_seen_at DESC LIMIT ?`,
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
export async function adminIssueRecoveryCode(
  store: AccountStore,
  username: string,
): Promise<{ username: string; recoveryCode: string }> {
  const acc = store.getAccountRowByUsername(username);
  if (!acc) throw new Error('No existe ninguna cuenta con ese usuario.');
  const recoveryCode = await authSys.issueRecoveryCode(store, acc.id);
  securityLogger.log('RECOVERY_CODE_ADMIN_ISSUED', 'warn', { username: acc.username }, { userId: acc.id });
  return { username: acc.username, recoveryCode };
}
