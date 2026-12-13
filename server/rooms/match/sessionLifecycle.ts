import { AuthContext, Client, CloseCode } from '@colyseus/core';
import { PokemonSkinId } from '../../../src/data/pokemonSkins';
import { getRankTierForElo, LobbyPlayerInfo, OnlineTeamIndex, PROTOCOL_VERSION } from '../../../src/net/protocol';
import { eloModeFor, onlineTeamId, roomModeLabel } from '../../../src/net/teams';
import { presenceRegistry } from '../../presenceRegistry';
import { connectionGuard } from '../../security/ConnectionGuard';
import { isReservedDisplayName, resolveRoomAuth } from '../../security/roomSecurity';
import { accountStore } from '../../storage/AccountStore';
import {
  MatchRoomJoinOptions,
  MAX_SPECTATORS,
  sanitizeSkinId,
  sanitizePlayerName,
  maxPlayersFor,
} from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import { DISCONNECT_GRACE_MS } from './afkTracker';
import * as customRoom from './customRoom';
import * as lobbySys from './lobbyState';
import * as matchSys from './matchLifecycle';

/** Rejects a join: frees the connection slot taken for this IP and shows `message` to the player. */
function refuse(ip: string, message: string): never {
  connectionGuard.releaseConnection(ip);
  throw new Error(message);
}

export function onAuth(
  matchRoom: PokeMatchRoom,
  _client: Client,
  options: MatchRoomJoinOptions = {},
  context?: AuthContext,
): {
    playerId: string;
    isAccount: boolean;
    isSpectator: boolean;
    guestToken?: string;
    authenticatedName?: string;
    authenticatedSkin?: PokemonSkinId;
    elo: number;
    ip: string;
  } {
  if (
    typeof options.protocolVersion === 'number' &&
    options.protocolVersion !== PROTOCOL_VERSION
  ) {
    throw new Error(
      `Versión incompatible (cliente v${options.protocolVersion}, servidor v${PROTOCOL_VERSION}). Recarga la página.`,
    );
  }

  const normalizedOpts = {
    authToken:
      typeof options.authToken === 'string' && !options.authToken.startsWith('gst_')
        ? options.authToken
        : undefined,
    guestToken:
      options.guestToken ??
      (typeof options.authToken === 'string' && options.authToken.startsWith('gst_')
        ? options.authToken
        : undefined),
    playerId: options.playerId,
  };

  const resolved = resolveRoomAuth(normalizedOpts, context);
  const playerId = resolved.playerId;
  const wantsSpectate = options.spectate === true && !matchRoom.players.has(playerId);

  // Block rejoining after being kicked for spam or kicked by host
  // (for accounts: strictly by playerId; for guests: playerId + short 5-min guest IP cooldown!)
  if (matchRoom.messageGuard.isKicked(playerId, resolved.ip, resolved.isAccount)) {
    refuse(resolved.ip, 'Has sido expulsado de esta sala.');
  }

  if (wantsSpectate) {
    if (matchRoom.isRankedMatch) {
      refuse(resolved.ip, 'No se puede espectar una partida ranked.');
    }
    if (matchRoom.roomLocked) {
      refuse(resolved.ip, 'Esta sala está bloqueada por el anfitrión.');
    }
    if (matchRoom.spectators.size >= MAX_SPECTATORS) {
      refuse(resolved.ip, 'Límite de espectadores alcanzado en esta sala.');
    }
    return {
      playerId,
      isAccount: resolved.isAccount,
      isSpectator: true,
      guestToken: resolved.guestToken,
      authenticatedName: resolved.authenticatedName,
      authenticatedSkin: resolved.authenticatedSkin,
      elo: 1000,
      ip: resolved.ip,
    };
  }

  // Enforce explicit player capacity separately from spectator capacity so spectators NEVER steal player slots!
  const playerCapacity = maxPlayersFor(matchRoom.settings.mode);
  if (!matchRoom.players.has(playerId) && matchRoom.players.size >= playerCapacity) {
    refuse(resolved.ip, 'La sala está llena.');
  }

  const recentLobbyExp = matchRoom.recentlyLeftLobby.get(playerId);
  const wasRecentLobbyMember = Boolean(recentLobbyExp && recentLobbyExp > Date.now());
  if (matchRoom.roomLocked && !matchRoom.players.has(playerId) && !wasRecentLobbyMember) {
    refuse(resolved.ip, 'Esta sala está bloqueada por el anfitrión.');
  }

  // Limit simultaneous rooms created per account/player (only for non-matchmaker rooms on first join)
  if (!matchRoom.isMatchedRoom && matchRoom.players.size === 0 && !matchRoom.creatorKey) {
    if (!connectionGuard.canCreateRoom(playerId)) {
      refuse(resolved.ip, 'Ya tienes demasiadas salas abiertas simultáneamente.');
    }
  }

  // Matched rooms only admit players assigned by the Matchmaker!
  if (
    matchRoom.isMatchedRoom &&
    matchRoom.expectedAssignments.size > 0 &&
    !matchRoom.expectedAssignments.has(playerId)
  ) {
    refuse(resolved.ip, 'Esta sala es una partida emparejada privada para los jugadores asignados.');
  }

  // During playing/countdown: allow existing players OR late-arriving expected matched players!
  if (matchRoom.phase === 'playing' || matchRoom.phase === 'countdown') {
    const isExisting = matchRoom.players.has(playerId);
    const isExpectedLate = matchRoom.expectedAssignments.has(playerId);
    if (!playerId || (!isExisting && !isExpectedLate)) {
      refuse(resolved.ip, 'La partida ya ha comenzado.');
    }
  }

  const elo = accountStore.getPlayerElo(playerId, eloModeFor(matchRoom.settings.mode));
  return {
    playerId,
    isAccount: resolved.isAccount,
    isSpectator: false,
    guestToken: resolved.guestToken,
    authenticatedName: resolved.authenticatedName,
    authenticatedSkin: resolved.authenticatedSkin,
    elo,
    ip: resolved.ip,
  };
}

