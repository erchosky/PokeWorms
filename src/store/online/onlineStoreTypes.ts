import { StoreApi } from 'zustand';
import { HeldItemId } from '../../data/heldItems';
import { PokemonSkinId } from '../../data/pokemonSkins';
import {
  AccountPublicProfile,
  ActiveMatchInfo,
  ChatChannel,
  ClientUpdateSettingsMessage,
  FriendsOverviewResponse,
  GameInviteEntry,
  LeaderboardEntry,
  LobbySnapshot,
  MapPingPayload,
  MatchHistoryRecord,
  MatchInitPayload,
  MatchRankingDelta,
  OnlineChatMessage,
  OnlineGameMode,
  OnlineQueueType,
  OnlineRoomPrivacy,
  OnlineRoomMode,
  OnlineTeamIndex,
  PartySnapshot,
  PublicRoomListing,
  QuickEmoteId,
  ServerHealthInfo,
} from '../../net/protocol';

export interface ToastItem {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

export const EMPTY_FRIENDS: FriendsOverviewResponse = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  invites: [],
};

export interface OnlineStoreState {
  serverUrl: string;
  playerId: string;
  playerName: string;
  playerSkinId: PokemonSkinId;

  // Account, Friends, Ranking & Reconnection
  account: AccountPublicProfile | null;
  recentMatches: MatchHistoryRecord[];
  friendsOverview: FriendsOverviewResponse;
  leaderboardMode: OnlineGameMode;
  leaderboard: LeaderboardEntry[];
  activeMatchReconnect: ActiveMatchInfo | null;
  lastRankingDeltas: MatchRankingDelta[];

  // UX / Telemetry / Moderation
  queueType: OnlineQueueType;
  busy: boolean;
  reconnecting: boolean;
  error: string | null;
  notice: string | null;
  toasts: ToastItem[];
  serverOnline: boolean;
  health: ServerHealthInfo | null;
  publicRooms: PublicRoomListing[];
  playerPings: Record<string, number>;
  myPingMs: number;
  mutedPlayerIds: string[];

  party: PartySnapshot | null;
  lobby: LobbySnapshot | null;
  inOnlineMatch: boolean;
  isSpectating: boolean;
  matchInit: MatchInitPayload | null;
  chatMessages: OnlineChatMessage[];
  partyChatMessages: OnlineChatMessage[];
  pings: MapPingPayload[];

  // Actions
  clearError: () => void;
  clearNotice: () => void;
  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: string) => void;
  setQueueType: (qt: OnlineQueueType) => void;
  toggleMutePlayer: (playerId: string) => void;
  reportPlayer: (targetName: string, reason: string, targetPlayerId?: string) => Promise<void>;
  setServerUrl: (url: string) => Promise<void>;
  updateProfile: (name: string, skinId: PokemonSkinId, heldItem?: HeldItemId) => Promise<void>;
  refreshServerStatus: () => Promise<void>;

  // Auth
  hydrateAccount: () => Promise<void>;
  registerAccount: (
    username: string,
    password: string,
    displayName: string,
  ) => Promise<void>;
  loginAccount: (username: string, password: string) => Promise<void>;
  logoutAccount: () => Promise<void>;
  logoutAllSessions: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** One-time recovery code to show the player (after register / recovery / regeneration). */
  pendingRecoveryCode: string | null;
  dismissRecoveryCode: () => void;
  recoverAccount: (username: string, recoveryCode: string, newPassword: string) => Promise<boolean>;
  regenerateRecoveryCode: (password: string) => Promise<boolean>;

  // Friends & Invites
  refreshFriends: () => Promise<void>;
  sendFriendRequest: (target: string) => Promise<void>;
  respondFriendRequest: (fromUserId: string, accept: boolean) => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  inviteFriendToCurrent: (friendId: string) => Promise<void>;
  acceptInvite: (invite: GameInviteEntry) => Promise<void>;
  dismissInvite: (inviteId: string) => Promise<void>;

  // Ranking
  setLeaderboardMode: (mode: OnlineGameMode) => void;
  refreshLeaderboard: (mode?: OnlineGameMode) => Promise<void>;

  // Reconnection
  checkActiveMatch: () => Promise<void>;
  reconnectToActiveMatch: () => Promise<void>;

  // Party & Rooms
  quickMatch: (mode: OnlineGameMode, queueType?: OnlineQueueType) => Promise<void>;
  createParty: (mode: OnlineGameMode, queueType?: OnlineQueueType) => Promise<void>;
  joinPartyByCode: (code: string) => Promise<void>;
  setPartyMode: (mode: OnlineGameMode) => void;
  setPartyQueueType: (queueType: OnlineQueueType) => void;
  startPartyQueue: () => void;
  cancelPartyQueue: () => void;
  acceptReadyCheck: () => void;
  declineReadyCheck: () => void;
  launchPartyWithBots: () => void;
  kickPartyMember: (targetPlayerId: string) => void;
  leaveParty: () => Promise<void>;

  createRoom: (mode: OnlineRoomMode, privacy: OnlineRoomPrivacy) => Promise<void>;
  joinRoomByCode: (code: string) => Promise<void>;
  /** One code box for everything: tries a match room first, then a party (both use 6-char codes). */
  joinByCode: (code: string) => Promise<void>;
  joinRoomById: (roomId: string) => Promise<void>;
  spectateRoomByCode: (code: string) => Promise<void>;
  spectateRoomById: (roomId: string) => Promise<void>;
  switchTeam: (teamIndex: OnlineTeamIndex | 'solo') => void;
  toggleReady: () => void;
  updateSettings: (patch: ClientUpdateSettingsMessage) => void;
  startMatch: () => void;
  startTournament: () => void;
  cancelTournament: () => void;
  returnToLobby: () => void;
  voteRematch: () => void;
  voteStayAsTeam: () => void;
  voteSurrender: () => void;
  kickPlayer: (playerId: string) => void;
  setRoomLocked: (locked: boolean) => void;
  reclaimControl: () => void;
  sendChat: (text: string, channel?: ChatChannel) => void;
  sendEmote: (emoteId: QuickEmoteId, wx?: number, wy?: number) => void;
  addPing: (ping: MapPingPayload) => void;
  pruneExpiredPings: () => void;
  leaveOnlineSession: () => Promise<void>;
}

export type StoreSet = StoreApi<OnlineStoreState>['setState'];

export type StoreGet = StoreApi<OnlineStoreState>['getState'];
