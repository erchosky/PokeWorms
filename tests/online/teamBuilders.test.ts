import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { buildCustomTeams, buildMatchTeams, buildTwoSidedTeams, TeamBuildPlayer } from '../../server/rooms/match/teams';

const player = (id: string, teamIndex: number, skinId: TeamBuildPlayer['skinId'] = 'pikaworm'): TeamBuildPlayer => ({
  playerId: id,
  name: id.toUpperCase(),
  skinId,
  teamIndex,
});

/** Server team builders (server/rooms/match/teams): lobby -> engine TeamConfig. */
describe('Team builders', () => {
  it('three solo players get three teams of three worms they own', () => {
    const { teams, hadBots } = buildCustomTeams(
      [player('a', 0, 'charizorm'), player('b', 1, 'pikaworm'), player('c', 2, 'gengworm')],
      { wormsPerPlayer: 3, balanceTeams: true, customBots: [] },
    );
    expect(hadBots).toBe(false);
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_2', 'team_3']);
    for (const t of teams) {
      expect(t.members).toHaveLength(3);
      expect(new Set(t.members.map((m) => m.ownerPlayerId)).size).toBe(1);
      expect(t.controller).toBe('human');
    }
    expect(teams[0].members[0].skinId).toBe('charizorm');
    expect(teams[0].members[0].name).toBe('A');
    // Extra worms never repeat a Poké-Worm already in the match
    const skins = teams.flatMap((t) => t.members.map((m) => m.skinId));
    expect(new Set(skins).size).toBe(skins.length);
  });

  it('2 vs 3 with a chooser: teammates alternate worms and balancing evens the sides', () => {
    const players = [
      player('a', 0),
      player('b', 0),
      player('c', 4),
      player('d', 4),
      player('e', 4),
    ];
    const { teams } = buildCustomTeams(players, { wormsPerPlayer: 3, balanceTeams: true, customBots: [] });
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_5']);
    expect(teams[0].members).toHaveLength(9);
    expect(teams[1].members).toHaveLength(9);
    expect(teams[0].members.slice(0, 4).map((m) => m.ownerPlayerId)).toEqual(['a', 'b', 'a', 'b']);
    expect(teams[1].members.slice(0, 3).map((m) => m.ownerPlayerId)).toEqual(['c', 'd', 'e']);
  });

  it('host-placed bots: CPU teams and bots mixed into human teams', () => {
    // Ana alone + a 2-bot CPU team in slot 3 + one bot helping Bea's team
    const { teams, hadBots } = buildCustomTeams([player('ana', 0), player('bea', 1)], {
      wormsPerPlayer: 2,
      balanceTeams: false,
      customBots: [0, 1, 0, 2],
    });
    expect(hadBots).toBe(true);
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_2', 'team_4']);
    expect(teams[0].members).toHaveLength(2);
    // Bea + her bot alternate: Bea, CPU, Bea, CPU
    expect(teams[1].members.map((m) => (m.botControlled ? 'cpu' : m.ownerPlayerId))).toEqual(['bea', 'cpu', 'bea', 'cpu']);
    expect(teams[1].controller).toBe('human');
    expect(teams[2].controller).toBe('ai_trainer');
    expect(teams[2].name).toContain('(CPU)');
    expect(teams[2].members).toHaveLength(4);
    expect(teams[2].members.every((m) => m.botControlled)).toBe(true);
  });

  it('keeps the classic 1v1 / 4v4 shapes', () => {
    const duel = buildTwoSidedTeams('1v1', [[player('a', 0)], [player('b', 1)]], false);
    expect(duel.teams.map((t) => t.members.length)).toEqual([3, 3]);
    expect(duel.teams[0].name).toBe('Equipo A');
    const squad = buildTwoSidedTeams('4v4', [[player('a', 0), player('b', 0)], [player('c', 1)]], true);
    expect(squad.teams.map((t) => t.members.length)).toEqual([4, 4]);
    expect(squad.hadBots).toBe(true);
    expect(squad.teams[0].members.slice(0, 2).map((m) => m.ownerPlayerId)).toEqual(['a', 'b']);
  });

  it('a surrender in a 3-team match only knocks that team out', () => {
    const { teams } = buildCustomTeams([player('a', 0), player('b', 1), player('c', 2)], {
      wormsPerPlayer: 1,
      balanceTeams: true,
      customBots: [],
    });
    const engine = new GameEngine({
      teams,
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 4242,
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
    });
    const active = engine.getActiveTeam()!.id;
    const bystander = teams.map((t) => t.id).find((id) => id !== active)!;
    const phaseBefore = engine.turnMachine.phase;
    engine.eliminateTeam(bystander);
    expect(engine.worms.filter((w) => w.teamId === bystander).every((w) => !w.alive)).toBe(true);
    expect(engine.turnMachine.phase).toBe(phaseBefore);
    expect(engine.getActiveTeam()!.id).toBe(active);
  });

  it('buildMatchTeams picks the builder for the mode (and the duel in tournaments)', () => {
    const players = [player('a', 0), player('b', 1), player('c', 2)];
    const settings = { fillWithBots: false, wormsPerPlayer: 1, balanceTeams: true, customBots: [] };
    expect(buildMatchTeams({ mode: 'custom', players, settings }).teams).toHaveLength(3);
    expect(buildMatchTeams({ mode: '4v4', players, settings }).teams.map((t) => t.members.length)).toEqual([1, 1]);
    const duel = buildMatchTeams({ mode: 'custom', players, settings, duel: { playerAId: 'c', playerBId: 'a' } });
    expect(duel.teams.map((t) => t.members[0].ownerPlayerId)).toEqual(['c', 'a']);
    expect(duel.teams.every((t) => t.members.length === 3)).toBe(true);
  });
});
