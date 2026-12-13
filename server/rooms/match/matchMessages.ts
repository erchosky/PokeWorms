import type { Client } from '@colyseus/core';
import type { GameEngine } from '../../../src/engine/GameEngine';
import type { LobbyPlayerInfo } from '../../../src/net/protocol';
import type { GuardedMessageKind } from '../../security/roomSecurity';
import type { PokeMatchRoom } from '../PokeMatchRoom';

export interface MatchMessageContext {
  client: Client;
  player: LobbyPlayerInfo;
  engine: GameEngine;
  ip: string | undefined;
}

interface MatchMessageOptions {
  /** Only the player whose worm is active may send it (gameplay commands). */
  requireControl?: boolean;
  /** The message carries no payload (e.g. a toggle). */
  noPayload?: boolean;
}

/**
 * Registers an in-match message from a seated player. Every such handler used to repeat the
 * same checks; here they run once, in one order: payload shape, match running, sender seated,
 * per-kind rate limit (strikes count towards the spam kick), and optionally turn ownership.
 */
export function onMatchMessage<T extends object>(
  matchRoom: PokeMatchRoom,
  type: string,
  guard: GuardedMessageKind,
  handler: (msg: T, ctx: MatchMessageContext) => void,
  options: MatchMessageOptions = {},
): void {
  matchRoom.onMessage(type, (client: Client, raw: unknown) => {
    let msg: T;
    if (options.noPayload) {
      msg = {} as T;
    } else {
      if (!raw || typeof raw !== 'object') return;
      msg = raw as T;
    }
    const engine = matchRoom.engine;
    if (matchRoom.phase !== 'playing' || !engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, guard, { ip, userId: player.playerId })) return;
    if (options.requireControl && !engine.canPlayerControl(player.playerId)) return;
    handler(msg, { client, player, engine, ip });
  });
}
