import { getSkinById } from '../pokemonSkins';
import type { MatchConfig, TeamConfig } from '../../engine/types';
import { CHAPTER_1_LEVELS } from './chapter1';
import type {
  StoryBetDef,
  StoryBetId,
  StoryChapterId,
  StoryLevelDef,
  StoryLevelId,
  StoryRosterMember,
} from './storyTypes';

/** A node of the chapter map: one level, or a fork between a hard and an easy one. */
export type StoryMapStep = { level: StoryLevelId } | { fork: readonly [StoryLevelId, StoryLevelId] };

export interface StoryChapterDef {
  id: StoryChapterId;
  title: string;
  subtitle: string;
  biomeLabel: string;
  /** Built and playable. Chapters 2-5 are designed (docs/modo-historia.md) but not built yet. */
  playable: boolean;
  steps: readonly StoryMapStep[];
  startingRoster: readonly StoryRosterMember[];
}

export const STORY_CHAPTERS: readonly StoryChapterDef[] = [
  {
    id: 1,
    title: 'Despertar',
    subtitle: 'Jaulas y agua',
    biomeLabel: 'Pradera Kanto',
    playable: true,
    steps: [{ level: '1-1' }, { level: '1-2' }, { fork: ['1-3A', '1-3B'] }, { level: '1-4' }, { level: '1-5' }],
    startingRoster: [{ skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false }],
  },
  { id: 2, title: 'La marea', subtitle: 'Mareas y vendaval', biomeLabel: 'Islas Espuma', playable: false, steps: [], startingRoster: [] },
  { id: 3, title: 'Erupción', subtitle: 'Grietas y lava', biomeLabel: 'Volcán Canela', playable: false, steps: [], startingRoster: [] },
  { id: 4, title: 'Oscuridad', subtitle: 'Velas y fantasmas', biomeLabel: 'Torre Lavanda', playable: false, steps: [], startingRoster: [] },
  { id: 5, title: 'Mecanismos', subtitle: 'Palancas y derrumbes', biomeLabel: 'Ruinas Viridian', playable: false, steps: [], startingRoster: [] },
];

const LEVELS = new Map<StoryLevelId, StoryLevelDef>(CHAPTER_1_LEVELS.map((l) => [l.id, l]));

export function getStoryLevel(id: StoryLevelId): StoryLevelDef {
  const level = LEVELS.get(id);
  if (!level) throw new Error(`Unknown story level ${id}`);
  return level;
}

export function findStoryLevel(id: string | undefined): StoryLevelDef | undefined {
  return id ? LEVELS.get(id) : undefined;
}

export function getStoryChapter(id: StoryChapterId): StoryChapterDef | undefined {
  return STORY_CHAPTERS.find((c) => c.id === id);
}

/** Every level of a chapter in map order (both branches of a fork). */
export function chapterLevelIds(chapter: StoryChapterDef): StoryLevelId[] {
  return chapter.steps.flatMap((s) => ('level' in s ? [s.level] : [...s.fork]));
}

export const STORY_BETS: readonly StoryBetDef[] = [
  { id: 'thick_shell', label: 'Coraza gruesa', description: 'Enemigos con +30 % de vida', tokens: 1 },
  { id: 'wild_wind', label: 'Viento loco', description: 'Viento fuerte y aleatorio en cada turno', tokens: 1 },
  { id: 'one_less', label: 'Uno menos', description: 'Empiezas con un gusano menos', tokens: 2 },
];

/** Experience granted per Gloomworm token when a level with bets is won. */
export const TOKEN_XP = 40;

export const WOUNDED_HP_FRAC = 0.35;

export function availableBets(level: StoryLevelDef, roster: readonly StoryRosterMember[]): StoryBetDef[] {
  return STORY_BETS.filter((b) => {
    if (b.id === 'one_less') return roster.length >= 2;
    if (b.id === 'thick_shell') return Boolean(level.enemies);
    // Puzzle levels lock the wind on purpose: no "wild wind" bet there
    if (b.id === 'wild_wind') return level.initialWind === undefined;
    return true;
  });
}

export function betTokens(bets: readonly StoryBetId[]): number {
  return bets.reduce((sum, id) => sum + (STORY_BETS.find((b) => b.id === id)?.tokens ?? 0), 0);
}

export const STORY_PLAYER_TEAM_ID = 'story_player';
export const STORY_ENEMY_TEAM_ID = 'story_enemy';

/**
 * Builds the match for one story level. Player team: the chapter roster (minus one with the
 * "one less" bet) followed by the level's captives. Everything the engine needs to rebuild the
 * level deterministically travels inside the config.
 */
export function buildStoryMatchConfig(
  levelId: StoryLevelId,
  roster: readonly StoryRosterMember[],
  bets: readonly StoryBetId[],
  relaxed: boolean,
): MatchConfig {
  const level = getStoryLevel(levelId);
  const allowed = new Set(availableBets(level, roster).map((b) => b.id));
  const activeBets = bets.filter((b) => allowed.has(b));
  const squad = activeBets.includes('one_less') ? roster.slice(0, -1) : [...roster];

  const playerTeam: TeamConfig = {
    id: STORY_PLAYER_TEAM_ID,
    name: 'Tu equipo',
    color: '#EF4444',
    controller: 'human',
    members: [
      ...squad.map((m) => ({ name: m.name, skinId: m.skinId, heldItem: m.heldItem ?? 'none' })),
      ...(level.captives ?? []).map((c) => ({
        name: c.name ?? getSkinById(c.skinId).name,
        skinId: c.skinId,
        heldItem: c.heldItem ?? 'none',
      })),
    ],
  };
  const teams: TeamConfig[] = [playerTeam];
  if (level.enemies) {
    teams.push({
      id: STORY_ENEMY_TEAM_ID,
      name: level.enemies.name,
      color: level.enemies.color,
      controller: level.enemies.controller,
      members: level.enemies.members.map((m) => ({
        name: m.name ?? getSkinById(m.skinId).name,
        skinId: m.skinId,
        heldItem: m.heldItem ?? 'none',
      })),
    });
  }

  return {
    teams,
    biome: level.biome,
    topography: 'islands',
    seed: level.seed,
    turnTime: level.turnTime,
    suddenDeathTurn: 0,
    crateFrequency: 0,
    scheme: 'classic',
    legendaryEventEnabled: false,
    weatherEnabled: false,
    humanFirst: true,
    timeOfDay: level.timeOfDay,
    story: {
      levelId,
      bets: activeBets,
      relaxed,
      rosterCount: squad.length,
      rosterHpFrac: squad.map((m) => (m.wounded ? WOUNDED_HP_FRAC : Math.max(0.05, Math.min(1, m.hpFrac)))),
    },
  };
}
