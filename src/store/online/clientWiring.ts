import { soundEngine } from '../../audio/SoundEngine';
import { getOnlineClient } from '../../net/onlineRuntime';
import type { OnlineClientManager } from '../../net/onlineClient';
import { useGameStore } from '../useGameStore';
import { StoreSet, StoreGet } from './onlineStoreTypes';

export let clientWired = false;

/** Lazily loads the online client once and wires its lifecycle events into the store. */
export function createEnsureClient(set: StoreSet, get: StoreGet): () => Promise<OnlineClientManager> {
  return async (): Promise<OnlineClientManager> => {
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
          // A match already under way (reload / rejoin) is not a new rival found
          if ((payload.snapshot.elapsedTime ?? 0) <= 6) soundEngine.playOnline('match_found');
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
}
