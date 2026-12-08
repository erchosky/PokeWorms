import { POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { MatchConfig, MatchSummary } from '../engine/types';
import { BIOMES } from './biomes';
import { loadWithMigration, saveVersioned } from '../store/storageMigration';

export type AchievementCategory = 'career' | 'combat' | 'mastery' | 'chaos' | 'style' | 'explorer';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  category: AchievementCategory;
  /** Cumulative achievements expose their progress so the UI can draw a bar. */
  progress?: (p: TrainerProfile) => { current: number; target: number };
}

export const ACHIEVEMENT_CATEGORIES: readonly { id: AchievementCategory; label: string; emoji: string }[] = [
  { id: 'career', label: 'Trayectoria', emoji: '🏅' },
  { id: 'combat', label: 'Combate', emoji: '⚔️' },
  { id: 'mastery', label: 'Tipos y Maestría', emoji: '🧪' },
  { id: 'chaos', label: 'Caos y Terreno', emoji: '💥' },
  { id: 'style', label: 'Estilo y Armas', emoji: '🎯' },
  { id: 'explorer', label: 'Colección y Exploración', emoji: '🗺️' },
];

const cum =
  (get: (p: TrainerProfile) => number, target: number) =>
  (p: TrainerProfile) => ({ current: Math.min(target, Math.max(0, Math.floor(get(p) || 0))), target });

