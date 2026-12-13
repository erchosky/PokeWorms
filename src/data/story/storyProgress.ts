import { loadWithMigration, saveVersioned } from '../../store/storageMigration';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from '../pokemonSkins';
import {
  chapterBossSkin,
  chapterLevelIds,
  getStoryChapter,
  getStoryLevel,
  StoryMapStep,
  WOUNDED_HP_FRAC,
} from './storyCampaign';
import type {
  StoryChapterId,
  StoryLevelId,
  StoryLevelResult,
  StoryRosterMember,
} from './storyTypes';

/**
 * Story progress, kept apart from the trainer profile: best stars per level, the current run of
 * each chapter (roster with persistent HP, completed nodes, chosen branch), Gloomworm tokens and
 * the defeat streak that unlocks the hint / relaxed mode.
 */

export interface StoryChapterRun {
  roster: StoryRosterMember[];
  completed: StoryLevelId[];
  finished: boolean;
}

export interface StoryProgress {
  bestStars: Record<StoryLevelId, [boolean, boolean, boolean]>;
  runs: Record<string, StoryChapterRun>;
  tokens: number;
  defeatStreak: Record<StoryLevelId, number>;
  /** Bosses beaten: they join the roster of the next chapter. */
  recruits: PokemonSkinId[];
}

const STORAGE_KEY = 'pokeworms_story_v1';
const SCHEMA_VERSION = 1;
const SKIN_IDS = new Set<string>(POKEMON_SKINS.map((s) => s.id));

export function emptyStoryProgress(): StoryProgress {
  return { bestStars: {}, runs: {}, tokens: 0, defeatStreak: {}, recruits: [] };
}

function sanitizeRoster(raw: unknown): StoryRosterMember[] {
  if (!Array.isArray(raw)) return [];
  const out: StoryRosterMember[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const r = m as Partial<StoryRosterMember>;
    if (typeof r.skinId !== 'string' || !SKIN_IDS.has(r.skinId)) continue;
    const hpFrac = typeof r.hpFrac === 'number' && Number.isFinite(r.hpFrac) ? Math.max(0, Math.min(1, r.hpFrac)) : 1;
    out.push({
      skinId: r.skinId as PokemonSkinId,
      name: typeof r.name === 'string' && r.name ? r.name.slice(0, 24) : r.skinId,
      hpFrac,
      wounded: Boolean(r.wounded),
      heldItem: r.heldItem,
    });
  }
  return out.slice(0, 6);
}

function sanitize(raw: unknown): StoryProgress {
  const base = emptyStoryProgress();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<StoryProgress>;
  if (r.bestStars && typeof r.bestStars === 'object') {
    for (const [id, stars] of Object.entries(r.bestStars)) {
      if (Array.isArray(stars) && stars.length === 3) {
        base.bestStars[id] = [Boolean(stars[0]), Boolean(stars[1]), Boolean(stars[2])];
      }
    }
  }
  if (r.runs && typeof r.runs === 'object') {
    for (const [id, run] of Object.entries(r.runs)) {
      if (!run || typeof run !== 'object') continue;
      const rr = run as Partial<StoryChapterRun>;
      base.runs[id] = {
        roster: sanitizeRoster(rr.roster),
        completed: Array.isArray(rr.completed) ? rr.completed.filter((x): x is string => typeof x === 'string') : [],
        finished: Boolean(rr.finished),
      };
    }
  }
  base.tokens = typeof r.tokens === 'number' && Number.isFinite(r.tokens) ? Math.max(0, Math.floor(r.tokens)) : 0;
  if (r.defeatStreak && typeof r.defeatStreak === 'object') {
    for (const [id, n] of Object.entries(r.defeatStreak)) {
      if (typeof n === 'number' && Number.isFinite(n)) base.defeatStreak[id] = Math.max(0, Math.floor(n));
    }
  }
  base.recruits = Array.isArray(r.recruits)
    ? r.recruits.filter((x): x is PokemonSkinId => typeof x === 'string' && SKIN_IDS.has(x))
    : [];
  return base;
}

export function loadStoryProgress(): StoryProgress {
  return loadWithMigration({
    key: STORAGE_KEY,
    currentVersion: SCHEMA_VERSION,
    defaultValue: emptyStoryProgress(),
    migrate: (raw) => sanitize(raw),
  });
}

export function saveStoryProgress(progress: StoryProgress): void {
  saveVersioned(STORAGE_KEY, SCHEMA_VERSION, progress);
}

/** The run in progress for a chapter, or a fresh one with the chapter's starting roster. */
export function getChapterRun(progress: StoryProgress, chapterId: StoryChapterId): StoryChapterRun {
  const existing = progress.runs[String(chapterId)];
  if (existing && existing.roster.length > 0) return existing;
  const chapter = getStoryChapter(chapterId);
  const roster = (chapter?.startingRoster ?? []).map((m) => ({ ...m }));
  // Guardians beaten in earlier chapters join the team, latest first if the team is full
  const guardians: PokemonSkinId[] = [];
  for (let c = chapterId - 1; c >= 1; c--) {
    const skin = chapterBossSkin(c);
    if (skin && progress.recruits.includes(skin) && !roster.some((m) => m.skinId === skin)) guardians.push(skin);
  }
  for (const skin of guardians) {
    if (roster.length >= (chapter?.rosterCap ?? 5)) break;
    roster.push({ skinId: skin, name: getSkinById(skin).name, hpFrac: 1, wounded: false });
  }
  return { roster, completed: [], finished: false };
}

