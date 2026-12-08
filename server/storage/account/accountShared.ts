import crypto from 'node:crypto';
import { POKEMON_SKINS, PokemonSkinId } from '../../../src/data/pokemonSkins';
import { OnlineTeamSide } from '../../../src/net/protocol';

export interface AccountRow {
  id: string;
  username: string;
  display_name: string;
  friend_code: string;
  skin_id: string;
  password_hash: string;
  password_salt: string;
  elo_1v1: number;
  wins_1v1: number;
  losses_1v1: number;
  draws_1v1: number;
  elo_4v4: number;
  wins_4v4: number;
  losses_4v4: number;
  draws_4v4: number;
  total_damage: number;
  total_kos: number;
  matches_played: number;
  created_at: number;
  last_seen_at: number;
}

export interface RankedParticipantInput {
  playerId: string;
  displayName: string;
  teamIndex: OnlineTeamSide;
  damageDealt: number;
  kos: number;
  abandoned?: boolean;
  /** No ELO change at all for this player (e.g. dropped, but their team still won with CPU cover). */
  excluded?: boolean;
}

export interface RankedMatchOptions {
  totalTurns: number;
  durationSec: number;
  minTurns?: number;
  minDurationSec?: number;
  /**
   * Players of this team never LOSE ELO in this match (their opponents were partly covered by the CPU
   * after a disconnect / AFK takeover, so a loss would be a loss against a bot).
   */
  noLossTeamIndex?: OnlineTeamSide;
  /**
   * Only apply losses (winners/draws unchanged, no daily pair counting, no min length gate).
   * Used for early surrenders: the quitter still loses ELO, but nobody can farm wins from it.
   */
  lossesOnly?: boolean;
}

export const VALID_SKINS = new Set<string>(POKEMON_SKINS.map((s) => s.id));

export const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

 // 30 days
export const MAX_SESSIONS_PER_ACCOUNT = 5;

export const MAX_DAILY_PAIR_RANKED = 3;

export const INITIAL_ELO = 1000;

export const ELO_K_FACTOR_PROVISIONAL = 48;

 // First 10 matches in a mode
export const ELO_K_FACTOR = 32;

export const ELO_K_FACTOR_MASTER = 24;

 // Master tier (>= 1800)
export const ABANDON_ELO_PENALTY = 24;

export function getDynamicEloKFactor(elo: number, modeMatchesPlayed: number): number {
  if (modeMatchesPlayed < 10) return ELO_K_FACTOR_PROVISIONAL;
  if (elo >= 1800) return ELO_K_FACTOR_MASTER;
  return ELO_K_FACTOR;
}

/**
 * Seasonal soft-reset: pulls ELO 50% back toward 1000 between ranked seasons.
 */
export function applySeasonSoftReset(elo: number): number {
  return Math.max(100, Math.round(INITIAL_ELO + (elo - INITIAL_ELO) * 0.5));
}

/**
 * Gentle inactivity decay for high-elo players (>1500) inactive for more than 21 days.
 */
export function applyInactivityDecay(elo: number, inactiveDays: number): number {
  return applyInactivityDecaySince(elo, inactiveDays, 0);
}

/** Whole weeks of inactivity past the 21-day grace period (each one costs 10 ELO). */
function inactivityDecayWeeks(inactiveDays: number): number {
  return inactiveDays <= 21 ? 0 : Math.floor((inactiveDays - 21) / 7);
}

/**
 * Decay owed between two sweeps: only the weeks that started since the last sweep, so a sweep that
 * runs every day doesn't charge the same week again (the ELO it starts from is already decayed).
 */
export function applyInactivityDecaySince(
  elo: number,
  inactiveDaysNow: number,
  inactiveDaysAtLastSweep: number,
): number {
  if (elo <= 1500) return elo;
  const weeks = inactivityDecayWeeks(inactiveDaysNow) - inactivityDecayWeeks(Math.max(0, inactiveDaysAtLastSweep));
  if (weeks <= 0) return elo;
  return Math.max(1500, elo - weeks * 10);
}

export const MAX_BACKUPS_RETAINED = 7;

export const DUMMY_LOGIN_SALT = 'a9f3e7b1c5d2048613579bdf02468ace';

/** Statements slower than this are logged (they block every room's simulation tick). */
export const SLOW_QUERY_MS = 8;

export const MAX_BACKUP_DEFER_MS = 24 * 60 * 60_000;

export function sanitizeSkin(raw: unknown): PokemonSkinId {
  if (typeof raw === 'string' && VALID_SKINS.has(raw)) {
    return raw as PokemonSkinId;
  }
  return 'charizorm';
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function scryptAsync(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString('hex'));
    });
  });
}

export async function verifyPasswordAsync(
  password: string,
  salt: string,
  expectedHex: string,
): Promise<boolean> {
  const actualHex = await scryptAsync(password, salt);
  const actual = Buffer.from(actualHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 20 random chars (≈100 bits) shown as XXXXX-XXXXX-XXXXX-XXXXX. */
export function generateRecoveryCode(): string {
  const bytes = crypto.randomBytes(20);
  let out = '';
  for (let i = 0; i < 20; i++) {
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    if (i % 5 === 4 && i < 19) out += '-';
  }
  return out;
}

export function normalizeRecoveryCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function utcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}
