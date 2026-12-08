/**
 * Online room modes and their capacity.
 *
 * - '1v1' / '4v4': classic two-sided rooms (Red vs Blue), also used by matchmaking & ranked.
 * - 'custom': private "with friends" room with any number of colored teams (see customRules.ts).
 *   Never ranked.
 */
import type { OnlineGameMode, OnlineRoomMode, OnlineTeamIndex } from '../protocol';
import { CUSTOM_MAX_PER_TEAM, CUSTOM_MAX_PLAYERS, CUSTOM_TEAM_SLOTS } from './customRules';

export function isCustomMode(mode: OnlineRoomMode | undefined): mode is 'custom' {
  return mode === 'custom';
}

export function isQueueMode(mode: unknown): mode is OnlineGameMode {
  return mode === '1v1' || mode === '4v4';
}

export function isRoomMode(mode: unknown): mode is OnlineRoomMode {
  return isQueueMode(mode) || mode === 'custom';
}

/** Short label for chips and presence lines: "1V1", "4V4", "Personalizada". */
export function roomModeLabel(mode: OnlineRoomMode): string {
  return mode === 'custom' ? 'Personalizada' : mode.toUpperCase();
}

/** Rating ladder a room reads/writes ELO from (custom rooms are never ranked; they display 4v4). */
export function eloModeFor(mode: OnlineRoomMode): OnlineGameMode {
  return mode === 'custom' ? '4v4' : mode;
}

export function teamSlotsFor(mode: OnlineRoomMode): number {
  return mode === 'custom' ? CUSTOM_TEAM_SLOTS : 2;
}

export function maxPerTeamFor(mode: OnlineRoomMode): number {
  if (mode === 'custom') return CUSTOM_MAX_PER_TEAM;
  return mode === '1v1' ? 1 : 4;
}

export function maxPlayersFor(mode: OnlineRoomMode): number {
  if (mode === 'custom') return CUSTOM_MAX_PLAYERS;
  return maxPerTeamFor(mode) * 2;
}

export function isValidTeamIndex(mode: OnlineRoomMode, raw: unknown): raw is OnlineTeamIndex {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < teamSlotsFor(mode);
}

/** First team slot nobody is using, or null when all are taken. */
export function firstEmptyTeamSlot(mode: OnlineRoomMode, usedTeamIndexes: Iterable<number>): number | null {
  const used = new Set(usedTeamIndexes);
  for (let i = 0; i < teamSlotsFor(mode); i++) {
    if (!used.has(i)) return i;
  }
  return null;
}
