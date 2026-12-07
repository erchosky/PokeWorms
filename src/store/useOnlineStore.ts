import { create } from 'zustand';
import { HeldItemId } from '../data/heldItems';
import { PokemonSkinId } from '../data/pokemonSkins';
import { soundEngine } from '../audio/SoundEngine';
import { getLoadedOnlineClient, getOnlineClient } from '../net/onlineRuntime';
import type { OnlineClientManager } from '../net/onlineClient';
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
  OnlineTeamSide,
  PartySnapshot,
  PublicRoomListing,
  QuickEmoteId,
  ServerHealthInfo,
} from '../net/protocol';
import { useGameStore } from './useGameStore';
import {
  getDefaultServerUrl,
  loadMutedPlayers,
  loadSavedOnlineProfile,
  saveMutedPlayers,
} from '../net/onlineStorage';

export interface ToastItem {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

const initialProfile = loadSavedOnlineProfile();
const EMPTY_FRIENDS: FriendsOverviewResponse = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  invites: [],
};

let toastSeq = 1;
let clientWired = false;

interface OnlineStoreState {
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

  createRoom: (mode: OnlineGameMode, privacy: OnlineRoomPrivacy) => Promise<void>;
  joinRoomByCode: (code: string) => Promise<void>;
  joinRoomById: (roomId: string) => Promise<void>;
  spectateRoomByCode: (code: string) => Promise<void>;
  spectateRoomById: (roomId: string) => Promise<void>;
  switchTeam: (teamIndex: OnlineTeamSide) => void;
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

export const useOnlineStore = create<OnlineStoreState>((set, get) => {
  const ensureClient = async (): Promise<OnlineClientManager> => {
    const client = await getOnlineClient();
    if (!clientWired) {
      clientWired = true;
      client.setLifecycleHandlers({
        onLobbyState: (snap) => {
          const prevLobby = get().lobby;
          if (prevLobby && snap && prevLobby.roomId === snap.roomId && snap.phase === 'lobby') {
            const prevConnected = prevLobby.players.filter((p) => p.connected).length;
            const nextConnected = snap.players.filter((p) => p.connected).length;
            const prevReady = prevLobby.players.filter((p) => p.connected && p.ready).length;
            const nextReady = snap.players.filter((p) => p.connected && p.ready).length;
            if (nextConnected > prevConnected) {
              soundEngine.playOnline('player_join');
            } else if (nextConnected < prevConnected) {
              soundEngine.playOnline('player_leave');
            } else if (nextConnected >= 2 && nextReady === nextConnected && prevReady < nextConnected) {
              soundEngine.playOnline('all_ready');
            } else if (nextReady > prevReady) {
              soundEngine.playOnline('ready');
            }
          }
          set((s) => {
            const gameStore = useGameStore.getState();
            const nextChat = snap?.chat ? snap.chat : s.chatMessages;
            if (
              snap &&
              snap.phase === 'lobby' &&
              (gameStore.screen === 'playing' || gameStore.screen === 'victory') &&
              s.inOnlineMatch
            ) {
              gameStore.setScreen('online');
              return {
                lobby: snap,
                inOnlineMatch: false,
                matchInit: null,
                lastRankingDeltas: [],
                chatMessages: nextChat,
              };
            }
            return {
              lobby: snap,
              chatMessages: nextChat,
            };
          });
        },
        onPartyState: (snap) => {
          set((s) => ({
            party: snap,
            partyChatMessages: snap?.chat ? snap.chat : s.partyChatMessages,
          }));
        },
        onQueueStatus: (status) => {
          set((s) =>
            s.party ? { party: { ...s.party, queueStatus: status } } : s,
          );
        },
        onChatMessage: (msg) => {
          if (msg.senderName !== get().playerName) {
            soundEngine.playOnline('message');
          }
          set((s) => {
            if (s.lobby) {
              return { chatMessages: [...s.chatMessages.slice(-49), msg] };
            }
            if (s.party) {
              return { partyChatMessages: [...s.partyChatMessages.slice(-49), msg] };
            }
            return { chatMessages: [...s.chatMessages.slice(-49), msg] };
          });
        },
        onRankingUpdate: (deltas) => {
          const state = get();
          const myDelta = deltas.find(
            (d) =>
              d.playerId === state.playerId ||
              (state.account && d.displayName === state.account.displayName),
          );
          if (myDelta && myDelta.eloDelta !== 0) {
            soundEngine.playRankChange(myDelta.eloDelta > 0);
          }
          set({ lastRankingDeltas: deltas });
          void get().refreshServerStatus();
        },
        onPingsUpdate: (pings, myPingMs) => {
          set({ playerPings: pings, myPingMs });
        },
        onReconnectingChange: (reconnecting) => {
          const wasReconnecting = get().reconnecting;
          if (wasReconnecting && !reconnecting && get().inOnlineMatch) {
            soundEngine.playOnline('reconnect');
          }
          set({ reconnecting });
        },
        onSessionReplaced: (message) => {
          set({
            lobby: null,
            inOnlineMatch: false,
            matchInit: null,
            reconnecting: false,
            error: message,
          });
          get().pushToast('error', message);
          useGameStore.getState().setScreen('online');
        },
        onError: (message) => {
          set({ error: message, busy: false });
          get().pushToast('error', message);
        },
        onNotice: (message) => {
          set({ notice: message });
          get().pushToast('success', message);
        },
        onMatchStarted: (payload) => {
          const gameState = useGameStore.getState();
          // Don't kick player out of VictoryScreen if a late match_init arrives after MATCH_OVER!
          if (gameState.screen === 'victory' && payload.snapshot.phase === 'MATCH_OVER') {
            return;
          }
          // If already playing this exact match (reconnect / terrain resync), update payload in-place
          // without incrementing matchRunId or resetting the engine & camera!
          if (
            get().inOnlineMatch &&
            gameState.screen === 'playing' &&
            gameState.activeMatchConfig?.seed === payload.config.seed
          ) {
            set({
              matchInit: payload,
              reconnecting: false,
              error: null,
              busy: false,
            });
            return;
          }
          soundEngine.unlock();
          soundEngine.playOnline('match_found');
          set({
            inOnlineMatch: true,
            matchInit: payload,
            activeMatchReconnect: null,
            lastRankingDeltas: [],
            reconnecting: false,
            error: null,
            busy: false,
            pings: [],
          });
          gameState.startOnlineMatch(payload.config, payload.hud);
        },
        onDisconnected: (reason) => {
          const wasInMatch = get().inOnlineMatch;
          if (wasInMatch || get().lobby) {
            soundEngine.playOnline('disconnect');
          }
          set({
            lobby: null,
            inOnlineMatch: false,
            matchInit: null,
            reconnecting: false,
            error: wasInMatch ? reason ?? 'Conexión perdida con la sala.' : null,
          });
          if (wasInMatch) {
            get().pushToast('error', reason ?? 'Conexión perdida con la sala.');
            useGameStore.getState().setScreen('online');
            void get().checkActiveMatch();
          }
        },
      });
    }
    return client;
  };

  return {
    serverUrl: getDefaultServerUrl(),
    playerId: '',
    playerName: initialProfile.name,
    playerSkinId: initialProfile.skinId,

    account: null,
    recentMatches: [],
    friendsOverview: EMPTY_FRIENDS,
    leaderboardMode: '1v1',
    leaderboard: [],
    activeMatchReconnect: null,
    lastRankingDeltas: [],

    queueType: 'ranked',
    busy: false,
    reconnecting: false,
    error: null,
    notice: null,
    toasts: [],
    serverOnline: false,
    health: null,
    publicRooms: [],
    playerPings: {},
    myPingMs: 0,
    mutedPlayerIds: loadMutedPlayers(),

    party: null,
    lobby: null,
    inOnlineMatch: false,
    isSpectating: false,
    matchInit: null,
    chatMessages: [],
    partyChatMessages: [],
    pings: [],

    clearError: () => set({ error: null }),
    clearNotice: () => set({ notice: null }),

    pushToast: (kind, message) => {
      const id = `toast_${toastSeq++}`;
      set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 4200);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    setQueueType: (qt) => set({ queueType: qt }),

    toggleMutePlayer: (pid) => {
      set((s) => {
        const exists = s.mutedPlayerIds.includes(pid);
        const next = exists
          ? s.mutedPlayerIds.filter((id) => id !== pid)
          : [...s.mutedPlayerIds, pid];
        saveMutedPlayers(next);
        return { mutedPlayerIds: next };
      });
    },

    reportPlayer: async (targetName, reason, targetPlayerId) => {
      try {
        const client = await ensureClient();
        await client.reportPlayer(targetName, reason, get().lobby?.roomId, targetPlayerId);
        get().pushToast('success', `Reporte enviado contra ${targetName}.`);
      } catch (err) {
        get().pushToast(
          'error',
          err instanceof Error ? err.message : 'No se pudo enviar el reporte.',
        );
      }
    },

    setServerUrl: async (url) => {
      const client = await ensureClient();
      client.setServerUrl(url);
      set({ serverUrl: client.getServerUrl(), error: null });
      await get().refreshServerStatus();
    },

    updateProfile: async (name, skinId, heldItem) => {
      const client = await ensureClient();
      client.setProfile(name, skinId, heldItem);
      const saved = client.getProfile();
      set({ playerName: saved.name, playerSkinId: saved.skinId });
      if (get().account) {
        try {
          const updated = await client.updateAccountProfile(saved.name, saved.skinId);
          if (updated) set({ account: updated });
        } catch {
          // ignore transient offline profile error
        }
      }
    },

    // SINGLE combined API call instead of 5-6 separate requests!
    refreshServerStatus: async () => {
      try {
        const client = await ensureClient();
        const summary = await client.fetchHubSummary(get().leaderboardMode);
        set({
          serverOnline: true,
          health: summary.health,
          publicRooms: summary.publicRooms,
          leaderboard: summary.leaderboard,
          leaderboardMode: summary.leaderboardMode,
          playerId: client.playerId,
          account: summary.account,
          recentMatches: summary.recentMatches,
          friendsOverview: summary.friendsOverview ?? EMPTY_FRIENDS,
          activeMatchReconnect: get().inOnlineMatch ? null : summary.activeMatch,
          ...(summary.account
            ? {
                playerName: summary.account.displayName,
                playerSkinId: summary.account.skinId,
              }
            : {}),
        });
      } catch {
        set({ serverOnline: false, health: null, publicRooms: [] });
      }
    },

    hydrateAccount: async () => {
      try {
        const client = await ensureClient();
        const me = await client.fetchMe();
        if (me) {
          set({
            account: me.account,
            playerId: client.playerId,
            playerName: me.account.displayName,
            playerSkinId: me.account.skinId,
            recentMatches: me.recentMatches,
            activeMatchReconnect: me.activeMatch,
          });
          await get().refreshFriends();
        } else if (!client.getAuthToken()) {
          set({
            account: null,
            playerId: client.playerId,
            recentMatches: [],
            friendsOverview: EMPTY_FRIENDS,
          });
        }
      } catch {
        // ignore transient network errors
      }
    },

    registerAccount: async (username, password, displayName) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.registerAccount(
          username,
          password,
          displayName,
          get().playerSkinId,
        );
        const msg = `¡Cuenta creada! Tu código de amigo es ${res.account.friendCode}`;
        set({
          busy: false,
          pendingRecoveryCode: res.recoveryCode ?? null,
          account: res.account,
          playerId: res.account.id,
          playerName: res.account.displayName,
          playerSkinId: res.account.skinId,
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error creando cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    loginAccount: async (username, password) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.loginAccount(username, password);
        const msg = `¡Bienvenido de nuevo, ${res.account.displayName}!`;
        set({
          busy: false,
          account: res.account,
          playerId: res.account.id,
          playerName: res.account.displayName,
          playerSkinId: res.account.skinId,
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error iniciando sesión.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    logoutAccount: async () => {
      const client = await ensureClient();
      await client.leaveAll();
      await client.logoutAccount();
      const guestProf = client.getProfile();
      set({
        account: null,
        playerId: client.playerId,
        playerName: guestProf.name,
        playerSkinId: guestProf.skinId,
        recentMatches: [],
        friendsOverview: EMPTY_FRIENDS,
        activeMatchReconnect: null,
        party: null,
        lobby: null,
        inOnlineMatch: false,
        notice: 'Sesión cerrada (modo invitado activo).',
      });
      get().pushToast('info', 'Sesión cerrada.');
    },

    logoutAllSessions: async () => {
      const client = await ensureClient();
      await client.leaveAll();
      await client.logoutAllSessions();
      const guestProf = client.getProfile();
      set({
        account: null,
        playerId: client.playerId,
        playerName: guestProf.name,
        playerSkinId: guestProf.skinId,
        recentMatches: [],
        friendsOverview: EMPTY_FRIENDS,
        activeMatchReconnect: null,
        party: null,
        lobby: null,
        inOnlineMatch: false,
        notice: 'Se han cerrado todas tus sesiones activas en todos los dispositivos.',
      });
      get().pushToast('info', 'Todas las sesiones fueron cerradas.');
    },

    pendingRecoveryCode: null,
    dismissRecoveryCode: () => set({ pendingRecoveryCode: null }),

    recoverAccount: async (username, recoveryCode, newPassword) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.recoverAccount(username, recoveryCode, newPassword);
        const msg = `Contraseña restablecida. ¡Bienvenido de nuevo, ${res.account.displayName}!`;
        set({
          busy: false,
          pendingRecoveryCode: res.recoveryCode ?? null,
          account: res.account,
          playerId: res.account.id,
          playerName: res.account.displayName,
          playerSkinId: res.account.skinId,
          notice: msg,
        });
        get().pushToast('success', msg);
        await get().refreshServerStatus();
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo recuperar la cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
        return false;
      }
    },

    regenerateRecoveryCode: async (password) => {
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        const code = await client.regenerateRecoveryCode(password);
        set({ busy: false, pendingRecoveryCode: code });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo generar el código.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
        return false;
      }
    },

    deleteAccount: async (password) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        await client.leaveAll();
        await client.deleteAccount(password);
        const guestProf = client.getProfile();
        set({
          busy: false,
          account: null,
          playerId: client.playerId,
          playerName: guestProf.name,
          playerSkinId: guestProf.skinId,
          recentMatches: [],
          friendsOverview: EMPTY_FRIENDS,
          activeMatchReconnect: null,
          party: null,
          lobby: null,
          inOnlineMatch: false,
          notice: 'Tu cuenta y todos tus datos asociados han sido eliminados permanentemente.',
        });
        get().pushToast('info', 'Cuenta eliminada permanentemente.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    changePassword: async (currentPassword, newPassword) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.changePassword(currentPassword, newPassword);
        const msg =
          '¡Contraseña actualizada! Se han cerrado tus demás sesiones por seguridad.';
        set({ busy: false, account: res.account, notice: msg });
        get().pushToast('success', msg);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    refreshFriends: async () => {
      const client = getLoadedOnlineClient();
      if (!client || !client.getAuthToken()) return;
      try {
        const overview = await client.fetchFriends();
        set({ friendsOverview: overview });
      } catch {
        // ignore
      }
    },

    sendFriendRequest: async (target) => {
      set({ busy: true, error: null, notice: null });
      try {
        const client = await ensureClient();
        const res = await client.sendFriendRequest(target);
        const msg =
          res.message ??
          (res.autoAccepted
            ? `¡${res.targetName} y tú ya sois amigos!`
            : `Solicitud enviada.`);
        set({ busy: false, notice: msg });
        get().pushToast('success', msg);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo enviar la solicitud.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    respondFriendRequest: async (fromUserId, accept) => {
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        await client.respondFriendRequest(fromUserId, accept);
        const msg = accept ? '¡Nuevo amigo añadido!' : 'Solicitud rechazada.';
        set({ busy: false, notice: msg });
        get().pushToast('success', msg);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error procesando solicitud.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    removeFriend: async (friendId) => {
      try {
        const client = await ensureClient();
        await client.removeFriend(friendId);
        await get().refreshFriends();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo eliminar al amigo.';
        set({ error: msg });
        get().pushToast('error', msg);
      }
    },

    inviteFriendToCurrent: async (friendId) => {
      const { party, lobby } = get();
      try {
        const client = await ensureClient();
        if (party) {
          await client.inviteFriend(friendId, 'party', party.partyCode, party.mode);
          get().pushToast('success', `Invitación al grupo ${party.partyCode} enviada.`);
        } else if (lobby) {
          await client.inviteFriend(
            friendId,
            'room',
            lobby.roomCode,
            lobby.settings.mode,
          );
          get().pushToast('success', `Invitación a la sala ${lobby.roomCode} enviada.`);
        }
      } catch (err) {
        get().pushToast(
          'error',
          err instanceof Error ? err.message : 'No se pudo enviar la invitación.',
        );
      }
    },

    acceptInvite: async (invite) => {
      try {
        const client = await ensureClient();
        await client.dismissInvite(invite.id);
      } catch {
        // ignore
      }
      if (invite.kind === 'party') {
        await get().joinPartyByCode(invite.code);
      } else {
        await get().joinRoomByCode(invite.code);
      }
      await get().refreshFriends();
    },

    dismissInvite: async (inviteId) => {
      try {
        const client = await ensureClient();
        await client.dismissInvite(inviteId);
        await get().refreshFriends();
      } catch {
        // ignore
      }
    },

    setLeaderboardMode: (mode) => {
      set({ leaderboardMode: mode });
      void get().refreshLeaderboard(mode);
    },

    refreshLeaderboard: async (mode) => {
      const targetMode = mode ?? get().leaderboardMode;
      try {
        const client = await ensureClient();
        const entries = await client.fetchLeaderboard(targetMode);
        set({ leaderboard: entries, leaderboardMode: targetMode });
      } catch {
        // ignore
      }
    },

    checkActiveMatch: async () => {
      if (get().inOnlineMatch) return;
      try {
        const client = await ensureClient();
        const active = await client.fetchActiveMatch();
        set({ activeMatchReconnect: active, playerId: client.playerId });
      } catch {
        // ignore
      }
    },

    reconnectToActiveMatch: async () => {
      const active = get().activeMatchReconnect;
      if (!active) return;
      set({ busy: true, error: null });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomById(active.roomId);
        set({ busy: false, activeMatchReconnect: null, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'La partida ya terminó o no está disponible.';
        set({ busy: false, activeMatchReconnect: null, error: msg });
        get().pushToast('error', msg);
      }
    },

    quickMatch: async (mode, queueType) => {
      const qt = queueType ?? get().queueType;
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.quickMatch(mode, qt);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo conectar al servidor Colyseus.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    createParty: async (mode, queueType) => {
      const qt = queueType ?? get().queueType;
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.createParty(mode, false, qt);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo crear el grupo.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinPartyByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.joinPartyByCode(code);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo unir al grupo.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    setPartyMode: (mode) => getLoadedOnlineClient()?.setPartyMode(mode),
    setPartyQueueType: (qt) => {
      set({ queueType: qt });
      getLoadedOnlineClient()?.setPartyQueueType(qt);
    },
    startPartyQueue: () => getLoadedOnlineClient()?.startPartyQueue(),
    cancelPartyQueue: () => getLoadedOnlineClient()?.cancelPartyQueue(),
    acceptReadyCheck: () => getLoadedOnlineClient()?.acceptReadyCheck(),
    declineReadyCheck: () => getLoadedOnlineClient()?.declineReadyCheck(),
    launchPartyWithBots: () => getLoadedOnlineClient()?.launchPartyWithBots(),
    kickPartyMember: (targetPlayerId) =>
      getLoadedOnlineClient()?.kickPartyMember(targetPlayerId),

    leaveParty: async () => {
      await getLoadedOnlineClient()?.leaveParty();
      set({ party: null, partyChatMessages: [] });
    },

    createRoom: async (mode, privacy) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.createMatchRoom(mode, privacy, true);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo crear la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinRoomByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [] });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomByCode(code);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo entrar en la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    joinRoomById: async (roomId) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: false });
      try {
        const client = await ensureClient();
        await client.joinMatchRoomById(roomId);
        set({ busy: false, playerId: client.playerId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo unir a la sala.';
        set({ busy: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    spectateRoomByCode: async (code) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: true });
      try {
        const client = await ensureClient();
        await client.spectateMatchRoomByCode(code);
        set({ busy: false, playerId: client.playerId, isSpectating: true });
        get().pushToast('info', '👁️ Entraste en modo espectador.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo espectar la sala.';
        set({ busy: false, isSpectating: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    spectateRoomById: async (roomId) => {
      set({ busy: true, error: null, chatMessages: [], isSpectating: true });
      try {
        const client = await ensureClient();
        await client.spectateMatchRoomById(roomId);
        set({ busy: false, playerId: client.playerId, isSpectating: true });
        get().pushToast('info', '👁️ Entraste en modo espectador.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo espectar la sala.';
        set({ busy: false, isSpectating: false, error: msg });
        get().pushToast('error', msg);
      }
    },

    switchTeam: (teamIndex) => getLoadedOnlineClient()?.switchTeam(teamIndex),
    toggleReady: () => getLoadedOnlineClient()?.toggleReady(),
    updateSettings: (patch) => getLoadedOnlineClient()?.updateLobbySettings(patch),
    startMatch: () => getLoadedOnlineClient()?.startMatch(),
    startTournament: () => getLoadedOnlineClient()?.startTournament(),
    cancelTournament: () => getLoadedOnlineClient()?.cancelTournament(),
    returnToLobby: () => getLoadedOnlineClient()?.returnToLobby(),
    voteRematch: () => getLoadedOnlineClient()?.voteRematch(),
    voteStayAsTeam: () => getLoadedOnlineClient()?.voteStayAsTeam(),
    voteSurrender: () => getLoadedOnlineClient()?.voteSurrender(),
    kickPlayer: (playerId) => getLoadedOnlineClient()?.kickPlayer(playerId),
    setRoomLocked: (locked) => getLoadedOnlineClient()?.setRoomLocked(locked),
    reclaimControl: () => getLoadedOnlineClient()?.reclaimControl(),

    sendChat: (text, channel = 'all') => {
      const clean = text.trim();
      if (!clean) return;
      const client = getLoadedOnlineClient();
      if (!client) return;
      if (get().lobby) client.sendMatchChat(clean, channel);
      else if (get().party) client.sendPartyChat(clean);
    },

    sendEmote: (emoteId, wx, wy) => {
      getLoadedOnlineClient()?.sendEmote(emoteId, wx, wy);
    },

    addPing: (ping) => {
      set((s) => ({ pings: [...s.pings.slice(-6), ping] }));
    },

    pruneExpiredPings: () => {
      const cutoff = Date.now() - 3500;
      set((s) => ({ pings: s.pings.filter((p) => (p.receivedAt ?? p.timestamp) > cutoff) }));
    },

    leaveOnlineSession: async () => {
      await getLoadedOnlineClient()?.leaveAll();
      set({
        party: null,
        lobby: null,
        inOnlineMatch: false,
        isSpectating: false,
        matchInit: null,
        reconnecting: false,
        lastRankingDeltas: [],
        chatMessages: [],
        partyChatMessages: [],
        pings: [],
        error: null,
      });
    },
  };
});
