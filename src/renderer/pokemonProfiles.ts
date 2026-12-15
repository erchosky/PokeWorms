import type { PokemonSkinId } from '../data/pokemonSkins';

/**
 * Per-Pokémon surface material, locomotion archetype, visor/lens expression config,
 * and signature ambient/emissive visual identity across all 42 skins.
 */
export type CharacterMaterialClass =
  | 'metal'
  | 'crystal'
  | 'flame'
  | 'fur'
  | 'shell'
  | 'spectral'
  | 'electric'
  | 'organic';

export type LocomotionArchetype =
  | 'serpentine'
  | 'heavy_armored'
  | 'floating_spectral'
  | 'winged_electric'
  | 'agile_striker'
  | 'classic_worm';

export type SignatureFxKind =
  | 'flame_tail'
  | 'electric_arc'
  | 'spectral_wisp'
  | 'psychic_rings'
  | 'leaf_spores'
  | 'water_mist'
  | 'metal_glint'
  | 'dragon_embers'
  | 'frost_shards'
  | 'fighting_steam'
  | 'fairy_sparkles'
  | 'rock_dust';

export interface VisorSpec {
  /** Anchor in 200x200 sprite space. */
  x: number;
  y: number;
  /** Half-width and half-height of the emissive visor/eye-slit. */
  rx: number;
  ry: number;
  /** Primary emissive colour (boosted into HDR bloom on GPU). */
  color: string;
  /** Secondary peak/alert colour (charging / hurt). */
  peakColor: string;
  /** Shape style: 'slit' (knight visor), 'dual_gem' (armour lenses), 'lantern_flame' (glass), 'peephole' (disguise). */
  style: 'slit' | 'dual_gem' | 'lantern_flame' | 'peephole';
  /** Optional second visor eye offset relative to primary. */
  secondOffset?: readonly [number, number];
}

export interface PokemonVisualProfile {
  material: CharacterMaterialClass;
  archetype: LocomotionArchetype;
  roughness: number;
  metalness: number;
  rimTint: string;
  emissiveColor: string;
  emissiveStrength: number;
  signatureFx: SignatureFxKind;
  /** Optional anchor in 200x200 sprite space for tail/aura signature particles. */
  fxAnchor: readonly [number, number];
  /** Dedicated emissive visor/eye reaction for helmeted/masked Pokémon with rx === 0. */
  visor?: VisorSpec;
}

export interface MaterialNormalParams {
  /** Broad bevel weight (pillowy volume). */
  broadWeight: number;
  /** Fine detail weight (micro-facets, plates, fur strands). */
  fineWeight: number;
  /** Edge sharpness / facet boost (higher = crisper bevel transitions for metal/crystal/shell). */
  facetPower: number;
  /** Specular exponent used in character shader. */
  shininess: number;
  /** Specular intensity multiplier. */
  specStrength: number;
  /** Rim Fresnel boost. */
  rimStrength: number;
}

export const MATERIAL_PARAMS: Record<CharacterMaterialClass, MaterialNormalParams> = {
  metal: { broadWeight: 1.15, fineWeight: 1.55, facetPower: 1.45, shininess: 44, specStrength: 0.58, rimStrength: 0.78 },
  crystal: { broadWeight: 1.05, fineWeight: 1.85, facetPower: 1.65, shininess: 56, specStrength: 0.72, rimStrength: 0.92 },
  flame: { broadWeight: 1.35, fineWeight: 0.65, facetPower: 0.85, shininess: 14, specStrength: 0.16, rimStrength: 0.85 },
  fur: { broadWeight: 1.55, fineWeight: 1.15, facetPower: 0.78, shininess: 10, specStrength: 0.12, rimStrength: 0.42 },
  shell: { broadWeight: 1.30, fineWeight: 1.30, facetPower: 1.25, shininess: 32, specStrength: 0.42, rimStrength: 0.62 },
  spectral: { broadWeight: 1.45, fineWeight: 0.55, facetPower: 0.72, shininess: 18, specStrength: 0.22, rimStrength: 0.95 },
  electric: { broadWeight: 1.40, fineWeight: 0.95, facetPower: 1.10, shininess: 26, specStrength: 0.34, rimStrength: 0.82 },
  organic: { broadWeight: 1.65, fineWeight: 0.75, facetPower: 1.0, shininess: 22, specStrength: 0.22, rimStrength: 0.56 },
};

