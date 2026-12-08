/**
 * Turns the lobby (who is connected, on which team slot, with which Poké-Worm) into the engine's
 * TeamConfig list. Pure functions: no room state is touched, so every mode is unit-testable.
 *
 * - 1v1:    each side is one player with 3 worms (or a 3-worm CPU side).
 * - 4v4:    one worm per player, CPU worms fill each side up to 4 when bots are on.
 * - custom: every occupied team slot becomes a team; each player brings `wormsPerPlayer` worms
 *           (optionally balanced so every team has as many worms as the largest), plus an optional
 *           CPU team. Teammates' worms are interleaved so turns rotate between the players.
 */
import { POKEMON_SKINS, PokemonSkinId } from '../../../src/data/pokemonSkins';
import { TeamConfig, TeamConfigMember } from '../../../src/engine/types';
import { LobbyPlayerInfo, LobbySettings, OnlineTeamIndex } from '../../../src/net/protocol';
import {
  customWormsPerTeam,
  firstEmptyTeamSlot,
  onlineTeamColor,
  onlineTeamId,
  onlineTeamName,
  sanitizeWormsPerPlayer,
} from '../../../src/net/onlineTeams';

export type TeamBuildPlayer = Pick<LobbyPlayerInfo, 'playerId' | 'name' | 'skinId' | 'heldItem' | 'teamIndex'>;

export interface TeamBuildResult {
  teams: TeamConfig[];
  hadBots: boolean;
}

/** Hands out skins so extra / CPU worms avoid repeating a Poké-Worm already in the match. */
export class SkinPicker {
  private readonly used = new Set<PokemonSkinId>();

  claim(id: PokemonSkinId): PokemonSkinId {
    this.used.add(id);
    return id;
  }

  /** Starts at `startIdx` and walks forward to the first unused skin (repeats only if all are used). */
  pickFrom(startIdx: number): PokemonSkinId {
    const n = POKEMON_SKINS.length;
    const base = ((startIdx % n) + n) % n;
    for (let i = 0; i < n; i++) {
      const id = POKEMON_SKINS[(base + i) % n].id;
      if (!this.used.has(id)) return this.claim(id);
    }
    return POKEMON_SKINS[base].id;
  }
}

function skinIndex(id: PokemonSkinId): number {
  return Math.max(0, POKEMON_SKINS.findIndex((s) => s.id === id));
}

/**
 * `wormCount` worms shared round-robin by `humans` (A1, B1, A2, B2, ...): the engine cycles a team's
 * worms in order, so teammates alternate turns. Each player's first worm is their chosen Poké-Worm
 * named after them; extras get other species.
 */
export function buildHumanMembers(
  humans: readonly TeamBuildPlayer[],
  wormCount: number,
  picker: SkinPicker,
  seedOffset: number,
): TeamConfigMember[] {
  const members: TeamConfigMember[] = [];
  if (humans.length === 0) return members;
  const ownedSoFar = new Map<string, number>();
  for (let k = 0; k < wormCount; k++) {
    const owner = humans[k % humans.length];
    const nth = ownedSoFar.get(owner.playerId) ?? 0;
    ownedSoFar.set(owner.playerId, nth + 1);
    const skinId =
      nth === 0
        ? picker.claim(owner.skinId)
        : picker.pickFrom(skinIndex(owner.skinId) + nth * 3 + seedOffset);
    members.push({
      name: nth === 0 ? owner.name : (POKEMON_SKINS.find((s) => s.id === skinId)?.name ?? owner.name),
      skinId,
      heldItem: owner.heldItem ?? 'none',
      ownerPlayerId: owner.playerId,
      ownerName: owner.name,
      botControlled: false,
    });
  }
  return members;
}

export function buildBotMembers(count: number, picker: SkinPicker, seedOffset: number): TeamConfigMember[] {
  const members: TeamConfigMember[] = [];
  for (let i = 0; i < count; i++) {
    const skinId = picker.pickFrom(seedOffset + i * 2);
    const skinName = POKEMON_SKINS.find((s) => s.id === skinId)?.name ?? 'Poké-Worm';
    members.push({ name: `[CPU] ${skinName}`, skinId, botControlled: true });
  }
  return members;
}

