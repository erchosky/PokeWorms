import {
  ActiveMatchInfo,
  GameInviteEntry,
  OnlineRoomMode,
  PresenceStatus,
} from '../src/net/protocol';
import { PokemonSkinId } from '../src/data/pokemonSkins';
import { roomModeLabel } from '../src/net/teams';

interface PresenceRecord {
  status: PresenceStatus;
  detail?: string;
  roomId?: string;
  joinableKind?: 'party' | 'room';
  joinableCode?: string;
  isPrivateJoinable?: boolean;
  updatedAt: number;
}

const HEARTBEAT_TTL_MS = 35_000;
const INVITE_TTL_MS = 5 * 60 * 1000;

class PresenceRegistry {
  private presenceByUserId = new Map<string, PresenceRecord>();
  private activeMatchByPlayerId = new Map<string, ActiveMatchInfo>();
  private playerIdsByRoomId = new Map<string, Set<string>>();
  private invitesByTargetId = new Map<string, GameInviteEntry[]>();
  private targetsByInviteCode = new Map<string, Set<string>>();
  private inviteSeq = 1;
  private pruneTimer: ReturnType<typeof setInterval>;

  constructor() {
    this.pruneTimer = setInterval(() => this.pruneStale(), 5 * 60_000);
    this.pruneTimer.unref();
  }

  private pruneStale(): void {
    const now = Date.now();
    for (const [uid, rec] of this.presenceByUserId.entries()) {
      const maxAge = uid.startsWith('guest_') ? HEARTBEAT_TTL_MS * 4 : HEARTBEAT_TTL_MS * 20;
      if (now - rec.updatedAt > maxAge && !this.activeMatchByPlayerId.has(uid)) {
        this.presenceByUserId.delete(uid);
      }
    }
    for (const [uid, list] of this.invitesByTargetId.entries()) {
      let write = 0;
      for (let i = 0; i < list.length; i++) {
        if (now - list[i].createdAt < INVITE_TTL_MS) {
          list[write++] = list[i];
        }
      }
      list.length = write;
      if (write === 0) this.invitesByTargetId.delete(uid);
    }
  }

  heartbeat(userId: string): void {
    const cur = this.presenceByUserId.get(userId);
    const now = Date.now();
    if (!cur || cur.status === 'offline') {
      this.presenceByUserId.set(userId, {
        status: 'online',
        updatedAt: now,
      });
    } else {
      cur.updatedAt = now;
    }
  }

  setStatus(
    userId: string,
    status: PresenceStatus,
    detail?: string,
    joinable?: { kind: 'party' | 'room'; code: string; isPrivate?: boolean },
    roomId?: string,
  ): void {
    if (status === 'offline') {
      this.presenceByUserId.delete(userId);
      return;
    }
    this.presenceByUserId.set(userId, {
      status,
      detail,
      roomId,
      joinableKind: joinable?.kind,
      joinableCode: joinable?.code,
      isPrivateJoinable: joinable?.isPrivate,
      updatedAt: Date.now(),
    });
  }

  /**
   * Resets a player back to 'online' ONLY if they are still tracked in the given roomId/roomCode
   * (prevents an old disposing room from clobbering a player who already joined a new match).
   */
  setOnlineIfRoomMatches(userId: string, roomCode: string, roomId?: string): void {
    if (this.activeMatchByPlayerId.has(userId)) return;
    const rec = this.presenceByUserId.get(userId);
    if (!rec) return;
    if (
      (roomId && rec.roomId === roomId) ||
      (roomCode && rec.joinableCode === roomCode)
    ) {
      this.setStatus(userId, 'online');
    }
  }

  getStatus(userId: string): {
    status: PresenceStatus;
    detail?: string;
    joinableKind?: 'party' | 'room';
    joinableCode?: string;
  } {
    const active = this.activeMatchByPlayerId.get(userId);
    if (active) {
      return {
        status: 'in_match',
        detail: active.aiCovering
          ? `Partida ${roomModeLabel(active.mode)} (CPU cubriendo)`
          : `Jugando ${roomModeLabel(active.mode)}`,
      };
    }
    const rec = this.presenceByUserId.get(userId);
    if (!rec) return { status: 'offline' };
    if (rec.status === 'online' && Date.now() - rec.updatedAt > HEARTBEAT_TTL_MS) {
      this.presenceByUserId.delete(userId);
      return { status: 'offline' };
    }
    // Never leak private room codes passively in friends' presence!
    return {
      status: rec.status,
      detail: rec.detail,
      joinableKind: rec.isPrivateJoinable ? undefined : rec.joinableKind,
      joinableCode: rec.isPrivateJoinable ? undefined : rec.joinableCode,
    };
  }

  // ==================== ACTIVE MATCH RECONNECTION TRACKING ====================

