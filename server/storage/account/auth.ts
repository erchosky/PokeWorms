import crypto from 'node:crypto';
import { roomRegistry } from '../../roomRegistry';
import { PokemonSkinId } from '../../../src/data/pokemonSkins';
import { AccountPublicProfile, AuthSessionResponse } from '../../../src/net/protocol';
import { securityLogger } from '../../security/SecurityLogger';
import { guestSessionManager } from '../../security/GuestSessionManager';
import { isReservedDisplayName, sanitizeDisplayName, validatePasswordStrength } from '../../security/textSanitizer';
import {
  AccountRow,
  FRIEND_CODE_ALPHABET,
  SESSION_TTL_MS,
  MAX_SESSIONS_PER_ACCOUNT,
  DUMMY_LOGIN_SALT,
  sanitizeSkin,
  sha256Hex,
  scryptAsync,
  verifyPasswordAsync,
  generateRecoveryCode,
  normalizeRecoveryCode,
} from './accountShared';
import type { AccountStore } from '../AccountStore';
import * as moderationSys from './moderation';

/** Creates (or rotates) the account's recovery code and stores only its scrypt hash. */
export async function issueRecoveryCode(store: AccountStore, userId: string): Promise<string> {
  const code = generateRecoveryCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scryptAsync(normalizeRecoveryCode(code), salt);
  store.stmt('UPDATE accounts SET recovery_hash = ?, recovery_salt = ? WHERE id = ?').run(hash, salt, userId);
  return code;
}

/** Authenticated: re-confirm the password, then show a brand-new recovery code (old one stops working). */
export async function regenerateRecoveryCode(
  store: AccountStore,
  userId: string,
  password: string,
): Promise<string> {
  const acc = store.getAccountRowById(userId);
  if (!acc) throw new Error('Cuenta no encontrada.');
  const ok = await verifyPasswordAsync(String(password ?? ''), acc.password_salt, acc.password_hash);
  if (!ok) throw new Error('Contraseña incorrecta.');
  securityLogger.log('RECOVERY_CODE_ROTATED', 'info', {}, { userId });
  return issueRecoveryCode(store, userId);
}

/**
 * Forgotten password: username + recovery code set a new password, revoke every session
 * and rotate the recovery code (the used one can never be replayed).
 */
export async function recoverWithCode(
  store: AccountStore,
  rawUsername: string,
  rawCode: string,
  newPassword: string,
  ip?: string,
): Promise<AuthSessionResponse> {
  const generic = 'Usuario o código de recuperación incorrectos.';
  const account = store.getAccountRowByUsername(rawUsername) as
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
  store.stmt('UPDATE accounts SET password_hash = ?, password_salt = ?, last_seen_at = ? WHERE id = ?').run(
    newHash,
    newSalt,
    Date.now(),
    account.id,
  );
  logoutAllSessions(store, account.id);
  const recoveryCode = await issueRecoveryCode(store, account.id);
  const token = createSession(store, account.id);
  securityLogger.log('PASSWORD_RECOVERED', 'info', {}, { userId: account.id, ip });
  return { token, account: store.toPublicProfile(store.getAccountRowById(account.id)!), recoveryCode };
}

