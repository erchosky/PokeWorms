import { BiomeId, getBiomeById } from '../data/biomes';
import { HeldItemId } from '../data/heldItems';
import { PokemonRole } from '../data/pokemonSkins';
import { ElementType } from '../data/typeChart';
import { WeaponId } from '../data/weapons';

export type CrateSpriteId =
  | 'medkit'
  | 'ammo'
  | 'berry'
  | 'mine_idle'
  | 'mine_triggered'
  | 'parachute'
  | 'rare_weapon'
  | 'weather'
  | 'held_item';

/** 8-frame explosion sheets (4x2 grid of 256 px cells), one per element family. */
export type ExplosionSheetId = 'fire' | 'water' | 'electric' | 'grass' | 'ghost' | 'poison' | 'rock' | 'psychic';
export const EXPLOSION_SHEET_IDS: readonly ExplosionSheetId[] = [
  'fire', 'water', 'electric', 'grass', 'ghost', 'poison', 'rock', 'psychic',
];

export type ProjectileSpriteId =
  | 'seed_bomb'
  | 'sludge_bomb'
  | 'shadow_ball'
  | 'draco_meteor'
  | 'rolling_voltorb'
  | 'super_pokeball';

/** Sprites for beams, bolts and fragments that are not regular grenades (drawn with their own aspect). */
export type ExtraProjectileSpriteId =
  | 'flamethrower'
  | 'hydro_pump'
  | 'thunder'
  | 'hyper_beam'
  | 'vine_leaf'
  | 'vine_anchor'
  | 'draco_meteor_cluster';

export type UiSpriteId = 'crosshair' | 'thunder_target' | 'teleport_target';

/** Per-biome fluid surfaces: animated water/acid pairs or single seamless strips. */
export type FluidStripId = 'lava' | 'ice_water' | 'mist' | 'acid_swamp' | 'abyss';

export type FxSpriteId =
  | 'explosion_puff'
  | 'star_bounce'
  | 'splash_water'
  | 'splash_lava'
  | 'teleport_spark'
  | 'smoke_puff';

export type BackgroundLayerId = 'sky' | 'hills_far' | 'hills_mid';

export type WormFxSpriteId =
  | 'tombstone'
  | 'tombstone_crystal'
  | 'tombstone_crown'
  | 'tombstone_skull'
  | 'status_burn'
  | 'status_poison'
  | 'status_paralyze'
  | 'sweat_drop'
  | 'grudge_badge'
  | 'badge_bot'
  | 'badge_disconnected';

export type StoryPropSpriteId =
  | 'cage'
  | 'cage_damaged'
  | 'effigy'
  | 'flag'
  | 'flag_lit'
  | 'candle'
  | 'candle_lit'
  | 'bell'
  | 'lever';

export const STORY_PROP_SPRITE_IDS: readonly StoryPropSpriteId[] = [
  'cage',
  'cage_damaged',
  'effigy',
  'flag',
  'flag_lit',
  'candle',
  'candle_lit',
  'bell',
  'lever',
];

export type GloomwormMood =
  | 'smug'
  | 'laugh'
  | 'cackle'
  | 'angry'
  | 'skeptical'
  | 'shocked'
  | 'wired'
  | 'psychedelic'
  | 'dizzy'
  | 'tipsy'
  | 'chill'
  | 'zoned'
  | 'snack'
  | 'tired'
  | 'sleeping';

export const GLOOMWORM_MOODS: readonly GloomwormMood[] = [
  'smug',
  'laugh',
  'cackle',
  'angry',
  'skeptical',
  'shocked',
  'wired',
  'psychedelic',
  'dizzy',
  'tipsy',
  'chill',
  'zoned',
  'snack',
  'tired',
  'sleeping',
];

export type SurfaceZoneSpriteId =
  | 'fire'
  | 'ice'
  | 'water'
  | 'toxic'
  | 'mud'
  | 'cursed'
  | 'bush_small'
  | 'bush_grown'
  | 'smoke'
  | 'steam'
  | 'psychic';