export interface ArchetypeMotionTuning {
  waveAmp: number;
  waveFreq: number;
  tailAmp: number;
  headBob: number;
  hoverAmp: number;
  hoverFreq: number;
  stompScale: number;
  flickAmp: number;
}

export const ARCHETYPE_MOTION: Record<LocomotionArchetype, ArchetypeMotionTuning> = {
  serpentine: { waveAmp: 1.45, waveFreq: 1.35, tailAmp: 1.55, headBob: 0.85, hoverAmp: 0, hoverFreq: 0, stompScale: 0.65, flickAmp: 1.25 },
  heavy_armored: { waveAmp: 0.48, waveFreq: 0.72, tailAmp: 0.55, headBob: 0.78, hoverAmp: 0, hoverFreq: 0, stompScale: 1.55, flickAmp: 0.5 },
  floating_spectral: { waveAmp: 0.75, waveFreq: 0.9, tailAmp: 1.15, headBob: 0.65, hoverAmp: 5.5, hoverFreq: 2.6, stompScale: 0.35, flickAmp: 1.35 },
  winged_electric: { waveAmp: 0.95, waveFreq: 1.3, tailAmp: 1.2, headBob: 1.15, hoverAmp: 3.2, hoverFreq: 4.8, stompScale: 0.75, flickAmp: 1.5 },
  agile_striker: { waveAmp: 1.15, waveFreq: 1.2, tailAmp: 1.25, headBob: 1.1, hoverAmp: 0, hoverFreq: 0, stompScale: 0.9, flickAmp: 1.3 },
  classic_worm: { waveAmp: 1.0, waveFreq: 1.0, tailAmp: 1.0, headBob: 1.0, hoverAmp: 0, hoverFreq: 0, stompScale: 1.0, flickAmp: 1.0 },
};