export function generateFriendCode(store: AccountStore): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    let body = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      body += FRIEND_CODE_ALPHABET[bytes[i] % FRIEND_CODE_ALPHABET.length];
    }
    const code = `PKW-${body}`;
    if (!store.getAccountRowByFriendCode(code)) {
      return code;
    }
  }
  return `PKW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

// ==================== SESSIONS (SHA-256 HASHED, MAX 5/ACCOUNT) ====================
export function createSession(store: AccountStore, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  store.transaction(() => {
    // Prune expired sessions for this user first
    store.stmt('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(userId, now);

    // Enforce max sessions per account (evict oldest, keeping room for the new one)
    store.stmt(
      `DELETE FROM sessions WHERE token_hash IN (
         SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?
       )`,
    ).run(userId, MAX_SESSIONS_PER_ACCOUNT - 1);

    store.stmt(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    ).run(tokenHash, userId, now, expiresAt);
  });

  return rawToken;
}

export function cleanupExpiredSessions(store: AccountStore): number {
  const res = store.stmt('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  return Number(res.changes ?? 0);
}

export function countActiveSessions(store: AccountStore, userId: string): number {
  const row = store.stmt(
    'SELECT COUNT(*) as cnt FROM sessions WHERE user_id = ? AND expires_at > ?',
  ).get(userId, Date.now()) as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

// ==================== AUTH (ASYNC SCRYPT + STRONG PASSWORDS) ====================
export async function register(
  store: AccountStore,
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

  const friendCode = generateFriendCode(store);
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
  if (store.getAccountRowByUsername(username)) {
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
    store.stmt(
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

  const token = createSession(store, id);
  const recoveryCode = await issueRecoveryCode(store, id);
  store.leaderboardVersion++;
  const row = store.getAccountRowById(id)!;
  return {
    token,
    account: store.toPublicProfile(row),
    recoveryCode,
  };
}

export async function login(
  store: AccountStore,
  rawUsername: string,
  password: string,
  ip?: string,
): Promise<AuthSessionResponse> {
  const account = store.getAccountRowByUsername(rawUsername);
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

  const ban = moderationSys.getActiveBan(store, account.id, ip);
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
  store.stmt('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(now, account.id);

  const token = createSession(store, account.id);
  return {
    token,
    account: store.toPublicProfile({ ...account, last_seen_at: now }),
  };
}

export async function changePassword(
  store: AccountStore,
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<AuthSessionResponse> {
  const account = store.getAccountRowById(userId);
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

  store.stmt(
    'UPDATE accounts SET password_hash = ?, password_salt = ?, last_seen_at = ? WHERE id = ?',
  ).run(newHash, newSalt, now, userId);

  // Revoke ALL active sessions, kick existing live sockets, and issue a fresh token for this device!
  logoutAllSessions(store, userId);
  roomRegistry.kickPlayerEverywhere(userId, 'Contraseña actualizada: vuelve a iniciar sesión.');
  const freshToken = createSession(store, userId);
  securityLogger.log('PASSWORD_CHANGED', 'info', {}, { userId });

  const updated = store.getAccountRowById(userId)!;
  return {
    token: freshToken,
    account: store.toPublicProfile(updated),
  };
}

export function logout(store: AccountStore, rawToken: string): void {
  const tokenHash = sha256Hex(rawToken);
  store.stmt('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function logoutAllSessions(store: AccountStore, userId: string): void {
  store.stmt('DELETE FROM sessions WHERE user_id = ?').run(userId);
  roomRegistry.kickPlayerEverywhere(userId, 'Se han cerrado todas tus sesiones.');
}

/**
 * GDPR-compliant permanent account deletion (requires current password verification).
 * Commits DB deletion BEFORE kicking active sessions, and cleans reports (including IP) + pair_daily_matches.
 */
export async function deleteAccount(
  store: AccountStore,
  userId: string,
  password: string,
): Promise<void> {
  const acc = store.getAccountRowById(userId);
  if (!acc) throw new Error('Cuenta no encontrada.');
  const ok = await verifyPasswordAsync(password, acc.password_salt, acc.password_hash);
  if (!ok) throw new Error('Contraseña incorrecta.');

  store.transaction(() => {
    store.stmt('DELETE FROM sessions WHERE user_id = ?').run(userId);
    store.stmt('DELETE FROM friends WHERE user_id = ? OR friend_id = ?').run(userId, userId);
    store.stmt('DELETE FROM friend_requests WHERE from_user_id = ? OR to_user_id = ?').run(userId, userId);
    store.stmt('DELETE FROM match_history WHERE user_id = ?').run(userId);
    store.stmt('DELETE FROM reports WHERE reporter_id = ? OR target_player_id = ?').run(userId, userId);
    store.stmt('DELETE FROM pair_daily_matches WHERE user_a = ? OR user_b = ?').run(userId, userId);
    store.stmt('DELETE FROM accounts WHERE id = ?').run(userId);
  });
  store.leaderboardVersion++;
  roomRegistry.kickPlayerEverywhere(userId, 'Tu cuenta ha sido eliminada.');
}

/**
 * Rotates a valid session token: revokes the old token and issues a fresh 30-day token.
 */
export function refreshSessionToken(
  store: AccountStore,
  rawToken: string,
): AuthSessionResponse | null {
  const account = authenticateToken(store, rawToken);
  if (!account) return null;
  logout(store, rawToken);
  const nextToken = createSession(store, account.id);
  securityLogger.log('TOKEN_ROTATED', 'info', {}, { userId: account.id });
  return { token: nextToken, account };
}

export function authenticateToken(
  store: AccountStore,
  rawToken: string | undefined,
): AccountPublicProfile | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = sha256Hex(rawToken);
  const now = Date.now();
  // Hot path (every authenticated request, hub poll and room join): session, account and
  // active-ban check resolved in ONE indexed query instead of three round trips.
  const row = store.stmt(
    `SELECT s.expires_at AS session_expires_at,
            EXISTS (
              SELECT 1 FROM bans b
               WHERE b.target_type = 'account' AND b.target_value = s.user_id
                 AND (b.expires_at IS NULL OR b.expires_at > ?)
            ) AS banned,
            a.*
       FROM sessions s
       LEFT JOIN accounts a ON a.id = s.user_id
      WHERE s.token_hash = ?`,
  ).get(now, tokenHash) as
    | (Partial<AccountRow> & { session_expires_at: number; banned: number })
    | undefined;
  if (!row) return null;

  if (now > row.session_expires_at) {
    store.stmt('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  if (row.banned) return null;
  if (!row.id) return null;
  const acc = row as AccountRow;

  // Throttle SQLite write: only refresh last_seen_at every 5 minutes (avoids DB write on every 10s hub poll)
  if (now - acc.last_seen_at > 5 * 60_000) {
    store.stmt('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(now, acc.id);
  }
  return store.toPublicProfile(acc);
}

export function authenticateAnyToken(
  store: AccountStore,
  rawToken: string | undefined,
): {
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
  const account = authenticateToken(store, rawToken);
  if (!account) return null;
  return { playerId: account.id, isAccount: true, account };
}
