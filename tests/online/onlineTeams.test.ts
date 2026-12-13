import { describe, expect, it } from 'vitest';
import {
  CUSTOM_MAX_PER_TEAM,
  CUSTOM_MAX_TOTAL_WORMS,
  CUSTOM_NEEDS_TWO_TEAMS,
  customWormsPerTeam,
  evenOutWithBots,
  firstEmptyTeamSlot,
  humanCountsBySlot,
  maxPerTeamFor,
  maxPlayersFor,
  noBots,
  onlineTeamId,
  planCustomTeams,
  roomModeLabel,
  sanitizeCustomBots,
  teamIndexFromId,
  withBotsAt,
} from '../../src/net/teams';

/** Shared online team rules (src/net/teams): what both the server and the lobby UI rely on. */
describe('Online team rules', () => {
  it('room modes expose their capacity and labels', () => {
    expect(maxPlayersFor('1v1')).toBe(2);
    expect(maxPlayersFor('4v4')).toBe(8);
    expect(maxPlayersFor('custom')).toBe(10);
    expect(maxPerTeamFor('custom')).toBe(CUSTOM_MAX_PER_TEAM);
    expect(roomModeLabel('custom')).toBe('Personalizada');
    expect(roomModeLabel('4v4')).toBe('4V4');
  });

  it('maps lobby team slots to engine team ids both ways', () => {
    expect(onlineTeamId(0)).toBe('team_1');
    expect(onlineTeamId(7)).toBe('team_8');
    expect(teamIndexFromId('team_3')).toBe(2);
    expect(teamIndexFromId('bogus')).toBeNull();
    expect(firstEmptyTeamSlot('custom', [0, 1, 3])).toBe(2);
    expect(firstEmptyTeamSlot('4v4', [0, 1])).toBeNull();
  });

  it('balances worms so a solo player matches the biggest team, within the global cap', () => {
    expect(customWormsPerTeam([1, 1, 1], 3, true)).toEqual([3, 3, 3]);
    expect(customWormsPerTeam([2, 3], 3, true)).toEqual([9, 9]);
    expect(customWormsPerTeam([2, 3], 3, false)).toEqual([6, 9]);
    const lopsided = customWormsPerTeam([7, 1], 3, true);
    expect(lopsided[0]).toBe(lopsided[1]);
    expect(lopsided[0] * 2).toBeLessThanOrEqual(CUSTOM_MAX_TOTAL_WORMS);
    expect(lopsided[0]).toBeGreaterThanOrEqual(7); // never below one worm per player
  });

  it('up to 5 worms per player, scaled down evenly past the 30-worm cap', () => {
    expect(customWormsPerTeam([1, 1, 1], 5, true)).toEqual([5, 5, 5]);
    expect(customWormsPerTeam([5, 5], 5, true)).toEqual([15, 15]);
    expect(customWormsPerTeam(Array(10).fill(1), 5, false)).toEqual(Array(10).fill(3));
    expect(customWormsPerTeam([1, 1], 9, false)).toEqual([5, 5]); // out-of-range request clamps to 5
  });

  it('"fill with bots" evens every team out, and adds a CPU rival for a lone team', () => {
    const humans = humanCountsBySlot([0, 0, 0, 1, 2]);
    const filled = evenOutWithBots(humans);
    expect(filled.slice(0, 3)).toEqual([0, 2, 2]);
    const lone = evenOutWithBots(humanCountsBySlot([0, 0]));
    expect(lone[0]).toBe(0);
    expect(lone[1]).toBe(2);
    // Never more than 5 per team, bots included
    expect(sanitizeCustomBots([9, 9], humanCountsBySlot([0, 0, 0]))).toEqual([2, 5, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('the custom plan is what the lobby shows and the server builds', () => {
    // Ana + Bea together, Cris alone, a CPU team of 2 in slot 5; 2 worms each, balanced
    const plan = planCustomTeams([0, 0, 1], { wormsPerPlayer: 2, balanceTeams: true, customBots: withBotsAt(noBots(), 5, 2) });
    expect(plan.teams.map((t) => [t.teamIndex, t.humans, t.bots, t.worms])).toEqual([
      [0, 2, 0, 4],
      [1, 1, 0, 4],
      [5, 0, 2, 4],
    ]);
    expect(plan.totalBots).toBe(2);
    expect(plan.totalWorms).toBe(12);
    expect(plan.wormCapApplied).toBe(false);
    expect(plan.freeSlot).toBe(2);
    expect(plan.startError).toBeNull();
  });

  it('the plan flags the worm cap and a lobby without a rival', () => {
    const capped = planCustomTeams([0, 0, 0, 0, 0, 1, 1, 1, 1, 1], { wormsPerPlayer: 5, balanceTeams: true, customBots: [] });
    expect(capped.totalWorms).toBe(CUSTOM_MAX_TOTAL_WORMS);
    expect(capped.wormCapApplied).toBe(true);
    const alone = planCustomTeams([3, 3], { wormsPerPlayer: 3, balanceTeams: true, customBots: [] });
    expect(alone.startError).toBe(CUSTOM_NEEDS_TWO_TEAMS);
  });
});
