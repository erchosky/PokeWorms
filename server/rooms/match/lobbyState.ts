import { Client } from '@colyseus/core';
import {
  ChatChannel,
  LobbyPlayerInfo,
  LobbySnapshot,
  OnlineChatMessage,
  OnlineTeamIndex,
  SurrenderVoteState,
} from '../../../src/net/protocol';
import {
  firstEmptyTeamSlot,
  humanCountsBySlot,
  isCustomMode,
  occupiedCustomSlots,
  roomModeLabel,
  sanitizeCustomBots,
  teamSlotsFor,
} from '../../../src/net/onlineTeams';
import { presenceRegistry } from '../../presenceRegistry';
import { roomRegistry } from '../../roomRegistry';
import { maxPerTeamFor, maxPlayersFor, randomSeed } from './roomShared';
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

/**
 * Team slot for a player entering the lobby. Custom rooms default to a fresh team of their own
 * (free-for-all), so teaming up is always an explicit choice; two-sided rooms fill the smaller side.
 */
export function pickJoinTeamIndex(
  matchRoom: PokeMatchRoom,
  requested?: OnlineTeamIndex,
): OnlineTeamIndex {
  const mode = matchRoom.settings.mode;
  const cap = maxPerTeamFor(mode);
  if (isCustomMode(mode)) return pickCustomJoinSlot(matchRoom, requested);
  const counts = teamCounts(matchRoom);
  if (
    typeof requested === 'number' &&
    Number.isInteger(requested) &&
    requested >= 0 &&
    requested < teamSlotsFor(mode) &&
    (counts.get(requested) ?? 0) < cap
  ) {
    return requested;
  }
  return (counts.get(0) ?? 0) <= (counts.get(1) ?? 0) ? 0 : 1;
}

/** Custom rooms: a slot nobody (human or bot) uses; bots never block a human (they make room). */
function pickCustomJoinSlot(matchRoom: PokeMatchRoom, requested?: OnlineTeamIndex): OnlineTeamIndex {
  const humans = customHumanCounts(matchRoom);
  const bots = matchRoom.settings.customBots ?? [];
  const cap = maxPerTeamFor('custom');
  if (
    typeof requested === 'number' &&
    Number.isInteger(requested) &&
    requested >= 0 &&
    requested < teamSlotsFor('custom') &&
    humans[requested] < cap
  ) {
    return requested;
  }
  const empty = firstEmptyTeamSlot('custom', occupiedCustomSlots(humans, bots));
  if (empty !== null) return empty;
  let best = 0;
  for (let i = 0; i < humans.length; i++) if (humans[i] < humans[best]) best = i;
  return best;
}

/** Humans per custom team slot (connected or reconnecting: their place is kept). */
export function customHumanCounts(matchRoom: PokeMatchRoom): number[] {
  return humanCountsBySlot(Array.from(matchRoom.players.values(), (p) => p.teamIndex));
}

/**
 * Re-validates the custom bot layout after anything that moves humans: a human taking a place in
 * a full team pushes one bot out; outside custom rooms there are never lobby bots.
 */
export function normalizeCustomBots(matchRoom: PokeMatchRoom): void {
  matchRoom.settings.customBots = isCustomMode(matchRoom.settings.mode)
    ? sanitizeCustomBots(matchRoom.settings.customBots, customHumanCounts(matchRoom))
    : [];
}

export function teamCounts(matchRoom: PokeMatchRoom): Map<OnlineTeamIndex, number> {
  const counts = new Map<OnlineTeamIndex, number>();
  for (const p of matchRoom.players.values()) {
    counts.set(p.teamIndex, (counts.get(p.teamIndex) ?? 0) + 1);
  }
  return counts;
}

