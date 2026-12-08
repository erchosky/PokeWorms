import { Client } from '@colyseus/core';
import { POKEMON_SKINS, PokemonSkinId } from '../../../src/data/pokemonSkins';
import { GameEngine } from '../../../src/engine/GameEngine';
import { encodeMaskRle } from '../../../src/engine/TerrainMask';
import { MatchConfig, TeamConfig, TeamConfigMember } from '../../../src/engine/types';
import { LobbyPlayerInfo, MatchInitPayload, TerrainCarveOp } from '../../../src/net/protocol';
import { presenceRegistry } from '../../presenceRegistry';
import { roomRegistry } from '../../roomRegistry';
import { MAX_CARVE_HISTORY, MAX_SPECTATORS, maxPerTeamFor, randomSeed } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';

// ==================== AUTHORITATIVE MATCH LIFECYCLE ====================
export function buildMatchConfig(matchRoom: PokeMatchRoom): MatchConfig {
  // Prune ghost players from previous matches before launching a rematch!
  lobbySys.pruneDisconnectedPlayers(matchRoom);
  const activeBracketMatch = matchRoom.tournament.isActive() ? matchRoom.tournament.getCurrentMatch() : null;
  const team0Players = activeBracketMatch?.playerAId
    ? Array.from(matchRoom.players.values()).filter((p) => p.connected && p.playerId === activeBracketMatch.playerAId)
    : matchRoom.getTeamPlayers(0).filter((p) => p.connected);
  const team1Players = activeBracketMatch?.playerBId
    ? Array.from(matchRoom.players.values()).filter((p) => p.connected && p.playerId === activeBracketMatch.playerBId)
    : matchRoom.getTeamPlayers(1).filter((p) => p.connected);
  matchRoom.matchHadBots = false;

  const buildTeam = (
    id: string,
    name: string,
    color: string,
    humans: LobbyPlayerInfo[],
    seedOffset: number,
  ): TeamConfig => {
    const members: TeamConfigMember[] = [];

    if (matchRoom.settings.mode === '1v1') {
      const wormsPerTeam = 3;
      if (humans.length > 0) {
        const owner = humans[0];
        const primarySkinIdx = POKEMON_SKINS.findIndex((s) => s.id === owner.skinId);
        for (let i = 0; i < wormsPerTeam; i++) {
          const skin =
            i === 0
              ? POKEMON_SKINS[Math.max(0, primarySkinIdx)]
              : POKEMON_SKINS[(Math.max(0, primarySkinIdx) + i * 3 + seedOffset) % POKEMON_SKINS.length];
          members.push({
            name: i === 0 ? owner.name : skin.name,
            skinId: skin.id,
            heldItem: owner.heldItem ?? 'none',
            ownerPlayerId: owner.playerId,
            ownerName: owner.name,
            botControlled: false,
          });
        }
        return { id, name, color, controller: 'human', members };
      } else {
        matchRoom.matchHadBots = true;
        for (let i = 0; i < wormsPerTeam; i++) {
          const skin = POKEMON_SKINS[(i * 2 + seedOffset) % POKEMON_SKINS.length];
          members.push({
            name: `[CPU] ${skin.name}`,
            skinId: skin.id,
            botControlled: true,
          });
        }
        return { id, name: `${name} (CPU)`, color, controller: 'ai_trainer', members };
      }
    }

    const usedSkins = new Set<PokemonSkinId>();
    for (const p of humans) {
      usedSkins.add(p.skinId);
      members.push({
        name: p.name,
        skinId: p.skinId,
        heldItem: p.heldItem ?? 'none',
        ownerPlayerId: p.playerId,
        ownerName: p.name,
        botControlled: false,
      });
    }

    const targetWorms = matchRoom.settings.fillWithBots ? 4 : Math.max(1, humans.length);
    let skinCursor = seedOffset;
    while (members.length < targetWorms) {
      matchRoom.matchHadBots = true;
      const skin = POKEMON_SKINS[skinCursor % POKEMON_SKINS.length];
      skinCursor++;
      if (usedSkins.has(skin.id) && skinCursor < POKEMON_SKINS.length * 2) continue;
      usedSkins.add(skin.id);
      members.push({
        name: `[CPU] ${skin.name}`,
        skinId: skin.id,
        botControlled: true,
      });
    }

    return {
      id,
      name,
      color,
      controller: humans.length > 0 ? 'human' : 'ai_trainer',
      members,
    };
  };

  const seed = matchRoom.settings.mapSeed ?? randomSeed();
  const team0Name =
    matchRoom.settings.mode === '1v1' && team0Players[0]
      ? `Equipo ${team0Players[0].name}`
      : 'Equipo Rojo';
  const team1Name =
    matchRoom.settings.mode === '1v1' && team1Players[0]
      ? `Equipo ${team1Players[0].name}`
      : 'Equipo Azul';

  return {
    teams: [
      buildTeam('team_1', team0Name, '#EF4444', team0Players, 0),
      buildTeam('team_2', team1Name, '#3B82F6', team1Players, 5),
    ],
    biome: matchRoom.settings.biome,
    topography: matchRoom.settings.topography,
    seed,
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
  };
}

