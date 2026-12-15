import { Client } from '@colyseus/core';
import { GameEngine } from '../../../src/engine/GameEngine';
import { warmUpTerrainCode } from '../../../src/engine/terrain/warmUpTerrain';
import { MatchConfig } from '../../../src/engine/types';
import { MatchInitPayload } from '../../../src/net/protocol';
import { balanceTelemetryStore } from '../../balanceTelemetryStore';
import { presenceRegistry } from '../../presenceRegistry';
import { roomRegistry } from '../../roomRegistry';
import { MAX_SPECTATORS, maxPlayersFor, randomSeed } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';
import * as rankingSys from './ranking';
import { buildMatchTeams } from './teams';

/** The finished engine (terrain mask ~2.6 MB) is released once the victory screen has settled. */
const FINISHED_ENGINE_RELEASE_MS = 8_000;

// ==================== AUTHORITATIVE MATCH LIFECYCLE ====================
export function buildMatchConfig(matchRoom: PokeMatchRoom): MatchConfig {
  // Prune ghost players from previous matches before launching a rematch!
  lobbySys.pruneDisconnectedPlayers(matchRoom);
  const built = buildMatchTeams({
    mode: matchRoom.settings.mode,
    players: Array.from(matchRoom.players.values()).filter((p) => p.connected),
    settings: matchRoom.settings,
    duel: matchRoom.tournament.isActive() ? matchRoom.tournament.getCurrentMatch() : null,
  });
  matchRoom.matchHadBots = built.hadBots;

  return {
    teams: built.teams,
    biome: matchRoom.settings.biome,
    topography: matchRoom.settings.topography,
    seed: matchRoom.settings.mapSeed ?? randomSeed(),
    turnTime: matchRoom.settings.turnTime,
    suddenDeathTurn: matchRoom.settings.suddenDeathTurn,
    crateFrequency: matchRoom.settings.crateFrequency,
    scheme: matchRoom.settings.scheme,
    normalizeStats: matchRoom.isRankedMatch,
    disableRng: matchRoom.isRankedMatch && matchRoom.settings.scheme === 'competitive',
    chessClockEnabled: Boolean(matchRoom.settings.chessClockEnabled),
    chessClockSeconds: matchRoom.settings.chessClockSeconds ?? 180,
    chessClockIncrement: matchRoom.settings.chessClockIncrement ?? 8,
    legendaryEventEnabled: matchRoom.settings.legendaryEventEnabled !== false,
    // Short launch guide while charging in Casual and private rooms, never in Ranked
    aimAssistArc: !matchRoom.isRankedMatch,
  };
}

