/**
 * Turns the lobby (who is connected, on which team slot, with which Poké-Worm) into the engine's
 * TeamConfig list. Pure functions: no room state is touched, so every mode is unit-testable.
 *
 * - 1v1:    each side is one player with 3 worms (or a 3-worm CPU side).
 * - 4v4:    one worm per player, CPU worms fill each side up to 4 when bots are on.
 * - custom: every occupied team slot becomes a team; each player (human or host-placed bot)
 *           brings `wormsPerPlayer` worms, optionally balanced so every team has as many worms as
 *           the largest. Teammates' worms are interleaved so turns rotate between the players.
 */
import { POKEMON_SKINS, PokemonSkinId } from '../../../src/data/pokemonSkins';
import { TeamConfig, TeamConfigMember } from '../../../src/engine/types';
import { LobbyPlayerInfo, LobbySettings, OnlineTeamIndex } from '../../../src/net/protocol';
import {
  customWormsPerTeam,
  firstEmptyTeamSlot,
  humanCountsBySlot,
  occupiedCustomSlots,
  onlineTeamColor,
  onlineTeamId,
  onlineTeamName,
  sanitizeCustomBots,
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
 * `wormCount` worms shared round-robin by the team's controllers: its humans, then `botCount` CPU
 * players (A1, B1, CPU1, A2, B2, CPU2, ...). The engine cycles a team's worms in order, so
 * teammates (and their bots) alternate turns. Each human's first worm is their chosen Poké-Worm
 * named after them; extras get other species.
 */
export function buildHumanMembers(
  humans: readonly TeamBuildPlayer[],
  wormCount: number,
  picker: SkinPicker,
  seedOffset: number,
  botCount: number = 0,
): TeamConfigMember[] {
  const members: TeamConfigMember[] = [];
  const controllers = humans.length + botCount;
  if (controllers === 0) return members;
  const ownedSoFar = new Map<string, number>();
  let botWorms = 0;
  for (let k = 0; k < wormCount; k++) {
    const c = k % controllers;
    if (c >= humans.length) {
      members.push(...buildBotMembers(1, picker, seedOffset + 17 + botWorms * 2));
      botWorms++;
      continue;
    }
    const owner = humans[c];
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

/**
 * Custom room: any number of colored teams. Each occupied slot (humans and/or bots placed by the
 * host in `customBots`) becomes a team; a slot with only bots is a CPU team.
 */
export function buildCustomTeams(
  players: readonly TeamBuildPlayer[],
  settings: Pick<LobbySettings, 'wormsPerPlayer' | 'balanceTeams' | 'customBots'>,
): TeamBuildResult {
  const byTeam = new Map<OnlineTeamIndex, TeamBuildPlayer[]>();
  for (const p of players) {
    const list = byTeam.get(p.teamIndex);
    if (list) list.push(p);
    else byTeam.set(p.teamIndex, [p]);
  }
  const humanCounts = humanCountsBySlot(players.map((p) => p.teamIndex));
  const bots = sanitizeCustomBots(settings.customBots, humanCounts);
  let slots = occupiedCustomSlots(humanCounts, bots);
  if (slots.length < 2) {
    // Never hand the engine a single team (the lobby blocks this; keep the builder total)
    const free = firstEmptyTeamSlot('custom', slots);
    if (free !== null) {
      bots[free] = Math.max(1, ...slots.map((i) => humanCounts[i] + bots[i]));
      slots = occupiedCustomSlots(humanCounts, bots);
    }
  }

  const wormCounts = customWormsPerTeam(
    slots.map((i) => humanCounts[i] + bots[i]),
    sanitizeWormsPerPlayer(settings.wormsPerPlayer),
    settings.balanceTeams !== false,
  );

  const picker = new SkinPicker();
  for (const p of players) picker.claim(p.skinId);
  const teams: TeamConfig[] = slots.map((teamIndex, i) => {
    const humans = byTeam.get(teamIndex) ?? [];
    const members = buildHumanMembers(humans, wormCounts[i], picker, teamIndex * 5, bots[teamIndex]);
    const name =
      humans.length === 1 && bots[teamIndex] === 0 ? `Equipo ${humans[0].name}` : onlineTeamName(teamIndex);
    return makeTeam(onlineTeamId(teamIndex), name, onlineTeamColor(teamIndex), humans, members);
  });
  return { teams, hadBots: bots.some((n) => n > 0) };
}
