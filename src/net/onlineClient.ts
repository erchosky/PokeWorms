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
  HubSummaryResponse,
  LeaderboardEntry,
  MatchHistoryRecord,
  OnlineGameMode,
  OnlineQueueType,
  OnlineRoomMode,
  OnlineRoomPrivacy,
  OnlineTeamIndex,
  PROTOCOL_VERSION,
  PublicRoomListing,
  QuickEmoteId,
  ServerHealthInfo,
  TerrainCarveOp,
  WireStateSync,
} from './protocol';
import {
  getDefaultServerUrl,
  isTrustedAuthOrigin,
  loadSavedOnlineProfile,
  saveOnlineProfile,
  saveServerUrlOverride,
} from './onlineStorage';
import {
  TAB_GUEST_ID_KEY,
  TAB_GUEST_TOKEN_KEY,
  OnlineMatchHandlers,
  OnlineLifecycleHandlers,
  toWsEndpoint,
  toHttpEndpoint,
  loadSavedGuest,
  loadSavedAuthToken,
  persistAuthToken,
} from './client/clientCore';
import * as httpApi from './client/httpApi';
import * as partyConn from './client/partyConnection';
import * as matchConn from './client/matchConnection';
import { PlayoutMode, SnapshotPlayoutBuffer } from './client/snapshotPlayout';
export type { OnlineMatchHandlers, OnlineLifecycleHandlers } from './client/clientCore';
export { HttpStatusError, toWsEndpoint, toHttpEndpoint } from './client/clientCore';

export { getDefaultServerUrl, isTrustedAuthOrigin, loadSavedOnlineProfile, saveOnlineProfile };

export class OnlineClientManager {
  serverUrl: string = getDefaultServerUrl();
  private sdkClient: Client | null = null;
  matchRoom: Room | null = null;
  partyRoom: Room | null = null;

  lifecycle: OnlineLifecycleHandlers = {};
  matchHandlers: OnlineMatchHandlers = {};
  private lastAimSentAt = 0;
  pendingAim: { wx: number; wy: number } | null = null;
  aimFlushTimer: number | null = null;

  /** Smooths the 20 Hz state stream against network jitter (see snapshotPlayout.ts). */
  statePlayout = new SnapshotPlayoutBuffer<WireStateSync>((sync) => matchConn.deliverStateSync(this, sync));

  // Buffer terrain carves arriving between match_init and MatchView mount (fixes terrain desync!)
  pendingTerrainOps: TerrainCarveOp[] = [];
  handlersMounted = false;
  /**
   * State frames received since the last match_init. A match view that mounts while this is
   * non-zero would start from a stale snapshot: deltas only carry what changed since the previous
   * broadcast, and frames that arrived before the view was listening (sprites still loading, a
   * remount) are gone. The view then asks for a fresh full state.
   */
  stateSyncsSinceInit = 0;

  // Ping / RTT measurement
  pingIntervalId: number | null = null;
  myPingMs = 0;
  /** Last RTT probes; the shown ping is their median. */
  recentPingSamples: number[] = [];
  lastPingsMap: Record<string, number> = {};

  // Silent automatic reconnection with exponential backoff
  lastMatchRoomId: string | null = null;
  lastMatchInProgress = false;
  lastMatchWasSpectator = false;
  manualLeave = false;
  sessionReplaced = false;
  reconnectAttempt = 0;
  reconnectTimer: number | null = null;

  guestSession: { playerId: string; guestToken: string } | null = loadSavedGuest();
  authToken: string | null = loadSavedAuthToken();
  accountId: string | null = null;
  profile: { name: string; skinId: PokemonSkinId } = loadSavedOnlineProfile();

  setLifecycleHandlers(handlers: OnlineLifecycleHandlers): void {
    this.lifecycle = handlers;
  }

  /** The match view tells the buffer when the local player is driving their worm (no added delay). */
  setPlayoutModeProvider(provider: (() => PlayoutMode) | null): void {
    this.statePlayout.setModeProvider(provider);
  }

  /** True when the stored match_init no longer describes the live match (see stateSyncsSinceInit). */
  isMatchInitStale(): boolean {
    return this.stateSyncsSinceInit > 0;
  }