export function onJoin(
  matchRoom: PokeMatchRoom,
  client: Client,
  options: MatchRoomJoinOptions = {},
  auth?: {
      playerId: string;
      isAccount: boolean;
      isSpectator?: boolean;
      guestToken?: string;
      authenticatedName?: string;
      authenticatedSkin?: PokemonSkinId;
      elo: number;
      ip: string;
    },
): void {
  const playerId = auth?.playerId || `guest_${client.sessionId}`;
  const elo = auth?.elo ?? 1000;
  if (auth?.ip) matchRoom.sessionIp.set(client.sessionId, auth.ip);
  if (auth?.guestToken) matchRoom.sessionGuestToken.set(client.sessionId, auth.guestToken);

  if (auth?.isSpectator) {
    const specName = sanitizePlayerName(auth.authenticatedName ?? options.name, 'Espectador');
    matchRoom.spectators.set(client.sessionId, { playerId, name: specName });
    // Do NOT send pre-join chat history or team surrender votes to spectators
    client.send('lobby_state', lobbySys.getLobbySnapshot(matchRoom, false, undefined, true));
    if (matchRoom.phase === 'playing' && matchRoom.engine) {
      matchSys.sendMatchInitToClient(matchRoom, client);
    }
    lobbySys.broadcastLobbyState(matchRoom, client);
    return;
  }
  if (!matchRoom.isMatchedRoom && !matchRoom.creatorKey) {
    matchRoom.creatorKey = playerId;
    matchRoom.originalHostPlayerId = playerId;
    connectionGuard.registerRoomCreator(matchRoom.creatorKey, matchRoom.roomId);
  }
  matchRoom.recentlyLeftLobby.delete(playerId);
  matchRoom.disconnectedAtByPlayerId.delete(playerId);
  matchRoom.afk.forgetStrikes(playerId);
  // Back within the grace period: the CPU never touched their worms
  matchRoom.afk.cancelDisconnectGrace(playerId);

  if (matchRoom.emptyMatchDisposeTimer) {
    clearTimeout(matchRoom.emptyMatchDisposeTimer);
    matchRoom.emptyMatchDisposeTimer = null;
  }

  // Seamless reconnection OR duplicate-tab replacement for an existing player!
  const existing = matchRoom.players.get(playerId);
  if (existing) {
    if (existing.sessionId && existing.sessionId !== client.sessionId) {
      const oldClient = matchRoom.clients.find((c) => c.sessionId === existing.sessionId);
      if (oldClient) {
        oldClient.send('session_replaced', {
          message: 'Tu cuenta ha retomado esta sala desde otra pestaña o dispositivo.',
        });
        oldClient.leave(4001);
      }
      matchRoom.sessionToPlayerId.delete(existing.sessionId);
    }

    existing.sessionId = client.sessionId;
    existing.connected = true;
    existing.elo = elo;
    existing.tier = getRankTierForElo(elo);
    matchRoom.sessionToPlayerId.set(client.sessionId, playerId);
    if (existing.isHost || !matchRoom.hostSessionId) {
      matchRoom.hostSessionId = client.sessionId;
      existing.isHost = true;
    }
    if (matchRoom.engine && matchRoom.phase === 'playing') {
      matchRoom.engine.setPlayerBotOverride(playerId, false, false);
      matchSys.broadcastDeltaSnapshot(matchRoom);
      presenceRegistry.setActiveMatchAiCovering(playerId, false);
      presenceRegistry.setStatus(
        playerId,
        'in_match',
        `Jugando ${roomModeLabel(matchRoom.settings.mode)}`,
        undefined,
        matchRoom.roomId,
      );
    } else {
      presenceRegistry.setStatus(
        playerId,
        'in_lobby',
        lobbySys.roomStatusLabel(matchRoom),
        !matchRoom.isMatchedRoom
          ? {
              kind: 'room',
              code: matchRoom.settings.roomCode,
              isPrivate: matchRoom.settings.privacy === 'private',
            }
          : undefined,
        matchRoom.roomId,
      );
    }
    lobbySys.pushThrottledJoinLeaveChat(matchRoom, playerId, `✅ ${existing.name} se ha reconectado y retoma el control.`, client);
    lobbySys.syncRegistry(matchRoom);
    lobbySys.broadcastLobbyState(matchRoom, client);
    return;
  }

  const assignment = matchRoom.expectedAssignments.get(playerId);

  // Late-arriving matched player joining after the 8s bot grace timer started!
  if (matchRoom.phase === 'playing') {
    if (!assignment || !matchRoom.engine) {
      throw new Error('La partida ya ha comenzado.');
    }
    const rawLateName = sanitizePlayerName(
      auth?.authenticatedName ?? options.name ?? assignment.name,
      'Entrenador',
    );
    const safeLateName =
      !auth?.isAccount && isReservedDisplayName(rawLateName)
        ? `Entrenador ${matchRoom.players.size + 1}`
        : rawLateName;
    const info: LobbyPlayerInfo = {
      sessionId: client.sessionId,
      playerId,
      name: safeLateName,
      skinId: sanitizeSkinId(options.skinId ?? auth?.authenticatedSkin ?? assignment.skinId),
      teamIndex: assignment.teamIndex,
      ready: true,
      isHost: false,
      connected: true,
      partyCode: assignment.partyCode,
      elo,
      tier: getRankTierForElo(elo),
      pingMs: 0,
      isAccount: Boolean(auth?.isAccount),
    };
    matchRoom.players.set(playerId, info);
    matchRoom.sessionToPlayerId.set(client.sessionId, playerId);
    matchRoom.participatingPlayerIds.add(playerId);

    // Hand over an unassigned bot worm on their assigned team AND mark team as human!
    const teamId = onlineTeamId(assignment.teamIndex);
    const engineTeam = matchRoom.engine.teams.find((t) => t.id === teamId);
    if (engineTeam) {
      engineTeam.controller = 'human';
    }
    const botWorms = matchRoom.engine.worms.filter(
      (w) => w.teamId === teamId && w.botControlled && !w.ownerPlayerId,
    );
    if (matchRoom.settings.mode === '1v1') {
      for (let i = 0; i < botWorms.length; i++) {
        const bw = botWorms[i];
        bw.ownerPlayerId = playerId;
        bw.ownerName = info.name;
        if (i === 0) bw.name = info.name;
        bw.botControlled = false;
        bw.disconnected = false;
      }
    } else if (botWorms[0]) {
      botWorms[0].ownerPlayerId = playerId;
      botWorms[0].ownerName = info.name;
      botWorms[0].name = info.name;
      botWorms[0].botControlled = false;
      botWorms[0].disconnected = false;
    }

    presenceRegistry.setActiveMatch(playerId, {
      roomId: matchRoom.roomId,
      roomCode: matchRoom.settings.roomCode,
      mode: matchRoom.settings.mode,
      teamIndex: info.teamIndex,
      aiCovering: false,
    });
    lobbySys.pushChat(matchRoom,
      undefined,
      'Sistema',
      -1,
      `🚀 ${info.name} llegó a tiempo y releva a la CPU.`,
      true,
      client,
    );
    lobbySys.syncRegistry(matchRoom);
    lobbySys.broadcastLobbyState(matchRoom, client);
    // Do NOT send duplicate match_init here — client requests it once via request_state!
    return;
  }

  const teamIndex: OnlineTeamIndex = assignment
    ? assignment.teamIndex
    : lobbySys.pickJoinTeamIndex(matchRoom, options.teamIndex);

  const isHost = matchRoom.players.size === 0;
  if (isHost) {
    matchRoom.hostSessionId = client.sessionId;
  }

  const rawJoinName = sanitizePlayerName(
    auth?.authenticatedName ?? options.name ?? assignment?.name,
    `Jugador ${matchRoom.players.size + 1}`,
  );
  const safeJoinName =
    !auth?.isAccount && isReservedDisplayName(rawJoinName)
      ? `Jugador ${matchRoom.players.size + 1}`
      : rawJoinName;

  const info: LobbyPlayerInfo = {
    sessionId: client.sessionId,
    playerId,
    name: safeJoinName,
    skinId: sanitizeSkinId(options.skinId ?? auth?.authenticatedSkin ?? assignment?.skinId),
    teamIndex,
    ready: matchRoom.autoStartRoom,
    isHost,
    connected: true,
    partyCode: options.partyCode ?? assignment?.partyCode,
    elo,
    tier: getRankTierForElo(elo),
    pingMs: 0,
    isAccount: Boolean(auth?.isAccount),
  };

  matchRoom.players.set(playerId, info);
  matchRoom.sessionToPlayerId.set(client.sessionId, playerId);
  customRoom.normalizeCustomBots(matchRoom);
  presenceRegistry.setStatus(
    playerId,
    'in_lobby',
    lobbySys.roomStatusLabel(matchRoom),
    !matchRoom.isMatchedRoom
      ? {
          kind: 'room',
          code: matchRoom.settings.roomCode,
          isPrivate: matchRoom.settings.privacy === 'private',
        }
      : undefined,
    matchRoom.roomId,
  );

  lobbySys.pushChat(matchRoom, undefined, 'Sistema', -1, `${info.name} entró a la sala.`, true, client);
  lobbySys.syncRegistry(matchRoom);
  lobbySys.broadcastLobbyState(matchRoom, client);

  // Auto-start when all expected matched players have arrived!
  if (
    matchRoom.autoStartRoom &&
    matchRoom.phase === 'lobby' &&
    matchRoom.expectedAssignments.size > 0 &&
    Array.from(matchRoom.expectedAssignments.keys()).every((pid) => matchRoom.players.has(pid))
  ) {
    if (matchRoom.autoStartGraceTimer) {
      clearTimeout(matchRoom.autoStartGraceTimer);
      matchRoom.autoStartGraceTimer = null;
    }
    lobbySys.beginCountdown(matchRoom, matchRoom.defaultCountdownSeconds);
  }
}

