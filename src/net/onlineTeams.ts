/**
 * Online room modes & team slots, shared by server and client.
 *
 * - '1v1' / '4v4': the classic two-sided rooms (Red vs Blue), also used by matchmaking & ranked.
 * - 'custom': private "with friends" room. Up to CUSTOM_MAX_PLAYERS humans spread over
 *   CUSTOM_TEAM_SLOTS colored teams (at most CUSTOM_MAX_PER_TEAM each): everybody solo
 *   (free-for-all), any teaming in between, or 5 vs 5. Never ranked.
 *
 * A lobby team index maps 1:1 to the engine team id `team_<index + 1>` in every mode.
 */
import type { OnlineGameMode, OnlineRoomMode, OnlineTeamIndex } from './protocol';

/** 5 vs 5 at most. */
export const CUSTOM_MAX_PLAYERS = 10;
export const CUSTOM_MAX_PER_TEAM = 5;
/** One slot per possible player, so a 10-player free-for-all always fits. */
export const CUSTOM_TEAM_SLOTS = 10;
export const CUSTOM_DEFAULT_WORMS_PER_PLAYER = 3;
export const CUSTOM_MAX_WORMS_PER_PLAYER = 5;
/**
 * Hard cap on worms in one custom match: the 2400 px map stays playable, a full round of turns
 * stays reasonable and snapshots stay small. Requests above it are scaled down evenly.
 */
export const CUSTOM_MAX_TOTAL_WORMS = 30;

export interface OnlineTeamStyle {
  /** Short color name, e.g. "Rojo". */
  label: string;
  color: string;
  /** Tailwind classes for lobby UI (static strings so the compiler keeps them). */
  dotClass: string;
  textClass: string;
  borderClass: string;
}

/** Index 0/1 keep the historical Red/Blue of the 2-sided modes. */
export const ONLINE_TEAM_STYLES: readonly OnlineTeamStyle[] = [
  { label: 'Rojo', color: '#EF4444', dotClass: 'bg-rose-500', textClass: 'text-rose-400', borderClass: 'border-rose-500/70' },
  { label: 'Azul', color: '#3B82F6', dotClass: 'bg-sky-500', textClass: 'text-sky-400', borderClass: 'border-sky-500/70' },
  { label: 'Verde', color: '#22C55E', dotClass: 'bg-emerald-500', textClass: 'text-emerald-400', borderClass: 'border-emerald-500/70' },
  { label: 'Amarillo', color: '#FACC15', dotClass: 'bg-yellow-400', textClass: 'text-yellow-300', borderClass: 'border-yellow-400/70' },
  { label: 'Morado', color: '#A855F7', dotClass: 'bg-purple-500', textClass: 'text-purple-400', borderClass: 'border-purple-500/70' },
  { label: 'Naranja', color: '#F97316', dotClass: 'bg-orange-500', textClass: 'text-orange-400', borderClass: 'border-orange-500/70' },
  { label: 'Rosa', color: '#EC4899', dotClass: 'bg-pink-500', textClass: 'text-pink-400', borderClass: 'border-pink-500/70' },
  { label: 'Turquesa', color: '#14B8A6', dotClass: 'bg-teal-500', textClass: 'text-teal-300', borderClass: 'border-teal-500/70' },
  { label: 'Lima', color: '#84CC16', dotClass: 'bg-lime-500', textClass: 'text-lime-300', borderClass: 'border-lime-500/70' },
  { label: 'Índigo', color: '#818CF8', dotClass: 'bg-indigo-400', textClass: 'text-indigo-300', borderClass: 'border-indigo-400/70' },
];

/** Short label for chips and presence lines: "1V1", "4V4", "Personalizada". */
export function roomModeLabel(mode: OnlineRoomMode): string {
  return mode === 'custom' ? 'Personalizada' : mode.toUpperCase();
}

export function isCustomMode(mode: OnlineRoomMode | undefined): mode is 'custom' {
  return mode === 'custom';
}

export function isQueueMode(mode: unknown): mode is OnlineGameMode {
  return mode === '1v1' || mode === '4v4';
}

export function isRoomMode(mode: unknown): mode is OnlineRoomMode {
  return isQueueMode(mode) || mode === 'custom';
}

/** Rating ladder a room reads/writes ELO from (custom rooms are never ranked; they just display 4v4). */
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

export function onlineTeamStyle(teamIndex: number): OnlineTeamStyle {
  const i = Number.isInteger(teamIndex) && teamIndex >= 0 ? teamIndex : 0;
  return ONLINE_TEAM_STYLES[i % ONLINE_TEAM_STYLES.length];
}

export function onlineTeamColor(teamIndex: number): string {
  return onlineTeamStyle(teamIndex).color;
}

export function onlineTeamName(teamIndex: number): string {
  return `Equipo ${onlineTeamStyle(teamIndex).label}`;
}