const masteredCount = (p: TrainerProfile, tier: MasteryTier): number => {
  const rank: Record<MasteryTier, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };
  return Object.values(p.creatureMastery ?? {}).filter((e) => rank[getMasteryTier(e).tier] >= rank[tier]).length;
};

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // ---- Trayectoria ----
  { id: 'tutorial_done', title: 'Graduado', description: 'Completa el tutorial.', xpReward: 50, category: 'career' },
  { id: 'first_victory', title: 'Entrenador Novato', description: 'Gana tu primera partida.', xpReward: 100, category: 'career' },
  { id: 'matches_10', title: 'Veterano de Ruta', description: 'Juega 10 partidas.', xpReward: 120, category: 'career', progress: cum((p) => p.matchesPlayed, 10) },
  { id: 'matches_50', title: 'Viajero Incansable', description: 'Juega 50 partidas.', xpReward: 300, category: 'career', progress: cum((p) => p.matchesPlayed, 50) },
  { id: 'wins_5', title: 'Líder de Gimnasio', description: 'Gana 5 partidas.', xpReward: 150, category: 'career', progress: cum((p) => p.matchesWon, 5) },
  { id: 'wins_15', title: 'Alto Mando', description: 'Gana 15 partidas.', xpReward: 300, category: 'career', progress: cum((p) => p.matchesWon, 15) },
  { id: 'wins_30', title: 'Campeón de la Liga', description: 'Gana 30 partidas.', xpReward: 500, category: 'career', progress: cum((p) => p.matchesWon, 30) },
  { id: 'wins_75', title: 'Maestro Pokéworm', description: 'Gana 75 partidas.', xpReward: 800, category: 'career', progress: cum((p) => p.matchesWon, 75) },
  { id: 'level_5', title: 'Entrenador Prometedor', description: 'Alcanza el nivel 5 de Entrenador.', xpReward: 100, category: 'career', progress: cum((p) => p.level, 5) },
  { id: 'level_10', title: 'Entrenador Experto', description: 'Alcanza el nivel 10 de Entrenador.', xpReward: 250, category: 'career', progress: cum((p) => p.level, 10) },
  { id: 'level_20', title: 'Leyenda Viviente', description: 'Alcanza el nivel 20 de Entrenador.', xpReward: 600, category: 'career', progress: cum((p) => p.level, 20) },
  { id: 'missions_10', title: 'Cazamisiones', description: 'Reclama 10 recompensas del Pase de Misiones.', xpReward: 150, category: 'career', progress: cum((p) => p.missionsClaimed ?? 0, 10) },
  { id: 'daily_winner', title: 'Campeón del Día', description: 'Gana un Reto Diario.', xpReward: 180, category: 'career' },
  { id: 'daily_5', title: 'Constancia Diaria', description: 'Gana 5 Retos Diarios.', xpReward: 300, category: 'career', progress: cum((p) => p.dailyWins ?? 0, 5) },

  // ---- Combate ----
  { id: 'first_blood', title: 'Primera Sangre', description: 'Consigue tu primer KO.', xpReward: 60, category: 'combat' },
  { id: 'kos_25', title: 'Exterminador', description: 'Consigue 25 KOs en total.', xpReward: 180, category: 'combat', progress: cum((p) => p.totalKos, 25) },
  { id: 'kos_100', title: 'Leyenda Destructora', description: 'Consigue 100 KOs en total.', xpReward: 400, category: 'combat', progress: cum((p) => p.totalKos, 100) },
  { id: 'kos_250', title: 'Azote de Kanto', description: 'Consigue 250 KOs en total.', xpReward: 700, category: 'combat', progress: cum((p) => p.totalKos, 250) },
  { id: 'sniper_60', title: 'Francotirador', description: 'Inflige 60+ de daño con un solo disparo.', xpReward: 120, category: 'combat' },
  { id: 'double_ko', title: 'Dos Pájaros de un Tiro', description: 'Deja KO a 2 rivales con un solo disparo.', xpReward: 200, category: 'combat' },
  { id: 'damage_300', title: 'Apisonadora', description: 'Inflige 300+ de daño en una partida.', xpReward: 160, category: 'combat' },
  { id: 'damage_5000', title: 'Mil Cráteres', description: 'Inflige 5.000 de daño en total.', xpReward: 350, category: 'combat', progress: cum((p) => p.totalDamage ?? 0, 5000) },
  { id: 'last_stand', title: 'Último en Pie', description: 'Gana con un solo Poké-Worm vivo (empezando con 3 o más).', xpReward: 180, category: 'combat' },
  { id: 'beat_elite', title: 'Domador de Élite', description: 'Gana a la CPU de nivel Élite (Nv.4) o superior.', xpReward: 200, category: 'combat' },
  { id: 'beat_champion', title: 'Derrota al Campeón', description: 'Gana a la CPU Campeón (Nv.5).', xpReward: 350, category: 'combat' },
  { id: 'flawless_team', title: 'Intocables', description: 'Gana sin perder ni un solo Poké-Worm.', xpReward: 200, category: 'combat' },
  { id: 'quick_win', title: 'Blitzkrieg', description: 'Gana una partida en 6 turnos o menos.', xpReward: 170, category: 'combat' },

  // ---- Tipos y Maestría ----
  { id: 'super_effective_3', title: 'Profesor Oak', description: 'Acierta 3 golpes súper eficaces en una partida.', xpReward: 90, category: 'mastery' },
  { id: 'super_effective_10', title: 'Enciclopedia Andante', description: 'Acierta 10 golpes súper eficaces en total.', xpReward: 160, category: 'mastery', progress: cum((p) => p.totalSuperEffective, 10) },
  { id: 'super_effective_50', title: 'Catedrático Elemental', description: 'Acierta 50 golpes súper eficaces en total.', xpReward: 350, category: 'mastery', progress: cum((p) => p.totalSuperEffective, 50) },
  { id: 'combo_master', title: 'Alquimista Caótico', description: 'Provoca 3 combos elementales en una partida.', xpReward: 140, category: 'mastery' },
  { id: 'combos_20', title: 'Químico Elemental', description: 'Provoca 20 combos elementales en total.', xpReward: 260, category: 'mastery', progress: cum((p) => p.totalCombos ?? 0, 20) },
  { id: 'mastery_bronze', title: 'Primer Vínculo', description: 'Alcanza maestría Bronce con un Poké-Worm.', xpReward: 100, category: 'mastery', progress: cum((p) => masteredCount(p, 'bronze'), 1) },
  { id: 'mastery_silver_3', title: 'Equipo de Confianza', description: 'Alcanza maestría Plata con 3 Poké-Worms.', xpReward: 250, category: 'mastery', progress: cum((p) => masteredCount(p, 'silver'), 3) },
  { id: 'mastery_gold', title: 'Alma Gemela', description: 'Alcanza maestría Oro con un Poké-Worm.', xpReward: 400, category: 'mastery', progress: cum((p) => masteredCount(p, 'gold'), 1) },

  // ---- Caos y Terreno ----
  { id: 'drown_3_one_turn', title: 'Tsunami en Kanto', description: 'Ahoga a 3 gusanos en un mismo turno.', xpReward: 250, category: 'chaos' },
  { id: 'drown_5_total', title: 'Socorrista Despedido', description: 'Tira a 5 rivales al agua, lava o niebla.', xpReward: 130, category: 'chaos', progress: cum((p) => p.totalDrownings, 5) },
  { id: 'drown_20_total', title: 'Poseidón de Kanto', description: 'Tira a 20 rivales al agua, lava o niebla.', xpReward: 260, category: 'chaos', progress: cum((p) => p.totalDrownings, 20) },
  { id: 'tombstone_kill', title: 'Venganza Póstuma', description: 'Elimina a un rival con la detonación de tu lápida.', xpReward: 200, category: 'chaos' },
  { id: 'nuke_90', title: 'Oppenheimer Pokémon', description: 'Inflige 90+ de daño con un solo disparo.', xpReward: 200, category: 'chaos' },
  { id: 'demolition_man', title: 'Arquitecto Inverso', description: 'Destruye 40.000 px de terreno en una partida.', xpReward: 120, category: 'chaos' },
  { id: 'voltorb_kamikaze', title: 'Bola de Demolición', description: 'Lanza un Voltorb Rodante.', xpReward: 85, category: 'chaos' },

  // ---- Estilo y Armas ----
  { id: 'win_no_move', title: 'Torreta Humana', description: 'Gana una partida sin mover a tus gusanos.', xpReward: 220, category: 'style' },
  { id: 'focus_sash_clutch', title: 'A Un Hilo de Vida', description: 'Sobrevive a un golpe mortal gracias a la Banda Focus.', xpReward: 110, category: 'style' },
  { id: 'arsenal_8', title: 'Navaja Suiza', description: 'Usa 8 armas distintas en una sola partida.', xpReward: 180, category: 'style' },
  { id: 'girder_builder', title: 'Albañil Táctico', description: 'Coloca una Viga Roca en combate.', xpReward: 80, category: 'style' },
  { id: 'shadow_piercer', title: 'Fantasma de los Muros', description: 'Golpea a un rival con Bola Sombra.', xpReward: 90, category: 'style' },
  { id: 'toxic_scientist', title: 'Químico Tóxico', description: 'Usa Bomba Lodo en combate.', xpReward: 80, category: 'style' },
  { id: 'hyper_beam_blast', title: 'Desintegrador', description: 'Dispara un Hiperrayo.', xpReward: 100, category: 'style' },
  { id: 'holy_pokeball', title: '¡Aleluya!', description: 'Lanza una Súper Pokéball Sagrada.', xpReward: 110, category: 'style' },

  // ---- Colección y Exploración ----
  { id: 'collector_20', title: 'Pokédex a Medias', description: 'Desbloquea 20 Poké-Worms.', xpReward: 150, category: 'explorer', progress: (p) => ({ current: Math.min(20, getUnlockedOfflineSkins(p).size), target: 20 }) },
  { id: 'collector_all', title: 'Pokédex Completa', description: 'Desbloquea todos los Poké-Worms.', xpReward: 500, category: 'explorer', progress: (p) => ({ current: getUnlockedOfflineSkins(p).size, target: POKEMON_SKINS.length }) },
  { id: 'roster_10', title: 'Entrenador Versátil', description: 'Combate con 10 Poké-Worms distintos.', xpReward: 150, category: 'explorer', progress: cum((p) => Object.keys(p.creatureMastery ?? {}).length, 10) },
  { id: 'roster_25', title: 'Criador Legendario', description: 'Combate con 25 Poké-Worms distintos.', xpReward: 350, category: 'explorer', progress: cum((p) => Object.keys(p.creatureMastery ?? {}).length, 25) },
  { id: 'biomes_3', title: 'Mochilero', description: 'Juega en 3 regiones distintas.', xpReward: 100, category: 'explorer', progress: cum((p) => (p.biomesPlayed ?? []).length, 3) },
  { id: 'biomes_all', title: 'Trotamundos', description: `Juega en las ${BIOMES.length} regiones.`, xpReward: 250, category: 'explorer', progress: cum((p) => (p.biomesPlayed ?? []).length, BIOMES.length) },
  { id: 'weapons_15', title: 'Coleccionista de Armas', description: 'Usa 15 armas distintas en total.', xpReward: 200, category: 'explorer', progress: cum((p) => (p.weaponsUsed ?? []).length, 15) },
  { id: 'hotseat', title: 'Sofá y Risas', description: 'Juega una partida Offline con otra persona en el mismo dispositivo.', xpReward: 100, category: 'explorer' },
  { id: 'online_match', title: 'Conexión Global', description: 'Juega una partida Online.', xpReward: 100, category: 'explorer' },
  { id: 'big_battle', title: 'Guerra Total', description: 'Gana una partida de 4 equipos.', xpReward: 220, category: 'explorer' },
];

