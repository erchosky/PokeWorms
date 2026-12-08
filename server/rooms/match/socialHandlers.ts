import { ChatChannel, QUICK_EMOTES, QuickEmoteId } from '../../../src/net/protocol';
import { validateWorldCoords } from '../../security/roomSecurity';
import { sanitizeChatMessage } from '../../security/textSanitizer';
import type { PokeMatchRoom } from '../PokeMatchRoom';
import * as lobbySys from './lobbyState';

/** Chat and quick emotes. */
export function registerSocialHandlers(matchRoom: PokeMatchRoom): void {
  matchRoom.onMessage<{ text?: string; channel?: ChatChannel }>('chat', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || typeof msg.text !== 'string') return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'chat', { ip, userId: player.playerId })) {
      return;
    }
    const clean = sanitizeChatMessage(msg.text);
    if (!clean) return;
    if (matchRoom.messageGuard.isDuplicateChatSpam(client.sessionId, clean)) return;
    const channel: ChatChannel = msg.channel === 'team' ? 'team' : 'all';
    lobbySys.pushChat(matchRoom, player.playerId, player.name, player.teamIndex, clean, false, undefined, channel);
  });

  matchRoom.onMessage<{ emoteId: QuickEmoteId; wx?: number; wy?: number }>('emote', (client, msg) => {
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    if (!matchRoom.allowCooldown(`${client.sessionId}:emote`, 1200)) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const def = QUICK_EMOTES.find((e) => e.id === msg?.emoteId);
    if (!def) return;

    matchRoom.engine.spawnPlayerEmote(player.playerId, def.bubbleText, def.color);

    if (msg.wx !== undefined || msg.wy !== undefined) {
      const ip = matchRoom.sessionIp.get(client.sessionId);
      const coords = validateWorldCoords(msg.wx, msg.wy, {
        ip,
        userId: player.playerId,
        messageType: 'emote',
      });
      if (coords) {
        matchRoom.broadcastTeamPing(player, coords.wx, coords.wy, `${def.icon} ${def.label}`, def.id);
      }
    }
  });
}