export function pushCarveOp(matchRoom: PokeMatchRoom, op: TerrainCarveOp): void {
  matchRoom.carveHistory.push(op);
  if (matchRoom.carveHistory.length > MAX_CARVE_HISTORY) {
    const overflow = matchRoom.carveHistory.length - MAX_CARVE_HISTORY;
    matchRoom.carveHistory.splice(0, overflow);
    matchRoom.carveHistoryStartVersion += overflow;
  }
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
        matchRoom.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
      }
      lobbySys.broadcastLobbyState(matchRoom);
      return;
    }
  }

  const config = buildMatchConfig(matchRoom);
  matchRoom.carveHistory = [];
  matchRoom.carveHistoryStartVersion = 0;
  matchRoom.cachedTerrainRleVersion = -1;
  matchRoom.cachedTerrainRle = null;
  matchRoom.pendingCarves = [];
  matchRoom.pendingEvents = [];
  matchRoom.lastRankingDeltas = [];
  matchRoom.simTick = 0;
  matchRoom.simAccumulator = 0;
  matchRoom.phase = 'playing';
  matchRoom.autoDispose = false;
  matchRoom.afkTimeouts.clear();
  matchRoom.afkTakenOverIds.clear();
  matchRoom.disconnectedAtByPlayerId.clear();
  matchRoom.initialMatchInitSent.clear();
  matchRoom.turnHadHumanInput = false;
  matchRoom.lastTrackedTurnNumber = -1;
  matchRoom.lastTurnOwnerPlayerId = undefined;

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

  matchRoom.engine = new GameEngine(config, {
    onEvent: (ev) => {
      // Footsteps fire every 0.18 s while walking: forward at most ~3/s to every client (pure cosmetics)
      if (ev.type === 'footstep') {
        const nowMs = Date.now();
        if (nowMs - matchRoom.lastFootstepBroadcastAt < 340) return;
        matchRoom.lastFootstepBroadcastAt = nowMs;
      }
      matchRoom.pendingEvents.push(ev);
    },
    onTerrainCarved: (cx, cy, radius, isFire) => {
      const op: TerrainCarveOp = {
        kind: 'circle',
        cx: Math.round(cx),
        cy: Math.round(cy),
        radius: Math.round(radius),
        ...(isFire ? { isFire: true } : {}),
      };
      pushCarveOp(matchRoom, op);
      matchRoom.pendingCarves.push(op);
    },
    onTerrainBeamCarved: (x0, y0, x1, y1, radius, isFire) => {
      const op: TerrainCarveOp = {
        kind: 'beam',
        x0: Math.round(x0),
        y0: Math.round(y0),
        x1: Math.round(x1),
        y1: Math.round(y1),
        radius: Math.round(radius),
        ...(isFire ? { isFire: true } : {}),
      };
      pushCarveOp(matchRoom, op);
      matchRoom.pendingCarves.push(op);
    },
    onTerrainChunkWelded: (op) => {
      pushCarveOp(matchRoom, op);
      matchRoom.pendingCarves.push(op);
    },
    onTerrainGirderStamped: (op) => {
      pushCarveOp(matchRoom, op);
      matchRoom.pendingCarves.push(op);
    },
  });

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

  // Pre-build ONE shared MatchInitPayload instead of serializing per-client!
  const sharedPayload = buildMatchInitPayload(matchRoom, true);
  if (sharedPayload) {
    matchRoom.broadcast('match_init', sharedPayload);
    for (const c of matchRoom.clients) {
      matchRoom.initialMatchInitSent.add(c.sessionId);
    }
  }
}