export const STARTER_UNLOCKED_SKINS: readonly PokemonSkinId[] = [
  'charizorm',
  'blastworm',
  'venuworm',
  'pikaworm',
  'gengworm',
  'snorworm',
  'machworm',
  'dragoworm',
  'eeveeworm',
  'psyduworm',
  'onixworm',
  'jigglyworm',
];

const UNLOCK_ORDER: readonly PokemonSkinId[] = [
  ...STARTER_UNLOCKED_SKINS,
  ...POKEMON_SKINS.map((s) => s.id).filter(
    (id) => !STARTER_UNLOCKED_SKINS.includes(id),
  ),
];

export interface CreatureMasteryEntry {
  matches: number;
  kos: number;
  damage: number;
}

export type MasteryTier = 'none' | 'bronze' | 'silver' | 'gold';

export function getMasteryTier(entry?: CreatureMasteryEntry): {
  tier: MasteryTier;
  labelEs: string;
  labelEn: string;
  score: number;
  nextScore: number;
} {
  const score = entry ? entry.matches * 20 + entry.kos * 35 + Math.floor(entry.damage / 25) : 0;
  if (score >= 450) return { tier: 'gold', labelEs: 'Oro · Maestro', labelEn: 'Gold · Master', score, nextScore: 450 };
  if (score >= 180) return { tier: 'silver', labelEs: 'Plata · Veterano', labelEn: 'Silver · Veteran', score, nextScore: 450 };
  if (score >= 50) return { tier: 'bronze', labelEs: 'Bronce · Aprendiz', labelEn: 'Bronze · Adept', score, nextScore: 180 };
  return { tier: 'none', labelEs: 'Novato', labelEn: 'Rookie', score, nextScore: 50 };
}

