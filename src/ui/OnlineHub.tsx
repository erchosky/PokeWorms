import { useMenuGamepadNav } from './useMenuGamepadNav';
import { useEffect } from 'react';
import { useOnlineStore } from '../store/useOnlineStore';
import { MatchLobbyView } from './online/hub/MatchLobbyView';
import { PartyQueueView } from './online/hub/PartyQueueView';
import { OnlineHubHomeView } from './online/hub/OnlineHubHomeView';

// ==================== ROOT ONLINE HUB SHELL ====================

export function OnlineHub() {
  useMenuGamepadNav(true);
  const hasLobby = useOnlineStore((s) => Boolean(s.lobby));
  const hasParty = useOnlineStore((s) => Boolean(s.party));
  const refreshServerStatus = useOnlineStore((s) => s.refreshServerStatus);

  // Single combined /api/hub-summary poll every 10s (replaces 5-6 separate polls every 4.5s!)
  useEffect(() => {
    void refreshServerStatus();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const st = useOnlineStore.getState();
      if (!st.lobby && !st.party) {
        void st.refreshServerStatus();
      } else if (st.account) {
        void st.refreshFriends();
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshServerStatus]);

  if (hasLobby) return <MatchLobbyView />;
  if (hasParty) return <PartyQueueView />;
  return <OnlineHubHomeView />;
}
