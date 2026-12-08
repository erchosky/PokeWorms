import { matchMaker } from '@colyseus/core';
import { LobbyPlayerInfo, OnlineTeamSide } from '../../../src/net/protocol';
import { roomRegistry } from '../../roomRegistry';
import { MAX_SPECTATORS, maxPerTeamFor, randomSeed } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';

/** Tournaments and post-match flow: rematch, stay-as-team parties, surrender votes. */
export function registerPostMatchHandlers(matchRoom: PokeMatchRoom): void {
  matchRoom.onMessage('start_tournament', (client) => {
    if (client.sessionId !== matchRoom.hostSessionId || matchRoom.isMatchedRoom || matchRoom.phase !== 'lobby') return;
    if (matchRoom.settings.privacy === 'public') {
      client.send('room_error', { message: 'Los torneos solo se pueden iniciar en salas privadas.' });
      return;
    }
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    const connected = Array.from(matchRoom.players.values())
      .filter((p) => p.connected)
      .map((p) => ({ playerId: p.playerId, name: p.name, elo: p.elo }));
    const res = matchRoom.tournament.start(connected);
    if (!res.ok) {
      client.send('room_error', { message: res.error });
      return;
    }
    matchRoom.tournament.setPreviousRoomSettings(matchRoom.settings.mode, matchRoom.settings.fillWithBots);
    matchRoom.settings.mode = '1v1';
    matchRoom.settings.fillWithBots = false;
    const cur = matchRoom.tournament.getCurrentMatch();
    const byeNote = res.byeCount > 0 ? ` (${res.byeCount} pase(s) directo(s) BYE por ranking ELO)` : '';
    lobbySys.pushChat(matchRoom, 
      undefined,
      'Sistema',
      -1,
      `🏆 ¡Torneo casual de ${res.state.size} plazas iniciado${byeNote}! Primer cruce: ${cur?.playerAName ?? '?'} vs ${cur?.playerBName ?? '?'}.`,
      true,
    );
    lobbySys.broadcastLobbyState(matchRoom);
  });

  matchRoom.onMessage('cancel_tournament', (client) => {
    if (client.sessionId !== matchRoom.hostSessionId || matchRoom.isMatchedRoom) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip })) return;
    if (!matchRoom.tournament.getSnapshot()) return;
    const prev = matchRoom.tournament.getPreviousRoomSettings();
    matchRoom.tournament.reset();
    if (prev) {
      matchRoom.settings.mode = prev.mode;
      matchRoom.settings.fillWithBots = prev.fillWithBots;
      matchRoom.maxClients = maxPerTeamFor(prev.mode) * 2 + MAX_SPECTATORS;
    }
    lobbySys.pushChat(matchRoom, 
      undefined,
      'Sistema',
      -1,
      '🏆 El anfitrión ha cancelado el torneo (la partida en curso continúa como casual).',
      true,
    );
    lobbySys.broadcastLobbyState(matchRoom);
  });

  matchRoom.onMessage('rematch_vote', (client) => {
    const player = matchRoom.getPlayerByClient(client);
    if (!player || matchRoom.phase !== 'finished') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    matchRoom.rematchVotes.add(player.playerId);
    lobbySys.broadcastLobbyState(matchRoom);

    const connectedPlayers: LobbyPlayerInfo[] = [];
    for (const p of matchRoom.players.values()) {
      if (p.connected) connectedPlayers.push(p);
    }
    if (
      connectedPlayers.length > 0 &&
      connectedPlayers.every((p) => matchRoom.rematchVotes.has(p.playerId)) &&
      lobbySys.validateCanStart(matchRoom) === null
    ) {
      matchRoom.settings.mapSeed = randomSeed();
      lobbySys.beginCountdown(matchRoom, matchRoom.defaultCountdownSeconds);
    }
  });

  matchRoom.onMessage('stay_as_team', async (client) => {
    const player = matchRoom.getPlayerByClient(client);
    if (!player || matchRoom.phase !== 'finished') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;
    const side = player.teamIndex;
    matchRoom.stayAsTeamVotes.add(player.playerId);
    lobbySys.broadcastLobbyState(matchRoom);

    // If this team's post-match party already exists, immediately invite this 3rd/4th teammate too!
    const existingParty = matchRoom.stayPartyInfoByTeam[side];
    if (existingParty) {
      client.send('stay_party_created', {
        partyRoomId: existingParty.partyRoomId,
        partyCode: existingParty.partyCode,
        mode: matchRoom.settings.mode,
      });
      return;
    }
    if (matchRoom.stayPartyCreatingByTeam[side]) return;

    const teammates: LobbyPlayerInfo[] = [];
    let teamVoteCount = 0;
    for (const p of matchRoom.players.values()) {
      if (p.connected && p.teamIndex === side) {
        teammates.push(p);
        if (matchRoom.stayAsTeamVotes.has(p.playerId)) teamVoteCount++;
      }
    }
    if (teamVoteCount >= Math.min(2, teammates.length)) {
      matchRoom.stayPartyCreatingByTeam[side] = true;
      try {
        const partyCache = await matchMaker.createRoom('party_lobby', {
          mode: matchRoom.settings.mode,
          queueType: matchRoom.settings.queueType ?? 'casual',
        });
        const partyCode =
          roomRegistry.getMatchCodeForRoom(partyCache.roomId) ??
          (partyCache.metadata?.partyCode as string | undefined) ??
          '';
        matchRoom.stayPartyInfoByTeam[side] = { partyRoomId: partyCache.roomId, partyCode };
        for (const c of matchRoom.clients) {
          const p = matchRoom.getPlayerByClient(c);
          if (p && p.teamIndex === side && matchRoom.stayAsTeamVotes.has(p.playerId)) {
            c.send('stay_party_created', {
              partyRoomId: partyCache.roomId,
              partyCode,
              mode: matchRoom.settings.mode,
            });
          }
        }
      } catch (err) {
        console.error('[PokeMatchRoom] Error creando grupo post-partida:', err);
      } finally {
        matchRoom.stayPartyCreatingByTeam[side] = false;
      }
    }
  });

  matchRoom.onMessage('surrender_vote', (client) => {
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || !matchRoom.participatingPlayerIds.has(player.playerId)) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'lobby_action', { ip, userId: player.playerId })) return;

    // In tournament matches, map side strictly to active bracket slot (never lobby teamIndex!)
    let side: OnlineTeamSide = player.teamIndex;
    if (matchRoom.tournament.isActive()) {
      if (!matchRoom.tournament.isActiveDuelist(player.playerId)) return;
      const cur = matchRoom.tournament.getCurrentMatch();
      if (!cur) return;
      side = cur.playerAId === player.playerId ? 0 : 1;
    }
    const now = Date.now();
    let eligibleHumans = 0;
    if (matchRoom.tournament.isActive()) {
      eligibleHumans = 1;
    } else {
      for (const p of matchRoom.players.values()) {
        if (p.teamIndex !== side || !matchRoom.participatingPlayerIds.has(p.playerId)) continue;
        if (p.connected) {
          eligibleHumans++;
        } else if (!matchRoom.abandonedPlayerIds.has(p.playerId)) {
          const droppedAt = matchRoom.disconnectedAtByPlayerId.get(p.playerId) ?? 0;
          if (now - droppedAt < 30_000) eligibleHumans++;
        }
      }
    }
    const required = Math.max(1, Math.ceil(eligibleHumans * 0.75));
    let vote = matchRoom.surrenderVotes[side];

    if (!vote) {
      if (matchRoom.surrenderTimers[side]) clearTimeout(matchRoom.surrenderTimers[side]!);
      vote = {
        teamIndex: side,
        votes: [player.playerId],
        required,
        expiresAt: now + 20_000,
      };
      matchRoom.surrenderVotes[side] = vote;
      lobbySys.pushChat(matchRoom, 
        undefined,
        'Sistema',
        side,
        `🏳️ ${player.name} propone rendición (1/${required}).`,
        true,
        undefined,
        'team',
      );
      matchRoom.surrenderTimers[side] = setTimeout(() => {
        try {
          matchRoom.surrenderVotes[side] = null;
          matchRoom.surrenderTimers[side] = null;
          lobbySys.broadcastLobbyState(matchRoom);
        } catch {
          // ignore
        }
      }, 20_000);
    } else {
      vote.required = required;
      if (!vote.votes.includes(player.playerId)) {
        vote.votes.push(player.playerId);
      }
    }

    if (vote.votes.length >= vote.required) {
      const losingTeamId = side === 0 ? 'team_1' : 'team_2';
      if (matchRoom.surrenderTimers[side]) {
        clearTimeout(matchRoom.surrenderTimers[side]!);
        matchRoom.surrenderTimers[side] = null;
      }
      matchRoom.surrenderVotes[side] = null;
      matchRoom.endedBySurrender = true;
      matchRoom.surrenderedTeamIndex = side;
      lobbySys.pushChat(matchRoom, 
        undefined,
        'Sistema',
        -1,
        `🏳️ El ${side === 0 ? 'Equipo Rojo' : 'Equipo Azul'} se ha rendido.`,
        true,
      );
      matchRoom.engine.forceTeamDefeat(losingTeamId);
    }

    lobbySys.broadcastLobbyState(matchRoom);
  });
}