export interface CosmeticPreferences {
  tombstoneStyle: 'pokeball' | 'crystal' | 'crown' | 'skull';
  shotTrailStyle: 'classic' | 'rainbow' | 'ember' | 'plasma';
  trainerBanner: 'kanto' | 'volcano' | 'glacier' | 'ghost';
}

export interface SavedTeamPreset {
  id: string;
  name: string;
  members: { name: string; skinId: PokemonSkinId; heldItem?: string }[];
}

export interface TieredAchievementDef {
  id: string;
  titleEs: string;
  titleEn: string;
  metric: 'matchesWon' | 'totalKos' | 'totalSuperEffective' | 'totalDrownings';
  bronze: number;
  silver: number;
  gold: number;
}

export const TIERED_ACHIEVEMENTS: readonly TieredAchievementDef[] = [
  { id: 'tier_wins', titleEs: 'Campeón de Combates', titleEn: 'Battle Champion', metric: 'matchesWon', bronze: 3, silver: 15, gold: 40 },
  { id: 'tier_kos', titleEs: 'Cazador de KOs', titleEn: 'KO Hunter', metric: 'totalKos', bronze: 10, silver: 50, gold: 150 },
  { id: 'tier_supereff', titleEs: 'Estratega Elemental', titleEn: 'Elemental Strategist', metric: 'totalSuperEffective', bronze: 10, silver: 40, gold: 120 },
  { id: 'tier_drowns', titleEs: 'Señor de las Mareas', titleEn: 'Tide Master', metric: 'totalDrownings', bronze: 5, silver: 20, gold: 60 },
];

export interface TrainerProfile {
  xp: number;
  level: number;
  matchesPlayed: number;
  matchesWon: number;
  totalKos: number;
  totalDrownings: number;
  totalSuperEffective: number;
  unlockedAchievements: string[];
  /** Adaptive AI streak: positive = consecutive wins, negative = consecutive losses */
  offlineStreak: number;
  adaptiveAiDelta: number; // -2 .. +2
  unlockAllOfflineOverride: boolean;
  creatureMastery?: Record<string, CreatureMasteryEntry>;
  cosmetics?: CosmeticPreferences;
  savedTeamPresets?: SavedTeamPreset[];
  claimedSeasonReward?: string;
  totalDamage?: number;
  totalCombos?: number;
  dailyWins?: number;
  missionsClaimed?: number;
  biomesPlayed?: string[];
  weaponsUsed?: string[];
}

export const DEFAULT_COSMETICS: CosmeticPreferences = {
  tombstoneStyle: 'pokeball',
  shotTrailStyle: 'classic',
  trainerBanner: 'kanto',
};

const DEFAULT_PROFILE: TrainerProfile = {
  xp: 0,
  level: 1,
  matchesPlayed: 0,
  matchesWon: 0,
  totalKos: 0,
  totalDrownings: 0,
  totalSuperEffective: 0,
  unlockedAchievements: [],
  offlineStreak: 0,
  adaptiveAiDelta: 0,
  unlockAllOfflineOverride: false,
  creatureMastery: {},
  cosmetics: { ...DEFAULT_COSMETICS },
  savedTeamPresets: [],
  totalDamage: 0,
  totalCombos: 0,
  dailyWins: 0,
  missionsClaimed: 0,
  biomesPlayed: [],
  weaponsUsed: [],
};

