import { create } from 'zustand';
import { getDefaultServerUrl, loadMutedPlayers, loadSavedOnlineProfile } from '../net/onlineStorage';
import { OnlineStoreState, EMPTY_FRIENDS } from './online/onlineStoreTypes';
import { createEnsureClient } from './online/clientWiring';
import { createSessionActions } from './online/sessionActions';
import { createAccountActions } from './online/accountActions';
import { createSocialActions } from './online/socialActions';
import { createMatchmakingActions } from './online/matchmakingActions';
import { createRoomActions } from './online/roomActions';
export type { ToastItem } from './online/onlineStoreTypes';

const initialProfile = loadSavedOnlineProfile();

export const useOnlineStore = create<OnlineStoreState>((set, get) => {
  const ensureClient = createEnsureClient(set, get);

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

    ...createSessionActions(set, get, ensureClient),

    ...createAccountActions(set, get, ensureClient),

    ...createSocialActions(set, get, ensureClient),

    ...createMatchmakingActions(set, get, ensureClient),

    ...createRoomActions(set, get),
  };
});
