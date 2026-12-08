import { FIXED_DT } from '../../../src/engine/types';
import { balanceTelemetryStore } from '../../balanceTelemetryStore';
import { presenceRegistry } from '../../presenceRegistry';
import { roomRegistry } from '../../roomRegistry';
import { MAX_SPECTATORS, maxPerTeamFor } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';
import * as matchSys from './matchLifecycle';
import * as rankingSys from './ranking';

/**
 * Wall-clock driven fixed-step accumulator: timer jitter or a short event-loop stall no longer slows
 * (or speeds up) match time. Catch-up is capped at 4 steps per frame so a long stall can't spiral.
 */
export function onSimulationFrame(matchRoom: PokeMatchRoom, deltaMs: number): void {
  if (matchRoom.phase !== 'playing' || !matchRoom.engine) {
    matchRoom.simAccumulator = 0;
    matchRoom.stopSimulationLoop();
    return;
  }
  const dtSec =
    typeof deltaMs === 'number' && Number.isFinite(deltaMs) && deltaMs > 0
      ? Math.min(deltaMs, 250) / 1000
      : FIXED_DT;
  matchRoom.simAccumulator += dtSec;
  // Cap catch-up ticks to 2 per frame so a single 6ms spike never cascades into a 24ms multi-room freeze!
  let steps = 0;
  while (matchRoom.simAccumulator >= FIXED_DT - 1e-6 && steps < 2) {
    matchRoom.simAccumulator -= FIXED_DT;
    steps++;
    onSimulationTick(matchRoom);
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) {
      matchRoom.simAccumulator = 0;
      matchRoom.stopSimulationLoop();
      return;
    }
  }
  if (steps >= 2) {
    matchRoom.simAccumulator = Math.min(matchRoom.simAccumulator, FIXED_DT * 1.5);
  }
}

