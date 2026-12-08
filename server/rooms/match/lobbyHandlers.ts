import { getSchemeById } from '../../../src/data/schemes';
import { ClientUpdateProfileMessage, ClientUpdateSettingsMessage, OnlineTeamIndex } from '../../../src/net/protocol';
import {
  firstEmptyTeamSlot,
  isRoomMode,
  isValidTeamIndex,
  sanitizeCustomBots,
  sanitizeWormsPerPlayer,
} from '../../../src/net/onlineTeams';
import { isReservedDisplayName } from '../../security/roomSecurity';
import {
  VALID_BIOME_IDS,
  VALID_TOPO_IDS,
  VALID_SCHEME_IDS,
  MAX_SPECTATORS,
  sanitizeHeldItem,
  sanitizeSkinId,
  sanitizePlayerName,
  maxPerTeamFor,
  maxPlayersFor,
  sanitizeMapSeed,
} from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';

/** Lobby: profile, teams, ready state, settings, start, host moderation, control reclaim. */
export function registerLobbyHandlers(matchRoom: PokeMatchRoom): void {
  matchRoom.onMessage<ClientUpdateProfileMessage>('update_profile', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || matchRoom.phase === 'playing') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    if (msg.name !== undefined && !player.isAccount) {
      const candidate = sanitizePlayerName(msg.name, player.name);
      if (!isReservedDisplayName(candidate)) {
        player.name = candidate;
        matchRoom.tournament.updatePlayerName(player.playerId, candidate);
      }
    }
    if (msg.skinId !== undefined) {
      player.skinId = sanitizeSkinId(msg.skinId);
    }
    if (msg.heldItem !== undefined) {
      player.heldItem = sanitizeHeldItem(msg.heldItem);
    }
    lobbySys.broadcastLobbyState(matchRoom);
  });

  // teamIndex: a slot to join, or 'solo' (custom rooms) for the first empty team
  matchRoom.onMessage<{ teamIndex?: OnlineTeamIndex | 'solo' }>('switch_team', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || matchRoom.phase !== 'lobby' || matchRoom.isMatchedRoom) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    const mode = matchRoom.settings.mode;
    let targetTeam: OnlineTeamIndex;
    if (msg.teamIndex === 'solo') {
      const others = Array.from(matchRoom.players.values())
        .filter((p) => p.playerId !== player.playerId)
        .map((p) => p.teamIndex);
      const bots = matchRoom.settings.customBots ?? [];
      if (!others.includes(player.teamIndex) && !(bots[player.teamIndex] > 0)) return; // already alone
      // Bot-only teams count as taken: "solo" means a team of your own
      const taken = [...others, ...bots.flatMap((n, slot) => (n > 0 ? [slot] : []))];
      const empty = firstEmptyTeamSlot(mode, taken);
      if (empty === null) {
        client.send('room_error', { message: 'No quedan equipos libres para ir solo.' });
        return;
      }
      targetTeam = empty;
    } else if (isValidTeamIndex(mode, msg.teamIndex)) {
      targetTeam = msg.teamIndex;
    } else {
      return;
    }
    if (player.teamIndex === targetTeam) return;
    if (matchRoom.getTeamPlayers(targetTeam).length >= maxPerTeamFor(mode)) {
      client.send('room_error', { message: 'Ese equipo ya está completo.' });
      return;
    }
    player.teamIndex = targetTeam;
    player.ready = false;
    lobbySys.normalizeCustomBots(matchRoom); // a full team of bots makes room for the human
    lobbySys.broadcastLobbyState(matchRoom);
  });

  matchRoom.onMessage('toggle_ready', (client) => {
    const player = matchRoom.getPlayerByClient(client);
    if (!player || matchRoom.phase !== 'lobby') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    player.ready = !player.ready;
    lobbySys.broadcastLobbyState(matchRoom);

    // Real "Ready": auto-start countdown when all connected human players (>= 2) are ready!
    const connected = Array.from(matchRoom.players.values()).filter((p) => p.connected);
    if (
      connected.length >= 2 &&
      connected.every((p) => p.ready) &&
      lobbySys.validateCanStart(matchRoom) === null
    ) {
      lobbySys.pushChat(matchRoom,
        undefined,
        'Sistema',
        -1,
        '✅ ¡Todos listos! Arrancando cuenta atrás...',
        true,
      );
      lobbySys.beginCountdown(matchRoom, matchRoom.defaultCountdownSeconds);
    }
  });

  matchRoom.onMessage<ClientUpdateSettingsMessage>('update_settings', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (client.sessionId !== matchRoom.hostSessionId || matchRoom.phase !== 'lobby' || matchRoom.isMatchedRoom) {
      return;
    }
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;

    if (isRoomMode(msg.mode) && msg.mode !== matchRoom.settings.mode) {
      const nextMax = maxPlayersFor(msg.mode);
      if (matchRoom.tournament.isActive()) {
        client.send('room_error', { message: 'No puedes cambiar el modo mientras haya un torneo en curso.' });
      } else if (msg.mode === 'custom' && matchRoom.settings.privacy === 'public') {
        client.send('room_error', { message: 'La partida personalizada es solo para salas privadas.' });
      } else if (matchRoom.players.size > nextMax) {
        client.send('room_error', { message: `Ese modo admite como mucho ${nextMax} jugadores.` });
      } else {
        const wasCustom = matchRoom.settings.mode === 'custom';
        matchRoom.settings.mode = msg.mode;
        matchRoom.maxClients = nextMax + MAX_SPECTATORS;
        // Bots fill empty slots in 1v1/4v4; custom rooms place them per team (customBots)
        if (msg.mode === 'custom' || wasCustom) {
          matchRoom.settings.fillWithBots = msg.mode !== 'custom';
        }
        lobbySys.rebalanceTeamsForMode(matchRoom);
      }
    }
    if (msg.biome && VALID_BIOME_IDS.has(msg.biome)) {
      matchRoom.settings.biome = msg.biome;
    }
    if (msg.topography && VALID_TOPO_IDS.has(msg.topography)) {
      matchRoom.settings.topography = msg.topography;
    }
    if (typeof msg.mapSeed === 'number' && Number.isFinite(msg.mapSeed)) {
      matchRoom.settings.mapSeed = sanitizeMapSeed(msg.mapSeed);
    }
    if (typeof msg.turnTime === 'number' && Number.isFinite(msg.turnTime)) {
      matchRoom.settings.turnTime = Math.max(15, Math.min(60, Math.round(msg.turnTime)));
    }
    if (typeof msg.suddenDeathTurn === 'number' && Number.isFinite(msg.suddenDeathTurn)) {
      matchRoom.settings.suddenDeathTurn = Math.max(0, Math.min(25, Math.round(msg.suddenDeathTurn)));
    }
    if (typeof msg.crateFrequency === 'number' && Number.isFinite(msg.crateFrequency)) {
      matchRoom.settings.crateFrequency = Math.max(0, Math.min(5, Math.round(msg.crateFrequency)));
    }
    if (typeof msg.scheme === 'string' && VALID_SCHEME_IDS.has(msg.scheme)) {
      const def = getSchemeById(msg.scheme);
      matchRoom.settings.scheme = def.id;
      matchRoom.settings.turnTime = def.turnTime;
      matchRoom.settings.suddenDeathTurn = def.suddenDeathTurn;
      matchRoom.settings.crateFrequency = def.crateFrequency;
    }
    if (typeof msg.fillWithBots === 'boolean') {
      matchRoom.settings.fillWithBots = msg.fillWithBots;
    }
    if (typeof msg.chessClockEnabled === 'boolean') {
      matchRoom.settings.chessClockEnabled = msg.chessClockEnabled;
    }
    if (typeof msg.chessClockSeconds === 'number' && Number.isFinite(msg.chessClockSeconds)) {
      matchRoom.settings.chessClockSeconds = Math.max(60, Math.min(600, Math.round(msg.chessClockSeconds)));
    }
    if (typeof msg.chessClockIncrement === 'number' && Number.isFinite(msg.chessClockIncrement)) {
      matchRoom.settings.chessClockIncrement = Math.max(0, Math.min(30, Math.round(msg.chessClockIncrement)));
    }
    if (typeof msg.legendaryEventEnabled === 'boolean') {
      matchRoom.settings.legendaryEventEnabled = msg.legendaryEventEnabled;
    }
    if (msg.wormsPerPlayer !== undefined) {
      matchRoom.settings.wormsPerPlayer = sanitizeWormsPerPlayer(msg.wormsPerPlayer);
    }
    if (typeof msg.balanceTeams === 'boolean') {
      matchRoom.settings.balanceTeams = msg.balanceTeams;
    }
    if (msg.customBots !== undefined && matchRoom.settings.mode === 'custom') {
      matchRoom.settings.customBots = sanitizeCustomBots(msg.customBots, lobbySys.customHumanCounts(matchRoom));
    }

    lobbySys.syncRegistry(matchRoom);
    lobbySys.broadcastLobbyState(matchRoom);
  });

  matchRoom.onMessage('start_match', (client) => {
    if (client.sessionId !== matchRoom.hostSessionId) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    // Block host forcing a rematch in matched/ranked rooms without player rematch votes!
    if (matchRoom.phase === 'finished' && (matchRoom.isMatchedRoom || matchRoom.isRankedMatch)) {
      client.send('room_error', { message: 'Usa el voto de revancha o vuelve al hub para otra partida.' });
      return;
    }
    if (matchRoom.phase !== 'lobby' && matchRoom.phase !== 'finished') return;
    const err = lobbySys.validateCanStart(matchRoom);
    if (err) {
      client.send('room_error', { message: err });
      return;
    }
    lobbySys.beginCountdown(matchRoom, matchRoom.defaultCountdownSeconds);
  });

  // Host protection controls for private/custom lobbies: kick (players OR spectators) & lock
  matchRoom.onMessage<{ playerId?: string }>('kick_player', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (client.sessionId !== matchRoom.hostSessionId || matchRoom.isMatchedRoom || matchRoom.phase !== 'lobby') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    if (typeof msg.playerId !== 'string') return;
    const target = matchRoom.players.get(msg.playerId);
    if (target) {
      if (target.sessionId === matchRoom.hostSessionId) return;
      if (matchRoom.originalHostPlayerId && target.playerId === matchRoom.originalHostPlayerId) {
        client.send('room_error', { message: 'No puedes expulsar al creador original de la sala.' });
        return;
      }
      // Room-scoped kick ONLY: never revoke global guest identity or block household IP!
      matchRoom.messageGuard.markKicked(target.playerId, undefined, false);
      const targetClient = matchRoom.clients.find((c) => c.sessionId === target.sessionId);
      targetClient?.send('room_error', { message: 'Has sido expulsado de la sala por el anfitrión.' });
      targetClient?.leave(4009, 'Kicked by host');
      return;
    }
    // Allow host to kick spectators by playerId (also short guest-IP block so kicked guest spectator can't instantly rejoin with new tab!)
    for (const [sid, spec] of matchRoom.spectators.entries()) {
      if (spec.playerId === msg.playerId) {
        const specIp = matchRoom.sessionIp.get(sid);
        matchRoom.messageGuard.markKicked(spec.playerId, specIp, false);
        const targetClient = matchRoom.clients.find((c) => c.sessionId === sid);
        targetClient?.send('room_error', { message: 'Has sido expulsado de la sala por el anfitrión.' });
        targetClient?.leave(4009, 'Kicked by host');
        return;
      }
    }
  });

  matchRoom.onMessage<{ locked?: boolean }>('set_locked', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (client.sessionId !== matchRoom.hostSessionId || matchRoom.isMatchedRoom || matchRoom.phase !== 'lobby') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    matchRoom.roomLocked = Boolean(msg.locked);
    if (matchRoom.roomLocked && matchRoom.spectators.size > 0) {
      for (const sid of Array.from(matchRoom.spectators.keys())) {
        const specClient = matchRoom.clients.find((c) => c.sessionId === sid);
        specClient?.send('room_error', { message: 'El anfitrión ha bloqueado la sala.' });
        specClient?.leave(4009, 'Room locked');
      }
    }
    lobbySys.syncRegistry(matchRoom);
    lobbySys.broadcastLobbyState(matchRoom);
  });

  matchRoom.onMessage('reclaim_control', (client) => {
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    matchRoom.reclaimPlayerControl(player);
  });

  matchRoom.onMessage('return_to_lobby', (client) => {
    if (client.sessionId !== matchRoom.hostSessionId) return;
    if (matchRoom.phase !== 'finished' || matchRoom.isMatchedRoom || matchRoom.isRankedMatch) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    lobbySys.resetToLobby(matchRoom);
  });
}