export function buildMatchInitPayload(
  matchRoom: PokeMatchRoom,
  updateBaseline: boolean = false,
  knownTerrainVersion?: number,
): MatchInitPayload | null {
  if (!matchRoom.engine) return null;
  const tv = matchRoom.engine.terrainVersion;
  let carves: TerrainCarveOp[];
  let fromTv: number | undefined;
  let terrainRle: number[] | undefined;

  if (
    knownTerrainVersion !== undefined &&
    knownTerrainVersion >= matchRoom.carveHistoryStartVersion &&
    knownTerrainVersion <= tv &&
    tv - knownTerrainVersion <= 200
  ) {
    const sliceStart = knownTerrainVersion - matchRoom.carveHistoryStartVersion;
    carves = sliceStart < matchRoom.carveHistory.length ? matchRoom.carveHistory.slice(sliceStart) : [];
    fromTv = knownTerrainVersion;
  } else if (matchRoom.carveHistoryStartVersion > 0 || matchRoom.carveHistory.length > 300) {
    // Lossless RLE terrain snapshot when history was truncated or long (>300 ops) so reconnecting
    // players ALWAYS recover 100% exact terrain with zero lost craters!
    carves = [];
    fromTv = tv;
    if (matchRoom.cachedTerrainRleVersion !== tv || !matchRoom.cachedTerrainRle) {
      matchRoom.cachedTerrainRle = encodeMaskRle(matchRoom.engine.terrain.data);
      matchRoom.cachedTerrainRleVersion = tv;
    }
    terrainRle = matchRoom.cachedTerrainRle;
  } else {
    carves = matchRoom.carveHistory;
    fromTv = 0;
  }

  return {
    config: matchRoom.engine.config,
    carveHistory: carves,
    fromTerrainVersion: fromTv,
    terrainVersion: tv,
    ...(terrainRle ? { terrainRle } : {}),
    isRankedMatch: matchRoom.isRankedMatch,
    snapshot: matchRoom.engine.getNetworkSnapshot(matchRoom.simTick, updateBaseline),
    hud: matchRoom.engine.getHudSnapshot(),
  };
}

export function sendMatchInitToClient(
  matchRoom: PokeMatchRoom,
  client: Client,
  knownTerrainVersion?: number,
): void {
  const payload = buildMatchInitPayload(matchRoom, false, knownTerrainVersion);
  if (payload) {
    client.send('match_init', payload);
    matchRoom.initialMatchInitSent.add(client.sessionId);
  }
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
  matchRoom.broadcast('state_sync', matchRoom.engine.getNetworkSnapshot(matchRoom.simTick));
}

export function broadcastDeltaSnapshot(matchRoom: PokeMatchRoom): void {
  if (!matchRoom.engine) return;
  const events = matchRoom.pendingEvents.length > 0 ? matchRoom.pendingEvents : null;
  const carves = matchRoom.pendingCarves.length > 0 ? matchRoom.pendingCarves : null;
  if (events) matchRoom.pendingEvents = [];
  if (carves) matchRoom.pendingCarves = [];

  let delta = matchRoom.engine.getNetworkDeltaSnapshot(matchRoom.simTick);
  if (!delta && (events || carves)) {
    delta = {
      d: 1,
      tk: matchRoom.simTick,
      tv: matchRoom.engine.terrainVersion,
      et: Math.round(matchRoom.engine.elapsedTime * 10) / 10,
    };
  }
  if (delta) {
    if (events) delta.ev = events;
    if (carves) delta.cv = carves;
    matchRoom.broadcast('state_sync', delta);
  }
}
