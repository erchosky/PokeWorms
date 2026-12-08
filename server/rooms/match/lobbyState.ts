import { Client } from '@colyseus/core';
import {
  ChatChannel,
  LobbyPlayerInfo,
  LobbySnapshot,
  OnlineChatMessage,
  OnlineTeamSide,
  SurrenderVoteState,
} from '../../../src/net/protocol';
import { presenceRegistry } from '../../presenceRegistry';
import { roomRegistry } from '../../roomRegistry';
import { maxPerTeamFor, randomSeed } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as matchSys from './matchLifecycle';

export function pruneDisconnectedPlayers(matchRoom: PokeMatchRoom): void {
  for (const [pid, p] of matchRoom.players.entries()) {
    if (!p.connected) {
      matchRoom.players.delete(pid);
      matchRoom.rematchVotes.delete(pid);
      matchRoom.stayAsTeamVotes.delete(pid);
      presenceRegistry.clearActiveMatch(pid, matchRoom.roomId);
      presenceRegistry.setStatus(pid, 'online');
    }
  }
}

export function reassignHost(matchRoom: PokeMatchRoom): void {
  for (const p of matchRoom.players.values()) p.isHost = false;
  const nextHost = Array.from(matchRoom.players.values()).find((p) => p.connected);
  if (nextHost) {
    nextHost.isHost = true;
    matchRoom.hostSessionId = nextHost.sessionId;
  } else {
    matchRoom.hostSessionId = '';
  }
}

export function rebalanceTeamsForMode(matchRoom: PokeMatchRoom): void {
  const cap = maxPerTeamFor(matchRoom.settings.mode);
  const list = Array.from(matchRoom.players.values());
  let c0 = 0;
  let c1 = 0;
  for (const p of list) {
    if (p.teamIndex === 0 && c0 < cap) {
      c0++;
    } else if (p.teamIndex === 1 && c1 < cap) {
      c1++;
    } else if (c0 < cap) {
      p.teamIndex = 0;
      c0++;
    } else {
      p.teamIndex = 1;
      c1++;
    }
  }
}

export function validateCanStart(matchRoom: PokeMatchRoom): string | null {
  const connected = Array.from(matchRoom.players.values()).filter((p) => p.connected);
  if (connected.length === 0) return 'No hay jugadores conectados.';

  if (!matchRoom.settings.fillWithBots) {
    const team0 = connected.filter((p) => p.teamIndex === 0);
    const team1 = connected.filter((p) => p.teamIndex === 1);
    if (team0.length === 0 || team1.length === 0) {
      return 'Necesitas al menos 1 jugador en cada equipo (o activa "Rellenar con Bots").';
    }
  }
  return null;
}

export function beginCountdown(matchRoom: PokeMatchRoom, seconds: number): void {
  if (roomRegistry.isDraining()) {
    matchRoom.broadcast('room_error', {
      message: 'El servidor se está reiniciando: espera un momento y vuelve a intentarlo.',
    });
    return;
  }
  cancelCountdown(matchRoom);
  matchRoom.phase = 'countdown';
  matchRoom.countdownSeconds = seconds;
  matchRoom.rematchVotes.clear();
  matchRoom.stayAsTeamVotes.clear();
  matchRoom.stayPartyInfoByTeam[0] = null;
  matchRoom.stayPartyInfoByTeam[1] = null;
  matchRoom.stayPartyCreatingByTeam[0] = false;
  matchRoom.stayPartyCreatingByTeam[1] = false;
  syncRegistry(matchRoom);
  broadcastLobbyState(matchRoom);

  matchRoom.countdownTimer = setInterval(() => {
    try {
      matchRoom.countdownSeconds -= 1;
      if (matchRoom.countdownSeconds <= 0) {
        cancelCountdown(matchRoom);
        matchSys.launchAuthoritativeMatch(matchRoom);
      } else {
        broadcastLobbyState(matchRoom);
      }
    } catch (err) {
      console.error(`[PokeMatchRoom ${matchRoom.roomId}] countdownTimer error:`, err);
      cancelCountdown(matchRoom);
    }
  }, 1000);
}

export function cancelCountdown(matchRoom: PokeMatchRoom): void {
  if (matchRoom.countdownTimer) {
    clearInterval(matchRoom.countdownTimer);
    matchRoom.countdownTimer = null;
  }
  if (matchRoom.phase === 'countdown') {
    matchRoom.phase = 'lobby';
    matchRoom.countdownSeconds = 0;
    syncRegistry(matchRoom);
  }
}

