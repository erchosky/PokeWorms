import { getSkinById } from '../data/pokemonSkins';
import { saveTrainerProfile, TrainerProfile } from '../data/progression';
import type { StoryProgress } from '../data/story/storyProgress';
import { STORY_GUARDIANS } from '../data/storyGuardians';
import { useGameStore } from './useGameStore';

/**
 * Mirrors the guardians beaten in the story into the trainer profile, where they unlock their
 * Poké-Worm for the whole game. Runs on every story save, and once at start-up so older saves
 * (and saves merged from the cloud) get their guardians too.
 */
export function guardiansBeaten(progress: StoryProgress | null | undefined): string[] {
  const recruits = new Set(progress?.recruits ?? []);
  return STORY_GUARDIANS.filter((g) => recruits.has(g.skinId)).map((g) => g.skinId);
}

export function withStoryGuardians(profile: TrainerProfile, progress: StoryProgress): TrainerProfile | null {
  const have = new Set(profile.storyGuardians ?? []);
  const added = guardiansBeaten(progress).filter((id) => !have.has(id));
  if (added.length === 0) return null;
  return { ...profile, storyGuardians: [...have, ...added] };
}

let started = false;

export function startStoryGuardianSync(): void {
  if (started) return;
  started = true;

  const apply = (announce: boolean) => {
    const { trainerProfile, storyProgress } = useGameStore.getState();
    if (!storyProgress) return;
    const next = withStoryGuardians(trainerProfile, storyProgress);
    if (!next) return;
    const added = (next.storyGuardians ?? []).filter((id) => !(trainerProfile.storyGuardians ?? []).includes(id));
    saveTrainerProfile(next);
    useGameStore.setState({ trainerProfile: next });
    // The story result panel already announces new Poké-Worms: only old saves and cloud merges toast
    if (!announce || useGameStore.getState().storyResult) return;
    const names = added.map((id) => getSkinById(id as Parameters<typeof getSkinById>[0]).name);
    void import('./useOnlineStore').then(({ useOnlineStore }) => {
      useOnlineStore
        .getState()
        .pushToast(
          'success',
          `🔓 ${names.join(', ')} ${names.length === 1 ? 'desbloqueado' : 'desbloqueados'} en todo el juego (Partida Rápida, Personalizada y Pokédex).`,
        );
    });
  };

  apply(false);
  useGameStore.subscribe((s, prev) => {
    if (s.storyProgress !== prev.storyProgress) apply(true);
  });
}