const PROFILE_STORAGE_KEY = 'pokeworms_trainer_profile_v2';

export function xpRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  // Smooth curve: Lv1->2 = 150 XP, Lv2->3 = 230 XP, Lv3->4 = 320 XP...
  let total = 0;
  for (let i = 1; i < lv; i++) {
    total += 120 + i * 75;
  }
  return total;
}

export function computeLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressRatio: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < 50 && safeXp >= xpRequiredForLevel(level + 1)) {
    level++;
  }
  const floor = xpRequiredForLevel(level);
  const ceil = xpRequiredForLevel(level + 1);
  const span = Math.max(1, ceil - floor);
  return {
    level,
    currentLevelXp: safeXp - floor,
    nextLevelXp: span,
    progressRatio: Math.max(0, Math.min(1, (safeXp - floor) / span)),
  };
}

export function loadTrainerProfile(): TrainerProfile {
  return loadWithMigration<TrainerProfile>({
    key: PROFILE_STORAGE_KEY,
    currentVersion: 2,
    defaultValue: { ...DEFAULT_PROFILE, unlockedAchievements: [] },
    migrate: (raw) => {
      const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<TrainerProfile>;
      const xp = Math.max(0, Number(obj.xp) || 0);
      return {
        ...DEFAULT_PROFILE,
        ...obj,
        xp,
        level: computeLevelFromXp(xp).level,
        unlockedAchievements: Array.isArray(obj.unlockedAchievements)
          ? obj.unlockedAchievements.filter((x): x is string => typeof x === 'string')
          : [],
        creatureMastery:
          obj.creatureMastery && typeof obj.creatureMastery === 'object'
            ? obj.creatureMastery
            : {},
        cosmetics: {
          ...DEFAULT_COSMETICS,
          ...(obj.cosmetics && typeof obj.cosmetics === 'object' ? obj.cosmetics : {}),
        },
        savedTeamPresets: Array.isArray(obj.savedTeamPresets) ? obj.savedTeamPresets : [],
        biomesPlayed: Array.isArray(obj.biomesPlayed) ? obj.biomesPlayed.filter((x) => typeof x === 'string') : [],
        weaponsUsed: Array.isArray(obj.weaponsUsed) ? obj.weaponsUsed.filter((x) => typeof x === 'string') : [],
      };
    },
  });
}

export function saveTrainerProfile(profile: TrainerProfile): void {
  saveVersioned(PROFILE_STORAGE_KEY, 2, profile);
}

/**
 * Returns the set of unlocked skin IDs for offline mode:
 * - Starts with 12 iconic starters at Level 1
 * - Unlocks +2 new Poké-Worms every Trainer Level (all 40 by Level 15)
 * - In Online / Training mode, caller should treat ALL 40 skins as unlocked.
 */
export function getUnlockedOfflineSkins(profile?: TrainerProfile): Set<PokemonSkinId> {
  const p = profile ?? loadTrainerProfile();
  if (p.unlockAllOfflineOverride) {
    return new Set(UNLOCK_ORDER);
  }
  const count = Math.min(
    UNLOCK_ORDER.length,
    STARTER_UNLOCKED_SKINS.length + Math.max(0, p.level - 1) * 2,
  );
  return new Set(UNLOCK_ORDER.slice(0, count));
}

/** Offline Poké-Worms unlocked per trainer level after the starters. */
export const SKINS_PER_LEVEL = 2;

/** Trainer level at which a Poké-Worm becomes available offline (starters = level 1). */
export function getSkinUnlockLevel(skinId: PokemonSkinId): number {
  const idx = UNLOCK_ORDER.indexOf(skinId);
  if (idx < 0) return 1;
  if (idx < STARTER_UNLOCKED_SKINS.length) return 1;
  return 1 + Math.ceil((idx - STARTER_UNLOCKED_SKINS.length + 1) / SKINS_PER_LEVEL);
}

/** The next batch of offline unlocks for this profile (null once the whole roster is unlocked). */
export function getNextSkinUnlock(
  profile?: TrainerProfile,
): { level: number; skins: PokemonSkinId[] } | null {
  const p = profile ?? loadTrainerProfile();
  const unlocked = getUnlockedOfflineSkins(p);
  const locked = UNLOCK_ORDER.filter((id) => !unlocked.has(id));
  if (locked.length === 0) return null;
  const level = getSkinUnlockLevel(locked[0]);
  return { level, skins: locked.filter((id) => getSkinUnlockLevel(id) === level) };
}