export type FossilSpriteId = 0 | 1 | 2 | 3;

export const SURFACE_ZONE_SPRITE_IDS: readonly SurfaceZoneSpriteId[] = [
  'fire',
  'ice',
  'water',
  'toxic',
  'mud',
  'cursed',
  'bush_small',
  'bush_grown',
  'smoke',
  'steam',
  'psychic',
];

/** Illustrated terrain surface props shipped per biome (under `public/sprites/props/<biome>/`). */
export const BIOME_PROP_IDS: Partial<Record<BiomeId, readonly string[]>> = {
  kanto_meadow: ['tree', 'bush', 'flowers', 'fence', 'signpost'],
  cinnabar_volcano: ['obsidian_rock', 'lava_vent', 'bones', 'warning_sign'],
  seafoam_islands: ['pine_snow', 'ice_crystal', 'snowman', 'igloo', 'frozen_rock'],
  lavender_tower: ['tombstone_a', 'tombstone_b', 'candles', 'twisted_tree', 'lantern'],
  viridian_ruins: ['column', 'statue', 'jungle_plant', 'ruin_block', 'mushrooms'],
  cerulean_caverns: ['crystal_cluster', 'stalagmite', 'glow_mushroom', 'minecart', 'stalactite'],
};

export type ActiveHeldItemId = Exclude<HeldItemId, 'none'>;

export interface DecodedPixelTile {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface BiomeTexturePack {
  soil: DecodedPixelTile | null;
  rock: DecodedPixelTile | null;
  soft: DecodedPixelTile | null;
  hard: DecodedPixelTile | null;
  crust: DecodedPixelTile | null;
}

export interface BiomeTerrainImages {
  soil: HTMLImageElement | null;
  rock: HTMLImageElement | null;
  soft: HTMLImageElement | null;
  hard: HTMLImageElement | null;
  crust: HTMLImageElement | null;
}

type AssetLoadListener = () => void;
type BiomeLoadListener = (biomeId: BiomeId) => void;

const BIOME_PREFIX: Record<BiomeId, string> = {
  kanto_meadow: 'kanto',
  cinnabar_volcano: 'volcano',
  seafoam_islands: 'seafoam',
  lavender_tower: 'lavender',
  viridian_ruins: 'viridian',
  cerulean_caverns: 'cerulean',
};

const SVG_HELD_ITEMS = new Set<string>();

const SVG_WEAPONS = new Set<string>();
const WEAPONS_WITHOUT_HELD_SPRITES = new Set<WeaponId>();

/** Parallax background layers currently shipped on disk (avoids speculative 404s for pending biomes). */
const AVAILABLE_BG_LAYERS: Partial<Record<BiomeId, ReadonlySet<BackgroundLayerId>>> = {
  kanto_meadow: new Set<BackgroundLayerId>(['hills_far', 'hills_mid']),
  lavender_tower: new Set<BackgroundLayerId>(['hills_mid']),
  cerulean_caverns: new Set<BackgroundLayerId>(['hills_far']),
};

const AVAILABLE_WORM_FX = new Set<WormFxSpriteId>([
  'tombstone',
  'tombstone_crystal',
  'tombstone_crown',
  'tombstone_skull',
  'status_burn',
  'status_poison',
  'status_paralyze',
  'sweat_drop',
  'grudge_badge',
  'badge_bot',
  'badge_disconnected',
]);

/** Runs work when the browser is idle (a short timeout where requestIdleCallback is missing). */
function idle(fn: () => void): void {
  if (typeof window === 'undefined') {
    fn();
  } else if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => fn(), { timeout: 1500 });
  } else {
    window.setTimeout(fn, 250);
  }
}

/** Terrain slots a biome draws from its own files instead of the shared prefix pack. */
const BIOME_SLOT_OVERRIDES: Partial<Record<BiomeId, Partial<Record<keyof BiomeTexturePack, string>>>> = {};

