import type { StoryTerrainDef } from '../../data/story/storyTypes';
import type { StoryRuntime } from '../story/StoryRuntime';
import type { TerrainMask } from '../TerrainMask';

/**
 * The story runtime (and its hand-made terrain) ships in the lazy story chunk together with the
 * levels, so normal matches and the server never load it. That chunk registers itself here when
 * it evaluates; a story level can only be built after loadStoryLevels(), so it is always present.
 */
export interface StoryEngineHooks {
  Runtime: typeof StoryRuntime;
  generateTerrain: (terrain: TerrainMask, def: StoryTerrainDef) => void;
}

let hooks: StoryEngineHooks | null = null;

export function registerStoryEngine(next: StoryEngineHooks): void {
  hooks = next;
}

export function storyEngine(): StoryEngineHooks {
  if (!hooks) throw new Error('Story runtime not loaded: await loadStoryLevels() before starting a story match');
  return hooks;
}