export function grantTrainerXp(
  amount: number,
  profile?: TrainerProfile,
): { profile: TrainerProfile; leveledUp: boolean; newlyUnlockedSkins: PokemonSkinId[] } {
  const cur = profile ? { ...profile, unlockedAchievements: [...profile.unlockedAchievements] } : loadTrainerProfile();
  const prevUnlocked = getUnlockedOfflineSkins(cur);
  const prevLevel = cur.level;
  cur.xp = Math.max(0, cur.xp + Math.max(0, Math.round(amount)));
  cur.level = computeLevelFromXp(cur.xp).level;
  const nextUnlocked = getUnlockedOfflineSkins(cur);
  const newlyUnlockedSkins: PokemonSkinId[] = [];
  for (const id of nextUnlocked) {
    if (!prevUnlocked.has(id)) newlyUnlockedSkins.push(id);
  }
  saveTrainerProfile(cur);
  return { profile: cur, leveledUp: cur.level > prevLevel, newlyUnlockedSkins };
}

/**
 * Unlocks an achievement live mid-match (returns def + updated profile if newly unlocked).
 */
export function unlockLiveAchievement(
  id: string,
): { unlocked: AchievementDef; profile: TrainerProfile } | null {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return null;
  const profile = loadTrainerProfile();
  if (profile.unlockedAchievements.includes(id)) return null;
  profile.unlockedAchievements = [...profile.unlockedAchievements, id];
  const res = grantTrainerXp(def.xpReward, profile);
  return { unlocked: def, profile: res.profile };
}

export interface MatchProgressionReward {
  xpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  newlyUnlockedAchievements: AchievementDef[];
  newlyUnlockedSkins: PokemonSkinId[];
  profile: TrainerProfile;
}

/** Achievements that only depend on the saved profile (totals, level, collection...). */
function profileConditions(p: TrainerProfile): Record<string, boolean> {
  const mastered = (tier: MasteryTier) =>
    Object.values(p.creatureMastery ?? {}).filter((e) => {
      const order: Record<MasteryTier, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };
      return order[getMasteryTier(e).tier] >= order[tier];
    }).length;
  const unlockedSkins = getUnlockedOfflineSkins(p).size;
  return {
    first_victory: p.matchesWon >= 1,
    matches_10: p.matchesPlayed >= 10,
    matches_50: p.matchesPlayed >= 50,
    wins_5: p.matchesWon >= 5,
    wins_15: p.matchesWon >= 15,
    wins_30: p.matchesWon >= 30,
    wins_75: p.matchesWon >= 75,
    level_5: p.level >= 5,
    level_10: p.level >= 10,
    level_20: p.level >= 20,
    missions_10: (p.missionsClaimed ?? 0) >= 10,
    daily_5: (p.dailyWins ?? 0) >= 5,
    first_blood: p.totalKos >= 1,
    kos_25: p.totalKos >= 25,
    kos_100: p.totalKos >= 100,
    kos_250: p.totalKos >= 250,
    damage_5000: (p.totalDamage ?? 0) >= 5000,
    super_effective_10: p.totalSuperEffective >= 10,
    super_effective_50: p.totalSuperEffective >= 50,
    combos_20: (p.totalCombos ?? 0) >= 20,
    mastery_bronze: mastered('bronze') >= 1,
    mastery_silver_3: mastered('silver') >= 3,
    mastery_gold: mastered('gold') >= 1,
    drown_5_total: p.totalDrownings >= 5,
    drown_20_total: p.totalDrownings >= 20,
    collector_20: unlockedSkins >= 20,
    collector_all: unlockedSkins >= POKEMON_SKINS.length,
    roster_10: Object.keys(p.creatureMastery ?? {}).length >= 10,
    roster_25: Object.keys(p.creatureMastery ?? {}).length >= 25,
    biomes_3: (p.biomesPlayed ?? []).length >= 3,
    biomes_all: (p.biomesPlayed ?? []).length >= BIOMES.length,
    weapons_15: (p.weaponsUsed ?? []).length >= 15,
  };
}

/**
 * Grants every profile-only achievement that is now satisfied (XP included, saved to disk).
 * Repeats until stable because the XP from one achievement can unlock the next (level/collection).
 */