export function onLeave(matchRoom: PokeMatchRoom, client: Client, code?: number): void {
  const ip = matchRoom.sessionIp.get(client.sessionId);
  if (ip) {
    connectionGuard.releaseConnection(ip);
    matchRoom.sessionIp.delete(client.sessionId);
  }
  matchRoom.sessionGuestToken.delete(client.sessionId);
  matchRoom.messageGuard.cleanupSession(client.sessionId);

  if (matchRoom.spectators.delete(client.sessionId)) {
    lobbySys.broadcastLobbyState(matchRoom);
    return;
  }

  const playerId = matchRoom.sessionToPlayerId.get(client.sessionId);
  if (!playerId) return;
  const player = matchRoom.players.get(playerId);
  if (!player) return;

  // If this was an old replaced tab, do NOT mark the new active session as disconnected!
  if (player.sessionId !== client.sessionId) {
    matchRoom.sessionToPlayerId.delete(client.sessionId);
    return;
  }

  const consented = code === CloseCode.CONSENTED;
  matchRoom.sessionToPlayerId.delete(client.sessionId);

  if (matchRoom.phase === 'playing') {
    player.connected = false;
    matchRoom.disconnectedAtByPlayerId.set(playerId, Date.now());

    if (consented) {
      matchRoom.afk.cancelDisconnectGrace(playerId);
      matchRoom.engine?.setPlayerBotOverride(playerId, true, true);
      presenceRegistry.clearActiveMatch(playerId, matchRoom.roomId);
      presenceRegistry.setStatus(playerId, 'online');

      // Leaving a live ranked match on purpose always counts as an abandon, from the first second
      // (same anti-dodge rule as the matched countdown and early surrenders: no free exits).
      if (
        matchRoom.isRankedMatch &&
        !matchRoom.matchHadBots &&
        matchRoom.participatingPlayerIds.has(playerId) &&
        !matchRoom.abandonedPlayerIds.has(playerId)
      ) {
        matchRoom.abandonedPlayerIds.add(playerId);
        accountStore.applyAbandonPenalty(playerId, eloModeFor(matchRoom.settings.mode));
      }

      lobbySys.pushThrottledJoinLeaveChat(matchRoom,
        playerId,
        `🤖 ${player.name} abandonó el combate (la CPU cubre sus turnos).`,
      );
    } else {
      // A blip must not hand the current shot to the AI: the worms wait (turn clock running) for
      // DISCONNECT_GRACE_MS, and only then does the CPU cover until the player is back.
      // (an AFK takeover already in place stays: only the "disconnected" badge changes)
      matchRoom.engine?.setPlayerBotOverride(playerId, matchRoom.afk.takenOver.has(playerId), true);
      matchRoom.afk.startDisconnectGrace(playerId, () => {
        const p = matchRoom.players.get(playerId);
        if (matchRoom.phase !== 'playing' || !matchRoom.engine || !p || p.connected) return;
        matchRoom.engine.setPlayerBotOverride(playerId, true, true);
        presenceRegistry.setActiveMatchAiCovering(playerId, true);
        matchSys.broadcastDeltaSnapshot(matchRoom);
      });
      lobbySys.pushThrottledJoinLeaveChat(matchRoom,
        playerId,
        `⚡ ${player.name} se desconectó — si no vuelve en ${Math.round(DISCONNECT_GRACE_MS / 1000)} s, la CPU cubre sus turnos.`,
      );
    }

    let anyConnected = false;
    for (const p of matchRoom.players.values()) {
      if (p.connected) {
        anyConnected = true;
        break;
      }
    }
    if (!anyConnected && !matchRoom.emptyMatchDisposeTimer) {
      matchRoom.emptyMatchDisposeTimer = setTimeout(() => {
        matchRoom.emptyMatchDisposeTimer = null;
        try {
          let stillAny = false;
          for (const p of matchRoom.players.values()) {
            if (p.connected) {
              stillAny = true;
              break;
            }
          }
          if (!stillAny) {
            // If everyone disconnected in a live Ranked match, apply abandon penalties before disposing!
            if (matchRoom.phase === 'playing' && matchRoom.isRankedMatch && !matchRoom.matchHadBots) {
              for (const pid of matchRoom.participatingPlayerIds) {
                if (!matchRoom.abandonedPlayerIds.has(pid)) {
                  matchRoom.abandonedPlayerIds.add(pid);
                  accountStore.applyAbandonPenalty(pid, eloModeFor(matchRoom.settings.mode));
                }
              }
            }
            void matchRoom.disconnect();
          }
        } catch (err) {
          console.error(`[PokeMatchRoom ${matchRoom.roomId}] emptyMatchDisposeTimer error:`, err);
        }
      }, 60_000);
    }
  } else {
    const wasCountdown = matchRoom.phase === 'countdown';
    matchRoom.players.delete(playerId);
    matchRoom.rematchVotes.delete(playerId);
    matchRoom.stayAsTeamVotes.delete(playerId);
    presenceRegistry.clearActiveMatch(playerId, matchRoom.roomId);
    presenceRegistry.setStatus(playerId, 'online');
    // Keep a 45s grace entry for unconsented lobby drops so friends can rejoin a locked lobby!
    if (!consented && matchRoom.phase === 'lobby') {
      matchRoom.recentlyLeftLobby.set(playerId, Date.now() + 45_000);
    }
    lobbySys.pushThrottledJoinLeaveChat(matchRoom, playerId, `${player.name} salió de la sala.`);
    if (wasCountdown) {
      // Penalize dodging a matched Ranked countdown (both leave button AND closing tab!)
      if (matchRoom.isRankedMatch && matchRoom.isMatchedRoom) {
        accountStore.applyAbandonPenalty(playerId, eloModeFor(matchRoom.settings.mode));
      }
      lobbySys.cancelCountdown(matchRoom);
      // CRITICAL FIX: Never leave a matched room stranded in lobby forever when someone drops during countdown!
      if (matchRoom.isMatchedRoom && matchRoom.players.size > 0) {
        matchRoom.scheduleMatchedGraceStart(5_000);
      }
    }
  }

  if (client.sessionId === matchRoom.hostSessionId) {
    lobbySys.reassignHost(matchRoom);
  }

  lobbySys.syncRegistry(matchRoom);
  lobbySys.broadcastLobbyState(matchRoom);
}