/** After a mode change: squeeze everyone into the slots/caps the new mode allows. */
export function rebalanceTeamsForMode(matchRoom: PokeMatchRoom): void {
  const mode = matchRoom.settings.mode;
  const cap = maxPerTeamFor(mode);
  const slots = teamSlotsFor(mode);
  const counts = new Map<OnlineTeamIndex, number>();
  const overflow: LobbyPlayerInfo[] = [];
  for (const p of matchRoom.players.values()) {
    const n = counts.get(p.teamIndex) ?? 0;
    if (p.teamIndex < slots && n < cap) {
      counts.set(p.teamIndex, n + 1);
    } else {
      overflow.push(p);
    }
  }
  for (const p of overflow) {
    let target = 0;
    let best = Infinity;
    for (let i = 0; i < slots; i++) {
      const n = counts.get(i) ?? 0;
      if (n < cap && n < best) {
        best = n;
        target = i;
      }
    }
    p.teamIndex = target;
    p.ready = false;
    counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  normalizeCustomBots(matchRoom);
}

export function validateCanStart(matchRoom: PokeMatchRoom): string | null {
  const connected = Array.from(matchRoom.players.values()).filter((p) => p.connected);
  if (connected.length === 0) return 'No hay jugadores conectados.';

  const distinctTeams = new Set(connected.map((p) => p.teamIndex)).size;
  if (isCustomMode(matchRoom.settings.mode)) {
    const humans = humanCountsBySlot(connected.map((p) => p.teamIndex));
    const bots = sanitizeCustomBots(matchRoom.settings.customBots, humans);
    if (occupiedCustomSlots(humans, bots).length < 2) {
      return 'Hacen falta al menos 2 equipos: que alguien vaya solo o añade bots.';
    }
    return null;
  }
  if (!matchRoom.settings.fillWithBots && distinctTeams < 2) {
    return 'Necesitas al menos 1 jugador en cada equipo (o activa "Rellenar con Bots").';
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
  matchRoom.stayPartyInfoByTeam.clear();
  matchRoom.stayPartyCreatingByTeam.clear();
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
  clearSurrenderTimers(matchRoom);
  matchRoom.afkTakenOverIds.clear();
  matchRoom.initialMatchInitSent.clear();
  matchRoom.phase = 'lobby';
  matchRoom.rematchVotes.clear();
  matchRoom.stayAsTeamVotes.clear();
  matchRoom.stayPartyCreatingByTeam.clear();
  matchRoom.stayPartyInfoByTeam.clear();
  matchRoom.settings.mapSeed = randomSeed();
  presenceRegistry.clearActiveMatchesForRoom(matchRoom.roomId);

  // Fix ghost players: drop anyone who disconnected during the match!
  pruneDisconnectedPlayers(matchRoom);

  for (const p of matchRoom.players.values()) {
    p.ready = false;
    presenceRegistry.setStatus(
      p.playerId,
      'in_lobby',
      roomStatusLabel(matchRoom),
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
  viewerTeamIndex?: OnlineTeamIndex,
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

  // Hide rival teams' surrender votes AND hide all surrender votes from spectators!
  const activeSurrenderMap: Partial<Record<OnlineTeamIndex, SurrenderVoteState>> = {};
  let ownSurrenderVote: SurrenderVoteState | null = null;
  if (!isSpectatorViewer) {
    if (viewerTeamIndex !== undefined) {
      ownSurrenderVote = matchRoom.surrenderVotes.get(viewerTeamIndex) ?? null;
      if (ownSurrenderVote) activeSurrenderMap[viewerTeamIndex] = ownSurrenderVote;
    } else {
      for (const [team, vote] of matchRoom.surrenderVotes) {
        activeSurrenderMap[team] = vote;
        ownSurrenderVote ??= vote;
      }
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
    surrenderVote: ownSurrenderVote,
    surrenderVotes: activeSurrenderMap,
  };
}

export function broadcastLobbyState(matchRoom: PokeMatchRoom, except?: Client): void {
  // Per-team views while any surrender vote is open; spectators always get a clean snapshot
  if (matchRoom.surrenderVotes.size > 0 || matchRoom.spectators.size > 0) {
    const byTeam = new Map<OnlineTeamIndex, LobbySnapshot>();
    let snapSpec: LobbySnapshot | null = null;
    for (const c of matchRoom.clients) {
      if (except && c.sessionId === except.sessionId) continue;
      if (matchRoom.spectators.has(c.sessionId)) {
        snapSpec ??= getLobbySnapshot(matchRoom, false, undefined, true);
        c.send('lobby_state', snapSpec);
        continue;
      }
      const team = matchRoom.getPlayerByClient(c)?.teamIndex ?? 0;
      let snap = byTeam.get(team);
      if (!snap) {
        snap = getLobbySnapshot(matchRoom, false, team, false);
        byTeam.set(team, snap);
      }
      c.send('lobby_state', snap);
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
      maxPlayers: maxPlayersFor(matchRoom.settings.mode),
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
  teamIndex: OnlineTeamIndex | -1,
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
  for (const timer of matchRoom.surrenderTimers.values()) clearTimeout(timer);
  matchRoom.surrenderTimers.clear();
  matchRoom.surrenderVotes.clear();
}

/** Presence line shown to friends ("En sala 4V4", "En sala Personalizada"). */
export function roomStatusLabel(matchRoom: PokeMatchRoom): string {
  return `En sala ${roomModeLabel(matchRoom.settings.mode)}`;
}
