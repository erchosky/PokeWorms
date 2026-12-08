/**
 * Custom room rules: limits and how many worms each team fields.
 * Shared by server (authoritative) and client (lobby preview), so both always agree.
 */

/** 5 vs 5 at most. */
export const CUSTOM_MAX_PLAYERS = 10;
/** Places per team, humans and bots included. */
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

export function sanitizeWormsPerPlayer(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return CUSTOM_DEFAULT_WORMS_PER_PLAYER;
  return Math.max(1, Math.min(CUSTOM_MAX_WORMS_PER_PLAYER, Math.round(raw)));
}

/**
 * Worms each team gets, from each team's size (players: humans + bots).
 * Without balancing every player brings `wormsPerPlayer`. With balancing every team gets as many
 * worms as the largest one (a solo player in a 1 vs 2 controls more worms). Either way the match
 * is scaled down to CUSTOM_MAX_TOTAL_WORMS, never below one worm per player.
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

/** Worms the host asked for before the global cap (to tell players when the cap kicked in). */
export function requestedCustomWorms(teamSizes: readonly number[], wormsPerPlayer: number, balanceTeams: boolean): number {
  const wpp = sanitizeWormsPerPlayer(wormsPerPlayer);
  if (teamSizes.length === 0) return 0;
  return balanceTeams
    ? Math.max(...teamSizes) * wpp * teamSizes.length
    : teamSizes.reduce((n, k) => n + k * wpp, 0);
}