function makeTeam(
  id: string,
  name: string,
  color: string,
  humans: readonly TeamBuildPlayer[],
  members: TeamConfigMember[],
): TeamConfig {
  const isHuman = humans.length > 0;
  return {
    id,
    name: isHuman ? name : `${name} (CPU)`,
    color,
    controller: isHuman ? 'human' : 'ai_trainer',
    members,
  };
}

/** Classic Red vs Blue (1v1 / 4v4 and tournament duels). */
export function buildTwoSidedTeams(
  mode: '1v1' | '4v4',
  sides: readonly [readonly TeamBuildPlayer[], readonly TeamBuildPlayer[]],
  fillWithBots: boolean,
): TeamBuildResult {
  const picker = new SkinPicker();
  // Chosen skins are claimed first so CPU/extra worms avoid them on both sides
  for (const side of sides) for (const p of side) picker.claim(p.skinId);
  let hadBots = false;
  const teams = sides.map((humans, idx) => {
    const seedOffset = idx === 0 ? 0 : 5;
    let members: TeamConfigMember[];
    if (mode === '1v1') {
      if (humans.length > 0) {
        members = buildHumanMembers(humans.slice(0, 1), 3, picker, seedOffset);
      } else {
        hadBots = true;
        members = buildBotMembers(3, picker, seedOffset);
      }
    } else {
      members = buildHumanMembers(humans, humans.length, picker, seedOffset);
      const target = fillWithBots ? 4 : Math.max(1, humans.length);
      if (members.length < target) {
        hadBots = true;
        members.push(...buildBotMembers(target - members.length, picker, seedOffset));
      }
    }
    const name =
      mode === '1v1' && humans[0] ? `Equipo ${humans[0].name}` : onlineTeamName(idx);
    return makeTeam(onlineTeamId(idx), name, onlineTeamColor(idx), humans, members);
  });
  return { teams, hadBots };
}

/** Custom room: any number of colored teams, solo players or groups, plus an optional CPU team. */
export function buildCustomTeams(
  players: readonly TeamBuildPlayer[],
  settings: Pick<LobbySettings, 'wormsPerPlayer' | 'balanceTeams' | 'fillWithBots'>,
): TeamBuildResult {
  const byTeam = new Map<OnlineTeamIndex, TeamBuildPlayer[]>();
  for (const p of players) {
    const list = byTeam.get(p.teamIndex);
    if (list) list.push(p);
    else byTeam.set(p.teamIndex, [p]);
  }
  const groups = Array.from(byTeam.entries()).sort((a, b) => a[0] - b[0]);
  const cpuSlot =
    settings.fillWithBots || groups.length < 2 ? firstEmptyTeamSlot('custom', byTeam.keys()) : null;

  const sizes = groups.map(([, humans]) => humans.length);
  if (cpuSlot !== null) sizes.push(1);
  const wormCounts = customWormsPerTeam(
    sizes,
    sanitizeWormsPerPlayer(settings.wormsPerPlayer),
    settings.balanceTeams !== false,
  );

  const picker = new SkinPicker();
  for (const p of players) picker.claim(p.skinId);
  const teams: TeamConfig[] = groups.map(([teamIndex, humans], i) => {
    const members = buildHumanMembers(humans, wormCounts[i], picker, teamIndex * 5);
    const name = humans.length === 1 ? `Equipo ${humans[0].name}` : onlineTeamName(teamIndex);
    return makeTeam(onlineTeamId(teamIndex), name, onlineTeamColor(teamIndex), humans, members);
  });
  if (cpuSlot !== null) {
    const members = buildBotMembers(wormCounts[wormCounts.length - 1], picker, cpuSlot * 5);
    teams.push(makeTeam(onlineTeamId(cpuSlot), 'Equipo CPU', onlineTeamColor(cpuSlot), [], members));
  }
  return { teams, hadBots: cpuSlot !== null };
}