  setMatchHandlers(handlers: OnlineMatchHandlers): void {
    this.matchHandlers = handlers;
    this.handlersMounted = Boolean(handlers.onStateSync || handlers.onTerrainOp);
    if (this.handlersMounted && this.pendingTerrainOps.length > 0) {
      const queued = this.pendingTerrainOps;
      this.pendingTerrainOps = [];
      for (const op of queued) {
        this.matchHandlers.onTerrainOp?.(op);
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

  getClient(): Client {
    if (!this.sdkClient) {
      this.sdkClient = new Client(toWsEndpoint(this.serverUrl));
    }
    return this.sdkClient;
  }

  // ==================== REST QUERIES ====================
  fetchHubSummary(mode: OnlineGameMode): Promise<HubSummaryResponse> {
    return httpApi.fetchHubSummary(this, mode);
  }

  fetchHealth(): Promise<ServerHealthInfo> {
    return httpApi.fetchHealth(this);
  }

  fetchPublicRooms(): Promise<PublicRoomListing[]> {
    return httpApi.fetchPublicRooms(this);
  }

  fetchActiveMatch(): Promise<ActiveMatchInfo | null> {
    return httpApi.fetchActiveMatch(this);
  }

  // ==================== ACCOUNTS, FRIENDS & RANKING API ====================
  registerAccount(
    username: string,
    password: string,
    displayName?: string,
    skinId?: PokemonSkinId,
  ): Promise<AuthSessionResponse> {
    return httpApi.registerAccount(this, username, password, displayName, skinId);
  }

  loginAccount(username: string, password: string): Promise<AuthSessionResponse> {
    return httpApi.loginAccount(this, username, password);
  }

  logoutAccount(): Promise<void> {
    return httpApi.logoutAccount(this);
  }

  logoutAllSessions(): Promise<void> {
    return httpApi.logoutAllSessions(this);
  }

  changePassword(currentPassword: string, newPassword: string): Promise<AuthSessionResponse> {
    return httpApi.changePassword(this, currentPassword, newPassword);
  }

  /** Forgotten password: sets a new one with the account's recovery code (returns a NEW recovery code). */
  recoverAccount(
    username: string,
    recoveryCode: string,
    newPassword: string,
  ): Promise<AuthSessionResponse> {
    return httpApi.recoverAccount(this, username, recoveryCode, newPassword);
  }

  /** Generates a fresh recovery code for the logged-in account (the previous one stops working). */
  regenerateRecoveryCode(password: string): Promise<string> {
    return httpApi.regenerateRecoveryCode(this, password);
  }

  fetchMe(): Promise<{
    account: AccountPublicProfile;
    activeMatch: ActiveMatchInfo | null;
    recentMatches: MatchHistoryRecord[];
  } | null> {
    return httpApi.fetchMe(this);
  }

  updateAccountProfile(
    displayName: string,
    skinId: PokemonSkinId,
  ): Promise<AccountPublicProfile | null> {
    return httpApi.updateAccountProfile(this, displayName, skinId);
  }

  fetchFriends(): Promise<FriendsOverviewResponse> {
    return httpApi.fetchFriends(this);
  }

  sendFriendRequest(
    target: string,
  ): Promise<{ autoAccepted?: boolean; targetName?: string; message?: string }> {
    return httpApi.sendFriendRequest(this, target);
  }

  respondFriendRequest(fromUserId: string, accept: boolean): Promise<void> {
    return httpApi.respondFriendRequest(this, fromUserId, accept);
  }

  removeFriend(friendId: string): Promise<void> {
    return httpApi.removeFriend(this, friendId);
  }

  inviteFriend(
    friendId: string,
    kind: 'party' | 'room',
    code: string,
    mode: OnlineRoomMode,
  ): Promise<GameInviteEntry> {
    return httpApi.inviteFriend(this, friendId, kind, code, mode);
  }

  dismissInvite(inviteId: string): Promise<void> {
    return httpApi.dismissInvite(this, inviteId);
  }

  reportPlayer(
    targetName: string,
    reason: string,
    roomId?: string,
    targetPlayerId?: string,
  ): Promise<void> {
    return httpApi.reportPlayer(this, targetName, reason, roomId, targetPlayerId);
  }

  fetchLeaderboard(mode: OnlineGameMode): Promise<LeaderboardEntry[]> {
    return httpApi.fetchLeaderboard(this, mode);
  }

  buildJoinAuthOptions() {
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
  createParty(
    mode: OnlineGameMode,
    autoQueue: boolean = false,
    queueType: OnlineQueueType = 'ranked',
  ): Promise<void> {
    return partyConn.createParty(this, mode, autoQueue, queueType);
  }

  joinPartyByCode(code: string): Promise<void> {
    return partyConn.joinPartyByCode(this, code);
  }

  joinPartyById(partyRoomId: string): Promise<void> {
    return partyConn.joinPartyById(this, partyRoomId);
  }

  async quickMatch(mode: OnlineGameMode, queueType: OnlineQueueType = 'ranked'): Promise<void> {
    await partyConn.createParty(this, mode, true, queueType);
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

  leaveParty(): Promise<void> {
    return partyConn.leaveParty(this);
  }

  createMatchRoom(
    mode: OnlineRoomMode,
    privacy: OnlineRoomPrivacy,
    fillWithBots: boolean = true,
  ): Promise<void> {
    return matchConn.createMatchRoom(this, mode, privacy, fillWithBots);
  }

  joinMatchRoomByCode(code: string): Promise<void> {
    return matchConn.joinMatchRoomByCode(this, code);
  }

  joinMatchRoomById(
    roomId: string,
    extra?: { teamIndex?: OnlineTeamIndex; partyCode?: string; spectate?: boolean },
    preservePartyOnFailure: boolean = false,
  ): Promise<void> {
    return matchConn.joinMatchRoomById(this, roomId, extra, preservePartyOnFailure);
  }

  async spectateMatchRoomById(roomId: string): Promise<void> {
    await matchConn.joinMatchRoomById(this, roomId, { spectate: true });
  }

  spectateMatchRoomByCode(code: string): Promise<void> {
    return matchConn.spectateMatchRoomByCode(this, code);
  }

  /** Join a team slot, or 'solo' for the first empty team (custom rooms). */
  switchTeam(teamIndex: OnlineTeamIndex | 'solo'): void {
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

  deleteAccount(password: string): Promise<void> {
    return httpApi.deleteAccount(this, password);
  }

  reportBalanceTelemetry(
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
    return httpApi.reportBalanceTelemetry(this, payload);
  }

  sendMapPing(wx: number, wy: number, label?: string, emoteId?: QuickEmoteId): void {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    this.matchRoom?.send('map_ping', { wx, wy, label, emoteId });
  }

  leaveMatchRoom(): Promise<void> {
    return matchConn.leaveMatchRoom(this);
  }

  async leaveAll(): Promise<void> {
    await Promise.all([partyConn.leaveParty(this), matchConn.leaveMatchRoom(this)]);
  }
}

export const onlineClient = new OnlineClientManager();
