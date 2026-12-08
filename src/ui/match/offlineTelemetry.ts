import { MatchConfig, MatchSummary } from '../../engine/types';
import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import { useOnlineStore } from '../../store/useOnlineStore';

/**
 * Reports an offline match's weapon/creature balance stats and the player's activity to the server.
 * Online matches are recorded authoritatively by the server, so this only runs for offline play
 * (never tutorial/demo) and only with a registered account.
 */
export function reportOfflineMatchTelemetry(summary: MatchSummary, activeMatchConfig: MatchConfig): void {
  if (
    !useOnlineStore.getState().inOnlineMatch &&
    useOnlineStore.getState().account &&
    !activeMatchConfig.tutorial &&
    !activeMatchConfig.demoMode
  ) {
    const client = getLoadedOnlineClient();
    if (client) {
      const weapons: Record<string, { shots: number; totalDamage: number; kos: number }> = {};
      for (const [wid, st] of Object.entries(summary.weaponTelemetry ?? {})) {
        if (st) weapons[wid] = { shots: st.uses, totalDamage: st.totalDamage, kos: st.kos };
      }
      const skins: Record<string, { picks: number; wins: number; kos: number }> = {};
      for (const [sid, st] of Object.entries(summary.skinTelemetry ?? {})) {
        const prev = skins[sid] ?? { picks: 0, wins: 0, kos: 0 };
        skins[sid] = { picks: prev.picks + 1, wins: prev.wins + (st.won ? 1 : 0), kos: prev.kos + st.kos };
      }
      const humanTeam = activeMatchConfig.teams.find((t) => t.controller === 'human');
      const humanStat = summary.teamStats.find((t) => t.teamId === humanTeam?.id);
      const humanCount = activeMatchConfig.teams.filter((t) => t.controller === 'human').length;
      const cpu = activeMatchConfig.teams.find((t) => t.controller !== 'human');
      const activity = humanTeam
        ? {
            mode: activeMatchConfig.isDailyChallenge
              ? 'daily'
              : humanCount >= 2
                ? 'local_multiplayer'
                : 'vs_cpu',
            outcome: (summary.isDraw
              ? 'draw'
              : summary.winnerTeamId === humanTeam.id
                ? 'win'
                : 'loss') as 'win' | 'loss' | 'draw',
            turns: summary.totalTurns,
            damage: Math.round(humanStat?.totalDamageDealt ?? 0),
            kos: humanStat?.kos ?? 0,
            biome: activeMatchConfig.biome,
            team: humanTeam.members.map((m) => m.skinId),
            opponent: humanCount >= 2 ? 'local' : cpu?.controller,
          }
        : undefined;
      void client.reportBalanceTelemetry({ weapons, skins, activity });
    }
  }
}