export const POKEMON_VISUAL_PROFILES: Record<PokemonSkinId, PokemonVisualProfile> = {
  charizorm: {
    material: 'flame', archetype: 'winged_electric', roughness: 0.52, metalness: 0.05,
    rimTint: '#FF9E44', emissiveColor: '#FF6B1A', emissiveStrength: 0.48,
    signatureFx: 'flame_tail', fxAnchor: [28, 109],
  },
  blastworm: {
    material: 'shell', archetype: 'heavy_armored', roughness: 0.34, metalness: 0.28,
    rimTint: '#60C5FF', emissiveColor: '#38BDF8', emissiveStrength: 0.25,
    signatureFx: 'water_mist', fxAnchor: [48, 72],
  },
  venuworm: {
    material: 'organic', archetype: 'heavy_armored', roughness: 0.64, metalness: 0.0,
    rimTint: '#86EFAC', emissiveColor: '#4ADE80', emissiveStrength: 0.22,
    signatureFx: 'leaf_spores', fxAnchor: [92, 56],
  },
  pikaworm: {
    material: 'electric', archetype: 'agile_striker', roughness: 0.54, metalness: 0.05,
    rimTint: '#FEF08A', emissiveColor: '#FACC15', emissiveStrength: 0.42,
    signatureFx: 'electric_arc', fxAnchor: [22, 112],
  },
  gengworm: {
    material: 'spectral', archetype: 'floating_spectral', roughness: 0.58, metalness: 0.0,
    rimTint: '#C084FC', emissiveColor: '#9333EA', emissiveStrength: 0.55,
    signatureFx: 'spectral_wisp', fxAnchor: [95, 70],
  },
  snorworm: {
    material: 'fur', archetype: 'heavy_armored', roughness: 0.82, metalness: 0.0,
    rimTint: '#93C5FD', emissiveColor: '#64748B', emissiveStrength: 0.1,
    signatureFx: 'rock_dust', fxAnchor: [100, 145],
  },
  machworm: {
    material: 'organic', archetype: 'heavy_armored', roughness: 0.48, metalness: 0.12,
    rimTint: '#FDBA74', emissiveColor: '#F97316', emissiveStrength: 0.26,
    signatureFx: 'fighting_steam', fxAnchor: [90, 62],
  },
  mewtworm: {
    material: 'crystal', archetype: 'floating_spectral', roughness: 0.35, metalness: 0.15,
    rimTint: '#E879F9', emissiveColor: '#C026D3', emissiveStrength: 0.65,
    signatureFx: 'psychic_rings', fxAnchor: [105, 82],
  },
  tyranworm: {
    material: 'shell', archetype: 'heavy_armored', roughness: 0.56, metalness: 0.18,
    rimTint: '#A3E635', emissiveColor: '#65A30D', emissiveStrength: 0.22,
    signatureFx: 'rock_dust', fxAnchor: [62, 132],
  },
  dragoworm: {
    material: 'organic', archetype: 'winged_electric', roughness: 0.45, metalness: 0.06,
    rimTint: '#FDE68A', emissiveColor: '#F59E0B', emissiveStrength: 0.32,
    signatureFx: 'dragon_embers', fxAnchor: [65, 68],
  },
  alakaworm: {
    material: 'crystal', archetype: 'floating_spectral', roughness: 0.38, metalness: 0.32,
    rimTint: '#FDE047', emissiveColor: '#E879F9', emissiveStrength: 0.52,
    signatureFx: 'psychic_rings', fxAnchor: [120, 92],
  },
  amphaworm: {
    material: 'electric', archetype: 'classic_worm', roughness: 0.42, metalness: 0.08,
    rimTint: '#FEF08A', emissiveColor: '#FDE047', emissiveStrength: 0.62,
    signatureFx: 'electric_arc', fxAnchor: [26, 109],
  },
  arcaworm: {
    material: 'fur', archetype: 'agile_striker', roughness: 0.72, metalness: 0.0,
    rimTint: '#FDBA74', emissiveColor: '#FB923C', emissiveStrength: 0.44,
    signatureFx: 'flame_tail', fxAnchor: [38, 92],
  },
  blaziworm: {
    material: 'flame', archetype: 'agile_striker', roughness: 0.46, metalness: 0.06,
    rimTint: '#FCA5A5', emissiveColor: '#F97316', emissiveStrength: 0.56,
    signatureFx: 'flame_tail', fxAnchor: [28, 109],
  },
  celeworm: {
    material: 'organic', archetype: 'floating_spectral', roughness: 0.42, metalness: 0.05,
    rimTint: '#86EFAC', emissiveColor: '#4ADE80', emissiveStrength: 0.58,
    signatureFx: 'leaf_spores', fxAnchor: [95, 76],
  },
  cerulworm: {
    material: 'metal', archetype: 'agile_striker', roughness: 0.24, metalness: 0.75,
    rimTint: '#A855F7', emissiveColor: '#7C3AED', emissiveStrength: 0.78,
    signatureFx: 'spectral_wisp', fxAnchor: [130, 52],
    visor: { x: 156, y: 94, rx: 9, ry: 4.2, color: '#E879F9', peakColor: '#FFF7ED', style: 'slit', secondOffset: [16, -2] },
  },
  chandelworm: {
    material: 'crystal', archetype: 'floating_spectral', roughness: 0.22, metalness: 0.45,
    rimTint: '#818CF8', emissiveColor: '#A855F7', emissiveStrength: 0.88,
    signatureFx: 'spectral_wisp', fxAnchor: [100, 44],
    visor: { x: 133, y: 107, rx: 6.5, ry: 6.5, color: '#FEF08A', peakColor: '#FFEDD5', style: 'lantern_flame', secondOffset: [24, -1] },
  },
  corvikworm: {
    material: 'metal', archetype: 'winged_electric', roughness: 0.20, metalness: 0.88,
    rimTint: '#94A3B8', emissiveColor: '#EF4444', emissiveStrength: 0.62,
    signatureFx: 'metal_glint', fxAnchor: [70, 72],
    visor: { x: 153, y: 103, rx: 7.5, ry: 3.4, color: '#FF3B3B', peakColor: '#FEF08A', style: 'slit', secondOffset: [15, -2] },
  },
  eeveeworm: {
    material: 'fur', archetype: 'agile_striker', roughness: 0.78, metalness: 0.0,
    rimTint: '#FDE68A', emissiveColor: '#FBBF24', emissiveStrength: 0.16,
    signatureFx: 'fairy_sparkles', fxAnchor: [44, 118],
  },
  flygaworm: {
    material: 'crystal', archetype: 'winged_electric', roughness: 0.30, metalness: 0.22,
    rimTint: '#4ADE80', emissiveColor: '#EF4444', emissiveStrength: 0.46,
    signatureFx: 'dragon_embers', fxAnchor: [66, 70],
    visor: { x: 149, y: 86, rx: 9.5, ry: 7.5, color: '#FF6B6B', peakColor: '#FEF08A', style: 'dual_gem', secondOffset: [22, -2] },
  },
  gardeworm: {
    material: 'spectral', archetype: 'floating_spectral', roughness: 0.42, metalness: 0.05,
    rimTint: '#F9A8D4', emissiveColor: '#F472B6', emissiveStrength: 0.48,
    signatureFx: 'psychic_rings', fxAnchor: [108, 86],
  },
  gompworm: {
    material: 'shell', archetype: 'agile_striker', roughness: 0.40, metalness: 0.15,
    rimTint: '#60A5FA', emissiveColor: '#EF4444', emissiveStrength: 0.32,
    signatureFx: 'dragon_embers', fxAnchor: [48, 108],
  },
  greniworm: {
    material: 'organic', archetype: 'agile_striker', roughness: 0.36, metalness: 0.08,
    rimTint: '#38BDF8', emissiveColor: '#0EA5E9', emissiveStrength: 0.38,
    signatureFx: 'water_mist', fxAnchor: [58, 112],
  },
  gyaraworm: {
    material: 'shell', archetype: 'serpentine', roughness: 0.28, metalness: 0.22,
    rimTint: '#38BDF8', emissiveColor: '#0284C7', emissiveStrength: 0.42,
    signatureFx: 'water_mist', fxAnchor: [50, 96],
  },
  incineworm: {
    material: 'flame', archetype: 'heavy_armored', roughness: 0.56, metalness: 0.08,
    rimTint: '#FB923C', emissiveColor: '#EF4444', emissiveStrength: 0.58,
    signatureFx: 'flame_tail', fxAnchor: [95, 134],
  },
  jigglyworm: {
    material: 'fur', archetype: 'floating_spectral', roughness: 0.68, metalness: 0.0,
    rimTint: '#FBCFE8', emissiveColor: '#F472B6', emissiveStrength: 0.28,
    signatureFx: 'fairy_sparkles', fxAnchor: [96, 62],
  },
  lucaworm: {
    material: 'metal', archetype: 'agile_striker', roughness: 0.38, metalness: 0.42,
    rimTint: '#60A5FA', emissiveColor: '#38BDF8', emissiveStrength: 0.54,
    signatureFx: 'fighting_steam', fxAnchor: [110, 74],
  },
  metaworm: {
    material: 'metal', archetype: 'heavy_armored', roughness: 0.18, metalness: 0.92,
    rimTint: '#7DD3FC', emissiveColor: '#EF4444', emissiveStrength: 0.68,
    signatureFx: 'metal_glint', fxAnchor: [104, 88],
    visor: { x: 139, y: 88, rx: 8.5, ry: 4.5, color: '#FF2A4B', peakColor: '#FFFBEB', style: 'dual_gem', secondOffset: [26, 0] },
  },
  mimiworm: {
    material: 'spectral', archetype: 'floating_spectral', roughness: 0.74, metalness: 0.0,
    rimTint: '#C084FC', emissiveColor: '#A855F7', emissiveStrength: 0.52,
    signatureFx: 'spectral_wisp', fxAnchor: [120, 128],
    visor: { x: 144, y: 81, rx: 5.2, ry: 4.2, color: '#FDE047', peakColor: '#FF4466', style: 'peephole', secondOffset: [16, 1] },
  },
  onixworm: {
    material: 'shell', archetype: 'serpentine', roughness: 0.72, metalness: 0.18,
    rimTint: '#CBD5E1', emissiveColor: '#94A3B8', emissiveStrength: 0.16,
    signatureFx: 'rock_dust', fxAnchor: [48, 118],
  },
  psyduworm: {
    material: 'organic', archetype: 'classic_worm', roughness: 0.58, metalness: 0.0,
    rimTint: '#FDE047', emissiveColor: '#38BDF8', emissiveStrength: 0.32,
    signatureFx: 'water_mist', fxAnchor: [118, 66],
  },
  rayquaworm: {
    material: 'crystal', archetype: 'serpentine', roughness: 0.26, metalness: 0.35,
    rimTint: '#4ADE80', emissiveColor: '#FACC15', emissiveStrength: 0.68,
    signatureFx: 'dragon_embers', fxAnchor: [62, 84],
  },
  sceptiworm: {
    material: 'organic', archetype: 'agile_striker', roughness: 0.48, metalness: 0.04,
    rimTint: '#4ADE80', emissiveColor: '#22C55E', emissiveStrength: 0.34,
    signatureFx: 'leaf_spores', fxAnchor: [42, 92],
  },
  scizoworm: {
    material: 'metal', archetype: 'agile_striker', roughness: 0.22, metalness: 0.84,
    rimTint: '#F87171', emissiveColor: '#EF4444', emissiveStrength: 0.44,
    signatureFx: 'metal_glint', fxAnchor: [78, 86],
  },
  serpeworm: {
    material: 'organic', archetype: 'serpentine', roughness: 0.40, metalness: 0.10,
    rimTint: '#86EFAC', emissiveColor: '#A3E635', emissiveStrength: 0.36,
    signatureFx: 'leaf_spores', fxAnchor: [52, 96],
  },
  sylveworm: {
    material: 'fur', archetype: 'agile_striker', roughness: 0.58, metalness: 0.0,
    rimTint: '#F9A8D4', emissiveColor: '#F472B6', emissiveStrength: 0.44,
    signatureFx: 'fairy_sparkles', fxAnchor: [74, 78],
  },
  togeworm: {
    material: 'shell', archetype: 'winged_electric', roughness: 0.32, metalness: 0.06,
    rimTint: '#FFFBEB', emissiveColor: '#FDE68A', emissiveStrength: 0.46,
    signatureFx: 'fairy_sparkles', fxAnchor: [80, 74],
  },
  torterworm: {
    material: 'shell', archetype: 'heavy_armored', roughness: 0.68, metalness: 0.05,
    rimTint: '#86EFAC', emissiveColor: '#4ADE80', emissiveStrength: 0.24,
    signatureFx: 'leaf_spores', fxAnchor: [72, 52],
  },
  typhworm: {
    material: 'flame', archetype: 'agile_striker', roughness: 0.54, metalness: 0.04,
    rimTint: '#FDBA74', emissiveColor: '#F97316', emissiveStrength: 0.64,
    signatureFx: 'flame_tail', fxAnchor: [108, 62],
  },
  zapworm: {
    material: 'electric', archetype: 'winged_electric', roughness: 0.32, metalness: 0.18,
    rimTint: '#FEF08A', emissiveColor: '#FACC15', emissiveStrength: 0.72,
    signatureFx: 'electric_arc', fxAnchor: [72, 74],
  },
  ludicoworm: {
    material: 'organic', archetype: 'classic_worm', roughness: 0.56, metalness: 0.0,
    rimTint: '#86EFAC', emissiveColor: '#38BDF8', emissiveStrength: 0.26,
    signatureFx: 'water_mist', fxAnchor: [100, 48],
  },
  gloomworm: {
    material: 'spectral', archetype: 'floating_spectral', roughness: 0.44, metalness: 0.12,
    rimTint: '#C084FC', emissiveColor: '#A855F7', emissiveStrength: 0.64,
    signatureFx: 'spectral_wisp', fxAnchor: [96, 74],
  },
};

export function getPokemonVisualProfile(id: PokemonSkinId): PokemonVisualProfile {
  return POKEMON_VISUAL_PROFILES[id] ?? POKEMON_VISUAL_PROFILES.charizorm;
}
