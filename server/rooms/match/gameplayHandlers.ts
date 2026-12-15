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
import { onMatchMessage } from './matchMessages';

/** Full-charge time used to estimate shot power when the client's value is missing. */
const FULL_CHARGE_MS = 1150;

/** Authoritative gameplay commands (input, aim, weapons, map clicks) and team map pings. */
export function registerGameplayHandlers(matchRoom: PokeMatchRoom): void {
  onMatchMessage<ClientInputMessage>(matchRoom, 'input', 'input', (msg, { player, engine }) => {
    if (!msg.patch || typeof msg.patch !== 'object') return;
    const safePatch = sanitizeInputPatch(msg.patch, false);
    if (!safePatch) return;
    const meaningful = isMeaningfulInput(safePatch);
    if (meaningful && matchRoom.afk.takenOver.has(player.playerId)) {
      matchRoom.reclaimPlayerControl(player);
    }
    if (!engine.canPlayerControl(player.playerId)) return;

    // Track charge start & apply bounded lag-compensated shot power on release so RTT jitter
    // never skews ranked shots while still blocking instant-max-power spoofing.
    const nowMs = Date.now();
    const chargeStarts = matchRoom.playerChargeStartMs;
    if (safePatch.fireJustPressed || (safePatch.fireHeld && !chargeStarts.has(player.playerId))) {
      chargeStarts.set(player.playerId, nowMs);
    }
    if (safePatch.cancelCharge) chargeStarts.delete(player.playerId);
    if (safePatch.fireJustReleased) {
      const startedAt = chargeStarts.get(player.playerId);
      chargeStarts.delete(player.playerId);
      const activeWorm = engine.getActiveWorm();
      const serverRatio =
        activeWorm && activeWorm.isCharging
          ? activeWorm.chargeRatio
          : startedAt !== undefined
            ? Math.max(0.08, Math.min(1, (nowMs - startedAt) / FULL_CHARGE_MS))
            : 0.5;
      const boundedPower = reconcileLagCompensatedPower(
        (msg.patch as { firePower?: unknown }).firePower,
        serverRatio,
      );
      if (boundedPower !== undefined) safePatch.firePower = boundedPower;
    }

    if (meaningful) matchRoom.afk.noteInput(player.playerId);
    engine.setInput(safePatch);
  });

  onMatchMessage<ClientAimMessage>(matchRoom, 'aim', 'aim', (msg, { player, engine, ip }) => {
    const coords = validateWorldCoords(msg.wx, msg.wy, { ip, userId: player.playerId, messageType: 'aim' });
    if (!coords) return;
    matchRoom.afk.noteInput(player.playerId);
    engine.aimTowardWorldPoint(coords.wx, coords.wy);
  }, { requireControl: true });

  onMatchMessage<ClientSelectWeaponMessage>(matchRoom, 'select_weapon', 'weapon_action', (msg, { player, engine }) => {
    if (typeof msg.weaponId !== 'string' || !VALID_WEAPON_IDS.has(msg.weaponId)) return;
    matchRoom.afk.noteInput(player.playerId);
    engine.selectWeapon(msg.weaponId, false);
  }, { requireControl: true });

  onMatchMessage<ClientSetFuseMessage>(matchRoom, 'set_fuse', 'command', (msg, { engine }) => {
    if (typeof msg.seconds !== 'number' || !Number.isFinite(msg.seconds)) return;
    engine.setGrenadeFuse(Math.max(1, Math.min(5, Math.round(msg.seconds))), false);
  }, { requireControl: true });

  onMatchMessage(matchRoom, 'toggle_airstrike_dir', 'command', (_msg, { engine }) => {
    engine.toggleAirstrikeDirection(false);
  }, { requireControl: true, noPayload: true });

  // Signature move of the active worm (validated by the engine: 1 charge, PLAYER_CONTROL only)
  onMatchMessage(matchRoom, 'use_signature', 'command', (_msg, { player, engine }) => {
    matchRoom.afk.noteInput(player.playerId);
    engine.useSignature(false);
  }, { requireControl: true, noPayload: true });

  onMatchMessage<ClientMapClickMessage>(matchRoom, 'map_click', 'map_click', (msg, { player, engine, ip }) => {
    const coords = validateWorldCoords(msg.wx, msg.wy, { ip, userId: player.playerId, messageType: 'map_click' });
    if (!coords) return;
    const angle = typeof msg.angle === 'number' && Number.isFinite(msg.angle) ? msg.angle : undefined;
    engine.handleMapClick(coords.wx, coords.wy, false, angle);
  }, { requireControl: true });

  onMatchMessage<{ wx?: number; wy?: number; label?: string; emoteId?: QuickEmoteId }>(
    matchRoom,
    'map_ping',
    'map_ping',
    (msg, { player, ip }) => {
      const coords = validateWorldCoords(msg.wx, msg.wy, { ip, userId: player.playerId, messageType: 'map_ping' });
      if (!coords) return;
      const label =
        typeof msg.label === 'string' ? sanitizeChatMessage(msg.label).slice(0, 28) || undefined : undefined;
      // Strictly validate emoteId against the allowlist (never relay unvalidated objects)
      const safeEmoteId =
        typeof msg.emoteId === 'string' && VALID_EMOTE_IDS.has(msg.emoteId)
          ? msg.emoteId
          : undefined;
      matchRoom.broadcastTeamPing(player, coords.wx, coords.wy, label, safeEmoteId);
    },
  );
}
