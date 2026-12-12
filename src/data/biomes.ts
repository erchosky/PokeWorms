export type BiomeId =
  | 'kanto_meadow'
  | 'cinnabar_volcano'
  | 'seafoam_islands'
  | 'lavender_tower'
  | 'viridian_ruins'
  | 'cerulean_caverns';

export type TopographyId = 'islands' | 'cavern' | 'floating' | 'fortress' | 'twin_towers' | 'sky_pass';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  subtitle: string;
  skyTop: string;
  skyBottom: string;
  celestialType: 'sun' | 'smoke_glow' | 'aurora' | 'moon';
  farHillsColor: string;
  midHillsColor: string;
  soilBase: string;
  soilDark: string;
  soilSpeck: string;
  indestructibleColor: string;
  indestructibleHighlight: string;
  crustTop: string;
  crustEdge: string;
  scorchColor: string;
  fluidName: string;
  fluidDestination: string; // e.g. "al agua", "a la lava", "a la niebla tóxica"
  fluidColor: string;
  fluidSurface: string;
  fluidHighlight: string;
  fluidDrownVerb: string;
  ambientParticle: 'leaf' | 'ember' | 'snow' | 'wisp';
  ambientColor: string;
  ambientSecondary: string;
  isLavaLike: boolean;
}

export const BIOMES: readonly BiomeDef[] = [
  {
    id: 'kanto_meadow',
    name: 'Pradera Kanto',
    subtitle: 'Colinas verdes, brisa sospechosamente legal y agua para ahogar colegas',
    skyTop: '#2563EB',
    skyBottom: '#93C5FD',
    celestialType: 'sun',
    farHillsColor: '#60A5FA',
    midHillsColor: '#34D399',
    soilBase: '#9A6338',
    soilDark: '#754624',
    soilSpeck: '#B87C4B',
    indestructibleColor: '#475569',
    indestructibleHighlight: '#94A3B8',
    crustTop: '#22C55E',
    crustEdge: '#15803D',
    scorchColor: '#3B2314',
    fluidName: 'agua',
    fluidDestination: 'al agua',
    fluidColor: 'rgba(14, 116, 209, 0.82)',
    fluidSurface: '#38BDF8',
    fluidHighlight: '#E0F2FE',
    fluidDrownVerb: 'se fue a nadar con los Magikarp',
    ambientParticle: 'leaf',
    ambientColor: '#4ADE80',
    ambientSecondary: '#86EFAC',
    isLavaLike: false,
  },
  {
    id: 'cinnabar_volcano',
    name: 'Volcán Canela',
    subtitle: 'Basalto ardiente, olor a chamusquina y lava sin seguro médico',
    skyTop: '#2D0A0A',
    skyBottom: '#EA580C',
    celestialType: 'smoke_glow',
    farHillsColor: '#451A12',
    midHillsColor: '#7C2D12',
    soilBase: '#4B3B38',
    soilDark: '#2E2220',
    soilSpeck: '#F97316',
    indestructibleColor: '#1F1A1A',
    indestructibleHighlight: '#78716C',
    crustTop: '#78350F',
    crustEdge: '#DC2626',
    scorchColor: '#1A0B0A',
    fluidName: 'lava',
    fluidDestination: 'a la lava',
    fluidColor: 'rgba(220, 38, 38, 0.88)',
    fluidSurface: '#F97316',
    fluidHighlight: '#FEF08A',
    fluidDrownVerb: 'acabó hecho barbacoa volcánica',
    ambientParticle: 'ember',
    ambientColor: '#FB923C',
    ambientSecondary: '#FDE047',
    isLavaLike: true,
  },
  {
    id: 'seafoam_islands',
    name: 'Islas Espuma',
    subtitle: 'Hielo ártico, hipotermia garantizada y mar más frío que tu ex',
    skyTop: '#0F172A',
    skyBottom: '#0284C7',
    celestialType: 'aurora',
    farHillsColor: '#1E3A5F',
    midHillsColor: '#38BDF8',
    soilBase: '#3B82A6',
    soilDark: '#1E4E6E',
    soilSpeck: '#BAE6FD',
    indestructibleColor: '#1E293B',
    indestructibleHighlight: '#93C5FD',
    crustTop: '#F8FAFC',
    crustEdge: '#7DD3FC',
    scorchColor: '#16354C',
    fluidName: 'agua helada',
    fluidDestination: 'al agua helada',
    fluidColor: 'rgba(2, 102, 168, 0.84)',
    fluidSurface: '#7DD3FC',
    fluidHighlight: '#FFFFFF',
    fluidDrownVerb: 'se congeló como un cubito de hielo',
    ambientParticle: 'snow',
    ambientColor: '#FFFFFF',
    ambientSecondary: '#BAE6FD',
    isLavaLike: false,
  },
  {
    id: 'lavender_tower',
    name: 'Torre Lavanda',
    subtitle: 'Cementerio espectral, luna llena y traumas infantiles garantizados',
    skyTop: '#0F0722',
    skyBottom: '#4C1D95',
    celestialType: 'moon',
    farHillsColor: '#1E1142',
    midHillsColor: '#3B1D6E',
    soilBase: '#4A3D6A',
    soilDark: '#2E2347',
    soilSpeck: '#8B5CF6',
    indestructibleColor: '#1E1B2E',
    indestructibleHighlight: '#A78BFA',
    crustTop: '#5EEAD4',
    crustEdge: '#0F766E',
    scorchColor: '#18102B',
    fluidName: 'niebla tóxica',
    fluidDestination: 'a la niebla tóxica',
    fluidColor: 'rgba(109, 40, 217, 0.84)',
    fluidSurface: '#C084FC',
    fluidHighlight: '#F0ABFC',
    fluidDrownVerb: 'desapareció en la niebla espectral',
    ambientParticle: 'wisp',
    ambientColor: '#C084FC',
    ambientSecondary: '#5EEAD4',
    isLavaLike: false,
  },
  {
    id: 'viridian_ruins',
    name: 'Ruinas Viridian',
    subtitle: 'Templo selvático invadido por lianas, humedad mortal y estatuas con muy mala pinta',
    skyTop: '#064E3B',
    skyBottom: '#6EE7B7',
    celestialType: 'sun',
    farHillsColor: '#065F46',
    midHillsColor: '#059669',
    soilBase: '#5C4B3B',
    soilDark: '#3A2E23',
    soilSpeck: '#A3E635',
    indestructibleColor: '#374151',
    indestructibleHighlight: '#9CA3AF',
    crustTop: '#16A34A',
    crustEdge: '#14532D',
    scorchColor: '#1C1917',
    fluidName: 'pantano ácido',
    fluidDestination: 'al pantano ácido',
    fluidColor: 'rgba(21, 128, 61, 0.85)',
    fluidSurface: '#84CC16',
    fluidHighlight: '#ECFCCB',
    fluidDrownVerb: 'se disolvió en el pantano de Viridian',
    ambientParticle: 'leaf',
    ambientColor: '#A3E635',
    ambientSecondary: '#34D399',
    isLavaLike: false,
  },
  {
    id: 'cerulean_caverns',
    name: 'Cueva Celeste',
    subtitle: 'Cristales bioluminiscentes, eco infernal y el escondite de Mewtworm',
    skyTop: '#020617',
    skyBottom: '#1D4ED8',
    celestialType: 'aurora',
    farHillsColor: '#1E1B4B',
    midHillsColor: '#312E81',
    soilBase: '#334155',
    soilDark: '#1E293B',
    soilSpeck: '#38BDF8',
    indestructibleColor: '#0F172A',
    indestructibleHighlight: '#60A5FA',
    crustTop: '#22D3EE',
    crustEdge: '#0284C7',
    scorchColor: '#0B1120',
    fluidName: 'agua abisal',
    fluidDestination: 'al agua abisal',
    fluidColor: 'rgba(29, 78, 216, 0.86)',
    fluidSurface: '#22D3EE',
    fluidHighlight: '#CFFAFE',
    fluidDrownVerb: 'se hundió en el abismo de Cueva Celeste',
    ambientParticle: 'wisp',
    ambientColor: '#22D3EE',
    ambientSecondary: '#818CF8',
    isLavaLike: false,
  },
];