export function evaluateProfileAchievements(profile: TrainerProfile): {
  profile: TrainerProfile;
  newlyUnlocked: AchievementDef[];
  newlyUnlockedSkins: PokemonSkinId[];
} {
  let cur: TrainerProfile = { ...profile, unlockedAchievements: [...profile.unlockedAchievements] };
  const newlyUnlocked: AchievementDef[] = [];
  const newlyUnlockedSkins: PokemonSkinId[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const cond = profileConditions(cur);
    const have = new Set(cur.unlockedAchievements);
    const batch = ACHIEVEMENTS.filter((a) => cond[a.id] && !have.has(a.id));
    if (batch.length === 0) break;
    cur.unlockedAchievements.push(...batch.map((a) => a.id));
    newlyUnlocked.push(...batch);
    const res = grantTrainerXp(batch.reduce((acc, a) => acc + a.xpReward, 0), cur);
    cur = res.profile;
    newlyUnlockedSkins.push(...res.newlyUnlockedSkins);
  }
  return { profile: cur, newlyUnlocked, newlyUnlockedSkins };
}

const ELITE_CONTROLLERS = new Set(['ai_lv4', 'ai_lv5', 'ai_champion']);
const CHAMPION_CONTROLLERS = new Set(['ai_lv5', 'ai_champion']);

