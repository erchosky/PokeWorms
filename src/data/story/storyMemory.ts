import { getSkinById, PokemonSkinId } from '../pokemonSkins';
import { getMasteryTier, TrainerProfile } from '../progression';
import { findStoryLevel, STORY_CHAPTERS } from './storyCampaign';
import type { StoryProgress } from './storyProgress';
import type { StoryConsequence, StoryLevelId, StoryRosterMember } from './storyTypes';

/**
 * What Gloomworm remembers of you, and the forks that come back later.
 *
 * Memory: one line picked from your real history (defeats on this level, replays, bets you never
 * take, the paths you tend to choose, your favourite Poké-Worm, the fossils you dug up).
 * Consequences: the fork of the previous chapter changes its first level (the hard path earns
 * respect, the easy one a gift and tougher foes), and the paths taken across an arc change how its
 * final boss receives you. Both are pure functions of the saves, so the rules card shows exactly
 * what the level will do.
 */

export interface StoryMemoryInput {
  progress: StoryProgress;
  profile: TrainerProfile;
  fossilsFound: readonly string[];
}

type Path = 'hard' | 'easy';

/** Fork chosen in a chapter's current (or last) run. */
export function forkChosen(progress: StoryProgress, chapter: number): { path: Path; levelId: StoryLevelId } | null {
  const done = progress.runs[String(chapter)]?.completed ?? [];
  if (done.includes(`${chapter}-3A`)) return { path: 'hard', levelId: `${chapter}-3A` };
  if (done.includes(`${chapter}-3B`)) return { path: 'easy', levelId: `${chapter}-3B` };
  return null;
}

/** Arcs and their final boss level (consequences of the whole arc land there). */
const ARCS: readonly { chapters: readonly number[]; boss: StoryLevelId }[] = [
  { chapters: [1, 2, 3, 4, 5], boss: '6-5' },
  { chapters: [6, 7, 8, 9], boss: '10-5' },
  { chapters: [11, 12, 13, 14], boss: '15-5' },
  { chapters: [16, 17, 18, 19], boss: '20-5' },
];

function levelTitle(id: StoryLevelId): string {
  return findStoryLevel(id)?.title ?? id;
}

export function storyConsequences(levelId: StoryLevelId, progress: StoryProgress): StoryConsequence[] {
  const out: StoryConsequence[] = [];
  const m = /^(\d+)-1$/.exec(levelId);
  if (m) {
    const prev = Number(m[1]) - 1;
    const fork = prev >= 1 ? forkChosen(progress, prev) : null;
    if (fork?.path === 'hard') {
      out.push({
        from: fork.levelId,
        text: `Te vieron sobrevivir a «${levelTitle(fork.levelId)}». Aquí se ha corrido la voz: mis chicos salen acojonados y con menos vida.`,
        enemyHpMul: 0.88,
      });
    } else if (fork?.path === 'easy') {
      out.push({
        from: fork.levelId,
        text: `Elegiste «${levelTitle(fork.levelId)}», el camino cómodo. Te dejo un botiquín por la cara… y a los míos les he dado vitaminas.`,
        medkit: true,
        enemyHpMul: 1.1,
      });
    }
  }
  const arc = ARCS.find((a) => a.boss === levelId);
  if (arc) {
    const forks = arc.chapters.map((c) => forkChosen(progress, c)).filter((f): f is NonNullable<typeof f> => Boolean(f));
    const hard = forks.filter((f) => f.path === 'hard').length;
    const easy = forks.length - hard;
    if (forks.length >= 3 && hard > easy) {
      out.push({
        from: forks[forks.length - 1].levelId,
        text: `Has ido por lo difícil ${hard} de ${forks.length} veces. El jefe lo sabe y le tiemblan las piernas: sale con menos vida.`,
        enemyHpMul: 0.85,
      });
    } else if (forks.length >= 3 && easy > hard) {
      out.push({
        from: forks[forks.length - 1].levelId,
        text: `Has ido por lo fácil ${easy} de ${forks.length} veces. Llegas descansadito, eso sí: tu equipo empieza con más vida.`,
        playerHeal: 0.25,
      });
    }
  }
  return out;
}

export function storyMemoryLine(levelId: StoryLevelId, roster: readonly StoryRosterMember[], input: StoryMemoryInput): string | undefined {
  const { progress, profile, fossilsFound } = input;
  const level = findStoryLevel(levelId);
  const chapter = level?.chapter ?? Number(levelId.split('-')[0]);
  const fails = progress.defeatStreak[levelId] ?? 0;
  if (fails >= 3) return `${fails} veces has palmado aquí ya. Hoy te lo pongo fácil… es broma, no.`;
  if (fails > 0) return 'Otra vez tú. La última vez saliste rodando; a ver si hoy apuntas un poquito.';

  const stars = progress.bestStars[levelId];
  if (stars?.every(Boolean)) return '¿Repites con las tres estrellas? No tienes vida, ¿eh? Me caes bien.';
  if (stars?.[0]) return 'Vuelves a por las estrellas que te faltan. Codicioso. Me gusta.';

  const forks = STORY_CHAPTERS.map((c) => forkChosen(progress, c.id)).filter(Boolean) as { path: Path }[];
  const hard = forks.filter((f) => f.path === 'hard').length;
  const easy = forks.length - hard;
  if (forks.length >= 3 && hard === forks.length)
    return `Siempre por el camino difícil (${hard} de ${forks.length}). Eres de los que piden el picante extra.`;
  if (forks.length >= 3 && easy === forks.length) return `Siempre el desvío fácil (${easy} de ${forks.length}). Cómodo, ¿eh? Me lo apunto.`;

  if (chapter >= 3 && progress.tokens === 0) return 'Ni una ficha en el bolsillo a estas alturas. Nunca apuestas conmigo, gallina.';

  if (fossilsFound.length >= 3) return `Sé que andas desenterrando mis cosas: ya llevas ${fossilsFound.length}. Como leas la del contrato, te enteras.`;

  const fav = favouriteSkin(profile);
  if (fav && roster.some((m) => m.skinId === fav)) return `¿Otra vez con ${getSkinById(fav).name}? Ya me sé todos sus trucos de memoria.`;
  return undefined;
}

function favouriteSkin(profile: TrainerProfile): PokemonSkinId | null {
  let best: { id: string; score: number } | null = null;
  for (const [id, e] of Object.entries(profile.creatureMastery ?? {})) {
    const score = getMasteryTier(e).score;
    if (e.matches >= 5 && (!best || score > best.score)) best = { id, score };
  }
  return (best?.id as PokemonSkinId | undefined) ?? null;
}
