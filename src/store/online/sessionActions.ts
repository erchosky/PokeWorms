import type { OnlineClientManager } from '../../net/onlineClient';
import { saveMutedPlayers } from '../../net/onlineStorage';
import { OnlineStoreState, StoreSet, StoreGet, EMPTY_FRIENDS } from './onlineStoreTypes';

export let toastSeq = 1;

/** Errors/notices/toasts, muting and reports, server URL, profile and server status. */
export function createSessionActions(
  set: StoreSet,
  get: StoreGet,
  ensureClient: () => Promise<OnlineClientManager>,
): Pick<OnlineStoreState, 'clearError' | 'clearNotice' | 'pushToast' | 'dismissToast' | 'setQueueType' | 'toggleMutePlayer' | 'reportPlayer' | 'setServerUrl' | 'updateProfile' | 'refreshServerStatus'> {
  return {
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
        if (!summary || !Array.isArray(summary.publicRooms)) {
          throw new Error('Invalid hub summary response');
        }
        set({
          serverOnline: true,
          health: summary.health ?? null,
          publicRooms: summary.publicRooms,
          leaderboard: Array.isArray(summary.leaderboard) ? summary.leaderboard : [],
          leaderboardMode: summary.leaderboardMode ?? get().leaderboardMode,
          playerId: client.playerId,
          account: summary.account ?? null,
          recentMatches: Array.isArray(summary.recentMatches) ? summary.recentMatches : [],
          friendsOverview:
            summary.friendsOverview && Array.isArray(summary.friendsOverview.incomingRequests)
              ? summary.friendsOverview
              : EMPTY_FRIENDS,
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
  };
}
