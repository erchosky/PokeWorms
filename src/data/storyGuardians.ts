import type { PokemonSkinId } from './pokemonSkins';

/**
 * The guardian each story chapter recruits when its boss falls. Beating one unlocks that
 * Poké-Worm for the whole game (Quick Match, Custom, local multiplayer and the Pokédex), on top of
 * any other way it can be earned. Kept as plain data so progression.ts can read it without loading
 * the campaign; tests/story/storyGuardians.test.ts checks it against the chapters.
 */
export const STORY_GUARDIANS: readonly { chapter: number; skinId: PokemonSkinId; title: string }[] = [
  { chapter: 1, skinId: 'torterworm', title: 'el Guardián de la Pradera' },
  { chapter: 2, skinId: 'gyaraworm', title: 'Gyaraworm' },
  { chapter: 3, skinId: 'incineworm', title: 'Incineworm' },
  { chapter: 4, skinId: 'gengworm', title: 'Gengworm' },
  { chapter: 5, skinId: 'tyranworm', title: 'Tyranworm' },
  { chapter: 6, skinId: 'gloomworm', title: 'Gloomworm' },
  { chapter: 7, skinId: 'togeworm', title: 'la Recaudadora' },
  { chapter: 8, skinId: 'greniworm', title: 'el Almirante' },
  { chapter: 9, skinId: 'dragoworm', title: 'el Dragón de Escarcha' },
  { chapter: 10, skinId: 'mewtworm', title: 'el Coleccionista' },
  { chapter: 11, skinId: 'flygaworm', title: 'el Equilibrista' },
  { chapter: 12, skinId: 'mimiworm', title: 'el Error' },
  { chapter: 13, skinId: 'snorworm', title: 'el Alcaide' },
  { chapter: 14, skinId: 'cerulworm', title: 'la Grieta' },
  { chapter: 15, skinId: 'metaworm', title: 'la Arquitecta' },
  { chapter: 16, skinId: 'alakaworm', title: 'el Jurado' },
  { chapter: 17, skinId: 'zapworm', title: 'la Campeona' },
  { chapter: 18, skinId: 'lucaworm', title: 'el Duelista' },
  { chapter: 19, skinId: 'jigglyworm', title: 'la Estrella' },
  { chapter: 20, skinId: 'sylveworm', title: 'la Presentadora' },
];

/**
 * Story-only rewards: no Trainer Level or achievement gives them. Gloomworm (the villain of the
 * first arc) and Mewtworm (the Collector) join you only by beating them; Gloomworm's shiny is the
 * prize for finishing the whole campaign.
 */
export const STORY_EXCLUSIVE_SKINS: readonly PokemonSkinId[] = ['gloomworm', 'mewtworm'];
export const STORY_FINALE_SHINY: PokemonSkinId = 'gloomworm';
export const STORY_FINAL_CHAPTER = 20;

export function storyGuardianFor(skinId: PokemonSkinId) {
  return STORY_GUARDIANS.find((g) => g.skinId === skinId);
}