export function resetToLobby(matchRoom: PokeMatchRoom): void {
  matchRoom.autoDispose = true;
  matchRoom.engine = null;
  matchRoom.carveHistory = [];
  matchRoom.carveHistoryStartVersion = 0;
  matchRoom.pendingCarves = [];
  matchRoom.pendingEvents = [];
  matchRoom.lastRankingDeltas = [];
  matchRoom.surrenderVotes[0] = null;
  matchRoom.surrenderVotes[1] = null;
  matchRoom.afkTakenOverIds.clear();
  matchRoom.initialMatchInitSent.clear();
  matchRoom.phase = 'lobby';
  matchRoom.rematchVotes.clear();
  matchRoom.stayAsTeamVotes.clear();
  matchRoom.stayPartyCreatingByTeam[0] = false;
  matchRoom.stayPartyCreatingByTeam[1] = false;
  matchRoom.stayPartyInfoByTeam[0] = null;
  matchRoom.stayPartyInfoByTeam[1] = null;
  matchRoom.settings.mapSeed = randomSeed();
  presenceRegistry.clearActiveMatchesForRoom(matchRoom.roomId);

  // Fix ghost players: drop anyone who disconnected during the match!
  pruneDisconnectedPlayers(matchRoom);

  for (const p of matchRoom.players.values()) {
    p.ready = false;
    presenceRegistry.setStatus(
      p.playerId,
      'in_lobby',
      `En sala ${matchRoom.settings.mode.toUpperCase()}`,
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
  if (!matchRoom.hostSessionId) reassignHost(matchRoom);
  syncRegistry(matchRoom);
  broadcastLobbyState(matchRoom);
}

export function getLobbySnapshot(
  matchRoom: PokeMatchRoom,
  includeChat: boolean = false,
  viewerTeamIndex?: OnlineTeamSide,
  isSpectatorViewer: boolean = false,
): LobbySnapshot {
  const partyLabelMap = new Map<string, string>();
  const players: LobbyPlayerInfo[] = [];
  for (const p of matchRoom.players.values()) {
    let partyLabel: string | undefined;
    if (p.partyCode) {
      partyLabel = partyLabelMap.get(p.partyCode);
      if (!partyLabel) {
        partyLabel = String.fromCharCode(65 + (partyLabelMap.size % 26));
        partyLabelMap.set(p.partyCode, partyLabel);
      }
    }
    players.push({
      ...p,
      sessionId: p.isHost ? p.sessionId : '',
      partyCode: partyLabel,
    });
  }

  // Hide rival team's surrender votes AND hide all surrender votes from spectators!
  const activeSurrenderMap: Partial<Record<OnlineTeamSide, SurrenderVoteState>> = {};
  if (!isSpectatorViewer) {
    if (viewerTeamIndex !== undefined) {
      const own = matchRoom.surrenderVotes[viewerTeamIndex];
      if (own) activeSurrenderMap[viewerTeamIndex] = own;
    } else {
      if (matchRoom.surrenderVotes[0]) activeSurrenderMap[0] = matchRoom.surrenderVotes[0];
      if (matchRoom.surrenderVotes[1]) activeSurrenderMap[1] = matchRoom.surrenderVotes[1];
    }
  }

  return {
    roomId: matchRoom.roomId,
    roomCode: matchRoom.settings.roomCode,
    phase: matchRoom.phase,
    countdownSeconds: matchRoom.countdownSeconds,
    isRankedMatch: matchRoom.isRankedMatch,
    isMatchedRoom: matchRoom.isMatchedRoom,
    roomLocked: matchRoom.roomLocked,
    spectatorsCount: matchRoom.spectators.size,
    tournament: matchRoom.tournament.getSnapshot(),
    settings: matchRoom.settings,
    players,
    hostSessionId: matchRoom.hostSessionId,
    ...(includeChat && !isSpectatorViewer ? { chat: [...matchRoom.chat] } : {}),
    rematchVotes: Array.from(matchRoom.rematchVotes),
    stayAsTeamVotes: Array.from(matchRoom.stayAsTeamVotes),
    surrenderVote: isSpectatorViewer
      ? null
      : viewerTeamIndex !== undefined
        ? matchRoom.surrenderVotes[viewerTeamIndex] ?? null
        : matchRoom.surrenderVotes[0] ?? matchRoom.surrenderVotes[1] ?? null,
    surrenderVotes: activeSurrenderMap,
  };
}

export function broadcastLobbyState(matchRoom: PokeMatchRoom, except?: Client): void {
  // Always deliver spectators a clean snapshot without team surrender votes!
  if (matchRoom.surrenderVotes[0] || matchRoom.surrenderVotes[1] || matchRoom.spectators.size > 0) {
    const snap0 = getLobbySnapshot(matchRoom, false, 0, false);
    const snap1 = getLobbySnapshot(matchRoom, false, 1, false);
    const snapSpec = getLobbySnapshot(matchRoom, false, undefined, true);
    for (const c of matchRoom.clients) {
      if (except && c.sessionId === except.sessionId) continue;
      if (matchRoom.spectators.has(c.sessionId)) {
        c.send('lobby_state', snapSpec);
        continue;
      }
      const p = matchRoom.getPlayerByClient(c);
      c.send('lobby_state', p?.teamIndex === 1 ? snap1 : snap0);
    }
    return;
  }
  matchRoom.broadcast('lobby_state', getLobbySnapshot(matchRoom, false), except ? { except } : undefined);
}

export function syncRegistry(matchRoom: PokeMatchRoom): void {
  let connectedCount = 0;
  let hostName = 'Sala Pública';
  for (const p of matchRoom.players.values()) {
    if (p.connected) connectedCount++;
    if (p.isHost) hostName = p.name;
  }
  roomRegistry.setRoomPlayerCount(matchRoom.roomId, connectedCount);

  if (matchRoom.settings.privacy === 'public' && !matchRoom.isMatchedRoom && !matchRoom.roomLocked) {
    roomRegistry.upsertPublicListing({
      roomId: matchRoom.roomId,
      roomCode: matchRoom.settings.roomCode,
      mode: matchRoom.settings.mode,
      playersCount: connectedCount,
      maxPlayers: maxPerTeamFor(matchRoom.settings.mode) * 2,
      phase: matchRoom.phase,
      biome: matchRoom.settings.biome,
      hostName,
    });
  } else {
    roomRegistry.removePublicListing(matchRoom.roomId);
  }
}

export function pushChat(
  matchRoom: PokeMatchRoom,
  senderId: string | undefined,
  senderName: string,
  teamIndex: OnlineTeamSide | -1,
  text: string,
  system: boolean,
  except?: Client,
  channel: ChatChannel = 'all',
): void {
  const msg: OnlineChatMessage = {
    id: `chat_${matchRoom.chatSeq++}`,
    senderId,
    senderName,
    teamIndex,
    channel,
    text,
    timestamp: Date.now(),
    system,
  };
  if (channel === 'all') {
    matchRoom.chat.push(msg);
    if (matchRoom.chat.length > 40) matchRoom.chat.shift();
    matchRoom.broadcast('chat_msg', msg, except ? { except } : undefined);
  } else {
    // Team-only chat: deliver only to teammates!
    for (const c of matchRoom.clients) {
      if (except && c.sessionId === except.sessionId) continue;
      const p = matchRoom.getPlayerByClient(c);
      if (p && p.teamIndex === teamIndex) {
        c.send('chat_msg', msg);
      }
    }
  }
}

export function pushThrottledJoinLeaveChat(
  matchRoom: PokeMatchRoom,
  playerId: string,
  text: string,
  except?: Client,
): void {
  const now = Date.now();
  const last = matchRoom.lastJoinLeaveChatAt.get(playerId) ?? 0;
  if (now - last < 8_000) return;
  matchRoom.lastJoinLeaveChatAt.set(playerId, now);
  pushChat(matchRoom, undefined, 'Sistema', -1, text, true, except);
}

export function clearSurrenderTimers(matchRoom: PokeMatchRoom): void {
  if (matchRoom.surrenderTimers[0]) {
    clearTimeout(matchRoom.surrenderTimers[0]);
    matchRoom.surrenderTimers[0] = null;
  }
  if (matchRoom.surrenderTimers[1]) {
    clearTimeout(matchRoom.surrenderTimers[1]);
    matchRoom.surrenderTimers[1] = null;
  }
  matchRoom.surrenderVotes[0] = null;
  matchRoom.surrenderVotes[1] = null;
}
