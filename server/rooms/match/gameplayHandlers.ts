import { WeaponId } from '../../../src/data/weapons';
import {
  ClientAimMessage,
  ClientInputMessage,
  ClientMapClickMessage,
  ClientSelectWeaponMessage,
  ClientSetFuseMessage,
  QuickEmoteId,
} from '../../../src/net/protocol';
import {
  isMeaningfulInput,
  reconcileLagCompensatedPower,
  sanitizeInputPatch,
  validateWorldCoords,
} from '../../security/roomSecurity';
import { sanitizeChatMessage } from '../../security/textSanitizer';
import { VALID_WEAPON_IDS, VALID_EMOTE_IDS } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';

/** Authoritative gameplay commands (input, aim, weapons, map clicks) and team map pings. */
export function registerGameplayHandlers(matchRoom: PokeMatchRoom): void {
  // ==================== AUTHORITATIVE GAMEPLAY COMMANDS ====================

  matchRoom.onMessage<ClientInputMessage>('input', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'input', { ip, userId: player.playerId })) {
      return;
    }
    if (msg.patch && typeof msg.patch === 'object') {
      const safePatch = sanitizeInputPatch(msg.patch, false);
      if (!safePatch) return;
      if (matchRoom.afkTakenOverIds.has(player.playerId) && isMeaningfulInput(safePatch)) {
        matchRoom.reclaimPlayerControl(player);
      }
      if (!matchRoom.engine.canPlayerControl(player.playerId)) return;

      // Track charge start & apply bounded lag-compensated shot power on release so
      // RTT jitter never skews ranked shots while still blocking instant-max-power spoofing.
      const nowMs = Date.now();
      if (safePatch.fireJustPressed || (safePatch.fireHeld && !matchRoom.playerChargeStartMs.has(player.playerId))) {
        matchRoom.playerChargeStartMs.set(player.playerId, nowMs);
      }
      if (safePatch.cancelCharge) {
        matchRoom.playerChargeStartMs.delete(player.playerId);
      }
      if (safePatch.fireJustReleased) {
        const startedAt = matchRoom.playerChargeStartMs.get(player.playerId);
        matchRoom.playerChargeStartMs.delete(player.playerId);
        const activeWorm = matchRoom.engine.getActiveWorm();
        const serverRatio =
          activeWorm && activeWorm.isCharging
            ? activeWorm.chargeRatio
            : startedAt !== undefined
              ? Math.max(0.08, Math.min(1, (nowMs - startedAt) / 1150))
              : 0.5;
        const boundedPower = reconcileLagCompensatedPower(
          (msg.patch as { firePower?: unknown }).firePower,
          serverRatio,
        );
        if (boundedPower !== undefined) {
          safePatch.firePower = boundedPower;
        }
      }

      if (player.playerId === matchRoom.lastTurnOwnerPlayerId && isMeaningfulInput(safePatch)) {
        matchRoom.turnHadHumanInput = true;
        matchRoom.afkTimeouts.delete(player.playerId);
      }
      matchRoom.engine.setInput(safePatch);
    }
  });

  matchRoom.onMessage<ClientAimMessage>('aim', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'aim', { ip, userId: player.playerId })) {
      return;
    }
    if (!matchRoom.engine.canPlayerControl(player.playerId)) return;
    const coords = validateWorldCoords(msg.wx, msg.wy, {
      ip,
      userId: player.playerId,
      messageType: 'aim',
    });
    if (coords) {
      if (player.playerId === matchRoom.lastTurnOwnerPlayerId) {
        matchRoom.turnHadHumanInput = true;
        matchRoom.afkTimeouts.delete(player.playerId);
      }
      matchRoom.engine.aimTowardWorldPoint(coords.wx, coords.wy);
    }
  });

  matchRoom.onMessage<ClientSelectWeaponMessage>('select_weapon', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'weapon_action', { ip, userId: player.playerId })) return;
    if (!matchRoom.engine.canPlayerControl(player.playerId)) return;
    if (typeof msg.weaponId === 'string' && VALID_WEAPON_IDS.has(msg.weaponId)) {
      if (player.playerId === matchRoom.lastTurnOwnerPlayerId) {
        matchRoom.turnHadHumanInput = true;
        matchRoom.afkTimeouts.delete(player.playerId);
      }
      matchRoom.engine.selectWeapon(msg.weaponId as WeaponId, false);
    }
  });

  matchRoom.onMessage<ClientSetFuseMessage>('set_fuse', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    if (!matchRoom.allowWindow(`${client.sessionId}:cmd`, 20)) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || !matchRoom.engine.canPlayerControl(player.playerId)) return;
    if (typeof msg.seconds === 'number' && Number.isFinite(msg.seconds)) {
      matchRoom.engine.setGrenadeFuse(Math.max(1, Math.min(5, Math.round(msg.seconds))), false);
    }
  });

  matchRoom.onMessage('toggle_airstrike_dir', (client) => {
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    if (!matchRoom.allowWindow(`${client.sessionId}:cmd`, 20)) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player || !matchRoom.engine.canPlayerControl(player.playerId)) return;
    matchRoom.engine.toggleAirstrikeDirection(false);
  });

  matchRoom.onMessage<ClientMapClickMessage>('map_click', (client, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (matchRoom.phase !== 'playing' || !matchRoom.engine) return;
    const player = matchRoom.getPlayerByClient(client);
    if (!player) return;
    const ip = matchRoom.sessionIp.get(client.sessionId);
    if (!matchRoom.messageGuard.checkMessage(client, 'map_click', { ip, userId: player.playerId })) {
      return;
    }
    if (!matchRoom.engine.canPlayerControl(player.playerId)) return;
    const coords = validateWorldCoords(msg.wx, msg.wy, {
      ip,
      userId: player.playerId,
      messageType: 'map_click',
    });
    if (coords) {
      const angle = typeof msg.angle === 'number' && Number.isFinite(msg.angle) ? msg.angle : undefined;
      matchRoom.engine.handleMapClick(coords.wx, coords.wy, false, angle);
    }
  });

  matchRoom.onMessage<{ wx?: number; wy?: number; label?: string; emoteId?: QuickEmoteId }>(
    'map_ping',
    (client, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (matchRoom.phase !== 'playing') return;
      const player = matchRoom.getPlayerByClient(client);
      if (!player) return;
      const ip = matchRoom.sessionIp.get(client.sessionId);
      if (!matchRoom.messageGuard.checkMessage(client, 'map_ping', { ip, userId: player.playerId })) {
        return;
      }
      const coords = validateWorldCoords(msg.wx, msg.wy, {
        ip,
        userId: player.playerId,
        messageType: 'map_ping',
      });
      if (!coords) return;
      const label =
        typeof msg.label === 'string'
          ? sanitizeChatMessage(msg.label).slice(0, 28) || undefined
          : undefined;
      // Strictly validate emoteId against allowlist (never relay unvalidated objects!)
      const safeEmoteId =
        typeof msg.emoteId === 'string' && VALID_EMOTE_IDS.has(msg.emoteId)
          ? (msg.emoteId as QuickEmoteId)
          : undefined;
      matchRoom.broadcastTeamPing(player, coords.wx, coords.wy, label, safeEmoteId);
    },
  );
}