export function launchAuthoritativeMatch(matchRoom: PokeMatchRoom): void {
  if (roomRegistry.isDraining()) {
    matchRoom.phase = 'lobby';
    matchRoom.broadcast('room_error', {
      message: 'El servidor se está reiniciando: espera un momento y vuelve a intentarlo.',
    });
    lobbySys.broadcastLobbyState(matchRoom);
    return;
  }
  if (matchRoom.finishedEngineCleanupTimer) {
    clearTimeout(matchRoom.finishedEngineCleanupTimer);
    matchRoom.finishedEngineCleanupTimer = null;
  }
  lobbySys.clearSurrenderTimers(matchRoom);
  matchRoom.endedBySurrender = false;
  matchRoom.surrenderedTeamIndex = null;
  matchRoom.matchExceptionCount = 0;
  matchRoom.cpuCoveredPlayerIds.clear();
  presenceRegistry.revokeInvitesForCode(matchRoom.settings.roomCode);
  // Resolve absent tournament players cleanly (with 15s reconnect grace window + clear announcements!)
  if (matchRoom.tournament.isActive()) {
    const nowMs = Date.now();
    let cur = matchRoom.tournament.getCurrentMatch();
    while (cur && matchRoom.tournament.isActive()) {
      const pA = cur.playerAId ? matchRoom.players.get(cur.playerAId) : undefined;
      const pB = cur.playerBId ? matchRoom.players.get(cur.playerBId) : undefined;
      const aOk = Boolean(pA && pA.connected);
      const bOk = Boolean(pB && pB.connected);
      if (aOk && bOk) break;

      // Reconnect grace window: if a duelist dropped < 15s ago, pause launch instead of instant forfeit!
      const aRecentDrop = !aOk && cur.playerAId && nowMs - (matchRoom.disconnectedAtByPlayerId.get(cur.playerAId) ?? 0) < 15_000;
      const bRecentDrop = !bOk && cur.playerBId && nowMs - (matchRoom.disconnectedAtByPlayerId.get(cur.playerBId) ?? 0) < 15_000;
      if (aRecentDrop || bRecentDrop) {
        const missingName = aRecentDrop ? (cur.playerAName ?? 'Jugador A') : (cur.playerBName ?? 'Jugador B');
        lobbySys.pushChat(matchRoom,
          undefined,
          'Sistema',
          -1,
          `⏳ Esperando reconexión de ${missingName} (15s de margen antes de incomparecencia)...`,
          true,
        );
        matchRoom.phase = 'lobby';
        lobbySys.broadcastLobbyState(matchRoom);
        return;
      }

      if (aOk && !bOk && cur.playerAId) {
        lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1, `🏆 ${cur.playerBName ?? 'Rival'} está ausente — ${cur.playerAName} avanza por incomparecencia.`, true);
        matchRoom.tournament.recordWinner(cur.playerAId);
      } else if (!aOk && bOk && cur.playerBId) {
        lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1, `🏆 ${cur.playerAName ?? 'Rival'} está ausente — ${cur.playerBName} avanza por incomparecencia.`, true);
        matchRoom.tournament.recordWinner(cur.playerBId);
      } else {
        lobbySys.pushChat(matchRoom,
          undefined,
          'Sistema',
          -1,
          `🏆 Ambos jugadores del cruce (${cur.playerAName ?? '?'} vs ${cur.playerBName ?? '?'}) están ausentes — el torneo se cancela.`,
          true,
        );
        matchRoom.tournament.reset();
        break;
      }
      cur = matchRoom.tournament.getCurrentMatch();
    }
    if (!matchRoom.tournament.isActive()) {
      const snap = matchRoom.tournament.getSnapshot();
      if (snap?.championName) {
        lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1, `🏆 ¡${snap.championName} gana el torneo!`, true);
      }
      const prev = matchRoom.tournament.getPreviousRoomSettings();
      if (prev) {
        matchRoom.settings.mode = prev.mode;
        matchRoom.settings.fillWithBots = prev.fillWithBots;
        matchRoom.maxClients = maxPlayersFor(prev.mode) + MAX_SPECTATORS;
      }
      lobbySys.broadcastLobbyState(matchRoom);
      return;
    }
  }

  const config = buildMatchConfig(matchRoom);
  matchRoom.net.reset();
  matchRoom.lastRankingDeltas = [];
  matchRoom.simTick = 0;
  matchRoom.simAccumulator = 0;
  matchRoom.phase = 'playing';
  matchRoom.autoDispose = false;
  matchRoom.afk.reset();
  matchRoom.disconnectedAtByPlayerId.clear();

  matchRoom.participatingPlayerIds.clear();
  const activeDuel = matchRoom.tournament.isActive() ? matchRoom.tournament.getCurrentMatch() : null;
  for (const p of matchRoom.players.values()) {
    if (!p.connected) continue;
    if (activeDuel && p.playerId !== activeDuel.playerAId && p.playerId !== activeDuel.playerBId) continue;
    matchRoom.participatingPlayerIds.add(p.playerId);
  }

  // Any match that started with bots is strictly Casual (never changes ELO!)
  if (matchRoom.matchHadBots) {
    matchRoom.isRankedMatch = false;
  }

  matchRoom.engine = new GameEngine(config, matchRoom.net.engineListeners());
  // Compile the terrain-breaking code for this exact map now (a few ms, once per match) rather
  // than inside the tick of its first blast, which every room on the process would feel.
  warmUpTerrainCode(matchRoom.engine.terrain);

  for (const p of matchRoom.players.values()) {
    if (!matchRoom.participatingPlayerIds.has(p.playerId)) continue;
    presenceRegistry.setActiveMatch(p.playerId, {
      roomId: matchRoom.roomId,
      roomCode: matchRoom.settings.roomCode,
      mode: matchRoom.settings.mode,
      teamIndex: p.teamIndex,
      aiCovering: !p.connected,
    });
  }

  matchRoom.lastBroadcastPhase = matchRoom.engine.turnMachine.phase;
  matchRoom.matchStartedAt = Date.now();
  matchRoom.startSimulationLoop();
  matchRoom.abandonedPlayerIds.clear();
  lobbySys.syncRegistry(matchRoom);
  lobbySys.broadcastLobbyState(matchRoom);

  // ONE shared payload for everyone; it also becomes the delta baseline
  const sharedPayload = buildMatchInitPayload(matchRoom, true);
  if (sharedPayload) matchRoom.broadcast('match_init', sharedPayload);
}

export function buildMatchInitPayload(
  matchRoom: PokeMatchRoom,
  updateBaseline: boolean = false,
  knownTerrainVersion?: number,
): MatchInitPayload | null {
  if (!matchRoom.engine) return null;
  return matchRoom.net.buildInitPayload(
    matchRoom.engine,
    matchRoom.simTick,
    matchRoom.isRankedMatch,
    updateBaseline,
    knownTerrainVersion,
  );
}