  setActiveMatch(playerId: string, info: ActiveMatchInfo): void {
    const prev = this.activeMatchByPlayerId.get(playerId);
    if (prev && prev.roomId !== info.roomId) {
      this.playerIdsByRoomId.get(prev.roomId)?.delete(playerId);
    }
    this.activeMatchByPlayerId.set(playerId, { ...info });
    let set = this.playerIdsByRoomId.get(info.roomId);
    if (!set) {
      set = new Set<string>();
      this.playerIdsByRoomId.set(info.roomId, set);
    }
    set.add(playerId);
  }

  setActiveMatchAiCovering(playerId: string, aiCovering: boolean): void {
    const cur = this.activeMatchByPlayerId.get(playerId);
    if (cur) {
      cur.aiCovering = aiCovering;
    }
  }

  clearActiveMatch(playerId: string, roomId?: string): void {
    const cur = this.activeMatchByPlayerId.get(playerId);
    if (!cur) return;
    if (!roomId || cur.roomId === roomId) {
      this.activeMatchByPlayerId.delete(playerId);
      const set = this.playerIdsByRoomId.get(cur.roomId);
      if (set) {
        set.delete(playerId);
        if (set.size === 0) this.playerIdsByRoomId.delete(cur.roomId);
      }
    }
  }

  clearActiveMatchesForRoom(roomId: string): void {
    const set = this.playerIdsByRoomId.get(roomId);
    if (!set) return;
    for (const pid of set) {
      const info = this.activeMatchByPlayerId.get(pid);
      if (info && info.roomId === roomId) {
        this.activeMatchByPlayerId.delete(pid);
      }
    }
    this.playerIdsByRoomId.delete(roomId);
  }

  isPlayerInJoinable(userId: string, kind: 'party' | 'room', code: string): boolean {
    const rec = this.presenceByUserId.get(userId);
    if (rec && rec.joinableKind === kind && rec.joinableCode === code) {
      return true;
    }
    if (kind === 'room') {
      const active = this.activeMatchByPlayerId.get(userId);
      if (active && active.roomCode === code) return true;
    }
    return false;
  }

  getActiveMatch(playerId: string): ActiveMatchInfo | null {
    return this.activeMatchByPlayerId.get(playerId) ?? null;
  }

  // ==================== DIRECT FRIEND GAME INVITES ====================

  revokeInvitesForCode(code: string): void {
    const clean = code.trim().toUpperCase();
    const targets = this.targetsByInviteCode.get(clean);
    if (!targets) return;
    for (const uid of targets) {
      const list = this.invitesByTargetId.get(uid);
      if (!list) continue;
      let write = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].code !== clean) {
          list[write++] = list[i];
        }
      }
      list.length = write;
      if (write === 0) this.invitesByTargetId.delete(uid);
    }
    this.targetsByInviteCode.delete(clean);
  }

  sendInvite(params: {
    targetUserId: string;
    fromUserId: string;
    fromName: string;
    fromSkinId: PokemonSkinId;
    kind: 'party' | 'room';
    code: string;
    mode: OnlineRoomMode;
  }): GameInviteEntry {
    const now = Date.now();
    const list = this.invitesByTargetId.get(params.targetUserId) ?? [];
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (
        now - item.createdAt < INVITE_TTL_MS &&
        !(item.fromUserId === params.fromUserId && item.code === params.code)
      ) {
        list[write++] = item;
      }
    }
    list.length = write;
    const invite: GameInviteEntry = {
      id: `inv_${this.inviteSeq++}_${now.toString(36)}`,
      fromUserId: params.fromUserId,
      fromName: params.fromName,
      fromSkinId: params.fromSkinId,
      kind: params.kind,
      code: params.code,
      mode: params.mode,
      createdAt: now,
    };
    list.unshift(invite);
    if (list.length > 10) list.length = 10;
    this.invitesByTargetId.set(params.targetUserId, list);
    const codeKey = params.code.trim().toUpperCase();
    let targets = this.targetsByInviteCode.get(codeKey);
    if (!targets) {
      targets = new Set<string>();
      this.targetsByInviteCode.set(codeKey, targets);
    }
    targets.add(params.targetUserId);
    return invite;
  }

  getInvites(targetUserId: string): GameInviteEntry[] {
    const list = this.invitesByTargetId.get(targetUserId);
    if (!list || list.length === 0) return [];
    const now = Date.now();
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      if (now - list[i].createdAt < INVITE_TTL_MS) {
        list[write++] = list[i];
      }
    }
    list.length = write;
    if (write === 0) {
      this.invitesByTargetId.delete(targetUserId);
      return [];
    }
    return list;
  }

  dismissInvite(targetUserId: string, inviteId: string): void {
    const list = this.invitesByTargetId.get(targetUserId);
    if (!list) return;
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id !== inviteId) {
        list[write++] = list[i];
      }
    }
    list.length = write;
    if (write === 0) this.invitesByTargetId.delete(targetUserId);
  }
}

export const presenceRegistry = new PresenceRegistry();
