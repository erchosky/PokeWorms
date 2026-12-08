/**
 * Bots in custom rooms: the host places CPU players freely. `customBots[slot]` is how many bots
 * sit in team slot `slot`. A bot takes a team place exactly like a human (CUSTOM_MAX_PER_TEAM
 * counts both) and brings `wormsPerPlayer` worms. A slot with only bots is a CPU team.
 * Humans always win a place: re-sanitizing after a human moves pushes a bot out of a full team.
 */
import { CUSTOM_MAX_PER_TEAM, CUSTOM_TEAM_SLOTS } from './customRules';
import { firstEmptyTeamSlot } from './roomModes';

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

/** Same layout with one slot changed (UI +/− buttons, "add CPU team"). */
export function withBotsAt(bots: readonly number[], slot: number, count: number): number[] {
  const next = [...bots];
  next[slot] = Math.max(0, count);
  return next;
}

/** "Sin bots": play humans only. */
export function noBots(): number[] {
  return new Array<number>(CUSTOM_TEAM_SLOTS).fill(0);
}

/**
 * "Rellenar con bots": every team gets bots up to the size of the largest one. With a single team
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