export function applyMatchProgression(params: {
  summary: MatchSummary;
  humanTeamId: string;
  humanInitialWormCount: number;
  config?: MatchConfig | null;
  isOnline?: boolean;
}): MatchProgressionReward {
  const { summary, humanTeamId, humanInitialWormCount, config, isOnline } = params;
  const profile = loadTrainerProfile();
  const won = !summary.isDraw && summary.winnerTeamId === humanTeamId;
  const teamStat = summary.teamStats.find((t) => t.teamId === humanTeamId);
  const enemyDrownings = summary.teamStats
    .filter((t) => t.teamId !== humanTeamId)
    .reduce((acc, t) => acc + t.drownings, 0);

  profile.matchesPlayed += 1;
  if (won) {
    profile.matchesWon += 1;
    profile.offlineStreak = profile.offlineStreak >= 0 ? profile.offlineStreak + 1 : 1;
    if (profile.offlineStreak >= 3) {
      profile.adaptiveAiDelta = Math.min(2, profile.adaptiveAiDelta + 1);
      profile.offlineStreak = 0;
    }
  } else {
    profile.offlineStreak = profile.offlineStreak <= 0 ? profile.offlineStreak - 1 : -1;
    if (profile.offlineStreak <= -2) {
      profile.adaptiveAiDelta = Math.max(-2, profile.adaptiveAiDelta - 1);
      profile.offlineStreak = 0;
    }
  }

  profile.totalKos += teamStat?.kos ?? 0;
  profile.totalDrownings += enemyDrownings;
  profile.totalSuperEffective += teamStat?.superEffectiveHits ?? 0;
  profile.totalDamage = (profile.totalDamage ?? 0) + Math.round(teamStat?.totalDamageDealt ?? 0);
  profile.totalCombos = (profile.totalCombos ?? 0) + (summary.combosTriggered ?? 0);
  if (summary.isDailyChallenge && won) profile.dailyWins = (profile.dailyWins ?? 0) + 1;
  if (config?.biome) {
    profile.biomesPlayed = Array.from(new Set([...(profile.biomesPlayed ?? []), config.biome]));
  }
  const humanWeaponUses = summary.teamWeaponUses?.[humanTeamId] ?? {};
  const weaponsThisMatch = Object.keys(humanWeaponUses).filter((k) => (humanWeaponUses[k] ?? 0) > 0);
  profile.weaponsUsed = Array.from(new Set([...(profile.weaponsUsed ?? []), ...weaponsThisMatch]));

  // Update per-creature mastery progress (only the Poké-Worms on the player's team)
  const humanWorms = (summary.wormStats ?? []).filter((w) => w.teamId === humanTeamId);
  const humanSkins = new Set(humanWorms.map((w) => w.skinId));
  if (summary.skinTelemetry) {
    const mastery = { ...(profile.creatureMastery ?? {}) };
    for (const [skinId, st] of Object.entries(summary.skinTelemetry)) {
      if (humanSkins.size > 0 && !humanSkins.has(skinId as PokemonSkinId)) continue;
      const prev = mastery[skinId] ?? { matches: 0, kos: 0, damage: 0 };
      mastery[skinId] = {
        matches: prev.matches + 1,
        kos: prev.kos + (st.kos ?? 0),
        damage: prev.damage + Math.round(st.damage ?? 0),
      };
    }
    profile.creatureMastery = mastery;
  }

  let xpEarned = won ? 110 : 45;
  xpEarned += Math.min(80, Math.round((teamStat?.totalDamageDealt ?? 0) * 0.2));
  xpEarned += (teamStat?.kos ?? 0) * 20;
  xpEarned += (summary.combosTriggered ?? 0) * 15;
  xpEarned += Math.min(250, summary.skillshotBonusXp ?? 0);
  if (summary.isDailyChallenge && won) xpEarned += 85;

  const unlockedSet = new Set(profile.unlockedAchievements);
  const newlyUnlockedAchievements: AchievementDef[] = [];

  const check = (id: string, condition: boolean) => {
    if (!condition || unlockedSet.has(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    unlockedSet.add(id);
    profile.unlockedAchievements.push(id);
    newlyUnlockedAchievements.push(def);
    xpEarned += def.xpReward;
  };

  const wt = summary.weaponTelemetry ?? {};
  // Per-player best shot: prefer the per-worm breakdown so a CPU's great shot never counts for you
  const humanBestShot = humanWorms.length > 0
    ? Math.max(0, ...humanWorms.map((w) => w.bestShot))
    : (summary.bestShot?.damage ?? 0);
  const humanTeamColor = config?.teams.find((t) => t.id === humanTeamId)?.color ?? teamStat?.color;
  const usedByHuman = (id: string) =>
    summary.teamWeaponUses ? (humanWeaponUses[id] ?? 0) > 0 : (wt[id as keyof typeof wt]?.uses ?? 0) > 0;
  const enemyControllers = (config?.teams ?? []).filter((t) => t.id !== humanTeamId).map((t) => t.controller);
  const humanTeamsInMatch = (config?.teams ?? []).filter((t) => t.controller === 'human').length;

  check('drown_3_one_turn', (summary.maxDrownedInOneTurn ?? 0) >= 3);
  check('win_no_move', won && summary.humanMovedThisMatch === false);
  check('tombstone_kill', (summary.tombstoneKills ?? 0) >= 1);
  check('super_effective_3', (teamStat?.superEffectiveHits ?? 0) >= 3);
  check('combo_master', (summary.combosTriggered ?? 0) >= 3);
  check('focus_sash_clutch', (summary.focusSashSaves ?? 0) >= 1);
  check('sniper_60', humanBestShot >= 60);
  check('nuke_90', humanBestShot >= 90);
  check(
    'double_ko',
    (summary.bestShot?.kills ?? 0) >= 2 && (!humanTeamColor || summary.bestShot?.teamColor === humanTeamColor),
  );
  check('damage_300', (teamStat?.totalDamageDealt ?? 0) >= 300);
  check('last_stand', won && humanInitialWormCount >= 3 && (teamStat?.aliveWorms ?? 0) === 1);
  check('beat_elite', won && !isOnline && enemyControllers.some((c) => ELITE_CONTROLLERS.has(c)));
  check('beat_champion', won && !isOnline && enemyControllers.some((c) => CHAMPION_CONTROLLERS.has(c)));
  check('demolition_man', (teamStat?.terrainDestroyed ?? 0) >= 40000);
  check('girder_builder', usedByHuman('rock_girder'));
  check('shadow_piercer', (wt.shadow_ball?.totalDamage ?? 0) > 0 && usedByHuman('shadow_ball'));
  check('toxic_scientist', usedByHuman('sludge_bomb'));
  check('voltorb_kamikaze', usedByHuman('rolling_voltorb'));
  check('hyper_beam_blast', usedByHuman('hyper_beam'));
  check('holy_pokeball', usedByHuman('super_pokeball'));
  check('arsenal_8', weaponsThisMatch.length >= 8);
  check('daily_winner', Boolean(summary.isDailyChallenge && won));
  check('quick_win', won && summary.totalTurns <= 6);
  check('flawless_team', won && (teamStat?.aliveWorms ?? 0) >= Math.max(1, humanInitialWormCount));
  check('hotseat', !isOnline && humanTeamsInMatch >= 2);
  check('online_match', Boolean(isOnline));
  check('big_battle', won && (config?.teams.length ?? summary.teamStats.length) >= 4);

  const prevLevel = profile.level;
  const res = grantTrainerXp(xpEarned, profile);
  const newlyUnlockedSkins = [...res.newlyUnlockedSkins];

  // Totals, level and collection achievements depend on the post-XP profile
  const after = evaluateProfileAchievements(res.profile);
  for (const def of after.newlyUnlocked) {
    newlyUnlockedAchievements.push(def);
    xpEarned += def.xpReward;
  }
  newlyUnlockedSkins.push(...after.newlyUnlockedSkins);

  return {
    xpEarned,
    leveledUp: after.profile.level > prevLevel,
    newLevel: after.profile.level,
    newlyUnlockedAchievements,
    newlyUnlockedSkins,
    profile: after.profile,
  };
}