/** Fluid surface texture of each biome (kanto keeps the animated water pair). */
export const BIOME_FLUID_STRIP: Partial<Record<BiomeId, FluidStripId>> = {
  cinnabar_volcano: 'lava',
  seafoam_islands: 'ice_water',
  lavender_tower: 'mist',
  viridian_ruins: 'acid_swamp',
  cerulean_caverns: 'abyss',
};

function texturePackKey(biomeId: BiomeId): string {
  const prefix = BIOME_PREFIX[biomeId] ?? 'kanto';
  const overrides = BIOME_SLOT_OVERRIDES[biomeId];
  if (!overrides) return prefix;
  const parts = Object.entries(overrides).map(([slot, file]) => `${slot}=${file}`).sort();
  return `${prefix}|${parts.join(',')}`;
}

export type BiomeTextureImages = Record<keyof BiomeTexturePack, HTMLImageElement>;

const TERRAIN_TILE_SIZE = 256;
const TERRAIN_CRUST_WIDTH = 512;
const TERRAIN_CRUST_HEIGHT = 34;

// CSS variables are resolved relative to the consuming stylesheet in /assets/.
// Anchor the production build's relative base once to the page, including when
// the game is served from a subdirectory or opened with a room query string.
const publicBase = import.meta.env.BASE_URL || './';
const assetBase = publicBase === './' && typeof document !== 'undefined'
  ? new URL('./', document.baseURI).href
  : publicBase.endsWith('/') ? publicBase : `${publicBase}/`;

export function getPublicAssetUrl(relativePath: string): string {
  return assetBase + (relativePath.startsWith('/') ? relativePath.slice(1) : relativePath);
}

export function panoramaPath(id: BiomeId): string {
  return `art/${id}.webp`;
}

export function getWeaponIconUrl(weaponId: WeaponId): string | null {
  const ext = SVG_WEAPONS.has(weaponId) ? 'svg' : 'webp';
  return getPublicAssetUrl(`sprites/weapons/icons/${weaponId}.${ext}`);
}

export function getHeldItemIconUrl(itemId: ActiveHeldItemId): string {
  const ext = SVG_HELD_ITEMS.has(itemId) ? 'svg' : 'webp';
  return getPublicAssetUrl(`sprites/items/${itemId}.${ext}`);
}

export function getTypeIconUrl(type: ElementType): string {
  return getPublicAssetUrl(`sprites/types/${type}.webp`);
}

export function getRoleIconUrl(role: PokemonRole): string {
  return getPublicAssetUrl(`sprites/roles/${role}.webp`);
}

export function getLogoUrl(ultra = false): string {
  return getPublicAssetUrl(ultra ? 'sprites/ui/logo_ultra.webp' : 'sprites/ui/logo.webp');
}

export function getMenuHeroUrl(id: 'charizorm' | 'pikaworm', ultra = false): string {
  return getPublicAssetUrl(ultra ? `sprites/worms/${id}_ultra.webp` : `sprites/worms/${id}.webp`);
}

export function getGloomwormPortraitUrl(mood: GloomwormMood): string {
  return getPublicAssetUrl(`sprites/gloomworm/${mood}.webp`);
}

export function getTombstoneIconUrl(style: 'pokeball' | 'crystal' | 'crown' | 'skull'): string {
  const file = style === 'pokeball' ? 'tombstone' : `tombstone_${style}`;
  return getPublicAssetUrl(`sprites/worms_fx/${file}.webp`);
}

const PROJECTILE_SPRITE_SET = new Set<string>([
  'seed_bomb',
  'sludge_bomb',
  'shadow_ball',
  'draco_meteor',
  'rolling_voltorb',
  'super_pokeball',
]);

export function hasProjectileSprite(weaponId: WeaponId): weaponId is ProjectileSpriteId {
  return PROJECTILE_SPRITE_SET.has(weaponId);
}

/**
 * Shared WebP loader with bounded retries. The renderer draws placeholders during decoding.
 */
