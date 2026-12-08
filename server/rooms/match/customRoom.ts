/**
 * Server-side rules of custom ("Personalizada") lobbies, in one place:
 * where a joining player sits, "go solo", host-placed bots, custom settings and "can we start?".
 *
 * The maths (teams, worms, bots) lives in the shared src/net/teams so the lobby UI shows exactly
 * what the server will build; this module applies it to a live room.
 */
import { ClientUpdateSettingsMessage, LobbyPlayerInfo, LobbySettings, OnlineTeamIndex } from '../../../src/net/protocol';
import {
  CUSTOM_MAX_PER_TEAM,
  CustomTeamPlan,
  firstEmptyTeamSlot,
  humanCountsBySlot,
  isCustomMode,
  isValidTeamIndex,
  occupiedCustomSlots,
  planCustomTeams,
  sanitizeCustomBots,
  sanitizeWormsPerPlayer,
} from '../../../src/net/teams';
import type { MatchRoomCreateOptions } from './roomShared';
import type { PokeMatchRoom } from '../PokeMatchRoom';

/** Custom fields of a new room's settings (bots/worms options are honoured only in custom rooms). */
export function initialCustomSettings(
  mode: LobbySettings['mode'],
  options: MatchRoomCreateOptions,
): Pick<LobbySettings, 'wormsPerPlayer' | 'balanceTeams' | 'customBots'> {
  return {
    wormsPerPlayer: sanitizeWormsPerPlayer(options.wormsPerPlayer),
    balanceTeams: typeof options.balanceTeams === 'boolean' ? options.balanceTeams : true,
    customBots: isCustomMode(mode) ? sanitizeCustomBots(options.customBots, []) : [],
  };
}

/** Humans per team slot (connected or reconnecting: their place is kept). */
export function customHumanCounts(matchRoom: PokeMatchRoom): number[] {
  return humanCountsBySlot(Array.from(matchRoom.players.values(), (p) => p.teamIndex));
}

/** What the match would look like if it started now (connected players only). */
export function customPlanForStart(matchRoom: PokeMatchRoom): CustomTeamPlan {
  const connected = Array.from(matchRoom.players.values()).filter((p) => p.connected);
  return planCustomTeams(
    connected.map((p) => p.teamIndex),
    matchRoom.settings,
  );
}

/** Null when a custom match can start, otherwise the reason for the players. */
export function customStartError(matchRoom: PokeMatchRoom): string | null {
  return customPlanForStart(matchRoom).startError;
}

/**
 * Seat for a player entering a custom lobby: the requested slot if a human fits there (bots
 * never block a human), else a team of their own (free-for-all is the default), else the
 * smallest team.
 */
export function pickCustomJoinSlot(matchRoom: PokeMatchRoom, requested?: OnlineTeamIndex): OnlineTeamIndex {
  const humans = customHumanCounts(matchRoom);
  if (isValidTeamIndex('custom', requested) && humans[requested] < CUSTOM_MAX_PER_TEAM) {
    return requested;
  }
  const bots = matchRoom.settings.customBots ?? [];
  const empty = firstEmptyTeamSlot('custom', occupiedCustomSlots(humans, bots));
  if (empty !== null) return empty;
  let best = 0;
  for (let i = 0; i < humans.length; i++) if (humans[i] < humans[best]) best = i;
  return best;
}

export type SoloSlotResult =
  | { kind: 'slot'; teamIndex: OnlineTeamIndex }
  | { kind: 'already_alone' }
  | { kind: 'no_free_slot' };

/** "Ir solo": a team of the player's own; bot-only teams count as taken. */
export function soloSlotFor(matchRoom: PokeMatchRoom, player: LobbyPlayerInfo): SoloSlotResult {
  const others = Array.from(matchRoom.players.values())
    .filter((p) => p.playerId !== player.playerId)
    .map((p) => p.teamIndex);
  const bots = matchRoom.settings.customBots ?? [];
  if (!others.includes(player.teamIndex) && !(bots[player.teamIndex] > 0)) return { kind: 'already_alone' };
  const taken = [...others, ...bots.flatMap((n, slot) => (n > 0 ? [slot] : []))];
  const empty = firstEmptyTeamSlot('custom', taken);
  return empty === null ? { kind: 'no_free_slot' } : { kind: 'slot', teamIndex: empty };
}

/**
 * Re-validates the bot layout after anything that moves humans: a human taking a place in a full
 * team pushes one bot out. Outside custom rooms there are never lobby bots.
 */
export function normalizeCustomBots(matchRoom: PokeMatchRoom): void {
  matchRoom.settings.customBots = isCustomMode(matchRoom.settings.mode)
    ? sanitizeCustomBots(matchRoom.settings.customBots, customHumanCounts(matchRoom))
    : [];
}

/** Host settings specific to custom rooms (the caller already checked it is the host, in lobby). */
export function applyCustomSettings(matchRoom: PokeMatchRoom, msg: ClientUpdateSettingsMessage): void {
  if (msg.wormsPerPlayer !== undefined) {
    matchRoom.settings.wormsPerPlayer = sanitizeWormsPerPlayer(msg.wormsPerPlayer);
  }
  if (typeof msg.balanceTeams === 'boolean') {
    matchRoom.settings.balanceTeams = msg.balanceTeams;
  }
  if (msg.customBots !== undefined && isCustomMode(matchRoom.settings.mode)) {
    matchRoom.settings.customBots = sanitizeCustomBots(msg.customBots, customHumanCounts(matchRoom));
  }
}
