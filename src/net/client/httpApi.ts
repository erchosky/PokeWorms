import { PokemonSkinId } from '../../data/pokemonSkins';
import {
  AccountPublicProfile,
  ActiveMatchInfo,
  AuthSessionResponse,
  FriendsOverviewResponse,
  GameInviteEntry,
  GuestSessionResponse,
  HubSummaryResponse,
  LeaderboardEntry,
  MatchHistoryRecord,
  OnlineGameMode,
  OnlineRoomMode,
  PROTOCOL_VERSION,
  PublicRoomListing,
  ServerHealthInfo,
} from '../protocol';
import { isTrustedAuthOrigin } from '../onlineStorage';
import { HttpStatusError, toHttpEndpoint, saveGuest, persistAuthToken } from './clientCore';
import type { OnlineClientManager } from '../onlineClient';

export async function ensureGuestSessionIfNeeded(manager: OnlineClientManager): Promise<void> {
  if (manager.authToken || manager.guestSession) return;
  try {
    const res = await fetch(`${toHttpEndpoint(manager.serverUrl)}/api/guest/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return;
    const data = (await res.json()) as GuestSessionResponse;
    const pid = data.playerId || data.guestId;
    if (pid && data.guestToken) {
      manager.guestSession = { playerId: pid, guestToken: data.guestToken };
      saveGuest(pid, data.guestToken);
    }
  } catch {
    // Offline / unreachable; ignore cleanly
  }
}

export function authHeaders(manager: OnlineClientManager): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Protocol-Version': String(PROTOCOL_VERSION),
  };
  const bearer = manager.authToken || manager.guestSession?.guestToken;
  // Only attach session tokens to trusted origins (canonical server / same-origin / local dev)
  if (bearer && isTrustedAuthOrigin(manager.serverUrl)) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  return headers;
}

export async function apiJson<T>(
  manager: OnlineClientManager,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${toHttpEndpoint(manager.serverUrl)}${path}`, {
    ...init,
    headers: {
      ...authHeaders(manager),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new HttpStatusError(res.status, data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

// ==================== REST QUERIES ====================
export async function fetchHubSummary(
  manager: OnlineClientManager,
  mode: OnlineGameMode,
): Promise<HubSummaryResponse> {
  await ensureGuestSessionIfNeeded(manager);
  return apiJson<HubSummaryResponse>(manager, `/api/hub-summary?mode=${mode}`);
}

export async function fetchHealth(manager: OnlineClientManager): Promise<ServerHealthInfo> {
  return apiJson<ServerHealthInfo>(manager, '/api/health');
}

export async function fetchPublicRooms(manager: OnlineClientManager): Promise<PublicRoomListing[]> {
  const data = await apiJson<{ rooms: PublicRoomListing[] }>(manager, '/api/rooms');
  return data.rooms ?? [];
}

export async function fetchActiveMatch(manager: OnlineClientManager): Promise<ActiveMatchInfo | null> {
  await ensureGuestSessionIfNeeded(manager);
  if (!manager.authToken && !manager.guestSession) return null;
  try {
    const data = await apiJson<{ activeMatch: ActiveMatchInfo | null }>(manager,
      '/api/players/me/active-match',
    );
    return data.activeMatch ?? null;
  } catch {
    return null;
  }
}

// ==================== ACCOUNTS, FRIENDS & RANKING API ====================
export async function registerAccount(
  manager: OnlineClientManager,
  username: string,
  password: string,
  displayName?: string,
  skinId?: PokemonSkinId,
): Promise<AuthSessionResponse> {
  const session = await apiJson<AuthSessionResponse>(manager, '/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      password,
      displayName: displayName || manager.profile.name,
      skinId: skinId || manager.profile.skinId,
    }),
  });
  manager.setAuthSession(session.token, session.account);
  return session;
}

export async function loginAccount(
  manager: OnlineClientManager,
  username: string,
  password: string,
): Promise<AuthSessionResponse> {
  const session = await apiJson<AuthSessionResponse>(manager, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  manager.setAuthSession(session.token, session.account);
  return session;
}

export async function logoutAccount(manager: OnlineClientManager): Promise<void> {
  try {
    if (manager.authToken) {
      await apiJson(manager, '/api/auth/logout', { method: 'POST' });
    }
  } catch {
    // ignore
  }
  manager.setAuthSession(null, null);
}

export async function logoutAllSessions(manager: OnlineClientManager): Promise<void> {
  try {
    if (manager.authToken) {
      await apiJson(manager, '/api/auth/logout-all', { method: 'POST' });
    }
  } catch {
    // ignore
  }
  manager.setAuthSession(null, null);
}

export async function changePassword(
  manager: OnlineClientManager,
  currentPassword: string,
  newPassword: string,
): Promise<AuthSessionResponse> {
  const session = await apiJson<AuthSessionResponse>(manager, '/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  manager.setAuthSession(session.token, session.account);
  return session;
}

/** Forgotten password: sets a new one with the account's recovery code (returns a NEW recovery code). */
export async function recoverAccount(
  manager: OnlineClientManager,
  username: string,
  recoveryCode: string,
  newPassword: string,
): Promise<AuthSessionResponse> {
  const session = await apiJson<AuthSessionResponse>(manager, '/api/auth/recover', {
    method: 'POST',
    body: JSON.stringify({ username, recoveryCode, newPassword }),
  });
  manager.setAuthSession(session.token, session.account);
  return session;
}

/** Generates a fresh recovery code for the logged-in account (the previous one stops working). */
export async function regenerateRecoveryCode(
  manager: OnlineClientManager,
  password: string,
): Promise<string> {
  const res = await apiJson<{ recoveryCode: string }>(manager, '/api/auth/recovery-code', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return res.recoveryCode;
}

export async function fetchMe(manager: OnlineClientManager): Promise<{
    account: AccountPublicProfile;
    activeMatch: ActiveMatchInfo | null;
    recentMatches: MatchHistoryRecord[];
  } | null> {
  if (!manager.authToken) return null;
  try {
    const data = await apiJson<{
      account: AccountPublicProfile;
      activeMatch: ActiveMatchInfo | null;
      recentMatches: MatchHistoryRecord[];
    }>(manager, '/api/auth/me');
    manager.accountId = data.account.id;
    manager.profile = { name: data.account.displayName, skinId: data.account.skinId };
    return data;
  } catch (err) {
    // CRITICAL FIX: ONLY clear saved token on 401/403 (actual expired/invalid session),
    // NEVER on transient network errors or 5xx!
    if (err instanceof HttpStatusError && (err.status === 401 || err.status === 403)) {
      manager.setAuthSession(null, null);
    }
    return null;
  }
}

export async function updateAccountProfile(
  manager: OnlineClientManager,
  displayName: string,
  skinId: PokemonSkinId,
): Promise<AccountPublicProfile | null> {
  manager.setProfile(displayName, skinId);
  if (!manager.authToken) return null;
  const res = await apiJson<{ account: AccountPublicProfile }>(manager, '/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify({ displayName, skinId }),
  });
  return res.account;
}

export async function fetchFriends(manager: OnlineClientManager): Promise<FriendsOverviewResponse> {
  return apiJson<FriendsOverviewResponse>(manager, '/api/friends');
}

export async function sendFriendRequest(
  manager: OnlineClientManager,
  target: string,
): Promise<{ autoAccepted?: boolean; targetName?: string; message?: string }> {
  return apiJson<{ autoAccepted?: boolean; targetName?: string; message?: string }>(manager,
    '/api/friends/request',
    {
      method: 'POST',
      body: JSON.stringify({ target }),
    },
  );
}

export async function respondFriendRequest(
  manager: OnlineClientManager,
  fromUserId: string,
  accept: boolean,
): Promise<void> {
  await apiJson(manager, '/api/friends/respond', {
    method: 'POST',
    body: JSON.stringify({ fromUserId, accept }),
  });
}

export async function removeFriend(manager: OnlineClientManager, friendId: string): Promise<void> {
  await apiJson(manager, `/api/friends/${encodeURIComponent(friendId)}`, {
    method: 'DELETE',
  });
}

export async function inviteFriend(
  manager: OnlineClientManager,
  friendId: string,
  kind: 'party' | 'room',
  code: string,
  mode: OnlineRoomMode,
): Promise<GameInviteEntry> {
  const res = await apiJson<{ invite: GameInviteEntry }>(manager, '/api/friends/invite', {
    method: 'POST',
    body: JSON.stringify({ friendId, kind, code, mode }),
  });
  return res.invite;
}

export async function dismissInvite(manager: OnlineClientManager, inviteId: string): Promise<void> {
  await apiJson(manager, `/api/friends/invites/${encodeURIComponent(inviteId)}/dismiss`, {
    method: 'POST',
  });
}

export async function reportPlayer(
  manager: OnlineClientManager,
  targetName: string,
  reason: string,
  roomId?: string,
  targetPlayerId?: string,
): Promise<void> {
  await ensureGuestSessionIfNeeded(manager);
  await apiJson(manager, '/api/reports', {
    method: 'POST',
    body: JSON.stringify({ targetName, targetPlayerId, reason, roomId }),
  });
}

export async function fetchLeaderboard(
  manager: OnlineClientManager,
  mode: OnlineGameMode,
): Promise<LeaderboardEntry[]> {
  const res = await apiJson<{ mode: OnlineGameMode; entries: LeaderboardEntry[] }>(manager,
    `/api/leaderboard?mode=${mode}&limit=50`,
  );
  return res.entries ?? [];
}

export async function deleteAccount(manager: OnlineClientManager, password: string): Promise<void> {
  await apiJson<{ ok: boolean }>(manager, '/api/auth/account', {
    method: 'DELETE',
    body: JSON.stringify({ password }),
  });
  manager.authToken = null;
  manager.accountId = null;
  persistAuthToken(null);
}

export async function reportBalanceTelemetry(
  manager: OnlineClientManager,
  payload: {
    weapons?: Record<string, { shots: number; totalDamage: number; kos: number }>;
    skins?: Record<string, { picks: number; wins: number; kos: number }>;
    /** What the player just did (registered accounts only) so the server owner can follow it. */
    activity?: {
      mode: string;
      outcome: 'win' | 'loss' | 'draw';
      turns: number;
      damage: number;
      kos: number;
      biome?: string;
      team: string[];
      opponent?: string;
    };
  },
): Promise<void> {
  try {
    await ensureGuestSessionIfNeeded(manager);
    await apiJson<{ ok: boolean }>(manager, '/api/telemetry/balance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-critical telemetry failure
  }
}
