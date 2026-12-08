import { GameEngine } from '../../../src/engine/GameEngine';
import { LobbyPlayerInfo, OnlineTeamSide } from '../../../src/net/protocol';
import { isQueueMode } from '../../../src/net/onlineTeams';
import { accountStore, RankedParticipantInput } from '../../storage/AccountStore';
import type { PokeMatchRoom } from '../PokeMatchRoom';

export function recordMatchRanking(
  matchRoom: PokeMatchRoom,
  eng: GameEngine | null = matchRoom.engine,
): void {
  // STRICT RANKED RULE: ONLY matched Ranked matches with NO bots and real humans on both teams affect ELO!
  // Ranked only exists for the two-sided queue modes (custom rooms are never ranked)
  const mode = matchRoom.settings.mode;
  if (!matchRoom.isRankedMatch || matchRoom.matchHadBots || !isQueueMode(mode)) {
    matchRoom.lastRankingDeltas = [];
    return;
  }
  if (!eng || !eng.matchSummary) return;
  const summary = eng.matchSummary;
  const winnerTeamIndex: OnlineTeamSide | null = summary.isDraw
    ? null
    : summary.winnerTeamId === 'team_1'
      ? 0
      : summary.winnerTeamId === 'team_2'
        ? 1
        : null;

  const activeParticipants: LobbyPlayerInfo[] = [];
  let hasTeam0 = false;
  let hasTeam1 = false;
  for (const p of matchRoom.players.values()) {
    if (!matchRoom.participatingPlayerIds.has(p.playerId)) continue;
    activeParticipants.push(p);
    if (p.teamIndex === 0) hasTeam0 = true;
    else hasTeam1 = true;
  }
  if (!hasTeam0 || !hasTeam1) {
    matchRoom.lastRankingDeltas = [];
    return;
  }

  const durationSec = matchRoom.matchStartedAt
    ? Math.max(0, (Date.now() - matchRoom.matchStartedAt) / 1000)
    : 0;
  const totalTurns = eng.turnMachine.turnCount;

  let totalDamageAll = 0;
  for (const p of activeParticipants) {
    totalDamageAll += summary.playerStats?.[p.playerId]?.damageDealt ?? 0;
  }

  // Anti-ELO-farming via early surrender: without real combat (>= 40 total damage, >= 45s, >= 3 turns)
  // nobody may GAIN ELO, but the surrendering team still takes a normal loss so surrendering is
  // never a free way to dodge a match that is going badly.
  const earlySurrender =
    matchRoom.endedBySurrender && (totalDamageAll < 40 || durationSec < 45 || totalTurns < 3);

  // If the CPU played turns for a human on exactly one side and that side won, the other side
  // effectively lost (partly) to a bot: they must not lose ELO for it.
  let coveredTeam0 = false;
  let coveredTeam1 = false;
  for (const p of activeParticipants) {
    if (!matchRoom.cpuCoveredPlayerIds.has(p.playerId)) continue;
    if (p.teamIndex === 0) coveredTeam0 = true;
    else coveredTeam1 = true;
  }
  if (!summary.isDraw && winnerTeamIndex !== null && coveredTeam0 !== coveredTeam1) {
    const coveredSide: OnlineTeamSide = coveredTeam0 ? 0 : 1;
    if (winnerTeamIndex === coveredSide) {
      // Prevent ELO inflation from disconnecting a turn to let CPU play: void ELO change when winner had CPU assist!
      matchRoom.lastRankingDeltas = [];
      return;
    }
  }

  const now = Date.now();
  const participants: RankedParticipantInput[] = activeParticipants.map((p) => {
    const exact = summary.playerStats?.[p.playerId];
    let abandoned = matchRoom.abandonedPlayerIds.has(p.playerId);
    let excluded = false;
    // Only penalize AFK if STILL AFK at match end, or disconnected for >= 45s (never punish a 2s blip!)
    const droppedAt = matchRoom.disconnectedAtByPlayerId.get(p.playerId);
    const longDisconnect = !p.connected && droppedAt !== undefined && now - droppedAt >= 45_000;
    const stillAfk = matchRoom.afkTakenOverIds.has(p.playerId);
    if (!abandoned && (longDisconnect || stillAfk)) {
      if (!summary.isDraw && winnerTeamIndex === p.teamIndex) {
        // Their team still won (with CPU cover): no penalty, but no win credit either.
        excluded = true;
      } else if (totalTurns >= 3 && durationSec >= 30) {
        matchRoom.abandonedPlayerIds.add(p.playerId);
        accountStore.applyAbandonPenalty(p.playerId, mode);
        abandoned = true;
      }
    }
    return {
      playerId: p.playerId,
      displayName: p.name,
      teamIndex: (p.teamIndex === 1 ? 1 : 0) as OnlineTeamSide,
      damageDealt: exact?.damageDealt ?? 0,
      kos: exact?.kos ?? 0,
      abandoned,
      excluded,
    };
  });

  if (earlySurrender) {
    const surrendered = matchRoom.surrenderedTeamIndex;
    if (surrendered === null) {
      matchRoom.lastRankingDeltas = [];
      return;
    }
    matchRoom.lastRankingDeltas = accountStore.recordRankedMatch(
      mode,
      participants,
      surrendered === 0 ? 1 : 0,
      false,
      { totalTurns, durationSec, lossesOnly: true },
    );
    return;
  }

  matchRoom.lastRankingDeltas = accountStore.recordRankedMatch(
    mode,
    participants,
    winnerTeamIndex,
    summary.isDraw,
    {
      totalTurns,
      durationSec,
    },
  );
}