export const BIOME_MAP: Record<BiomeId, BiomeDef> = Object.fromEntries(
  BIOMES.map((b) => [b.id, b]),
) as Record<BiomeId, BiomeDef>;

export const TOPOGRAPHIES: readonly {
  id: TopographyId;
  name: string;
  description: string;
}[] = [
  {
    id: 'islands',
    name: 'Islas Clásicas',
    description: 'Colinas y valles variados conectados por puentes y riscos.',
  },
  {
    id: 'cavern',
    name: 'Caverna con Techo',
    description: 'Cúpula rocosa superior que bloquea ataques aéreos directos y exige rebotes.',
  },
  {
    id: 'floating',
    name: 'Islas Flotantes',
    description: 'Archipiélago aéreo sobre el abismo. Ideal para Cola Férrea y Látigo Cepa.',
  },
  {
    id: 'fortress',
    name: 'Fortaleza Asedio',
    description: 'Dos bastiones fortificados frente a frente con puente destructible en el centro.',
  },
  {
    id: 'twin_towers',
    name: 'Torres Gemelas',
    description: 'Riscos verticales altos y pasarelas aéreas donde la altura decide la partida.',
  },
  {
    id: 'sky_pass',
    name: 'Paso del Eclipse',
    description: 'Domina la cresta flotante o cruza bajo su abrigo por el puente de madera.',
  },
];

export function getBiomeById(id: BiomeId): BiomeDef {
  return BIOME_MAP[id];
}