/** Chapter 1 is always open; every other chapter opens once the previous guardian is beaten. */
export function isChapterUnlocked(progress: StoryProgress, chapterId: StoryChapterId): boolean {
  if (chapterId <= 1) return true;
  const prev = getStoryChapter(chapterId - 1);
  if (!prev) return false;
  if (progress.runs[String(prev.id)]?.finished) return true;
  const last = prev.steps[prev.steps.length - 1];
  return Boolean(last && 'level' in last && progress.bestStars[last.level]?.[0]);
}

export type StoryNodeState = 'done' | 'available' | 'locked' | 'skipped';

/** Map state of each level of the chapter for the current run. */
export function chapterNodeStates(
  steps: readonly StoryMapStep[],
  run: StoryChapterRun,
): Record<StoryLevelId, StoryNodeState> {
  const out: Record<StoryLevelId, StoryNodeState> = {};
  let open = true;
  for (const step of steps) {
    const ids = 'level' in step ? [step.level] : [...step.fork];
    const doneHere = ids.filter((id) => run.completed.includes(id));
    for (const id of ids) {
      if (doneHere.includes(id)) out[id] = 'done';
      else if (doneHere.length > 0) out[id] = 'skipped';
      else out[id] = open ? 'available' : 'locked';
    }
    if (doneHere.length === 0) open = false;
  }
  return out;
}

export function totalStars(progress: StoryProgress, levelIds: readonly StoryLevelId[]): number {
  return levelIds.reduce((sum, id) => sum + (progress.bestStars[id]?.filter(Boolean).length ?? 0), 0);
}

/**
 * Applies a finished level to the progress. Only a level that is "available" in the current
 * run advances it (a replay of an old node only records stars). Returns the updated progress.
 */
export function applyStoryResult(
  progress: StoryProgress,
  result: StoryLevelResult,
  tokensWon: number,
  asRunStep: boolean,
): StoryProgress {
  const level = getStoryLevel(result.levelId);
  const next: StoryProgress = {
    ...progress,
    bestStars: { ...progress.bestStars },
    runs: { ...progress.runs },
    defeatStreak: { ...progress.defeatStreak },
    recruits: [...progress.recruits],
  };

  if (result.outcome === 'defeat') {
    next.defeatStreak[level.id] = (next.defeatStreak[level.id] ?? 0) + 1;
    return next;
  }

  next.defeatStreak[level.id] = 0;
  const prev = next.bestStars[level.id] ?? [false, false, false];
  next.bestStars[level.id] = [prev[0] || result.stars[0], prev[1] || result.stars[1], prev[2] || result.stars[2]];
  next.tokens += tokensWon;

  if (!asRunStep) return next;

  const run = getChapterRun(progress, level.chapter);
  // Roster after the level: survivors keep their HP, the fallen come back wounded
  const roster: StoryRosterMember[] = [];
  for (const w of result.playerWorms) {
    if (!w.fromRoster && !(w.joinsRoster && w.freed && w.alive)) continue;
    const prevMember = run.roster.find((m) => m.skinId === w.skinId);
    roster.push({
      skinId: w.skinId,
      name: w.name,
      hpFrac: w.alive ? Math.max(0.05, w.hpFrac) : WOUNDED_HP_FRAC,
      wounded: !w.alive,
      heldItem: prevMember?.heldItem,
    });
  }
  // A roster worm left out by the "one less" bet keeps its previous state
  for (const m of run.roster) {
    if (!roster.some((r) => r.skinId === m.skinId)) roster.push({ ...m });
  }
  if (typeof level.reward === 'object') {
    // Held item reward: the first worm without one carries it from now on
    const carrier = roster.find((m) => !m.heldItem || m.heldItem === 'none') ?? roster[0];
    if (carrier) carrier.heldItem = level.reward.item;
  }
  if (level.reward === 'heal_team') {
    for (const m of roster) {
      m.hpFrac = 1;
      m.wounded = false;
    }
  }
  if (level.reward === 'recruit_boss') {
    const boss = level.enemies?.members.find((m) => m.boss);
    if (boss && !next.recruits.includes(boss.skinId)) next.recruits.push(boss.skinId);
  }

  const chapter = getStoryChapter(level.chapter);
  const completed = run.completed.includes(level.id) ? run.completed : [...run.completed, level.id];
  const lastStep = chapter?.steps[chapter.steps.length - 1];
  const finished = Boolean(lastStep && 'level' in lastStep && lastStep.level === level.id);
  next.runs[String(level.chapter)] = { roster, completed, finished };
  return next;
}

/** Starts the chapter again from its first level (stars and tokens are kept). */
export function resetChapterRun(progress: StoryProgress, chapterId: StoryChapterId): StoryProgress {
  const runs = { ...progress.runs };
  delete runs[String(chapterId)];
  return { ...progress, runs };
}

export function chapterStarTotal(progress: StoryProgress, chapterId: StoryChapterId): { got: number; max: number } {
  const chapter = getStoryChapter(chapterId);
  const ids = chapter ? chapterLevelIds(chapter) : [];
  return { got: totalStars(progress, ids), max: ids.length * 3 };
}
