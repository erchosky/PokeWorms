import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import { OnlineStoreState, StoreSet, StoreGet } from './onlineStoreTypes';

/** In-room commands, chat, emotes, map pings and leaving the online session. */
export function createRoomActions(
  set: StoreSet,
  get: StoreGet,
): Pick<OnlineStoreState, 'switchTeam' | 'toggleReady' | 'updateSettings' | 'startMatch' | 'startTournament' | 'cancelTournament' | 'returnToLobby' | 'voteRematch' | 'voteStayAsTeam' | 'voteSurrender' | 'kickPlayer' | 'setRoomLocked' | 'reclaimControl' | 'sendChat' | 'sendEmote' | 'addPing' | 'pruneExpiredPings' | 'leaveOnlineSession'> {
  return {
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
}
