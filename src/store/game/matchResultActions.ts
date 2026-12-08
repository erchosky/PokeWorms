import { recordMissionMatchResult } from '../../data/missions';
import { getSkinById } from '../../data/pokemonSkins';
import { applyMatchProgression, loadTrainerProfile } from '../../data/progression';
import { clearLocalMatch } from '../../engine/MatchPersistence';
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
      clearLocalMatch();
      const cfg = get().activeMatchConfig;
      // In online matches (localPlayerId provided), ONLY match teams containing localPlayerId.
      // Spectators & non-duelist tournament observers have NO team and MUST NOT earn Red Team XP/wins!
      const isOnlineSession = typeof localPlayerId === 'string' && localPlayerId.length > 0;
      const humanTeam = isOnlineSession
        ? cfg?.teams.find((t) => t.members.some((m) => m.ownerPlayerId === localPlayerId))
        : (cfg?.teams.find((t) => t.controller === 'human') ?? cfg?.teams[0]);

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
        const humanDmg =
          summary.teamStats.find((ts) => ts.teamId === humanTeam.id)?.totalDamageDealt ?? 0;

        const missionOutcome = recordMissionMatchResult({
          won,
          playerTypes,
          combosTriggered: summary.combosTriggered ?? 0,
          enemiesDrowned: enemyDrownings,
          wormsEvolved: summary.wormsEvolved ?? 0,
          isDailyChallenge: summary.isDailyChallenge ?? cfg?.isDailyChallenge,
          dailyDateKey: summary.dailyDateKey ?? cfg?.dailyDateKey,
          turnsPlayed: summary.totalTurns,
          totalDamage: humanDmg,
          biome: cfg?.biome,
          topography: cfg?.topography,
          seed: cfg?.seed,
        });

        if (missionOutcome.dailyScore !== undefined) {
          enrichedSummary = { ...summary, dailyScore: missionOutcome.dailyScore };
        }
        newlyCompleted = missionOutcome.newlyCompleted;

        progressionReward = applyMatchProgression({
          summary: enrichedSummary,
          humanTeamId: humanTeam.id,
          humanInitialWormCount: humanTeam.members.length,
          config: cfg,
          isOnline: isOnlineSession,
        });

        // Play tailored outcome sting + Spanish narrator + progression chimes!
        const outcome = enrichedSummary.isDraw
          ? 'draw'
          : enrichedSummary.winnerTeamId === humanTeam.id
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
      }

      set({
        lastSummary: enrichedSummary,
        lastProgressionReward: progressionReward,
        trainerProfile: progressionReward?.profile ?? loadTrainerProfile(),
        recentlyCompletedMissions: newlyCompleted,
        screen: 'victory',
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      });
    },
  };
}
