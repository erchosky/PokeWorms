import { Client, Room } from '@colyseus/sdk';
import { HeldItemId } from '../data/heldItems';
import { PokemonSkinId } from '../data/pokemonSkins';
import { InputState } from '../engine/types';
import { WeaponId } from '../data/weapons';
import {
  AccountPublicProfile,
  ActiveMatchInfo,
  AuthSessionResponse,
  ChatChannel,
  ClientUpdateSettingsMessage,
  FriendsOverviewResponse,
  GameInviteEntry,
  GuestSessionResponse,
  HubSummaryResponse,
  LeaderboardEntry,
  LobbySnapshot,
  MapPingPayload,
  MatchFoundPayload,
  MatchHistoryRecord,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineQueueType,
  OnlineRoomPrivacy,
  OnlineTeamSide,
  PartyQueueStatus,
  PartySnapshot,
  PROTOCOL_VERSION,
  PublicRoomListing,
  QuickEmoteId,
  ServerEngineEventPayload,
  ServerHealthInfo,
  TerrainCarveOp,
  WireStateSync,
} from './protocol';
import {
  AUTH_GLOBAL_TOKEN_STORAGE_KEY,
  AUTH_TAB_TOKEN_STORAGE_KEY,
  getDefaultServerUrl,
  isRememberSessionEnabled,
  isTrustedAuthOrigin,
  loadSavedOnlineProfile,
  saveOnlineProfile,
  saveServerUrlOverride,
} from './onlineStorage';

export { getDefaultServerUrl, isTrustedAuthOrigin, loadSavedOnlineProfile, saveOnlineProfile };

const TAB_GUEST_ID_KEY = 'pokeworms_tab_guest_id';
const TAB_GUEST_TOKEN_KEY = 'pokeworms_tab_guest_token';
const TAB_AUTH_TOKEN_KEY = AUTH_TAB_TOKEN_STORAGE_KEY;
const GLOBAL_AUTH_TOKEN_KEY = AUTH_GLOBAL_TOKEN_STORAGE_KEY;

export class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface OnlineMatchHandlers {
  onMatchInit?: (payload: MatchInitPayload) => void;
  onStateSync?: (sync: WireStateSync) => void;
  onEngineEvent?: (event: ServerEngineEventPayload) => void;
  onTerrainOp?: (op: TerrainCarveOp, version?: number) => void;
  onTerrainCarved?: (cx: number, cy: number, radius: number, version?: number) => void;
  onTerrainBeamCarved?: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    version?: number,
  ) => void;
  onMapPing?: (ping: MapPingPayload) => void;
}

export interface OnlineLifecycleHandlers {
  onLobbyState?: (snapshot: LobbySnapshot | null) => void;
  onPartyState?: (snapshot: PartySnapshot | null) => void;
  onQueueStatus?: (status: PartyQueueStatus) => void;
  onChatMessage?: (msg: OnlineChatMessage) => void;
  onRankingUpdate?: (deltas: MatchRankingDelta[]) => void;
  onPingsUpdate?: (pings: Record<string, number>, myPingMs: number) => void;
  onReconnectingChange?: (reconnecting: boolean) => void;
  onSessionReplaced?: (message: string) => void;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
  onMatchStarted?: (payload: MatchInitPayload) => void;
  onDisconnected?: (reason?: string) => void;
}

export function toWsEndpoint(httpUrl: string): string {
  const clean = httpUrl.trim().replace(/\/+$/, '');
  if (clean.startsWith('ws://') || clean.startsWith('wss://')) return clean;
  if (clean.startsWith('https://')) return `wss://${clean.slice('https://'.length)}`;
  if (clean.startsWith('http://')) return `ws://${clean.slice('http://'.length)}`;
  return `ws://${clean}`;
}

export function toHttpEndpoint(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  if (clean.startsWith('wss://')) return `https://${clean.slice('wss://'.length)}`;
  if (clean.startsWith('ws://')) return `http://${clean.slice('ws://'.length)}`;
  return `http://${clean}`;
}

function loadSavedGuest(): { playerId: string; guestToken: string } | null {
  try {
    // Strictly per-tab sessionStorage so opening a second tab (e.g. to spectate) never kicks your main tab!
    const playerId = window.sessionStorage.getItem(TAB_GUEST_ID_KEY);
    const guestToken = window.sessionStorage.getItem(TAB_GUEST_TOKEN_KEY);
    if (playerId && guestToken) {
      return { playerId, guestToken };
    }
  } catch {
    // ignore
  }
  return null;
}

function saveGuest(playerId: string, guestToken: string): void {
  try {
    window.sessionStorage.setItem(TAB_GUEST_ID_KEY, playerId);
    window.sessionStorage.setItem(TAB_GUEST_TOKEN_KEY, guestToken);
  } catch {
    // ignore
  }
}