export function sendMatchInitToClient(
  matchRoom: PokeMatchRoom,
  client: Client,
  knownTerrainVersion?: number,
): void {
  const payload = buildMatchInitPayload(matchRoom, false, knownTerrainVersion);
  if (payload) client.send('match_init', payload);
}

/** Ends the current match without results/ELO after an internal error. */
export function abortMatchAfterError(
  matchRoom: PokeMatchRoom,
  message: string,
  closeRoom: boolean,
): void {
  matchRoom.engine = null;
  matchRoom.phase = 'finished';
  matchRoom.autoDispose = true;
  lobbySys.clearSurrenderTimers(matchRoom);
  presenceRegistry.clearActiveMatchesForRoom(matchRoom.roomId);
  matchRoom.broadcast('room_error', { message });
  if (closeRoom) void matchRoom.disconnect();
}

export function broadcastFullSnapshot(matchRoom: PokeMatchRoom): void {
  if (!matchRoom.engine) return;
  matchRoom.broadcast('state_sync', matchRoom.net.fullSnapshot(matchRoom.engine, matchRoom.simTick));
}

/** Sends the next state frame (with queued events and terrain ops) if anything changed. */
export function broadcastDeltaSnapshot(matchRoom: PokeMatchRoom, keyframe: boolean = false): void {
  if (!matchRoom.engine) return;
  const delta = matchRoom.net.takeDelta(matchRoom.engine, matchRoom.simTick, keyframe);
  if (delta) matchRoom.broadcast('state_sync', delta);
}

/**
 * The simulation reached MATCH_OVER: flush the last frame, settle tournaments, record telemetry
 * and ranking (off the tick), and schedule the engine's release.
 */
export function finishMatch(matchRoom: PokeMatchRoom): void {
  const engine = matchRoom.engine;
  if (!engine) return;
  // Last events + terrain ops in the usual bundled frame, before the final full snapshot
  broadcastDeltaSnapshot(matchRoom);
  lobbySys.clearSurrenderTimers(matchRoom);
  matchRoom.afk.cancelAllDisconnectGrace();
  matchRoom.phase = 'finished';
  matchRoom.autoDispose = true;
  // Online balance telemetry is recorded authoritatively ONCE, here
  balanceTelemetryStore.recordFromMatchSummary(engine.matchSummary);

  if (matchRoom.tournament.isActive() && engine.matchSummary) {
    settleTournamentDuel(matchRoom, engine.matchSummary);
  }

  presenceRegistry.clearActiveMatchesForRoom(matchRoom.roomId);
  broadcastFullSnapshot(matchRoom);
  lobbySys.syncRegistry(matchRoom);
  lobbySys.broadcastLobbyState(matchRoom);
  // The SQLite ranking write runs after this tick, isolated so an error never crashes the process
  setImmediate(() => {
    try {
      rankingSys.recordMatchRanking(matchRoom, engine);
      if (matchRoom.lastRankingDeltas.length > 0) {
        matchRoom.broadcast('ranking_update', matchRoom.lastRankingDeltas);
      }
    } catch (err) {
      console.error(`[PokeMatchRoom ${matchRoom.roomId}] recordMatchRanking error:`, err);
    }
  });
  matchRoom.finishedEngineCleanupTimer = setTimeout(() => {
    matchRoom.finishedEngineCleanupTimer = null;
    if (matchRoom.phase === 'finished') {
      matchRoom.engine = null;
      matchRoom.net.reset();
    }
  }, FINISHED_ENGINE_RELEASE_MS);
}

function settleTournamentDuel(
  matchRoom: PokeMatchRoom,
  summary: NonNullable<GameEngine['matchSummary']>,
): void {
  const system = (text: string) => lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1, text, true);
  const { winnerId, winnerName, tieReason } = matchRoom.tournament.resolveDuelWinner(
    summary,
    (playerId) => Boolean(matchRoom.players.get(playerId)?.connected),
  );
  if (!winnerId) return;
  if (tieReason) system(`🏆 Desempate del torneo: ${winnerName ?? 'Ganador'} avanza ${tieReason}.`);
  const bracket = matchRoom.tournament.recordWinner(winnerId);
  if (bracket?.championName) {
    system(`🏆 ¡${bracket.championName} se corona CAMPEÓN DEL TORNEO!`);
    const prev = matchRoom.tournament.getPreviousRoomSettings();
    if (prev) {
      matchRoom.settings.mode = prev.mode;
      matchRoom.settings.fillWithBots = prev.fillWithBots;
      matchRoom.maxClients = maxPlayersFor(prev.mode) + MAX_SPECTATORS;
    }
    return;
  }
  const next = matchRoom.tournament.getCurrentMatch();
  if (next) {
    system(`🏆 Siguiente cruce del torneo: ${next.playerAName ?? '?'} vs ${next.playerBName ?? '?'}.`);
  }
}