export function onlineTeamId(teamIndex: number): string {
  return `team_${teamIndex + 1}`;
}

export function teamIndexFromId(teamId: string | null | undefined): OnlineTeamIndex | null {
  if (!teamId) return null;
  const m = /^team_(\d+)$/.exec(teamId);
  if (!m) return null;
  const idx = Number(m[1]) - 1;
  return idx >= 0 ? idx : null;
}

export function sanitizeWormsPerPlayer(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return CUSTOM_DEFAULT_WORMS_PER_PLAYER;
  return Math.max(1, Math.min(CUSTOM_MAX_WORMS_PER_PLAYER, Math.round(raw)));
}

/**
 * Worms each custom team gets. Without balancing every player brings `wormsPerPlayer`.
 * With balancing every team gets as many worms as the largest one (so a solo player in a 1 vs 2
 * controls more worms), scaled down if the match would exceed CUSTOM_MAX_TOTAL_WORMS but never
 * below one worm per player.
 */
export function customWormsPerTeam(
  teamSizes: readonly number[],
  wormsPerPlayer: number,
  balanceTeams: boolean,
): number[] {
  const wpp = sanitizeWormsPerPlayer(wormsPerPlayer);
  const sizes = teamSizes.map((n) => Math.max(1, n));
  if (!balanceTeams) {
    let perPlayer = wpp;
    while (perPlayer > 1 && sizes.reduce((s, n) => s + n * perPlayer, 0) > CUSTOM_MAX_TOTAL_WORMS) {
      perPlayer--;
    }
    return sizes.map((n) => n * perPlayer);
  }
  const largest = Math.max(1, ...sizes);
  let perTeam = largest * wpp;
  while (perTeam > largest && perTeam * sizes.length > CUSTOM_MAX_TOTAL_WORMS) perTeam--;
  return sizes.map(() => perTeam);
}

/** First team slot nobody is using (solo / free-for-all default), or null when all are taken. */
export function firstEmptyTeamSlot(mode: OnlineRoomMode, usedTeamIndexes: Iterable<number>): number | null {
  const used = new Set(usedTeamIndexes);
  for (let i = 0; i < teamSlotsFor(mode); i++) {
    if (!used.has(i)) return i;
  }
  return null;
}

// ==================== CUSTOM ROOM BOTS ====================
/*
 * In custom rooms the host places CPU players freely: `customBots[slot]` is how many bots sit in
 * team slot `slot`. A bot takes a team place exactly like a human (CUSTOM_MAX_PER_TEAM counts
 * both) and brings `wormsPerPlayer` worms. A slot with only bots is a CPU team.
 */

/** Humans per team slot (index = slot). */
export function humanCountsBySlot(teamIndexes: Iterable<number>): number[] {
  const counts = new Array<number>(CUSTOM_TEAM_SLOTS).fill(0);
  for (const t of teamIndexes) {
    if (Number.isInteger(t) && t >= 0 && t < CUSTOM_TEAM_SLOTS) counts[t]++;
  }
  return counts;
}

/** Valid bot layout: one entry per slot, never more than the team's free places. */
export function sanitizeCustomBots(raw: unknown, humans: readonly number[]): number[] {
  const src = Array.isArray(raw) ? raw : [];
  const out = new Array<number>(CUSTOM_TEAM_SLOTS).fill(0);
  for (let i = 0; i < CUSTOM_TEAM_SLOTS; i++) {
    const v = Number(src[i]);
    const free = Math.max(0, CUSTOM_MAX_PER_TEAM - (humans[i] ?? 0));
    out[i] = Number.isFinite(v) ? Math.max(0, Math.min(free, Math.floor(v))) : 0;
  }
  return out;
}

/** Team slots that will field a team (humans and/or bots). */
export function occupiedCustomSlots(humans: readonly number[], bots: readonly number[]): number[] {
  const slots: number[] = [];
  for (let i = 0; i < CUSTOM_TEAM_SLOTS; i++) {
    if ((humans[i] ?? 0) + (bots[i] ?? 0) > 0) slots.push(i);
  }
  return slots;
}

/**
 * "Fill with bots": every team gets bots up to the size of the largest one. With a single team
 * (everyone together, or one player alone) a CPU team of that size is added as the opponent.
 */
export function evenOutWithBots(humans: readonly number[], current: readonly number[] = []): number[] {
  const bots = sanitizeCustomBots(current, humans);
  const occupied = occupiedCustomSlots(humans, bots);
  const sizeOf = (i: number) => (humans[i] ?? 0) + bots[i];
  const target = Math.max(1, ...occupied.map(sizeOf));
  for (const i of occupied) bots[i] += Math.max(0, target - sizeOf(i));
  if (occupied.length < 2) {
    const free = firstEmptyTeamSlot('custom', occupied);
    if (free !== null) bots[free] = target;
  }
  return sanitizeCustomBots(bots, humans);
}

