import type { Client } from '@colyseus/core';
import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from '../../../src/data/biomes';
import { HELD_ITEMS, HeldItemId } from '../../../src/data/heldItems';
import { POKEMON_SKINS, PokemonSkinId } from '../../../src/data/pokemonSkins';
import { MATCH_SCHEMES } from '../../../src/data/schemes';
import { WEAPONS } from '../../../src/data/weapons';
import { MatchSchemeId } from '../../../src/engine/types';
import {
  OnlineQueueType,
  OnlineRoomMode,
  OnlineRoomPrivacy,
  OnlineTeamIndex,
  QUICK_EMOTES,
} from '../../../src/net/protocol';
import { ExpectedPlayerAssignment } from '../../MatchmakerService';
import { sanitizeDisplayName } from '../../security/textSanitizer';

export interface MatchRoomCreateOptions {
  internalToken?: string;
  mode?: OnlineRoomMode;
  queueType?: OnlineQueueType;
  privacy?: OnlineRoomPrivacy;
  roomCode?: string;
  biome?: BiomeId;
  topography?: TopographyId;
  mapSeed?: number;
  turnTime?: number;
  suddenDeathTurn?: number;
  crateFrequency?: number;
  scheme?: MatchSchemeId;
  fillWithBots?: boolean;
  wormsPerPlayer?: number;
  balanceTeams?: boolean;
  customBots?: number[];
  autoStart?: boolean;
  isRankedMatch?: boolean;
  isMatchedRoom?: boolean;
  countdownSeconds?: number;
  expectedAssignments?: ExpectedPlayerAssignment[];
}

export interface MatchRoomJoinOptions {
  authToken?: string;
  guestToken?: string;
  playerId?: string;
  name?: string;
  skinId?: PokemonSkinId;
  teamIndex?: OnlineTeamIndex;
  partyCode?: string;
  protocolVersion?: number;
  spectate?: boolean;
}

export const VALID_SKIN_IDS = new Set<string>(POKEMON_SKINS.map((s) => s.id));

export const VALID_ITEM_IDS = new Set<string>(HELD_ITEMS.map((i) => i.id));

export const VALID_BIOME_IDS = new Set<string>(BIOMES.map((b) => b.id));

export const VALID_TOPO_IDS = new Set<string>(TOPOGRAPHIES.map((t) => t.id));

export const VALID_SCHEME_IDS = new Set<string>(MATCH_SCHEMES.map((s) => s.id));

export const VALID_WEAPON_IDS = new Set<string>(WEAPONS.map((w) => w.id));

export const VALID_EMOTE_IDS = new Set<string>(QUICK_EMOTES.map((e) => e.id));

export const MAX_CARVE_HISTORY = 2000;

export const MAX_SPECTATORS = 12;

export function sanitizeHeldItem(raw: unknown): HeldItemId {
  if (typeof raw === 'string' && VALID_ITEM_IDS.has(raw)) {
    return raw as HeldItemId;
  }
  return 'none';
}

export function sanitizeSkinId(raw: unknown): PokemonSkinId {
  if (typeof raw === 'string' && VALID_SKIN_IDS.has(raw)) {
    return raw as PokemonSkinId;
  }
  return POKEMON_SKINS[Math.floor(Math.random() * POKEMON_SKINS.length)].id;
}

export function sanitizePlayerName(raw: unknown, fallback: string): string {
  return sanitizeDisplayName(raw, fallback);
}

export { maxPerTeamFor, maxPlayersFor, teamSlotsFor } from '../../../src/net/teams';

/** Map seeds stay in the 31-bit integer range the terrain generator was designed for. */
export function sanitizeMapSeed(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return randomSeed();
  return Math.floor(Math.abs(raw)) % 2_147_483_647 || randomSeed();
}

export function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

/** What `onAuth` resolves for a party or match room and Colyseus hands to `onJoin`. */
export interface RoomJoinAuth {
  playerId: string;
  isAccount: boolean;
  guestToken?: string;
  authenticatedName?: string;
  authenticatedSkin?: PokemonSkinId;
  elo: number;
  ip: string;
}

/** Match rooms also admit spectators. */
export interface MatchJoinAuth extends RoomJoinAuth {
  isSpectator: boolean;
}

/** Shows `reason` to one connected session and closes it (4009: removed by the server). */
export function kickSession(clients: readonly Client[], sessionId: string, reason: string): void {
  const client = clients.find((c) => c.sessionId === sessionId);
  client?.send('room_error', { message: reason });
  client?.leave(4009, reason);
}

/** Colyseus wraps handler errors in its own exception classes: returns the original error. */
export function rootCauseOf(err: Error): Error {
  const cause = (err as Error & { cause?: unknown }).cause;
  return cause instanceof Error ? cause : err;
}

/** Root-cause message plus the first stack frames, for logs (never raw client objects or tokens). */
export function describeRoomError(err: Error): string {
  const cause = rootCauseOf(err);
  const stackHead = typeof cause.stack === 'string' ? cause.stack.split('\n').slice(0, 6).join(' | ') : '';
  return `${cause.message} ${stackHead}`.trim();
}