export function onSimulationTick(matchRoom: PokeMatchRoom): void {
  // Skip simulation work completely while waiting in lobby / finished!
  if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;

  const t0 = performance.now();
  try {
    matchRoom.simTick += 1;

    // Always simulate at exact deterministic FIXED_DT (never skip 20Hz delta ticks or alter physics!)
    matchRoom.engine.fixedStep(FIXED_DT, true);

    const prevPhase = matchRoom.lastBroadcastPhase;
    const curPhase = matchRoom.engine.turnMachine.phase;
    const phaseChanged = curPhase !== matchRoom.lastBroadcastPhase;
    if (phaseChanged) {
      matchRoom.lastBroadcastPhase = curPhase;
      const curTurn = matchRoom.engine.turnMachine.turnCount;
      if (curPhase === 'PLAYER_CONTROL' && curTurn !== matchRoom.lastTrackedTurnNumber) {
        matchRoom.lastTrackedTurnNumber = curTurn;
        const activeW = matchRoom.engine.getActiveWorm();
        matchRoom.lastTurnOwnerPlayerId =
          activeW && !activeW.botControlled ? activeW.ownerPlayerId : undefined;
        if (activeW?.botControlled && activeW.ownerPlayerId) {
          matchRoom.cpuCoveredPlayerIds.add(activeW.ownerPlayerId);
        }
        matchRoom.turnHadHumanInput = false;
      } else if (
        prevPhase === 'PLAYER_CONTROL' &&
        curPhase === 'SETTLING' &&
        matchRoom.lastTurnOwnerPlayerId &&
        !matchRoom.turnHadHumanInput
      ) {
        const afkId = matchRoom.lastTurnOwnerPlayerId;
        const p = matchRoom.players.get(afkId);
        if (p && p.connected) {
          const strikes = (matchRoom.afkTimeouts.get(afkId) ?? 0) + 1;
          matchRoom.afkTimeouts.set(afkId, strikes);
          if (strikes === 1) {
            lobbySys.pushChat(matchRoom,
              undefined,
              'Sistema',
              -1,
              `⚠️ Aviso AFK para ${p.name}: si agotas otro turno sin actuar, un bot tomará el control.`,
              true,
            );
          } else if (strikes >= 2) {
            matchRoom.afkTakenOverIds.add(afkId);
            matchRoom.engine.setPlayerBotOverride(afkId, true);
            // Do NOT apply immediate -24 ELO here: if the player reclaims control before match end, no penalty!
            lobbySys.pushChat(matchRoom,
              undefined,
              'Sistema',
              -1,
              `🤖 ${p.name} estuvo AFK 2 turnos seguidos: la IA toma el control (pulsa cualquier tecla para retomarlo).`,
              true,
            );
          }
        }
      }
    }

    if (curPhase === 'MATCH_OVER') {
      const finalEvents = matchRoom.pendingEvents;
      matchRoom.pendingEvents = [];
      const finalCarves = matchRoom.pendingCarves;
      matchRoom.pendingCarves = [];
      if (finalCarves.length > 0) {
        for (const op of finalCarves) {
          if (op.kind === 'circle') {
            matchRoom.broadcast('terrain_carved', {
              cx: op.cx,
              cy: op.cy,
              radius: op.radius,
              v: matchRoom.engine.terrainVersion,
            });
          } else if (op.kind === 'beam') {
            matchRoom.broadcast('terrain_beam_carved', {
              x0: op.x0,
              y0: op.y0,
              x1: op.x1,
              y1: op.y1,
              radius: op.radius,
              v: matchRoom.engine.terrainVersion,
            });
          }
        }
      }
      if (finalEvents.length > 0) {
        matchRoom.broadcast('engine_events', finalEvents);
      }
      lobbySys.clearSurrenderTimers(matchRoom);
      matchRoom.phase = 'finished';
      matchRoom.autoDispose = true;
      // Authoritatively record online match balance telemetry ONCE on the server!
      balanceTelemetryStore.recordFromMatchSummary(matchRoom.engine.matchSummary);

      if (matchRoom.tournament.isActive() && matchRoom.engine.matchSummary) {
        const curMatch = matchRoom.tournament.getCurrentMatch();
        let winnerId: string | null = null;
        let tieReason = '';
        const pA = curMatch?.playerAId ? matchRoom.players.get(curMatch.playerAId) : undefined;
        const pB = curMatch?.playerBId ? matchRoom.players.get(curMatch.playerBId) : undefined;
        const aConnected = Boolean(pA?.connected);
        const bConnected = Boolean(pB?.connected);

        if (matchRoom.engine.matchSummary.isDraw) {
          // Deterministic tiebreaker so tournament brackets NEVER deadlock indefinitely on draws!
          const sA = matchRoom.engine.matchSummary.teamStats.find((t) => t.teamId === 'team_1');
          const sB = matchRoom.engine.matchSummary.teamStats.find((t) => t.teamId === 'team_2');
          const dmgA = sA?.totalDamageDealt ?? 0;
          const dmgB = sB?.totalDamageDealt ?? 0;
          if (aConnected && !bConnected && curMatch?.playerAId) {
            winnerId = curMatch.playerAId;
            tieReason = 'por conexión activa';
          } else if (!aConnected && bConnected && curMatch?.playerBId) {
            winnerId = curMatch.playerBId;
            tieReason = 'por conexión activa';
          } else if (dmgA !== dmgB && curMatch) {
            winnerId = dmgA > dmgB ? curMatch.playerAId : curMatch.playerBId;
            tieReason = `por mayor daño (${Math.max(dmgA, dmgB)} vs ${Math.min(dmgA, dmgB)})`;
          } else if (curMatch?.playerAId) {
            winnerId = curMatch.playerAId;
            tieReason = 'por mejor cabeza de serie';
          }
        } else {
          const winIdx = matchRoom.engine.matchSummary.winnerTeamId === 'team_1' ? 0 : 1;
          const rawWinnerId = winIdx === 0 ? curMatch?.playerAId : curMatch?.playerBId;
          const otherId = winIdx === 0 ? curMatch?.playerBId : curMatch?.playerAId;
          const rawWinnerConnected = winIdx === 0 ? aConnected : bConnected;
          const otherConnected = winIdx === 0 ? bConnected : aConnected;
          // Never allow an absent/disconnected player to advance via CPU victory!
          if (!rawWinnerConnected && otherConnected && otherId) {
            winnerId = otherId;
            tieReason = 'por desconexión del rival (CPU no clasifica)';
          } else {
            winnerId = rawWinnerId ?? null;
          }
        }

        if (winnerId) {
          if (tieReason) {
            const wName =
              winnerId === curMatch?.playerAId ? curMatch?.playerAName : curMatch?.playerBName;
            lobbySys.pushChat(matchRoom,
              undefined,
              'Sistema',
              -1,
              `🏆 Desempate del torneo: ${wName ?? 'Ganador'} avanza ${tieReason}.`,
              true,
            );
          }
          const nextBracket = matchRoom.tournament.recordWinner(winnerId);
          if (nextBracket?.championName) {
            lobbySys.pushChat(matchRoom,
              undefined,
              'Sistema',
              -1,
              `🏆 ¡${nextBracket.championName} se corona CAMPEÓN DEL TORNEO!`,
              true,
            );
            const prev = matchRoom.tournament.getPreviousRoomSettings();
            if (prev) {
              matchRoom.settings.mode = prev.mode;
              matchRoom.settings.fillWithBots = prev.fillWithBots;
              matchRoom.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
            }
          } else {
            const nextMatch = matchRoom.tournament.getCurrentMatch();
            if (nextMatch) {
              lobbySys.pushChat(matchRoom,
                undefined,
                'Sistema',
                -1,
                `🏆 Siguiente cruce del torneo: ${nextMatch.playerAName ?? '?'} vs ${nextMatch.playerBName ?? '?'}.`,
                true,
              );
            }
          }
        }
      }
      presenceRegistry.clearActiveMatchesForRoom(matchRoom.roomId);
      matchSys.broadcastFullSnapshot(matchRoom);
      lobbySys.syncRegistry(matchRoom);
      lobbySys.broadcastLobbyState(matchRoom);
      // Defer synchronous SQLite ranking write safely with try/catch so errors never crash the process!
      const finishedEngine = matchRoom.engine;
      setImmediate(() => {
        try {
          rankingSys.recordMatchRanking(matchRoom, finishedEngine);
          if (matchRoom.lastRankingDeltas.length > 0) {
            matchRoom.broadcast('ranking_update', matchRoom.lastRankingDeltas);
          }
        } catch (err) {
          console.error(`[PokeMatchRoom ${matchRoom.roomId}] recordMatchRanking error:`, err);
        }
      });
      // Release heavy 2.6MB terrain & engine memory after victory screen has settled!
      matchRoom.finishedEngineCleanupTimer = setTimeout(() => {
        matchRoom.finishedEngineCleanupTimer = null;
        if (matchRoom.phase === 'finished') {
          matchRoom.engine = null;
          matchRoom.carveHistory = [];
        }
      }, 8_000);
      return;
    }

    // Consistent 20Hz cadence (avoid mid-cadence phase-change deltas that reset client interpolation!)
    // Bundle events + terrain carves + state delta in ONE single WS frame!
    if (matchRoom.simTick % 3 === 0) {
      matchSys.broadcastDeltaSnapshot(matchRoom);
    }

    // Broadcast lightweight ping table every ~3s during match
    matchRoom.pingBroadcastCounter++;
    if (matchRoom.pingBroadcastCounter >= 180) {
      matchRoom.pingBroadcastCounter = 0;
      const pings: Record<string, number> = {};
      for (const p of matchRoom.players.values()) {
        if (p.connected && p.pingMs !== undefined) {
          pings[p.playerId] = p.pingMs;
        }
      }
      matchRoom.broadcast('pings_update', pings);
    }
  } finally {
    roomRegistry.recordTickDuration(performance.now() - t0);
  }
}
