import { PokemonSkinId } from '../../../src/data/pokemonSkins';
import {
  AccountPublicProfile,
  FriendEntry,
  FriendRequestEntry,
  FriendsOverviewResponse,
  GameInviteEntry,
  PresenceStatus,
} from '../../../src/net/protocol';
import { isReservedDisplayName, sanitizeDisplayName } from '../../security/textSanitizer';
import { AccountRow, sanitizeSkin } from './accountShared';
import type { AccountStore } from '../AccountStore';

export function getPublicProfile(store: AccountStore, userId: string): AccountPublicProfile | null {
  const acc = store.getAccountRowById(userId);
  return acc ? store.toPublicProfile(acc) : null;
}

export function updateProfile(
  store: AccountStore,
  userId: string,
  patch: { displayName?: string; skinId?: PokemonSkinId },
): AccountPublicProfile {
  const acc = store.getAccountRowById(userId);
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

  store.stmt(
    'UPDATE accounts SET display_name = ?, skin_id = ?, last_seen_at = ? WHERE id = ?',
  ).run(nextName, nextSkin, now, userId);
  store.leaderboardVersion++;

  return store.toPublicProfile(store.getAccountRowById(userId)!);
}

// ==================== FRIENDS (GENERIC NON-ENUMERATING ERRORS) ====================
export function sendFriendRequest(
  store: AccountStore,
  fromUserId: string,
  targetRaw: string,
): { message: string } {
  const sender = store.getAccountRowById(fromUserId);
  if (!sender) throw new Error('Inicia sesión para añadir amigos.');

  const clean = String(targetRaw || '').trim();
  if (!clean || clean.length > 24) {
    throw new Error('Introduce un usuario o código de amigo válido.');
  }

  const genericMessage =
    'Si el entrenador existe y acepta solicitudes, recibirá tu petición.';

  const target =
    store.getAccountRowByFriendCode(clean) ?? store.getAccountRowByUsername(clean);
  if (!target || target.id === sender.id) {
    return { message: genericMessage };
  }

  if (areFriends(store, sender.id, target.id)) {
    return { message: genericMessage };
  }

  // If the target already sent us a request, accept mutually!
  const reciprocal = store.stmt(
    'SELECT 1 FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?',
  ).get(target.id, sender.id);

  if (reciprocal) {
    respondFriendRequest(store, sender.id, target.id, true);
    return { message: genericMessage };
  }

  const now = Date.now();
  store.stmt(
    'INSERT OR IGNORE INTO friend_requests (from_user_id, to_user_id, created_at) VALUES (?, ?, ?)',
  ).run(sender.id, target.id, now);

  return { message: genericMessage };
}

export function respondFriendRequest(
  store: AccountStore,
  userId: string,
  fromUserId: string,
  accept: boolean,
): void {
  store.transaction(() => {
    // DELETE doubles as the existence check (one statement instead of SELECT + DELETE)
    const removed = store.stmt('DELETE FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?').run(
      fromUserId,
      userId,
    );
    if (Number(removed.changes ?? 0) === 0) {
      throw new Error('Solicitud no encontrada.');
    }

    if (accept) {
      const now = Date.now();
      const ins = store.stmt(
        'INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)',
      );
      ins.run(userId, fromUserId, now);
      ins.run(fromUserId, userId, now);
    }
  });
}

export function removeFriend(store: AccountStore, userId: string, friendId: string): void {
  store.stmt(
    'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
  ).run(userId, friendId, friendId, userId);
}

export function areFriends(store: AccountStore, userIdA: string, userIdB: string): boolean {
  const row = store.stmt('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?').get(
    userIdA,
    userIdB,
  );
  return Boolean(row);
}

export function getFriendsOverview(
  store: AccountStore,
  userId: string,
  getPresence: (uid: string) => {
      status: PresenceStatus;
      detail?: string;
      joinableKind?: 'party' | 'room';
      joinableCode?: string;
    },
  invites: GameInviteEntry[],
): FriendsOverviewResponse {
  const friendRows = store.stmt(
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

  const incomingRows = store.stmt(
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

  const outgoingRows = store.stmt(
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
