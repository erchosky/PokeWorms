import { POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { MatchSummary } from '../engine/types';
import { loadWithMigration, saveVersioned } from '../store/storageMigration';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  category: 'combat' | 'chaos' | 'mastery' | 'style';
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_blood', title: 'Primera Sangre', description: 'Consigue tu primer KO en una partida.', xpReward: 60, category: 'combat' },
  { id: 'first_victory', title: 'Entrenador Novato', description: 'Gana tu primera partida de PokéWorms.', xpReward: 100, category: 'combat' },
  { id: 'drown_3_one_turn', title: 'Tsunami en Kanto', description: 'Ahoga a 3 gusanos en un mismo turno.', xpReward: 250, category: 'chaos' },
  { id: 'win_no_move', title: 'Torreta Humana', description: 'Gana una partida sin mover a tus gusanos.', xpReward: 220, category: 'style' },
  { id: 'tombstone_kill', title: 'Venganza Póstuma', description: 'Elimina a un rival con la detonación de tu lápida.', xpReward: 200, category: 'chaos' },
  { id: 'super_effective_3', title: 'Profesor Oak', description: 'Acierta 3 golpes súper eficaces en una partida.', xpReward: 90, category: 'mastery' },
  { id: 'super_effective_10', title: 'Enciclopedia Andante', description: 'Acierta 10 golpes súper eficaces acumulados.', xpReward: 160, category: 'mastery' },
  { id: 'combo_master', title: 'Alquimista Caótico', description: 'Provoca 3 combos elementales en una sola partida.', xpReward: 140, category: 'mastery' },
  { id: 'mega_evolve', title: 'Más Allá del Límite', description: 'Evoluciona a un Poké-Worm durante el combate.', xpReward: 100, category: 'combat' },
  { id: 'focus_sash_clutch', title: 'A Un Hilo de Vida', description: 'Sobrevive a un golpe mortal gracias a Banda Focus.', xpReward: 110, category: 'style' },
  { id: 'sniper_60', title: 'Francotirador Kanto', description: 'Inflige 60+ HP de daño con un solo disparo.', xpReward: 120, category: 'combat' },
  { id: 'nuke_90', title: 'Oppenheimer Pokémon', description: 'Inflige 90+ HP con un solo disparo.', xpReward: 200, category: 'chaos' },
  { id: 'drown_5_total', title: 'Socorrista Despedido', description: 'Tira a 5 enemigos al agua, lava o niebla.', xpReward: 130, category: 'chaos' },
  { id: 'drown_20_total', title: 'Poseidón de Kanto', description: 'Acumula 20 enemigos ahogados.', xpReward: 260, category: 'chaos' },
  { id: 'demolition_man', title: 'Arquitecto Inverso', description: 'Destruye 40.000 px de terreno en una partida.', xpReward: 120, category: 'chaos' },
  { id: 'girder_builder', title: 'Albañil Táctico', description: 'Coloca una Viga Roca en combate.', xpReward: 80, category: 'style' },
  { id: 'shadow_piercer', title: 'Fantasma de los Muros', description: 'Usa Bola Sombra para golpear a un enemigo.', xpReward: 90, category: 'mastery' },
  { id: 'toxic_scientist', title: 'Químico Tóxico', description: 'Usa Bomba Lodo en combate.', xpReward: 80, category: 'mastery' },
  { id: 'voltorb_kamikaze', title: 'Bola de Demolición', description: 'Lanza un Voltorb Rodante.', xpReward: 85, category: 'chaos' },
  { id: 'hyper_beam_blast', title: 'Desintegrador', description: 'Dispara un Hiperrayo.', xpReward: 100, category: 'combat' },
  { id: 'holy_pokeball', title: '¡Aleluya!', description: 'Lanza una Súper Pokéball Sagrada.', xpReward: 110, category: 'style' },
  { id: 'daily_winner', title: 'Campeón del Día', description: 'Completa el Reto Diario con victoria.', xpReward: 180, category: 'mastery' },
  { id: 'wins_5', title: 'Líder de Gimnasio', description: 'Gana 5 partidas en total.', xpReward: 150, category: 'combat' },
  { id: 'wins_15', title: 'Alto Mando', description: 'Gana 15 partidas en total.', xpReward: 300, category: 'combat' },
  { id: 'wins_30', title: 'Campeón de la Liga', description: 'Gana 30 partidas en total.', xpReward: 500, category: 'mastery' },
  { id: 'kos_25', title: 'Exterminador', description: 'Consigue 25 KOs acumulados.', xpReward: 180, category: 'combat' },
  { id: 'kos_100', title: 'Leyenda Destructora', description: 'Consigue 100 KOs acumulados.', xpReward: 400, category: 'combat' },
  { id: 'quick_win', title: 'Blitzkrieg', description: 'Gana una partida en 6 turnos o menos.', xpReward: 170, category: 'style' },
  { id: 'flawless_team', title: 'Intocables', description: 'Gana sin perder ni un solo Poké-Worm.', xpReward: 200, category: 'style' },
  { id: 'collector_20', title: 'Pokédex a Medias', description: 'Desbloquea 20 Poké-Worms en tu colección.', xpReward: 150, category: 'mastery' },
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

export function applyMatchProgression(params: {
  summary: MatchSummary;
  humanTeamId: string;
  humanInitialWormCount: number;
}): MatchProgressionReward {
  const { summary, humanTeamId, humanInitialWormCount } = params;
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

  // Update per-creature mastery progress
  if (summary.skinTelemetry) {
    const mastery = { ...(profile.creatureMastery ?? {}) };
    for (const [skinId, st] of Object.entries(summary.skinTelemetry)) {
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
  const bestDmg = summary.bestShot?.damage ?? 0;

  check('first_blood', profile.totalKos >= 1);
  check('first_victory', profile.matchesWon >= 1);
  check('drown_3_one_turn', (summary.maxDrownedInOneTurn ?? 0) >= 3);
  check('win_no_move', won && summary.humanMovedThisMatch === false);
  check('tombstone_kill', (summary.tombstoneKills ?? 0) >= 1);
  check('super_effective_3', (teamStat?.superEffectiveHits ?? 0) >= 3);
  check('super_effective_10', profile.totalSuperEffective >= 10);
  check('combo_master', (summary.combosTriggered ?? 0) >= 3);
  check('mega_evolve', (summary.wormsEvolved ?? 0) >= 1);
  check('focus_sash_clutch', (summary.focusSashSaves ?? 0) >= 1);
  check('sniper_60', bestDmg >= 60);
  check('nuke_90', bestDmg >= 90);
  check('drown_5_total', profile.totalDrownings >= 5);
  check('drown_20_total', profile.totalDrownings >= 20);
  check('demolition_man', (teamStat?.terrainDestroyed ?? 0) >= 40000);
  check('girder_builder', (wt.rock_girder?.uses ?? 0) >= 1);
  check('shadow_piercer', (wt.shadow_ball?.totalDamage ?? 0) > 0);
  check('toxic_scientist', (wt.sludge_bomb?.uses ?? 0) >= 1);
  check('voltorb_kamikaze', (wt.rolling_voltorb?.uses ?? 0) >= 1);
  check('hyper_beam_blast', (wt.hyper_beam?.uses ?? 0) >= 1);
  check('holy_pokeball', (wt.super_pokeball?.uses ?? 0) >= 1);
  check('daily_winner', Boolean(summary.isDailyChallenge && won));
  check('wins_5', profile.matchesWon >= 5);
  check('wins_15', profile.matchesWon >= 15);
  check('wins_30', profile.matchesWon >= 30);
  check('kos_25', profile.totalKos >= 25);
  check('kos_100', profile.totalKos >= 100);
  check('quick_win', won && summary.totalTurns <= 6);
  check('flawless_team', won && (teamStat?.aliveWorms ?? 0) >= Math.max(1, humanInitialWormCount));

  const prevLevel = profile.level;
  let res = grantTrainerXp(xpEarned, profile);
  const newlyUnlockedSkins = [...res.newlyUnlockedSkins];

  // Collector depends on the post-XP unlock count, so it is granted in a second pass.
  // Keep the returned profile/xp/skins in sync with what was actually saved.
  if (getUnlockedOfflineSkins(res.profile).size >= 20 && !unlockedSet.has('collector_20')) {
    const def = ACHIEVEMENTS.find((a) => a.id === 'collector_20');
    if (def) {
      res.profile.unlockedAchievements.push(def.id);
      newlyUnlockedAchievements.push(def);
      xpEarned += def.xpReward;
      res = grantTrainerXp(def.xpReward, res.profile);
      newlyUnlockedSkins.push(...res.newlyUnlockedSkins);
    }
  }

  return {
    xpEarned,
    leveledUp: res.profile.level > prevLevel,
    newLevel: res.profile.level,
    newlyUnlockedAchievements,
    newlyUnlockedSkins,
    profile: res.profile,
  };
}
