import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';
import * as matchSys from './matchLifecycle';

/** Connection health: latency pings and full-state resync requests. */
export function registerConnectionHandlers(matchRoom: PokeMatchRoom): void {
  matchRoom.onMessage('ping', (client, msg: { t?: number }) => {
    const player = matchRoom.getPlayerByClient(client);
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'ping', { ip, userId: player?.playerId })) return;
    const safeT =
      typeof msg?.t === 'number' && Number.isFinite(msg.t) ? Math.floor(msg.t) : Date.now();
    // Issue a fresh server-side probe token in pong; client immediately replies with `ping_ack`
    // so the server measures true tamper-proof round-trip RTT!
    const probe = matchRoom.pingProbeSeq++;
    matchRoom.serverPingProbe.set(client.sessionId, { token: probe, sentAt: Date.now() });
    client.send('pong', { t: safeT, probe });
  });

  matchRoom.onMessage<{ probe?: number }>('ping_ack', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || typeof msg.probe !== 'number') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'ping_ack', { ip, userId: player.playerId })) return;
    const pending = matchRoom.serverPingProbe.get(client.sessionId);
    if (pending && pending.token === msg.probe) {
      matchRoom.serverPingProbe.delete(client.sessionId);
      player.pingMs = Math.max(1, Math.min(999, Math.round(Date.now() - pending.sentAt)));
    }
  });

  matchRoom.onMessage<{ includeChat?: boolean; knownTerrainVersion?: number }>(
    'request_state',
    (client, msg) => {
      const ip = matchRoom.sessionIp.get(client.sessionId);
      const pid = matchRoom.sessionToPlayerId.get(client.sessionId);
      if (!matchRoom.messageGuard.checkMessage(client, 'request_state', { ip, userId: pid })) return;
      const safeMsg = msg && typeof msg === 'object' ? msg : {};
      if (pid) {
        client.send('session_identity', {
          playerId: pid,
          guestToken: matchRoom.sessionGuestToken.get(client.sessionId),
        });
      }
      const includeChat = safeMsg.includeChat !== false;
      const player = pid ? matchRoom.players.get(pid) : undefined;
      // Spectators get the same redacted view as on join (no chat history, no team surrender votes)
      const isSpectator = matchRoom.spectators.has(client.sessionId);
      client.send(
        'lobby_state',
        lobbySys.getLobbySnapshot(matchRoom, includeChat && !isSpectator, player?.teamIndex, isSpectator),
      );
      if (matchRoom.engine && (matchRoom.phase === 'playing' || matchRoom.phase === 'finished')) {
        const knownTv =
          typeof safeMsg.knownTerrainVersion === 'number' &&
          Number.isFinite(safeMsg.knownTerrainVersion)
            ? Math.floor(safeMsg.knownTerrainVersion)
            : undefined;
        matchSys.sendMatchInitToClient(matchRoom, client, knownTv);
      }
      if (matchRoom.phase === 'finished' && matchRoom.lastRankingDeltas.length > 0) {
        client.send('ranking_update', matchRoom.lastRankingDeltas);
      }
    },
  );
}
