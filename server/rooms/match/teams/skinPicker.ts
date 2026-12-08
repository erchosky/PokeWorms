import { POKEMON_SKINS, PokemonSkinId } from '../../../../src/data/pokemonSkins';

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

export function skinIndex(id: PokemonSkinId): number {
  return Math.max(0, POKEMON_SKINS.findIndex((s) => s.id === id));
}

export function skinName(id: PokemonSkinId): string | undefined {
  return POKEMON_SKINS.find((s) => s.id === id)?.name;
}