class AssetLoaderImpl {
  private images = new Map<string, HTMLImageElement>();
  // Explosion sheets decoded off the main thread. Drawing a 1024 x 512 <img> to a canvas for the
  // first time decoded it synchronously (up to 22 ms each with a phone-class CPU), even after
  // img.decode(), and all eight landed in the frames of the match's first blast.
  private bitmaps = new Map<string, ImageBitmap>();
  private loading = new Set<string>();
  private failed = new Set<string>();
  private retries = new Map<string, number>();

  private biomePacksByPrefix = new Map<string, BiomeTexturePack>();
  private biomeRequestedPrefixes = new Set<string>();
  private preloadedCoreMatchAssets = false;
  private listeners = new Set<AssetLoadListener>();
  private biomeListeners = new Set<BiomeLoadListener>();

  private requestImage(
    key: string,
    relPath: string,
    onLoaded?: (img: HTMLImageElement) => void,
  ): HTMLImageElement | null {
    const existing = this.images.get(key);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    if (typeof Image === 'undefined' || this.loading.has(key) || this.failed.has(key)) {
      return null;
    }
    this.loading.add(key);
    this.loadImageWithRetry(key, relPath, onLoaded);
    return null;
  }

  private loadImageWithRetry(
    key: string,
    relPath: string,
    onLoaded?: (img: HTMLImageElement) => void,
  ): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      // Avoid paying the WebP decode on the first terrain readback, panorama or explosion draw.
      if ((key.startsWith('sky:') || key.startsWith('terrain:') || key.startsWith('explosion:')) && img.decode) {
        try { await img.decode(); } catch { /* Already loaded, use the browser's regular draw path. */ }
      }
      if (key.startsWith('explosion:') && typeof createImageBitmap === 'function') {
        try { this.bitmaps.set(key, await createImageBitmap(img)); } catch { /* Draw the <img> instead. */ }
      }
      this.loading.delete(key);
      this.failed.delete(key);
      this.images.set(key, img);
      onLoaded?.(img);
      this.notifyListeners();
    };
    img.onerror = () => {
      const count = (this.retries.get(key) ?? 0) + 1;
      this.retries.set(key, count);
      if (count <= 2 && typeof window !== 'undefined') {
        const basePath = relPath.split('?')[0];
        window.setTimeout(
          () => this.loadImageWithRetry(key, `${basePath}?r=${count}`, onLoaded),
          700 * count,
        );
      } else {
        this.loading.delete(key);
        this.failed.add(key);
      }
    };
    img.src = getPublicAssetUrl(relPath);
  }

  private decodeImageToPixels(
    img: HTMLImageElement,
    width: number,
    height: number,
  ): DecodedPixelTile | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      return { width, height, data: imgData.data };
    } catch {
      return null;
    }
  }

  getHeldWeapon(weaponId: WeaponId): HTMLImageElement | null {
    if (WEAPONS_WITHOUT_HELD_SPRITES.has(weaponId)) return null;
    if (SVG_WEAPONS.has(weaponId)) {
      return this.requestImage(`weapon_held:${weaponId}`, `sprites/weapons/held/${weaponId}.svg`);
    }
    return this.requestImage(
      `weapon_held:${weaponId}`,
      `sprites/weapons/held/${weaponId}.webp`,
    );
  }

  getProjectile(weaponId: ProjectileSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `projectile:${weaponId}`,
      `sprites/projectiles/${weaponId}.webp`,
    );
  }

  getExtraProjectile(id: ExtraProjectileSpriteId): HTMLImageElement | null {
    return this.requestImage(`projectile:${id}`, `sprites/projectiles/${id}.webp`);
  }

  getExplosionSheet(id: ExplosionSheetId): ImageBitmap | HTMLImageElement | null {
    return this.bitmaps.get(`explosion:${id}`)
      ?? this.requestImage(`explosion:${id}`, `sprites/fx/explosions/${id}.webp`);
  }

  /** The sheet if it already finished loading (never starts a download). */
  peekExplosionSheet(id: ExplosionSheetId): ImageBitmap | HTMLImageElement | null {
    const bitmap = this.bitmaps.get(`explosion:${id}`);
    if (bitmap) return bitmap;
    const img = this.images.get(`explosion:${id}`);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  getUiSprite(id: UiSpriteId): HTMLImageElement | null {
    return this.requestImage(`ui:${id}`, `sprites/ui/${id}.webp`);
  }

  getFluidStrip(id: FluidStripId): HTMLImageElement | null {
    return this.requestImage(`fluid_strip:${id}`, `sprites/terrain/fluid_${id}.webp`);
  }

  getCrate(crateId: CrateSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `crate:${crateId}`,
      `sprites/crates/${crateId}.webp`,
    );
  }

  getHeldItem(itemId: ActiveHeldItemId): HTMLImageElement | null {
    if (SVG_HELD_ITEMS.has(itemId)) {
      return this.requestImage(`item:${itemId}`, `sprites/items/${itemId}.svg`);
    }
    return this.requestImage(
      `item:${itemId}`,
      `sprites/items/${itemId}.webp`,
    );
  }

  getFx(fxId: FxSpriteId): HTMLImageElement | null {
    return this.requestImage(
      `fx:${fxId}`,
      `sprites/fx/${fxId}.webp`,
    );
  }

  getTypeIcon(type: ElementType): HTMLImageElement | null {
    return this.requestImage(
      `type:${type}`,
      `sprites/types/${type}.webp`,
    );
  }

  getRoleIcon(role: PokemonRole): HTMLImageElement | null {
    return this.requestImage(
      `role:${role}`,
      `sprites/roles/${role}.webp`,
    );
  }

  getFluidFrame(kind: 'water' | 'acid', frame: 0 | 1): HTMLImageElement | null {
    const idx = frame === 0 ? 1 : 2;
    return this.requestImage(
      `fluid:${kind}:${idx}`,
      `sprites/terrain/fluid_${kind}_${idx}.webp`,
    );
  }

  getBiomeBackgroundLayer(biomeId: BiomeId, layer: BackgroundLayerId): HTMLImageElement | null {
    if (layer === 'sky') {
      return this.requestImage(`sky:${biomeId}`, panoramaPath(biomeId), () => this.notifyBiomeListeners(biomeId));
    }
    if (!AVAILABLE_BG_LAYERS[biomeId]?.has(layer)) return null;
    return this.requestImage(
      `bg:${biomeId}:${layer}`,
      `sprites/backgrounds/${biomeId}/${layer}.webp`,
    );
  }

  getWormFx(fxId: WormFxSpriteId): HTMLImageElement | null {
    if (!AVAILABLE_WORM_FX.has(fxId)) return null;
    return this.requestImage(
      `worm_fx:${fxId}`,
      `sprites/worms_fx/${fxId}.webp`,
    );
  }

  getStoryProp(id: StoryPropSpriteId): HTMLImageElement | null {
    return this.requestImage(`story:${id}`, `sprites/story/${id}.webp`);
  }

  getSurfaceZone(id: SurfaceZoneSpriteId): HTMLImageElement | null {
    return this.requestImage(`zone:${id}`, `sprites/zones/${id}.webp`);
  }

  getFossil(kind: FossilSpriteId): HTMLImageElement | null {
    return this.requestImage(`fossil:${kind}`, `sprites/terrain/fossil_${kind}.webp`);
  }

  getBiomeProp(biomeId: BiomeId, propId: string): HTMLImageElement | null {
    return this.requestImage(
      `prop:${biomeId}:${propId}`,
      `sprites/props/${biomeId}/${propId}.webp`,
    );
  }

  getLoadProgress(): { loaded: number; total: number; ratio: number } {
    const loaded = this.images.size;
    const pending = this.loading.size;
    const total = Math.max(1, loaded + pending);
    return { loaded, total, ratio: Math.min(1, loaded / total) };
  }

  getBiomeTextures(biomeId: BiomeId): BiomeTexturePack {
    // Decoded packs are cached per file set: every biome has its own prefix today, but biomes that
    // ever point at the same files (BIOME_PREFIX / BIOME_SLOT_OVERRIDES) decode them only once.
    const prefix = BIOME_PREFIX[biomeId] ?? 'kanto';
    const packKey = texturePackKey(biomeId);
    const overrides = BIOME_SLOT_OVERRIDES[biomeId] ?? {};
    const fileFor = (slot: keyof BiomeTexturePack) => overrides[slot] ?? prefix;
    let pack = this.biomePacksByPrefix.get(packKey);
    if (!pack) {
      pack = { soil: null, rock: null, soft: null, hard: null, crust: null };
      this.biomePacksByPrefix.set(packKey, pack);
    }
    if (!this.biomeRequestedPrefixes.has(packKey) && typeof Image !== 'undefined') {
      this.biomeRequestedPrefixes.add(packKey);
      const slots: Array<{
        slot: keyof BiomeTexturePack;
        webp: string;
        w: number;
        h: number;
      }> = [
        { slot: 'soil', webp: `sprites/terrain/${fileFor('soil')}_soil.webp`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'rock', webp: `sprites/terrain/${fileFor('rock')}_rock.webp`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'soft', webp: `sprites/terrain/${fileFor('soft')}_soft.webp`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'hard', webp: `sprites/terrain/${fileFor('hard')}_hard.webp`, w: TERRAIN_TILE_SIZE, h: TERRAIN_TILE_SIZE },
        { slot: 'crust', webp: `sprites/terrain/${fileFor('crust')}_crust.webp`, w: TERRAIN_CRUST_WIDTH, h: TERRAIN_CRUST_HEIGHT },
      ];

      for (const entry of slots) {
        const key = `terrain:${packKey}:${entry.slot}`;
        this.requestImage(
          key,
          entry.webp,
          (img) => {
            const decoded = this.decodeImageToPixels(img, entry.w, entry.h);
            if (decoded) {
              pack[entry.slot] = decoded;
              // Notify for every biome sharing this texture pack
              for (const bId of Object.keys(BIOME_PREFIX) as BiomeId[]) {
                if (texturePackKey(bId) === packKey) {
                  this.notifyBiomeListeners(bId);
                }
              }
            }
          },
        );
      }
    }
    return pack;
  }

  /**
   * The terrain pictures at their native size (four 512 px tiles and the crust strip), or null
   * until all of them have loaded. The painted map samples them at half that size.
   */
  getBiomeTextureImages(biomeId: BiomeId): BiomeTextureImages | null {
    const packKey = texturePackKey(biomeId);
    const pick = (slot: keyof BiomeTexturePack) => this.images.get(`terrain:${packKey}:${slot}`);
    const soil = pick('soil'), rock = pick('rock'), soft = pick('soft'), hard = pick('hard'), crust = pick('crust');
    return soil && rock && soft && hard && crust ? { soil, rock, soft, hard, crust } : null;
  }

  /**
   * Returns the native full-resolution (512×512) HTMLImageElements for GPU terrain sampling
   * without CPU downscaling to 256×256. Triggers loading via getBiomeTextures if needed.
   */
  getBiomeTerrainImages(biomeId: BiomeId): BiomeTerrainImages {
    this.getBiomeTextures(biomeId);
    const packKey = texturePackKey(biomeId);
    const pick = (slot: keyof BiomeTerrainImages): HTMLImageElement | null => {
      const img = this.images.get(`terrain:${packKey}:${slot}`);
      return img && img.complete && img.naturalWidth > 0 ? img : null;
    };
    return {
      soil: pick('soil'),
      rock: pick('rock'),
      soft: pick('soft'),
      hard: pick('hard'),
      crust: pick('crust'),
    };
  }

  preloadMatchAssets(biomeId: BiomeId): void {
    if (typeof Image === 'undefined') return;
    // Prioritize active biome terrain textures, props & parallax backgrounds FIRST!
    this.getBiomeTextures(biomeId);
    this.getBiomeBackgroundLayer(biomeId, 'sky');
    for (const k of [0, 1, 2, 3] as FossilSpriteId[]) this.getFossil(k);
    for (const propId of BIOME_PROP_IDS[biomeId] ?? []) this.getBiomeProp(biomeId, propId);
    const strip = BIOME_FLUID_STRIP[biomeId];
    if (strip) {
      this.getFluidStrip(strip);
    } else if (!getBiomeById(biomeId).isLavaLike) {
      this.getFluidFrame('water', 0);
      this.getFluidFrame('water', 1);
    }
    if (this.preloadedCoreMatchAssets) return;
    this.preloadedCoreMatchAssets = true;

    const loadSecondary = () => {
      const crates: CrateSpriteId[] = [
        'medkit',
        'ammo',
        'berry',
        'mine_idle',
        'mine_triggered',
        'parachute',
        'rare_weapon',
        'weather',
        'held_item',
      ];
      for (const c of crates) this.getCrate(c);
      // Fire is the default blast (fire, normal, dragon, mines): it comes first, the other
      // seven (~1.2 MB) trickle in while the browser is idle instead of all at once.
      this.getExplosionSheet('fire');
      const rest = EXPLOSION_SHEET_IDS.filter((id) => id !== 'fire');
      const loadNextSheet = () => {
        const next = rest.shift();
        if (!next) return;
        this.getExplosionSheet(next);
        idle(loadNextSheet);
      };
      idle(loadNextSheet);

      const items: ActiveHeldItemId[] = [
        'focus_sash',
        'leftovers',
        'heavy_boots',
        'air_balloon',
        'life_orb',
        'assault_vest',
        'choice_scarf',
        'rocky_helmet',
      ];
      for (const item of items) this.getHeldItem(item);

      const fxList: FxSpriteId[] = [
        'explosion_puff',
        'star_bounce',
        'splash_water',
        'splash_lava',
        'teleport_spark',
        'smoke_puff',
      ];
      for (const fx of fxList) this.getFx(fx);
      for (const fx of AVAILABLE_WORM_FX) this.getWormFx(fx);
      for (const zoneId of SURFACE_ZONE_SPRITE_IDS) this.getSurfaceZone(zoneId);
      for (const storyId of STORY_PROP_SPRITE_IDS) this.getStoryProp(storyId);
      for (const ui of ['crosshair', 'thunder_target', 'teleport_target'] as UiSpriteId[]) this.getUiSprite(ui);
      for (const id of [
        'flamethrower',
        'hydro_pump',
        'thunder',
        'hyper_beam',
        'vine_leaf',
        'vine_anchor',
        'draco_meteor_cluster',
      ] as ExtraProjectileSpriteId[]) {
        this.getExtraProjectile(id);
      }

      const coreWeapons: WeaponId[] = [
        'flamethrower',
        'hydro_pump',
        'seed_bomb',
        'sludge_bomb',
        'shadow_ball',
        'draco_meteor',
        'thunder',
        'rolling_voltorb',
        'iron_tail',
        'dig',
        'vine_whip',
        'teleport',
        'rain_dance',
        'sunny_day',
        'rock_girder',
        'protect',
        'heal_pulse',
        'hyper_beam',
        'super_pokeball',
      ];
      for (const w of coreWeapons) {
        this.getHeldWeapon(w);
        if (hasProjectileSprite(w)) {
          this.getProjectile(w);
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.setTimeout(loadSecondary, 140);
    } else {
      loadSecondary();
    }
  }

  subscribe(listener: AssetLoadListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeBiome(listener: BiomeLoadListener): () => void {
    this.biomeListeners.add(listener);
    return () => {
      this.biomeListeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    if (this.listeners.size === 0) return;
    for (const cb of this.listeners) cb();
  }

  private notifyBiomeListeners(biomeId: BiomeId): void {
    if (this.biomeListeners.size === 0) return;
    for (const cb of this.biomeListeners) cb(biomeId);
  }
}

export const assetLoader = new AssetLoaderImpl();