function clearSavedGuest(): void {
  try {
    window.sessionStorage.removeItem(TAB_GUEST_ID_KEY);
    window.sessionStorage.removeItem(TAB_GUEST_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function loadSavedAuthToken(): string | null {
  try {
    const tabToken = window.sessionStorage.getItem(TAB_AUTH_TOKEN_KEY);
    if (tabToken) return tabToken;
    const globalToken = isRememberSessionEnabled() ? window.localStorage.getItem(GLOBAL_AUTH_TOKEN_KEY) : null;
    if (globalToken) {
      window.sessionStorage.setItem(TAB_AUTH_TOKEN_KEY, globalToken);
      return globalToken;
    }
  } catch {
    // ignore
  }
  return null;
}

function persistAuthToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(TAB_AUTH_TOKEN_KEY, token);
      if (isRememberSessionEnabled()) {
        window.localStorage.setItem(GLOBAL_AUTH_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(GLOBAL_AUTH_TOKEN_KEY);
      }
    } else {
      window.sessionStorage.removeItem(TAB_AUTH_TOKEN_KEY);
      window.localStorage.removeItem(GLOBAL_AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

export class OnlineClientManager {
  private serverUrl: string = getDefaultServerUrl();
  private sdkClient: Client | null = null;
  private matchRoom: Room | null = null;
  private partyRoom: Room | null = null;

  private lifecycle: OnlineLifecycleHandlers = {};
  private matchHandlers: OnlineMatchHandlers = {};
  private lastAimSentAt = 0;
  private pendingAim: { wx: number; wy: number } | null = null;
  private aimFlushTimer: number | null = null;

  // Buffer terrain carves arriving between match_init and MatchView mount (fixes terrain desync!)
  private pendingTerrainOps: TerrainCarveOp[] = [];
  private handlersMounted = false;

  // Ping / RTT measurement
  private pingIntervalId: number | null = null;
  private myPingMs = 0;
  private lastPingsMap: Record<string, number> = {};

  // Silent automatic reconnection with exponential backoff
  private lastMatchRoomId: string | null = null;
  private lastMatchInProgress = false;
  private lastMatchWasSpectator = false;
  private manualLeave = false;
  private sessionReplaced = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;

  private guestSession: { playerId: string; guestToken: string } | null = loadSavedGuest();
  private authToken: string | null = loadSavedAuthToken();
  private accountId: string | null = null;
  private profile: { name: string; skinId: PokemonSkinId } = loadSavedOnlineProfile();

  setLifecycleHandlers(handlers: OnlineLifecycleHandlers): void {
    this.lifecycle = handlers;
  }

  setMatchHandlers(handlers: OnlineMatchHandlers): void {
    this.matchHandlers = handlers;
    this.handlersMounted = Boolean(
      handlers.onStateSync || handlers.onTerrainOp || handlers.onTerrainCarved,
    );
    if (this.handlersMounted && this.pendingTerrainOps.length > 0) {
      const queued = this.pendingTerrainOps;
      this.pendingTerrainOps = [];
      for (const op of queued) {
        if (this.matchHandlers.onTerrainOp) {
          this.matchHandlers.onTerrainOp(op);
        } else if (op.kind === 'circle') {
          this.matchHandlers.onTerrainCarved?.(op.cx, op.cy, op.radius);
        } else if (op.kind === 'beam') {
          this.matchHandlers.onTerrainBeamCarved?.(op.x0, op.y0, op.x1, op.y1, op.radius);
        }
      }
    }
  }

  get playerId(): string {
    return this.accountId ?? this.guestSession?.playerId ?? '';
  }

  getAuthToken(): string | null {
    return this.authToken;
  }

  setAuthSession(token: string | null, account: AccountPublicProfile | null): void {
    this.authToken = token;
    this.accountId = account?.id ?? null;
    persistAuthToken(token);
    if (account) {
      this.profile = { name: account.displayName, skinId: account.skinId };
      saveOnlineProfile(account.displayName, account.skinId);
    }
  }

  getServerUrl(): string {
    return this.serverUrl;
  }

  setServerUrl(url: string): void {
    const clean = toHttpEndpoint(url);
    if (clean !== this.serverUrl) {
      // Never leak auth/guest tokens from Server A to a different Server B!
      this.authToken = null;
      this.accountId = null;
      persistAuthToken(null);
      this.guestSession = null;
      try {
        window.sessionStorage.removeItem(TAB_GUEST_ID_KEY);
        window.sessionStorage.removeItem(TAB_GUEST_TOKEN_KEY);
        window.localStorage.removeItem(TAB_GUEST_ID_KEY);
        window.localStorage.removeItem(TAB_GUEST_TOKEN_KEY);
      } catch {
        // ignore
      }
    }
    this.serverUrl = clean;
    this.sdkClient = null;
    saveServerUrlOverride(clean);
  }

  getProfile(): { name: string; skinId: PokemonSkinId } {
    return { ...this.profile };
  }

  setProfile(name: string, skinId: PokemonSkinId, heldItem?: HeldItemId): void {
    const cleanName = name.trim().slice(0, 18) || this.profile.name;
    this.profile = { name: cleanName, skinId };
    saveOnlineProfile(cleanName, skinId);
    if (this.matchRoom) {
      this.matchRoom.send('update_profile', { name: cleanName, skinId, heldItem });
    }
    if (this.partyRoom) {
      this.partyRoom.send('update_profile', { name: cleanName, skinId });
    }
  }

  getMatchSessionId(): string | null {
    return this.matchRoom?.sessionId ?? null;
  }

  getPartySessionId(): string | null {
    return this.partyRoom?.sessionId ?? null;
  }

  getMyPingMs(): number {
    return this.myPingMs;
  }

  private getClient(): Client {
    if (!this.sdkClient) {
      this.sdkClient = new Client(toWsEndpoint(this.serverUrl));
    }
    return this.sdkClient;
  }

  private async ensureGuestSessionIfNeeded(): Promise<void> {
    if (this.authToken || this.guestSession) return;
    try {
      const res = await fetch(`${toHttpEndpoint(this.serverUrl)}/api/guest/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as GuestSessionResponse;
      const pid = data.playerId || data.guestId;
      if (pid && data.guestToken) {
        this.guestSession = { playerId: pid, guestToken: data.guestToken };
        saveGuest(pid, data.guestToken);
      }
    } catch {
      // Offline / unreachable; ignore cleanly
    }
  }

  private authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Protocol-Version': String(PROTOCOL_VERSION),
    };
    const bearer = this.authToken || this.guestSession?.guestToken;
    // Only attach session tokens to trusted origins (canonical server / same-origin / local dev)
    if (bearer && isTrustedAuthOrigin(this.serverUrl)) {
      headers.Authorization = `Bearer ${bearer}`;
    }
    return headers;
  }

  private async apiJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${toHttpEndpoint(this.serverUrl)}${path}`, {
      ...init,
      headers: {
        ...this.authHeaders(),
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

  async fetchHubSummary(mode: OnlineGameMode): Promise<HubSummaryResponse> {
    await this.ensureGuestSessionIfNeeded();
    return this.apiJson<HubSummaryResponse>(`/api/hub-summary?mode=${mode}`);
  }

  async fetchHealth(): Promise<ServerHealthInfo> {
    return this.apiJson<ServerHealthInfo>('/api/health');
  }

  async fetchPublicRooms(): Promise<PublicRoomListing[]> {
    const data = await this.apiJson<{ rooms: PublicRoomListing[] }>('/api/rooms');
    return data.rooms ?? [];
  }

  async fetchActiveMatch(): Promise<ActiveMatchInfo | null> {
    await this.ensureGuestSessionIfNeeded();
    if (!this.authToken && !this.guestSession) return null;
    try {
      const data = await this.apiJson<{ activeMatch: ActiveMatchInfo | null }>(
        '/api/players/me/active-match',
      );
      return data.activeMatch ?? null;
    } catch {
      return null;
    }
  }

  // ==================== ACCOUNTS, FRIENDS & RANKING API ====================

  async registerAccount(
    username: string,
    password: string,
    displayName?: string,
    skinId?: PokemonSkinId,
  ): Promise<AuthSessionResponse> {
    const session = await this.apiJson<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        displayName: displayName || this.profile.name,
        skinId: skinId || this.profile.skinId,
      }),
    });
    this.setAuthSession(session.token, session.account);
    return session;
  }

  async loginAccount(username: string, password: string): Promise<AuthSessionResponse> {
    const session = await this.apiJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    this.setAuthSession(session.token, session.account);
    return session;
  }

  async logoutAccount(): Promise<void> {
    try {
      if (this.authToken) {
        await this.apiJson('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore
    }
    this.setAuthSession(null, null);
  }

  async logoutAllSessions(): Promise<void> {
    try {
      if (this.authToken) {
        await this.apiJson('/api/auth/logout-all', { method: 'POST' });
      }
    } catch {
      // ignore
    }
    this.setAuthSession(null, null);
  }

  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthSessionResponse> {
    const session = await this.apiJson<AuthSessionResponse>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    this.setAuthSession(session.token, session.account);
    return session;
  }

  /** Forgotten password: sets a new one with the account's recovery code (returns a NEW recovery code). */
  async recoverAccount(
    username: string,
    recoveryCode: string,
    newPassword: string,
  ): Promise<AuthSessionResponse> {
    const session = await this.apiJson<AuthSessionResponse>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ username, recoveryCode, newPassword }),
    });
    this.setAuthSession(session.token, session.account);
    return session;
  }

  /** Generates a fresh recovery code for the logged-in account (the previous one stops working). */
  async regenerateRecoveryCode(password: string): Promise<string> {
    const res = await this.apiJson<{ recoveryCode: string }>('/api/auth/recovery-code', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    return res.recoveryCode;
  }

  async fetchMe(): Promise<{
    account: AccountPublicProfile;
    activeMatch: ActiveMatchInfo | null;
    recentMatches: MatchHistoryRecord[];
  } | null> {
    if (!this.authToken) return null;
    try {
      const data = await this.apiJson<{
        account: AccountPublicProfile;
        activeMatch: ActiveMatchInfo | null;
        recentMatches: MatchHistoryRecord[];
      }>('/api/auth/me');
      this.accountId = data.account.id;
      this.profile = { name: data.account.displayName, skinId: data.account.skinId };
      return data;
    } catch (err) {
      // CRITICAL FIX: ONLY clear saved token on 401/403 (actual expired/invalid session),
      // NEVER on transient network errors or 5xx!
      if (err instanceof HttpStatusError && (err.status === 401 || err.status === 403)) {
        this.setAuthSession(null, null);
      }
      return null;
    }
  }

  async updateAccountProfile(
    displayName: string,
    skinId: PokemonSkinId,
  ): Promise<AccountPublicProfile | null> {
    this.setProfile(displayName, skinId);
    if (!this.authToken) return null;
    const res = await this.apiJson<{ account: AccountPublicProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ displayName, skinId }),
    });
    return res.account;
  }

  async fetchFriends(): Promise<FriendsOverviewResponse> {
    return this.apiJson<FriendsOverviewResponse>('/api/friends');
  }

  async sendFriendRequest(
    target: string,
  ): Promise<{ autoAccepted?: boolean; targetName?: string; message?: string }> {
    return this.apiJson<{ autoAccepted?: boolean; targetName?: string; message?: string }>(
      '/api/friends/request',
      {
        method: 'POST',
        body: JSON.stringify({ target }),
      },
    );
  }

  async respondFriendRequest(fromUserId: string, accept: boolean): Promise<void> {
    await this.apiJson('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ fromUserId, accept }),
    });
  }

  async removeFriend(friendId: string): Promise<void> {
    await this.apiJson(`/api/friends/${encodeURIComponent(friendId)}`, {
      method: 'DELETE',
    });
  }

  async inviteFriend(
    friendId: string,
    kind: 'party' | 'room',
    code: string,
    mode: OnlineGameMode,
  ): Promise<GameInviteEntry> {
    const res = await this.apiJson<{ invite: GameInviteEntry }>('/api/friends/invite', {
      method: 'POST',
      body: JSON.stringify({ friendId, kind, code, mode }),
    });
    return res.invite;
  }

  async dismissInvite(inviteId: string): Promise<void> {
    await this.apiJson(`/api/friends/invites/${encodeURIComponent(inviteId)}/dismiss`, {
      method: 'POST',
    });
  }

  async reportPlayer(
    targetName: string,
    reason: string,
    roomId?: string,
    targetPlayerId?: string,
  ): Promise<void> {
    await this.ensureGuestSessionIfNeeded();
    await this.apiJson('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetName, targetPlayerId, reason, roomId }),
    });
  }

  async fetchLeaderboard(mode: OnlineGameMode): Promise<LeaderboardEntry[]> {
    const res = await this.apiJson<{ mode: OnlineGameMode; entries: LeaderboardEntry[] }>(
      `/api/leaderboard?mode=${mode}&limit=50`,
    );
    return res.entries ?? [];
  }

  // ==================== PING / LATENCY LOOP ====================

  private startPingLoop(room: Room): void {
    this.stopPingLoop();
    const sendPing = () => {
      try {
        room.send('ping', { t: Date.now(), lastRttMs: this.myPingMs });
      } catch {
        // ignore
      }
    };
    sendPing();
    this.pingIntervalId = window.setInterval(sendPing, 3000);
  }

  private stopPingLoop(): void {
    if (this.pingIntervalId !== null) {
      window.clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
  }

  private buildJoinAuthOptions() {
    const trusted = isTrustedAuthOrigin(this.serverUrl);
    return {
      authToken: trusted ? (this.authToken ?? undefined) : undefined,
      guestToken: trusted && !this.authToken ? this.guestSession?.guestToken : undefined,
      name: this.profile.name,
      skinId: this.profile.skinId,
      protocolVersion: PROTOCOL_VERSION,
    };
  }

  // ==================== PARTY & MATCHMAKING ====================

  async createParty(
    mode: OnlineGameMode,
    autoQueue: boolean = false,
    queueType: OnlineQueueType = 'ranked',
  ): Promise<void> {
    await this.ensureGuestSessionIfNeeded();
    await this.leaveAll();
    const room = await this.getClient().create('party_lobby', {
      mode,
      queueType,
      autoQueue,
      ...this.buildJoinAuthOptions(),
    });
    this.bindPartyRoom(room);
  }

  async joinPartyByCode(code: string): Promise<void> {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) throw new Error('Introduce un código de grupo.');
    await this.ensureGuestSessionIfNeeded();
    const data = await this.apiJson<{ partyRoomId?: string }>(
      `/api/parties/by-code/${encodeURIComponent(clean)}`,
    );
    if (!data.partyRoomId) {
      throw new Error(`No se encontró el grupo ${clean}.`);
    }
    await this.joinPartyById(data.partyRoomId);
  }

  async joinPartyById(partyRoomId: string): Promise<void> {
    await this.ensureGuestSessionIfNeeded();
    await this.leaveAll();
    const room = await this.getClient().joinById(partyRoomId, this.buildJoinAuthOptions());
    this.bindPartyRoom(room);
  }

  async quickMatch(mode: OnlineGameMode, queueType: OnlineQueueType = 'ranked'): Promise<void> {
    await this.createParty(mode, true, queueType);
  }

  setPartyMode(mode: OnlineGameMode): void {
    this.partyRoom?.send('set_mode', { mode });
  }

  setPartyQueueType(queueType: OnlineQueueType): void {
    this.partyRoom?.send('set_queue_type', { queueType });
  }

  startPartyQueue(): void {
    this.partyRoom?.send('start_queue');
  }

  cancelPartyQueue(): void {
    this.partyRoom?.send('cancel_queue');
  }

  acceptReadyCheck(): void {
    this.partyRoom?.send('accept_match');
  }

  declineReadyCheck(): void {
    this.partyRoom?.send('decline_match');
  }

  launchPartyWithBots(): void {
    this.partyRoom?.send('launch_with_bots');
  }

  kickPartyMember(playerId: string): void {
    this.partyRoom?.send('kick_member', { playerId });
  }

  sendPartyChat(text: string): void {
    this.partyRoom?.send('chat', { text });
  }

  async leaveParty(): Promise<void> {
    this.stopPingLoop();
    if (this.partyRoom) {
      const r = this.partyRoom;
      this.partyRoom = null;
      try {
        await r.leave(true);
      } catch {
        // ignore
      }
    }
    this.lifecycle.onPartyState?.(null);
  }

  private bindPartyRoom(room: Room): void {
    // Disable Colyseus 15-retry automatic reconnect loop (server uses custom reconnect flow!)
    if (room.reconnection) room.reconnection.enabled = false;
    this.partyRoom = room;
    this.startPingLoop(room);

    room.onMessage<{ playerId?: string; guestToken?: string }>('session_identity', (id) => {
      if (id?.playerId && id?.guestToken && !this.authToken) {
        this.guestSession = { playerId: id.playerId, guestToken: id.guestToken };
        saveGuest(id.playerId, id.guestToken);
      }
    });

    room.onMessage<{ t: number; probe?: number }>('pong', (d) => {
      if (typeof d?.probe === 'number') {
        try {
          room.send('ping_ack', { probe: d.probe });
        } catch {
          // ignore
        }
      }
      if (typeof d?.t === 'number') {
        this.myPingMs = Math.max(0, Math.min(999, Math.round(Date.now() - d.t)));
        this.lifecycle.onPingsUpdate?.(this.lastPingsMap, this.myPingMs);
      }
    });

    room.onMessage<PartySnapshot>('party_state', (snap) => {
      this.lifecycle.onPartyState?.(snap);
    });

    room.onMessage<PartyQueueStatus>('queue_status', (status) => {
      this.lifecycle.onQueueStatus?.(status);
    });

    room.onMessage<OnlineChatMessage>('chat_msg', (msg) => {
      this.lifecycle.onChatMessage?.(msg);
    });

    room.onMessage<{ message: string }>('room_error', (err) => {
      this.lifecycle.onError?.(err.message);
    });

    room.onMessage<MatchFoundPayload>('match_found', async (payload) => {
      // Join the matched room FIRST before leaving party — if join fails, player stays in their party!
      const partyRef = this.partyRoom;
      try {
        await this.joinMatchRoomById(
          payload.roomId,
          {
            teamIndex: payload.teamIndex,
            partyCode: payload.partyCode,
          },
          true,
        );
        if (partyRef && this.partyRoom === partyRef) {
          this.partyRoom = null;
          this.lifecycle.onPartyState?.(null);
          try {
            await partyRef.leave(true);
          } catch {
            // ignore
          }
        }
      } catch (err) {
        try {
          partyRef?.send('match_join_failed');
        } catch {
          // ignore
        }
        this.lifecycle.onError?.(
          err instanceof Error ? err.message : 'Error al entrar en la partida encontrada.',
        );
      }
    });

    room.onLeave(() => {
      if (this.partyRoom === room) {
        this.partyRoom = null;
        this.stopPingLoop();
        this.lifecycle.onPartyState?.(null);
      }
    });

    // Request initial party state (fixed: check this.partyRoom, not this.matchRoom!)
    setTimeout(() => {
      if (this.partyRoom === room) {
        room.send('request_state');
      }
    }, 80);
  }

  // ==================== MATCH ROOMS (PRIVATE / PUBLIC / RECONNECT) ====================

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempt = 0;
    this.lifecycle.onReconnectingChange?.(false);
  }

  async createMatchRoom(
    mode: OnlineGameMode,
    privacy: OnlineRoomPrivacy,
    fillWithBots: boolean = true,
  ): Promise<void> {
    await this.ensureGuestSessionIfNeeded();
    await this.leaveAll();
    this.manualLeave = false;
    this.sessionReplaced = false;
    const room = await this.getClient().create('poke_match', {
      mode,
      privacy,
      fillWithBots,
      ...this.buildJoinAuthOptions(),
    });
    this.bindMatchRoom(room);
  }

  async joinMatchRoomByCode(code: string): Promise<void> {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) throw new Error('Introduce un código de sala.');
    await this.ensureGuestSessionIfNeeded();
    const data = await this.apiJson<{ roomId?: string }>(
      `/api/rooms/by-code/${encodeURIComponent(clean)}`,
    );
    if (!data.roomId) {
      throw new Error(`No existe ninguna sala con código ${clean}.`);
    }
    await this.joinMatchRoomById(data.roomId);
  }

  async joinMatchRoomById(
    roomId: string,
    extra?: { teamIndex?: OnlineTeamSide; partyCode?: string; spectate?: boolean },
    preservePartyOnFailure: boolean = false,
  ): Promise<void> {
    await this.ensureGuestSessionIfNeeded();
    if (!preservePartyOnFailure) {
      await this.leaveAll();
    } else if (this.matchRoom) {
      await this.leaveMatchRoom();
    }
    this.manualLeave = false;
    this.sessionReplaced = false;
    this.lastMatchWasSpectator = Boolean(extra?.spectate);
    const room = await this.getClient().joinById(roomId, {
      ...this.buildJoinAuthOptions(),
      teamIndex: extra?.teamIndex,
      partyCode: extra?.partyCode,
      spectate: extra?.spectate,
    });
    this.bindMatchRoom(room);
  }

  async spectateMatchRoomById(roomId: string): Promise<void> {
    await this.joinMatchRoomById(roomId, { spectate: true });
  }

  async spectateMatchRoomByCode(code: string): Promise<void> {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) throw new Error('Introduce un código de sala.');
    await this.ensureGuestSessionIfNeeded();
    const data = await this.apiJson<{ roomId?: string }>(
      `/api/rooms/by-code/${encodeURIComponent(clean)}`,
    );
    if (!data.roomId) {
      throw new Error(`No existe ninguna sala con código ${clean}.`);
    }
    await this.spectateMatchRoomById(data.roomId);
  }

  private scheduleSilentReconnect(roomId: string): void {
    // 10 attempts (~48s total) so switching WiFi -> 4G has plenty of time to reconnect!
    const delays = [800, 1500, 2500, 4000, 5000, 6000, 6000, 7000, 7000, 8000];
    if (this.reconnectAttempt >= delays.length) {
      this.lifecycle.onReconnectingChange?.(false);
      this.lifecycle.onLobbyState?.(null);
      this.lifecycle.onDisconnected?.(
        this.lastMatchWasSpectator
          ? 'Se perdió la conexión como espectador.'
          : 'No se pudo reconectar automáticamente. La CPU cubre tu turno; puedes reconectar desde el Hub.',
      );
      return;
    }

    const delay = delays[this.reconnectAttempt++];
    this.lifecycle.onReconnectingChange?.(true);
    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.manualLeave || this.sessionReplaced) {
        this.lifecycle.onReconnectingChange?.(false);
        return;
      }
      try {
        const room = await this.getClient().joinById(roomId, {
          ...this.buildJoinAuthOptions(),
          ...(this.lastMatchWasSpectator ? { spectate: true } : {}),
        });
        this.clearReconnectTimer();
        this.bindMatchRoom(room);
        this.lifecycle.onNotice?.(
          this.lastMatchWasSpectator
            ? '¡Reconectado en modo espectador!'
            : '¡Reconectado al combate automáticamente!',
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/Versión incompatible/i.test(msg)) {
          this.clearReconnectTimer();
          this.lifecycle.onDisconnected?.(
            'El servidor se ha actualizado. Recarga la página para continuar.',
          );
          return;
        }
        if (/invitado|revocado|expirado/i.test(msg)) {
          this.guestSession = null;
          clearSavedGuest();
        }
        this.scheduleSilentReconnect(roomId);
      }
    }, delay);
  }

  switchTeam(teamIndex: OnlineTeamSide): void {
    this.matchRoom?.send('switch_team', { teamIndex });
  }

  toggleReady(): void {
    this.matchRoom?.send('toggle_ready');
  }

  updateLobbySettings(patch: ClientUpdateSettingsMessage): void {
    this.matchRoom?.send('update_settings', patch);
  }

  startMatch(): void {
    this.matchRoom?.send('start_match');
  }

  startTournament(): void {
    this.matchRoom?.send('start_tournament');
  }

  cancelTournament(): void {
    this.matchRoom?.send('cancel_tournament');
  }

  returnToLobby(): void {
    this.matchRoom?.send('return_to_lobby');
  }

  voteRematch(): void {
    this.matchRoom?.send('rematch_vote');
  }

  voteStayAsTeam(): void {
    this.matchRoom?.send('stay_as_team');
  }

  voteSurrender(): void {
    this.matchRoom?.send('surrender_vote');
  }

  kickPlayer(playerId: string): void {
    this.matchRoom?.send('kick_player', { playerId });
  }

  setRoomLocked(locked: boolean): void {
    this.matchRoom?.send('set_locked', { locked });
  }

  reclaimControl(): void {
    this.matchRoom?.send('reclaim_control');
  }

  sendMatchChat(text: string, channel: ChatChannel = 'all'): void {
    this.matchRoom?.send('chat', { text, channel });
  }

  sendEmote(emoteId: QuickEmoteId, wx?: number, wy?: number): void {
    this.matchRoom?.send('emote', { emoteId, wx, wy });
  }

  requestStateSync(opts?: { includeChat?: boolean; knownTerrainVersion?: number }): void {
    this.matchRoom?.send('request_state', opts);
  }

  // ==================== IN-MATCH GAMEPLAY COMMANDS ====================

  private flushPendingAim(): void {
    if (this.aimFlushTimer !== null) {
      window.clearTimeout(this.aimFlushTimer);
      this.aimFlushTimer = null;
    }
    if (this.pendingAim) {
      const { wx, wy } = this.pendingAim;
      this.pendingAim = null;
      this.lastAimSentAt = performance.now();
      this.matchRoom?.send('aim', { wx, wy });
    }
  }

  sendInput(patch: Partial<InputState>): void {
    // Always flush any queued trailing aim BEFORE firing so server uses the exact final aim angle!
    if (patch.fireJustPressed || patch.fireJustReleased) {
      this.flushPendingAim();
    }
    this.matchRoom?.send('input', { patch });
  }

  sendAim(wx: number, wy: number): void {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    const now = performance.now();
    const elapsed = now - this.lastAimSentAt;
    if (elapsed >= 33) {
      if (this.aimFlushTimer !== null) {
        window.clearTimeout(this.aimFlushTimer);
        this.aimFlushTimer = null;
      }
      this.pendingAim = null;
      this.lastAimSentAt = now;
      this.matchRoom?.send('aim', { wx, wy });
    } else {
      // Trailing-edge flush: never discard the player's final mouse aim movement!
      this.pendingAim = { wx, wy };
      if (this.aimFlushTimer === null) {
        this.aimFlushTimer = window.setTimeout(() => {
          this.flushPendingAim();
        }, Math.max(4, Math.ceil(33 - elapsed)));
      }
    }
  }

  sendSelectWeapon(weaponId: WeaponId): void {
    this.matchRoom?.send('select_weapon', { weaponId });
  }

  sendSetFuse(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    this.matchRoom?.send('set_fuse', { seconds });
  }

  sendToggleAirstrikeDir(): void {
    this.matchRoom?.send('toggle_airstrike_dir');
  }

  sendMapClick(wx: number, wy: number, angle?: number): void {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    this.matchRoom?.send('map_click', {
      wx,
      wy,
      ...(typeof angle === 'number' && Number.isFinite(angle) ? { angle } : {}),
    });
  }

  async deleteAccount(password: string): Promise<void> {
    await this.apiJson<{ ok: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
    this.authToken = null;
    this.accountId = null;
    persistAuthToken(null);
  }

  async reportBalanceTelemetry(payload: {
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
  }): Promise<void> {
    try {
      await this.ensureGuestSessionIfNeeded();
      await this.apiJson<{ ok: boolean }>('/api/telemetry/balance', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch {
      // Non-critical telemetry failure
    }
  }

  sendMapPing(wx: number, wy: number, label?: string, emoteId?: QuickEmoteId): void {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    this.matchRoom?.send('map_ping', { wx, wy, label, emoteId });
  }

  async leaveMatchRoom(): Promise<void> {
    this.manualLeave = true;
    this.lastMatchRoomId = null;
    this.lastMatchInProgress = false;
    this.pendingTerrainOps = [];
    if (this.aimFlushTimer !== null) {
      window.clearTimeout(this.aimFlushTimer);
      this.aimFlushTimer = null;
    }
    this.pendingAim = null;
    this.clearReconnectTimer();
    this.stopPingLoop();
    if (this.matchRoom) {
      const r = this.matchRoom;
      this.matchRoom = null;
      try {
        await r.leave(true);
      } catch {
        // ignore
      }
    }
    this.lifecycle.onLobbyState?.(null);
  }

  async leaveAll(): Promise<void> {
    await Promise.all([this.leaveParty(), this.leaveMatchRoom()]);
  }

  private bindMatchRoom(room: Room): void {
    // CRITICAL FIX: Disable Colyseus 15-retry automatic reconnect loop (which stalls ~56s because
    // server uses custom rejoin via joinById!) so our fast 1s silent reconnect triggers immediately!
    if (room.reconnection) room.reconnection.enabled = false;
    this.matchRoom = room;
    this.lastMatchRoomId = room.roomId;
    this.startPingLoop(room);

    room.onMessage<{ playerId?: string; guestToken?: string }>('session_identity', (id) => {
      if (id?.playerId && id?.guestToken && !this.authToken) {
        this.guestSession = { playerId: id.playerId, guestToken: id.guestToken };
        saveGuest(id.playerId, id.guestToken);
      }
    });

    room.onMessage<{ t: number; probe?: number }>('pong', (d) => {
      if (typeof d?.probe === 'number') {
        try {
          room.send('ping_ack', { probe: d.probe });
        } catch {
          // ignore
        }
      }
      if (typeof d?.t === 'number') {
        this.myPingMs = Math.max(0, Math.min(999, Math.round(Date.now() - d.t)));
        this.lifecycle.onPingsUpdate?.(this.lastPingsMap, this.myPingMs);
      }
    });

    room.onMessage<Record<string, number>>('pings_update', (pings) => {
      this.lastPingsMap = pings ?? {};
      this.lifecycle.onPingsUpdate?.(this.lastPingsMap, this.myPingMs);
    });

    room.onMessage<LobbySnapshot>('lobby_state', (snap) => {
      this.lastMatchInProgress = snap.phase === 'playing';
      this.lifecycle.onLobbyState?.(snap);
    });

    room.onMessage<MatchInitPayload>('match_init', (payload) => {
      this.lastMatchInProgress = true;
      this.pendingTerrainOps = [];
      this.lifecycle.onMatchStarted?.(payload);
      this.matchHandlers.onMatchInit?.(payload);
    });

    room.onMessage<WireStateSync>('state_sync', (sync) => {
      // Unpack bundled terrain carves & engine events in the SAME frame as state delta!
      if ('d' in sync && sync.d === 1) {
        if (Array.isArray(sync.cv)) {
          for (let i = 0; i < sync.cv.length; i++) {
            const op = sync.cv[i];
            if (this.handlersMounted && this.matchHandlers.onTerrainOp) {
              this.matchHandlers.onTerrainOp(op, sync.tv);
            } else if (op.kind === 'circle' && this.handlersMounted && this.matchHandlers.onTerrainCarved) {
              this.matchHandlers.onTerrainCarved(op.cx, op.cy, op.radius, sync.tv);
            } else if (op.kind === 'beam' && this.handlersMounted && this.matchHandlers.onTerrainBeamCarved) {
              this.matchHandlers.onTerrainBeamCarved(
                op.x0,
                op.y0,
                op.x1,
                op.y1,
                op.radius,
                sync.tv,
              );
            } else {
              this.pendingTerrainOps.push(op);
            }
          }
        }
        if (Array.isArray(sync.ev)) {
          for (let i = 0; i < sync.ev.length; i++) {
            this.matchHandlers.onEngineEvent?.(sync.ev[i]);
          }
        }
      }
      this.matchHandlers.onStateSync?.(sync);
    });

    // Batched engine events (1 WS frame per tick) + backwards-compatible single event handler
    room.onMessage<ServerEngineEventPayload[]>('engine_events', (events) => {
      if (!Array.isArray(events)) return;
      for (let i = 0; i < events.length; i++) {
        this.matchHandlers.onEngineEvent?.(events[i]);
      }
    });

    room.onMessage<ServerEngineEventPayload>('engine_event', (ev) => {
      this.matchHandlers.onEngineEvent?.(ev);
    });

    room.onMessage<{ cx: number; cy: number; radius: number; v?: number }>(
      'terrain_carved',
      (d) => {
        if (this.handlersMounted && this.matchHandlers.onTerrainCarved) {
          this.matchHandlers.onTerrainCarved(d.cx, d.cy, d.radius, d.v);
        } else {
          this.pendingTerrainOps.push({ kind: 'circle', cx: d.cx, cy: d.cy, radius: d.radius });
        }
      },
    );

    room.onMessage<{ x0: number; y0: number; x1: number; y1: number; radius: number; v?: number }>(
      'terrain_beam_carved',
      (d) => {
        if (this.handlersMounted && this.matchHandlers.onTerrainBeamCarved) {
          this.matchHandlers.onTerrainBeamCarved(d.x0, d.y0, d.x1, d.y1, d.radius, d.v);
        } else {
          this.pendingTerrainOps.push({
            kind: 'beam',
            x0: d.x0,
            y0: d.y0,
            x1: d.x1,
            y1: d.y1,
            radius: d.radius,
          });
        }
      },
    );

    room.onMessage<MapPingPayload>('map_ping', (ping) => {
      this.matchHandlers.onMapPing?.({ ...ping, receivedAt: Date.now() });
    });

    room.onMessage<MatchRankingDelta[]>('ranking_update', (deltas) => {
      this.lifecycle.onRankingUpdate?.(deltas);
    });

    room.onMessage<OnlineChatMessage>('chat_msg', (msg) => {
      this.lifecycle.onChatMessage?.(msg);
    });

    room.onMessage<{ message: string }>('room_error', (err) => {
      this.lifecycle.onError?.(err.message);
    });

    room.onMessage<{ message: string }>('session_replaced', (msg) => {
      this.sessionReplaced = true;
      this.manualLeave = true;
      this.clearReconnectTimer();
      this.lifecycle.onSessionReplaced?.(
        msg?.message || 'Tu sesión fue abierta en otra pestaña.',
      );
    });

    room.onMessage<{ partyRoomId: string; partyCode: string }>(
      'stay_party_created',
      async (data) => {
        if (!data?.partyRoomId) return;
        try {
          await this.joinPartyById(data.partyRoomId);
          this.lifecycle.onNotice?.(`¡Volvéis a hacer grupo! Código: ${data.partyCode}`);
        } catch {
          this.lifecycle.onError?.('No se pudo unir al nuevo grupo.');
        }
      },
    );

    room.onLeave((code) => {
      if (this.matchRoom === room) {
        this.matchRoom = null;
        this.stopPingLoop();
        // Close codes 4008 (spam kick) and 4009 (host kick): NEVER auto-reconnect or claim CPU covers turn!
        if (code === 4008 || code === 4009) {
          this.manualLeave = true;
          this.lastMatchRoomId = null;
          this.lastMatchInProgress = false;
          this.clearReconnectTimer();
          this.lifecycle.onLobbyState?.(null);
          this.lifecycle.onDisconnected?.(
            code === 4008
              ? 'Has sido expulsado de la sala por exceso de mensajes (spam).'
              : 'Has sido expulsado de la sala por el anfitrión.',
          );
          return;
        }
        const shouldSilentReconnect =
          !this.manualLeave &&
          !this.sessionReplaced &&
          this.lastMatchInProgress &&
          Boolean(this.lastMatchRoomId);
        if (shouldSilentReconnect && this.lastMatchRoomId) {
          this.scheduleSilentReconnect(this.lastMatchRoomId);
          return;
        }
        this.lifecycle.onLobbyState?.(null);
        if (!this.manualLeave && !this.sessionReplaced) {
          this.lifecycle.onDisconnected?.(
            'Conexión perdida. La CPU cubrirá tu turno hasta que reconectes.',
          );
        }
      }
    });

    // Request initial state once after binding handlers
    setTimeout(() => {
      if (this.matchRoom === room) {
        room.send('request_state', { includeChat: true });
      }
    }, 60);
  }
}

export const onlineClient = new OnlineClientManager();
