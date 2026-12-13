import { STORY_FOSSILS } from './storyFossils';

/**
 * Fossils dug up so far (ids). Kept in its own key, apart from the story save, so the archive
 * survives chapter resets; it travels with the account (cloudSave.ts).
 */
export const FOSSIL_STORAGE_KEY = 'pokeworms_story_fossils_v1';
const VALID = new Set(STORY_FOSSILS.map((f) => f.id));

export function loadFoundFossils(): string[] {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(FOSSIL_STORAGE_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && VALID.has(x)))] : [];
  } catch {
    return [];
  }
}

/** Adds fossils; returns the ones that were new. */
export function addFoundFossils(ids: readonly string[]): string[] {
  const have = loadFoundFossils();
  const fresh = ids.filter((id) => VALID.has(id) && !have.includes(id));
  if (fresh.length === 0) return [];
  try {
    globalThis.localStorage?.setItem(FOSSIL_STORAGE_KEY, JSON.stringify([...have, ...fresh]));
  } catch {
    // private mode: the page is still shown this session
  }
  return fresh;
}
