import { recordMissionMatchResult } from '../../data/missions';
import { recordNemesisMatch } from '../../data/nemesis';
import { getSkinById } from '../../data/pokemonSkins';
import { applyMatchProgression, loadTrainerProfile } from '../../data/progression';
import { clearLocalMatch, usesLocalSave } from '../../engine/MatchPersistence';
import { saveBalanceTelemetry } from '../../engine/MatchStats';
import { MatchSummary } from '../../engine/types';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreSet, StoreGet } from './gameStoreTypes';

/** Match end: progression, missions, achievements, telemetry and the victory screen. */
export function createMatchResultActions(
  set: StoreSet,
  get: StoreGet,
): Pick<GameStoreState, 'finishMatch'> {
  return {
    finishMatch: (summary, localPlayerId) => {
      const cfg = get().activeMatchConfig;
      // In online matches (localPlayerId provided), ONLY match teams containing localPlayerId.
      // Spectators & non-duelist tournament observers have NO team and MUST NOT earn Red Team XP/wins!
      const isOnlineSession = typeof localPlayerId === 'string';
      if (cfg && usesLocalSave(cfg, isOnlineSession)) clearLocalMatch();
      // Offline: the first human team. None at all = spectator mode (CPU vs CPU): nobody earns anything,
      // otherwise watching two CPUs would farm wins, XP and achievement Poké-Worms.
      const humanTeam = isOnlineSession
        ? cfg?.teams.find((t) => t.members.some((m) => localPlayerId && m.ownerPlayerId === localPlayerId))
        : cfg?.teams.find((t) => t.controller === 'human');
      // Same-device multiplayer: no single player owns the result (see applyMatchProgression)
      const isFriendly = !isOnlineSession && (cfg?.teams.filter((t) => t.controller === 'human').length ?? 0) >= 2;

      saveBalanceTelemetry(summary);

      let enrichedSummary: MatchSummary = summary;
      let newlyCompleted: ReturnType<typeof recordMissionMatchResult>['newlyCompleted'] = [];
      let progressionReward: ReturnType<typeof applyMatchProgression> | null = null;

      if (humanTeam && !cfg?.tutorial && !cfg?.demoMode) {
        const won = !summary.isDraw && summary.winnerTeamId === humanTeam.id;
        const playerTypes = humanTeam.members.map((m) => getSkinById(m.skinId).type);
        const enemyDrownings = summary.teamStats
          .filter((ts) => ts.teamId !== humanTeam.id)
          .reduce((acc, ts) => acc + ts.drownings, 0);
        const humanStat = summary.teamStats.find((ts) => ts.teamId === humanTeam.id);
        const humanDmg = humanStat?.totalDamageDealt ?? 0;
        const humanWorms = (summary.wormStats ?? []).filter((w) =>
          isOnlineSession ? w.ownerPlayerId === localPlayerId : w.teamId === humanTeam.id,
        );

        const missionOutcome: ReturnType<typeof recordMissionMatchResult> = isFriendly
          ? { newlyCompleted: [] }
          : recordMissionMatchResult({
              won,
              playerTypes,
              combosTriggered: summary.combosTriggered ?? 0,
              enemiesDrowned: enemyDrownings,
              isDailyChallenge: summary.isDailyChallenge ?? cfg?.isDailyChallenge,
              dailyDateKey: summary.dailyDateKey ?? cfg?.dailyDateKey,
              turnsPlayed: summary.totalTurns,
              totalDamage: humanDmg,
              kos: humanStat?.kos ?? 0,
              superEffectiveHits: humanStat?.superEffectiveHits ?? 0,
              signaturesUsed: humanWorms.filter((w) => w.signatureUsed).length,
              distinctWeapons: Object.values(summary.teamWeaponUses?.[humanTeam.id] ?? {}).filter((n) => (n ?? 0) > 0).length,
              biome: cfg?.biome,
              topography: cfg?.topography,
              seed: cfg?.seed,
              mutatorId: cfg?.dailyMutatorId,
            });

        if (missionOutcome.dailyScore !== undefined) {
          enrichedSummary = { ...summary, dailyScore: missionOutcome.dailyScore, dailyStreak: missionOutcome.dailyStreak };
          // Signed-in players also post the score to today's server leaderboard (fire and forget)
          const dateKey = summary.dailyDateKey ?? cfg?.dailyDateKey;
          if (dateKey && !isOnlineSession) {
            const score = missionOutcome.dailyScore;
            void import('../../net/dailyLeaderboard').then((m) =>
              m.submitDailyScore({ dateKey, score, won, turns: summary.totalTurns, mutatorId: cfg?.dailyMutatorId }),
            );
          }
        }
        newlyCompleted = missionOutcome.newlyCompleted;

        // Nemesis: who knocked you out, and revenge on the one that stood before this match
        if (!isFriendly && summary.koLog && summary.koLog.length > 0) {
          const nem = recordNemesisMatch(summary.koLog, (teamId, owner) =>
            isOnlineSession ? Boolean(owner && owner === localPlayerId) : teamId === humanTeam.id,
          );
          if (nem.revengeKos > 0) enrichedSummary = { ...enrichedSummary, nemesisRevenge: nem.revengeKos };
        }

        progressionReward = applyMatchProgression({
          summary: enrichedSummary,
          humanTeamId: humanTeam.id,
          humanInitialWormCount: humanTeam.members.length,
          config: cfg,
          isOnline: isOnlineSession,
          localPlayerId,
        });

        // Play tailored outcome sting + Spanish narrator + progression chimes!
        const outcome = enrichedSummary.isDraw
          ? 'draw'
          : isFriendly || enrichedSummary.winnerTeamId === humanTeam.id
            ? 'victory'
            : 'defeat';
        soundEngine.playMatchOutcome(outcome);
        if (progressionReward.leveledUp) {
          window.setTimeout(() => soundEngine.playLevelUp(), 1600);
        } else if (progressionReward.newlyUnlockedSkins.length > 0) {
          window.setTimeout(() => soundEngine.playCreatureUnlock(), 1600);
        } else if (enrichedSummary.isDailyChallenge && outcome === 'victory') {
          window.setTimeout(() => soundEngine.playDailyDone(), 1600);
        }
      } else if (!humanTeam && !isOnlineSession && !cfg?.tutorial && !cfg?.demoMode) {
        // Spectator mode: someone still won, celebrate it (no progression)
        soundEngine.playMatchOutcome(summary.isDraw ? 'draw' : 'victory');
      }

      set({
        lastSummary: enrichedSummary,
        lastProgressionReward: progressionReward,
        trainerProfile: progressionReward?.profile ?? loadTrainerProfile(),
        recentlyCompletedMissions: newlyCompleted,
        localSaveRevision: get().localSaveRevision + 1,
        screen: 'victory',
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      });
    },
  };
}
