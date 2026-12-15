import { PokemonSkinId } from '../../../src/data/pokemonSkins';
import {
  AccountPublicProfile,
  FriendEntry,
  FriendsOverviewResponse,
  GameInviteEntry,
  PresenceStatus,
} from '../../../src/net/protocol';
import { isReservedDisplayName, sanitizeDisplayName } from '../../security/textSanitizer';
import { sanitizeSkin } from './accountShared';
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
  store.dailyLeaderboardVersion++;
  store.invalidateUserSessions(userId);
  store.friendsStaticCache.clear();

  return store.toPublicProfile({
    ...acc,
    display_name: nextName,
    skin_id: nextSkin,
    last_seen_at: now,
  });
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
  store.friendsStaticCache.delete(sender.id);
  store.friendsStaticCache.delete(target.id);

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
  store.friendsStaticCache.delete(userId);
  store.friendsStaticCache.delete(fromUserId);
}

export function removeFriend(store: AccountStore, userId: string, friendId: string): void {
  store.stmt(
    'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
  ).run(userId, friendId, friendId, userId);
  store.friendsStaticCache.delete(userId);
  store.friendsStaticCache.delete(friendId);
}

export function areFriends(store: AccountStore, userIdA: string, userIdB: string): boolean {
  const row = store.stmt('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?').get(
    userIdA,
    userIdB,
  );
  return Boolean(row);
}

const PRESENCE_WEIGHT: Record<PresenceStatus, number> = {
  in_match: 0,
  in_lobby: 1,
  in_party: 2,
  online: 3,
  offline: 4,
};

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
  let staticData = store.friendsStaticCache.get(userId);
  if (!staticData) {
    // Select only the 6 public columns (never deserialize password/recovery hashes)
    const friendRows = store.stmt(
      `SELECT a.id, a.display_name, a.friend_code, a.skin_id, a.elo_1v1, a.elo_4v4
         FROM accounts a
         INNER JOIN friends f ON f.friend_id = a.id
         WHERE f.user_id = ?`,
    ).all(userId) as Array<{
      id: string;
      display_name: string;
      friend_code: string;
      skin_id: string;
      elo_1v1: number;
      elo_4v4: number;
    }>;

    const incomingRows = store.stmt(
      `SELECT a.id, a.display_name, a.skin_id, r.created_at
         FROM friend_requests r
         INNER JOIN accounts a ON a.id = r.from_user_id
         WHERE r.to_user_id = ?
         ORDER BY r.created_at DESC`,
    ).all(userId) as {
      id: string;
      display_name: string;
      skin_id: string;
      created_at: number;
    }[];

    const outgoingRows = store.stmt(
      `SELECT a.id, a.display_name, a.skin_id, r.created_at
         FROM friend_requests r
         INNER JOIN accounts a ON a.id = r.to_user_id
         WHERE r.from_user_id = ?
         ORDER BY r.created_at DESC`,
    ).all(userId) as {
      id: string;
      display_name: string;
      skin_id: string;
      created_at: number;
    }[];

    staticData = {
      friends: friendRows.map((f) => ({
        id: f.id,
        displayName: f.display_name,
        friendCode: f.friend_code,
        skinId: sanitizeSkin(f.skin_id),
        elo1v1: f.elo_1v1,
        elo4v4: f.elo_4v4,
      })),
      incomingRequests: incomingRows.map((r) => ({
        userId: r.id,
        username: '', // Privacy: never reveal another player's login username!
        displayName: r.display_name,
        skinId: sanitizeSkin(r.skin_id),
        createdAt: r.created_at,
      })),
      outgoingRequests: outgoingRows.map((r) => ({
        userId: r.id,
        username: '', // Privacy: never reveal another player's login username!
        displayName: r.display_name,
        skinId: sanitizeSkin(r.skin_id),
        createdAt: r.created_at,
      })),
    };
    store.setCachedFriendsStatic(userId, staticData);
  }

  const friends: FriendEntry[] = staticData.friends.map((f) => {
    const pres = getPresence(f.id);
    return {
      id: f.id,
      username: '', // Privacy (M5): never reveal login usernames on friend lists!
      displayName: f.displayName,
      friendCode: f.friendCode,
      skinId: f.skinId,
      elo1v1: f.elo1v1,
      elo4v4: f.elo4v4,
      presence: pres.status,
      presenceDetail: pres.detail,
      joinableKind: pres.joinableKind,
      joinableCode: pres.joinableCode,
    };
  });

  friends.sort(
    (a, b) =>
      PRESENCE_WEIGHT[a.presence] - PRESENCE_WEIGHT[b.presence] ||
      a.displayName.localeCompare(b.displayName),
  );

  return {
    friends,
    incomingRequests: staticData.incomingRequests,
    outgoingRequests: staticData.outgoingRequests,
    invites,
  };
}
