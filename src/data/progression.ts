import { getSkinById, POKEMON_SKINS, PokemonSkinId } from './pokemonSkins';
import { MatchConfig, MatchSummary } from '../engine/types';
import { BIOMES } from './biomes';
import { loadWithMigration, saveVersioned } from '../store/storageMigration';
import {
  STORY_EXCLUSIVE_SKINS,
  STORY_FINAL_CHAPTER,
  STORY_FINALE_SHINY,
  STORY_GUARDIANS,
  storyGuardianFor,
} from './storyGuardians';

export type AchievementCategory = 'career' | 'story' | 'combat' | 'mastery' | 'chaos' | 'style' | 'explorer';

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
  { id: 'story', label: 'Modo Historia', emoji: '📖' },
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

  // ---- Modo Historia ----
  { id: 'story_ch1', title: 'Resaca Superada', description: 'Termina el capítulo 1 del modo historia.', xpReward: 120, category: 'story', progress: cum((p) => p.storyChapters ?? 0, 1) },
  { id: 'story_ch3', title: 'Bombero Voluntario', description: 'Termina 3 capítulos del modo historia.', xpReward: 220, category: 'story', progress: cum((p) => p.storyChapters ?? 0, 3) },
  { id: 'story_ch6', title: 'Gloomworm al Trapo', description: 'Termina 6 capítulos del modo historia.', xpReward: 350, category: 'story', progress: cum((p) => p.storyChapters ?? 0, 6) },
  { id: 'story_ch10', title: 'Vitrinas Rotas', description: 'Termina 10 capítulos del modo historia.', xpReward: 500, category: 'story', progress: cum((p) => p.storyChapters ?? 0, 10) },
  { id: 'story_finale', title: 'Programa Cancelado', description: 'Termina los 20 capítulos del modo historia.', xpReward: 1000, category: 'story', progress: cum((p) => p.storyChapters ?? 0, 20) },
  { id: 'story_stars_30', title: 'Estrellita Novata', description: 'Consigue 30 estrellas en el modo historia.', xpReward: 150, category: 'story', progress: cum((p) => p.storyStars ?? 0, 30) },
  { id: 'story_stars_100', title: 'Constelación', description: 'Consigue 100 estrellas en el modo historia.', xpReward: 350, category: 'story', progress: cum((p) => p.storyStars ?? 0, 100) },
  { id: 'story_stars_200', title: 'Vía Láctea', description: 'Consigue 200 estrellas en el modo historia.', xpReward: 600, category: 'story', progress: cum((p) => p.storyStars ?? 0, 200) },
  { id: 'story_mastered_1', title: 'Capítulo Dominado', description: 'Saca todas las estrellas de un capítulo, desvíos incluidos.', xpReward: 250, category: 'story', progress: cum((p) => p.storyMastered ?? 0, 1) },
  { id: 'story_mastered_5', title: 'Perfeccionista del Plató', description: 'Domina 5 capítulos con todas sus estrellas.', xpReward: 600, category: 'story', progress: cum((p) => p.storyMastered ?? 0, 5) },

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

/**
 * The Capture Catalogue: Poké-Worms the player picks with Capture Tickets, in any order (one ticket
 * each). Tickets come from Trainer Levels, weekly missions and daily-challenge streaks (see
 * getCaptureTickets). The rest of the roster is earned through specific achievements
 * (ACHIEVEMENT_SKIN_REWARDS), which can also be bought early for ACHIEVEMENT_SKIN_TICKET_COST.
 */
export const LEVEL_UNLOCK_SKINS: readonly PokemonSkinId[] = [
  'arcaworm',
  'ludicoworm',
  'corvikworm',
  'flygaworm',
  'sceptiworm',
  'typhworm',
  'amphaworm',
  'gardeworm',
  'blaziworm',
  'torterworm',
  'cerulworm',
  'serpeworm',
  'sylveworm',
  'gompworm',
  'celeworm',
];

/** Each of these achievements gifts one specific Poké-Worm (shown on the achievement card). */
export const ACHIEVEMENT_SKIN_REWARDS: Readonly<Record<string, PokemonSkinId>> = {
  drown_5_total: 'gyaraworm',
  super_effective_10: 'alakaworm',
  combo_master: 'chandelworm',
  sniper_60: 'greniworm',
  kos_25: 'scizoworm',
  daily_winner: 'togeworm',
  tombstone_kill: 'mimiworm',
  demolition_man: 'tyranworm',
  last_stand: 'incineworm',
  flawless_team: 'metaworm',
  beat_elite: 'lucaworm',
  big_battle: 'zapworm',
  wins_30: 'rayquaworm',
};

const SKIN_TO_ACHIEVEMENT: ReadonlyMap<PokemonSkinId, string> = new Map(
  Object.entries(ACHIEVEMENT_SKIN_REWARDS).map(([achId, skinId]) => [skinId, achId]),
);

const UNLOCK_ORDER: readonly PokemonSkinId[] = [
  ...STARTER_UNLOCKED_SKINS,
  ...LEVEL_UNLOCK_SKINS,
  ...POKEMON_SKINS.map((s) => s.id).filter(
    (id) => !STARTER_UNLOCKED_SKINS.includes(id) && !LEVEL_UNLOCK_SKINS.includes(id),
  ),
];

/** Pre-rebalance rule (12 starters + 2 per level in roster order). Only used to grandfather old saves. */
const LEGACY_UNLOCK_ORDER: readonly PokemonSkinId[] = [
  ...STARTER_UNLOCKED_SKINS,
  ...POKEMON_SKINS.map((s) => s.id).filter((id) => !STARTER_UNLOCKED_SKINS.includes(id)),
];

function legacySkinsForLevel(level: number): PokemonSkinId[] {
  const count = Math.min(
    LEGACY_UNLOCK_ORDER.length,
    STARTER_UNLOCKED_SKINS.length + Math.max(0, level - 1) * 2,
  );
  return LEGACY_UNLOCK_ORDER.slice(0, count);
}

export interface CreatureMasteryEntry {
  matches: number;
  kos: number;
  damage: number;
  /** Matches won with this Poké-Worm on your team. */
  wins?: number;
  /** Best single-shot damage dealt by this Poké-Worm. */
  bestShot?: number;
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

const MASTERY_RANK: Record<MasteryTier, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };

/** From this Trainer Level on («Amuleto Iris») shinies only need Silver mastery instead of Gold. */
export const SHINY_CHARM_LEVEL = 30;

/** Mastery tier that unlocks a creature's shiny palette for this profile. */
export function shinyRequiredTier(profile: TrainerProfile): MasteryTier {
  return profile.level >= SHINY_CHARM_LEVEL ? 'silver' : 'gold';
}

/** Shiny (variocolor) palette unlocked for this Poké-Worm? Purely cosmetic, never affects gameplay. */
export function isShinyUnlocked(profile: TrainerProfile, skinId: PokemonSkinId): boolean {
  // The finale's prize: only finishing the whole campaign gives this shiny
  if (skinId === STORY_FINALE_SHINY) return (profile.storyChapters ?? 0) >= STORY_FINAL_CHAPTER;
  const tier = getMasteryTier(profile.creatureMastery?.[skinId]).tier;
  return MASTERY_RANK[tier] >= MASTERY_RANK[shinyRequiredTier(profile)];
}

/** Shiny palette unlocked AND switched on (it starts on as soon as it is earned). */
export function isShinyActive(profile: TrainerProfile, skinId: PokemonSkinId): boolean {
  return isShinyUnlocked(profile, skinId) && !(profile.shinyDisabled ?? []).includes(skinId);
}

/** Silver mastery shows a ★ next to the Poké-Worm's name in battle. */
export function hasMasteryStar(profile: TrainerProfile, skinId: PokemonSkinId): boolean {
  return MASTERY_RANK[getMasteryTier(profile.creatureMastery?.[skinId]).tier] >= MASTERY_RANK.silver;
}

/** Short text of what each mastery tier gives, for the Pokédex. */
export function masteryRewardText(tier: MasteryTier, profile: TrainerProfile, language: 'es' | 'en' = 'es'): string {
  const shinyTier = shinyRequiredTier(profile);
  const es: Record<MasteryTier, string> = {
    none: '',
    bronze: 'Medalla Bronce en la Pokédex',
    silver: shinyTier === 'silver' ? '★ junto a su nombre en combate + variocolor' : '★ junto a su nombre en combate',
    gold: shinyTier === 'gold' ? 'Variocolor (shiny)' : 'Marco dorado en la Pokédex',
  };
  const en: Record<MasteryTier, string> = {
    none: '',
    bronze: 'Bronze medal in the Pokédex',
    silver: shinyTier === 'silver' ? '★ next to its name in battle + shiny colours' : '★ next to its name in battle',
    gold: shinyTier === 'gold' ? 'Shiny colours' : 'Gold frame in the Pokédex',
  };
  return (language === 'en' ? en : es)[tier];
}

// ==================== TRAINER LEVEL REWARDS (code-only, no new art) ====================

/** Titles earned by Trainer Level (the highest reached is shown next to your level). */
export const TRAINER_TITLES: readonly { level: number; es: string; en: string }[] = [
  { level: 1, es: 'Novato de Ruta', en: 'Route Rookie' },
  { level: 3, es: 'Cazabichos', en: 'Bug Catcher' },
  { level: 6, es: 'Domagusanos', en: 'Worm Tamer' },
  { level: 9, es: 'Artillero de Gimnasio', en: 'Gym Gunner' },
  { level: 12, es: 'Terror de los Magikarp', en: 'Magikarp Menace' },
  { level: 15, es: 'Entrenador Explosivo', en: 'Explosive Trainer' },
  { level: 18, es: 'Demoledor de Kanto', en: 'Kanto Wrecker' },
  { level: 21, es: 'Profesor de Cráteres', en: 'Crater Professor' },
  { level: 24, es: 'As del Viento Cruzado', en: 'Crosswind Ace' },
  { level: 27, es: 'Alto Mando Gusano', en: 'Worm Elite Four' },
  { level: 30, es: 'Portador del Amuleto Iris', en: 'Iris Charm Bearer' },
  { level: 35, es: 'Pesadilla de la Liga', en: 'League Nightmare' },
  { level: 40, es: 'Campeón Sin Brazos', en: 'Armless Champion' },
  { level: 45, es: 'Mito de la Hierba Alta', en: 'Tall Grass Legend' },
  { level: 50, es: 'Leyenda Pokéworm', en: 'Pokéworm Legend' },
];

export function getTrainerTitle(level: number, language: 'es' | 'en' = 'es'): string {
  let best = TRAINER_TITLES[0];
  for (const t of TRAINER_TITLES) if (level >= t.level) best = t;
  return language === 'en' ? best.en : best.es;
}

/** Days of a Daily Challenge streak that pay a Capture Ticket (mirrors missions.STREAK_TICKET_MILESTONES). */
const STREAK_TICKET_DAYS: readonly number[] = [3, 7, 14, 21, 30];

/** Level sentinel for cosmetics that only Ranked leagues give. */
const RANKED_LOCKED = 999;

/** Ranked league order (same ids as the server's RANK_TIERS). */
const RANK_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master'] as const;

/**
 * Trails only Ranked gives (never a Trainer Level): reaching a league unlocks its trail and every
 * one below it, for good. Purely cosmetic.
 */
export const RANKED_TRAILS: readonly { id: 'aurora' | 'comet' | 'galaxy' | 'supernova'; label: string; minTier: (typeof RANK_ORDER)[number]; tierLabel: string }[] = [
  { id: 'aurora', label: '🌌 Estela Aurora', minTier: 'silver', tierLabel: 'Plata' },
  { id: 'comet', label: '☄️ Estela Cometa Dorado', minTier: 'gold', tierLabel: 'Oro' },
  { id: 'galaxy', label: '🪐 Estela Galaxia', minTier: 'platinum', tierLabel: 'Platino / Diamante' },
  { id: 'supernova', label: '💥 Estela Supernova', minTier: 'master', tierLabel: 'Maestro Liga' },
];

/** Ranked trails earned by reaching `tierId` (and every league below it). */
export function rankedTrailsForTier(tierId: string): string[] {
  const rank = RANK_ORDER.indexOf(tierId as (typeof RANK_ORDER)[number]);
  if (rank < 0) return [];
  return RANKED_TRAILS.filter((t) => RANK_ORDER.indexOf(t.minTier) <= rank).map((t) => t.id);
}

/** Adds the trails of a league to the profile. Returns the same object when nothing is new. */
export function grantRankedRewards(profile: TrainerProfile, tierId: string): TrainerProfile {
  const have = new Set(profile.rankedRewards ?? []);
  const add = rankedTrailsForTier(tierId).filter((id) => !have.has(id));
  if (add.length === 0) return profile;
  return { ...profile, rankedRewards: [...have, ...add] };
}

/** Trainer Level needed for each cosmetic (level-1 options are always free). */
export const COSMETIC_UNLOCK_LEVELS: {
  tombstoneStyle: Record<CosmeticPreferences['tombstoneStyle'], number>;
  shotTrailStyle: Record<CosmeticPreferences['shotTrailStyle'], number>;
  trainerBanner: Record<CosmeticPreferences['trainerBanner'], number>;
} = {
  tombstoneStyle: { pokeball: 1, crystal: 4, crown: 16, skull: 22 },
  // Ranked trails never unlock by level (RANKED_LOCKED): only by reaching their league
  shotTrailStyle: { classic: 1, ember: 7, plasma: 13, rainbow: 26, aurora: RANKED_LOCKED, comet: RANKED_LOCKED, galaxy: RANKED_LOCKED, supernova: RANKED_LOCKED },
  trainerBanner: { kanto: 1, volcano: 10, glacier: 19, ghost: 33 },
};

const COSMETIC_LABELS: Record<string, string> = {
  crystal: 'Lápida de Cristal',
  crown: 'Lápida Corona',
  skull: 'Lápida Calavera',
  ember: 'Estela de Ascuas',
  plasma: 'Estela de Plasma',
  rainbow: 'Estela Arcoíris',
  volcano: 'Estandarte Volcán',
  glacier: 'Estandarte Glaciar',
  ghost: 'Estandarte Torre',
};

export function isCosmeticUnlocked<K extends keyof CosmeticPreferences>(
  profile: TrainerProfile,
  slot: K,
  value: CosmeticPreferences[K],
): boolean {
  const table = COSMETIC_UNLOCK_LEVELS[slot] as Record<string, number>;
  const need = table[value as string] ?? 1;
  // Ranked trails are earned in Ranked only (not even the offline unlock-all override gives them)
  if (need === RANKED_LOCKED) return (profile.rankedRewards ?? []).includes(String(value));
  return profile.unlockAllOfflineOverride || profile.level >= need;
}

/** Saved cosmetics with any option above the profile's level swapped for the free default. */
export function getEffectiveCosmetics(profile: TrainerProfile): CosmeticPreferences {
  const chosen = { ...DEFAULT_COSMETICS, ...(profile.cosmetics ?? {}) };
  return {
    tombstoneStyle: isCosmeticUnlocked(profile, 'tombstoneStyle', chosen.tombstoneStyle)
      ? chosen.tombstoneStyle
      : DEFAULT_COSMETICS.tombstoneStyle,
    shotTrailStyle: isCosmeticUnlocked(profile, 'shotTrailStyle', chosen.shotTrailStyle)
      ? chosen.shotTrailStyle
      : DEFAULT_COSMETICS.shotTrailStyle,
    trainerBanner: isCosmeticUnlocked(profile, 'trainerBanner', chosen.trainerBanner)
      ? chosen.trainerBanner
      : DEFAULT_COSMETICS.trainerBanner,
  };
}

/** Human-readable rewards for reaching exactly this Trainer Level (Spanish UI). */
export function getLevelRewardLabels(level: number): string[] {
  const out: string[] = [];
  if (levelGivesTicket(level)) out.push('🎟️ Ticket de Captura');
  const title = TRAINER_TITLES.find((t) => t.level === level && level > 1);
  if (title) out.push(`Título «${title.es}»`);
  for (const slot of Object.keys(COSMETIC_UNLOCK_LEVELS) as (keyof CosmeticPreferences)[]) {
    const table = COSMETIC_UNLOCK_LEVELS[slot] as Record<string, number>;
    for (const [value, lv] of Object.entries(table)) {
      if (lv === level && lv > 1) out.push(COSMETIC_LABELS[value] ?? value);
    }
  }
  if (level === SHINY_CHARM_LEVEL) out.push('Amuleto Iris: variocolor con maestría Plata');
  return out;
}

/** Every Trainer Level that grants something, in order (for the rewards track UI). */
/** Titles, cosmetics and charms earned by crossing from one Trainer Level to another (tickets excluded). */
export function levelRewardsBetween(prevLevel: number, newLevel: number): string[] {
  const out: string[] = [];
  for (let lv = prevLevel + 1; lv <= newLevel; lv++) {
    out.push(...getLevelRewardLabels(lv).filter((label) => !label.startsWith('🎟️')));
  }
  return out;
}

export function getRewardLevels(maxLevel: number = 50): number[] {
  const out: number[] = [];
  for (let lv = 2; lv <= maxLevel; lv++) {
    if (getLevelRewardLabels(lv).length > 0) out.push(lv);
  }
  return out;
}

export interface CosmeticPreferences {
  tombstoneStyle: 'pokeball' | 'crystal' | 'crown' | 'skull';
  shotTrailStyle: 'classic' | 'rainbow' | 'ember' | 'plasma' | 'aurora' | 'comet' | 'galaxy' | 'supernova';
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
  totalDamage?: number;
  totalCombos?: number;
  dailyWins?: number;
  missionsClaimed?: number;
  biomesPlayed?: string[];
  weaponsUsed?: string[];
  /** Poké-Worms unlocked under the old "2 per level" rule; kept so nobody loses a creature. */
  legacyUnlockedSkins?: string[];
  /** Shinies the player switched off (they start on as soon as they are earned). */
  shinyDisabled?: string[];
  /** Story guardians beaten (mirrored from the story save): each one is unlocked everywhere. */
  storyGuardians?: string[];
  /** Story mode totals mirrored from its own save, so achievements can read them. */
  storyStars?: number;
  storyChapters?: number;
  storyMastered?: number;
  /** Poké-Worms bought with Capture Tickets (catalogue or achievement ones), in the order picked. */
  pickedSkins?: string[];
  /** Capture Tickets earned outside the level track (weekly missions, daily streaks, tutorial). */
  bonusTickets?: number;
  /** Tickets already "spent" by the old automatic level unlocks of a pre-v4 save. */
  ticketOffset?: number;
  /** Ranked-exclusive cosmetics earned by reaching a league (see RANKED_TRAILS). */
  rankedRewards?: string[];
  /** Saved team used by «Mi Equipo Titular» in Quick Match. */
  starterPresetId?: string;
  /** One-off rewards already paid (e.g. the tutorial welcome gift). */
  oneOffRewards?: string[];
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
  legacyUnlockedSkins: [],
  shinyDisabled: [],
  pickedSkins: [],
  bonusTickets: 0,
  ticketOffset: 0,
  rankedRewards: [],
  oneOffRewards: [],
};

const PROFILE_STORAGE_KEY = 'pokeworms_trainer_profile_v2';
/**
 * v3: unlock rebalance (level + achievement unlocks, legacy grandfathering, shinies).
 * v4: Capture Tickets (the level Poké-Worms are picked, not handed out in a fixed order).
 */
const PROFILE_SCHEMA_VERSION = 4;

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
    currentVersion: PROFILE_SCHEMA_VERSION,
    defaultValue: { ...DEFAULT_PROFILE, unlockedAchievements: [] },
    migrate: (raw, fromVersion) => {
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
        // v3/v4 rebalances (legacy unlocks + tickets) are folded in by migrateToTickets below
        shinyDisabled: Array.isArray(obj.shinyDisabled) ? obj.shinyDisabled.filter((x) => typeof x === 'string') : [],
        pickedSkins: Array.isArray(obj.pickedSkins) ? obj.pickedSkins.filter((x) => typeof x === 'string') : [],
        bonusTickets: Math.max(0, Math.floor(Number(obj.bonusTickets) || 0)),
        rankedRewards: Array.isArray(obj.rankedRewards) ? obj.rankedRewards.filter((x) => typeof x === 'string') : [],
        oneOffRewards: Array.isArray(obj.oneOffRewards) ? obj.oneOffRewards.filter((x) => typeof x === 'string') : [],
        ...migrateToTickets(obj, fromVersion, computeLevelFromXp(xp).level),
      };
    },
  });
}

/**
 * v4: the level Poké-Worms a pre-v4 save already had (2 per level, in the old order) stay unlocked,
 * and the tickets those levels would have paid count as spent, so nobody gains or loses a creature.
 */
function migrateToTickets(
  obj: Partial<TrainerProfile>,
  fromVersion: number,
  level: number,
): Pick<TrainerProfile, 'legacyUnlockedSkins' | 'ticketOffset'> {
  const legacy = new Set<string>(
    fromVersion < 3
      ? legacySkinsForLevel(level)
      : Array.isArray(obj.legacyUnlockedSkins)
        ? obj.legacyUnlockedSkins.filter((x) => typeof x === 'string')
        : [],
  );
  if (fromVersion >= 4) {
    return { legacyUnlockedSkins: [...legacy], ticketOffset: Math.max(0, Math.floor(Number(obj.ticketOffset) || 0)) };
  }
  const oldLevelSkins = LEVEL_UNLOCK_SKINS.slice(0, Math.max(0, level - 1) * SKINS_PER_LEVEL);
  for (const id of oldLevelSkins) legacy.add(id);
  const ownedCatalogue = LEVEL_UNLOCK_SKINS.filter((id) => legacy.has(id)).length;
  return {
    legacyUnlockedSkins: [...legacy],
    ticketOffset: Math.min(ownedCatalogue, ticketsFromLevels(level)),
  };
}

export function saveTrainerProfile(profile: TrainerProfile): void {
  saveVersioned(PROFILE_STORAGE_KEY, PROFILE_SCHEMA_VERSION, profile);
}

/**
 * Returns the set of unlocked skin IDs for offline mode:
 * - 12 iconic starters at Level 1
 * - +2 Poké-Worms per Trainer Level from Level 2 to LAST_SKIN_LEVEL (LEVEL_UNLOCK_SKINS)
 * - 14 more, each gifted by one specific achievement (ACHIEVEMENT_SKIN_REWARDS)
 * - Anything an older save already had (legacyUnlockedSkins) stays unlocked
 * - In Online / Training mode, caller should treat ALL 40 skins as unlocked.
 */
export function getUnlockedOfflineSkins(profile?: TrainerProfile): Set<PokemonSkinId> {
  const p = profile ?? loadTrainerProfile();
  if (p.unlockAllOfflineOverride) {
    return new Set(UNLOCK_ORDER);
  }
  const out = new Set<PokemonSkinId>(STARTER_UNLOCKED_SKINS);
  const valid0 = new Set<string>(UNLOCK_ORDER);
  for (const id of p.pickedSkins ?? []) {
    if (valid0.has(id) && !STORY_EXCLUSIVE_SKINS.includes(id as PokemonSkinId)) out.add(id as PokemonSkinId);
  }
  const done = new Set(p.unlockedAchievements);
  for (const [achId, skinId] of Object.entries(ACHIEVEMENT_SKIN_REWARDS)) {
    if (done.has(achId)) out.add(skinId);
  }
  for (const id of p.storyGuardians ?? []) {
    if (STORY_GUARDIANS.some((g) => g.skinId === id)) out.add(id as PokemonSkinId);
  }
  const valid = new Set<string>(UNLOCK_ORDER);
  for (const id of p.legacyUnlockedSkins ?? []) {
    if (valid.has(id)) out.add(id as PokemonSkinId);
  }
  return out;
}

/** Old rule (pre-v4): Poké-Worms handed out per trainer level, in catalogue order. Migration only. */
export const SKINS_PER_LEVEL = 2;

/** Last Trainer Level that pays one Capture Ticket per level (one per catalogue Poké-Worm). */
export const LAST_SKIN_LEVEL = 1 + LEVEL_UNLOCK_SKINS.length;

/** After LAST_SKIN_LEVEL a ticket arrives every this many levels (up to 50). */
export const LATE_TICKET_EVERY = 3;

/** Achievement Poké-Worms can be bought early, for this many tickets. */
export const ACHIEVEMENT_SKIN_TICKET_COST = 2;

/** Capture Tickets paid by Trainer Levels alone (1 per level from 2 to LAST_SKIN_LEVEL, then 1 every 3). */
export function ticketsFromLevels(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const early = Math.min(lv, LAST_SKIN_LEVEL) - 1;
  const late = lv > LAST_SKIN_LEVEL ? Math.floor((lv - LAST_SKIN_LEVEL) / LATE_TICKET_EVERY) : 0;
  return early + late;
}

/** True when reaching exactly this Trainer Level pays a Capture Ticket. */
export function levelGivesTicket(level: number): boolean {
  return level >= 2 && ticketsFromLevels(level) > ticketsFromLevels(level - 1);
}

/** Tickets cost of a Poké-Worm, or null when it cannot be bought (starters, story exclusives). */
export function getTicketCost(skinId: PokemonSkinId): number | null {
  if (LEVEL_UNLOCK_SKINS.includes(skinId)) return 1;
  if (SKIN_TO_ACHIEVEMENT.has(skinId)) return ACHIEVEMENT_SKIN_TICKET_COST;
  return null;
}

export interface CaptureTicketStatus {
  earned: number;
  spent: number;
  available: number;
  /** Level that pays the next ticket (null at level 50 with no more to earn). */
  nextTicketLevel: number | null;
}

export function getCaptureTickets(profile?: TrainerProfile): CaptureTicketStatus {
  const p = profile ?? loadTrainerProfile();
  const earned = ticketsFromLevels(p.level) + Math.max(0, Math.floor(p.bonusTickets ?? 0));
  let spent = Math.max(0, Math.floor(p.ticketOffset ?? 0));
  for (const id of p.pickedSkins ?? []) spent += getTicketCost(id as PokemonSkinId) ?? 0;
  let nextTicketLevel: number | null = null;
  for (let lv = p.level + 1; lv <= 50; lv++) {
    if (levelGivesTicket(lv)) {
      nextTicketLevel = lv;
      break;
    }
  }
  return { earned, spent, available: Math.max(0, earned - spent), nextTicketLevel };
}

/** Poké-Worms this profile could buy right now (or later) with tickets, cheapest first. */
export function getTicketShop(profile?: TrainerProfile): PokemonSkinId[] {
  const p = profile ?? loadTrainerProfile();
  const unlocked = getUnlockedOfflineSkins(p);
  const catalogue = LEVEL_UNLOCK_SKINS.filter((id) => !unlocked.has(id));
  const achievement = Object.values(ACHIEVEMENT_SKIN_REWARDS).filter((id) => !unlocked.has(id));
  return [...catalogue, ...achievement];
}

/** Spends tickets on a Poké-Worm. Returns the new profile (not saved) or null when not possible. */
export function redeemCaptureTicket(profile: TrainerProfile, skinId: PokemonSkinId): TrainerProfile | null {
  const cost = getTicketCost(skinId);
  if (cost === null) return null;
  if (getUnlockedOfflineSkins(profile).has(skinId)) return null;
  if (getCaptureTickets(profile).available < cost) return null;
  return { ...profile, pickedSkins: [...(profile.pickedSkins ?? []), skinId] };
}

/** Adds bonus tickets (missions, streaks, gifts). Returns the new profile (not saved). */
export function grantBonusTickets(profile: TrainerProfile, amount: number): TrainerProfile {
  const n = Math.max(0, Math.floor(amount));
  if (n === 0) return profile;
  return { ...profile, bonusTickets: Math.max(0, Math.floor(profile.bonusTickets ?? 0)) + n };
}

/**
 * Trainer level at which a Poké-Worm becomes available offline (starters = level 1). Catalogue
 * Poké-Worms can be picked from level 2 (with the first ticket). Achievement rewards return a level
 * past the cap so they sort last; show getSkinUnlockLabel() instead.
 */
export function getSkinUnlockLevel(skinId: PokemonSkinId): number {
  if (STARTER_UNLOCKED_SKINS.includes(skinId)) return 1;
  if (LEVEL_UNLOCK_SKINS.includes(skinId)) return 2;
  return 99;
}

/** Achievement that gifts this Poké-Worm, if any. */
export function getSkinUnlockAchievement(skinId: PokemonSkinId): AchievementDef | null {
  const achId = SKIN_TO_ACHIEVEMENT.get(skinId);
  return achId ? (ACHIEVEMENTS.find((a) => a.id === achId) ?? null) : null;
}

/** Short lock badge text: "🎟️ Ticket", "🏆 Logro" or "📖 Historia". */
export function getSkinUnlockLabel(skinId: PokemonSkinId): string {
  if (STORY_EXCLUSIVE_SKINS.includes(skinId)) return '📖 Historia';
  return getSkinUnlockAchievement(skinId) ? '🏆 Logro' : '🎟️ Ticket';
}

/** Full sentence explaining how to unlock a Poké-Worm offline. */
export function getSkinUnlockHint(skinId: PokemonSkinId): string {
  const guardian = storyGuardianFor(skinId);
  const story = guardian ? `derrota a ${guardian.title} en el capítulo ${guardian.chapter} del modo historia` : '';
  if (STORY_EXCLUSIVE_SKINS.includes(skinId)) return `Solo en la historia: ${story}`;
  const ach = getSkinUnlockAchievement(skinId);
  const base = ach
    ? `Se desbloquea con el logro «${ach.title}»: ${ach.description} (o canjéalo ya por ${ACHIEVEMENT_SKIN_TICKET_COST} Tickets de Captura)`
    : 'Canjéalo con un Ticket de Captura cuando quieras: ganas uno por nivel de Entrenador, con las misiones semanales y con las rachas del Reto Diario';
  return story ? `${base}, o ${story}` : base;
}

/**
 * What the menu shows about the next Poké-Worm: tickets ready to spend, or the level that pays the
 * next one (null once nothing is left to buy).
 */
export function getNextSkinUnlock(
  profile?: TrainerProfile,
): { tickets: number; nextTicketLevel: number | null; shopSize: number } | null {
  const p = profile ?? loadTrainerProfile();
  const shop = getTicketShop(p);
  if (shop.length === 0) return null;
  const t = getCaptureTickets(p);
  return { tickets: t.available, nextTicketLevel: t.nextTicketLevel, shopSize: shop.length };
}

function newlyAdded(before: Set<PokemonSkinId>, after: Set<PokemonSkinId>): PokemonSkinId[] {
  const out: PokemonSkinId[] = [];
  for (const id of after) if (!before.has(id)) out.push(id);
  return out;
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
): { unlocked: AchievementDef; profile: TrainerProfile; newlyUnlockedSkins: PokemonSkinId[] } | null {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return null;
  const profile = loadTrainerProfile();
  if (profile.unlockedAchievements.includes(id)) return null;
  const before = getUnlockedOfflineSkins(profile);
  profile.unlockedAchievements = [...profile.unlockedAchievements, id];
  const res = grantTrainerXp(def.xpReward, profile);
  return { unlocked: def, profile: res.profile, newlyUnlockedSkins: newlyAdded(before, getUnlockedOfflineSkins(res.profile)) };
}

export interface MatchProgressionReward {
  xpEarned: number;
  xpBreakdown: { label: string; xp: number }[];
  leveledUp: boolean;
  newLevel: number;
  newlyUnlockedAchievements: AchievementDef[];
  newlyUnlockedSkins: PokemonSkinId[];
  /** Rewards from every Trainer Level crossed this match (titles, cosmetics, Amuleto Iris...). */
  levelRewards?: string[];
  /** Poké-Worms whose shiny palette was earned this match. */
  newShinies?: PokemonSkinId[];
  /** Poké-Worms that reached a new mastery tier this match. */
  masteryUps?: { skinId: PokemonSkinId; tier: MasteryTier }[];
  /** Capture Tickets earned this match (level-ups). */
  ticketsGained?: number;
  profile: TrainerProfile;
}

/**
 * The achievements closest to falling (cumulative ones with a progress bar, not yet unlocked),
 * most advanced first. Used by the results screen to show "what is about to drop".
 */
export function getClosestAchievements(
  profile: TrainerProfile,
  count = 2,
  minRatio = 0.5,
): { def: AchievementDef; current: number; target: number; ratio: number; skinId?: PokemonSkinId }[] {
  const have = new Set(profile.unlockedAchievements);
  const out: { def: AchievementDef; current: number; target: number; ratio: number; skinId?: PokemonSkinId }[] = [];
  for (const def of ACHIEVEMENTS) {
    if (have.has(def.id) || !def.progress) continue;
    const { current, target } = def.progress(profile);
    if (target <= 0 || current >= target) continue;
    const ratio = current / target;
    if (ratio < minRatio) continue;
    out.push({ def, current, target, ratio, skinId: ACHIEVEMENT_SKIN_REWARDS[def.id] });
  }
  return out.sort((a, b) => b.ratio - a.ratio).slice(0, count);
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
    story_ch1: (p.storyChapters ?? 0) >= 1,
    story_ch3: (p.storyChapters ?? 0) >= 3,
    story_ch6: (p.storyChapters ?? 0) >= 6,
    story_ch10: (p.storyChapters ?? 0) >= 10,
    story_finale: (p.storyChapters ?? 0) >= 20,
    story_stars_30: (p.storyStars ?? 0) >= 30,
    story_stars_100: (p.storyStars ?? 0) >= 100,
    story_stars_200: (p.storyStars ?? 0) >= 200,
    story_mastered_1: (p.storyMastered ?? 0) >= 1,
    story_mastered_5: (p.storyMastered ?? 0) >= 5,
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
  const before = getUnlockedOfflineSkins(cur);
  const newlyUnlocked: AchievementDef[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const cond = profileConditions(cur);
    const have = new Set(cur.unlockedAchievements);
    const batch = ACHIEVEMENTS.filter((a) => cond[a.id] && !have.has(a.id));
    if (batch.length === 0) break;
    cur.unlockedAchievements.push(...batch.map((a) => a.id));
    newlyUnlocked.push(...batch);
    const res = grantTrainerXp(batch.reduce((acc, a) => acc + a.xpReward, 0), cur);
    cur = res.profile;
  }
  return { profile: cur, newlyUnlocked, newlyUnlockedSkins: newlyAdded(before, getUnlockedOfflineSkins(cur)) };
}

const ELITE_CONTROLLERS = new Set(['ai_lv4', 'ai_lv5', 'ai_champion']);
const CHAMPION_CONTROLLERS = new Set(['ai_lv5', 'ai_champion']);

export function applyMatchProgression(params: {
  summary: MatchSummary;
  humanTeamId: string;
  humanInitialWormCount: number;
  config?: MatchConfig | null;
  isOnline?: boolean;
  /** Online: the local player, to tell their own play from turns the CPU played for them. */
  localPlayerId?: string | null;
}): MatchProgressionReward {
  const { summary, humanTeamId, humanInitialWormCount, config, isOnline, localPlayerId } = params;
  // The CPU played some of your turns (you went AFK or dropped): XP and the match count stay, but
  // the feats («Torreta Humana», «Intocables», «Francotirador»...) were not yours.
  const cpuPlayedForYou = Boolean(isOnline && localPlayerId && summary.cpuCoveredPlayerIds?.includes(localPlayerId));
  const profile = loadTrainerProfile();
  const skinsBefore = getUnlockedOfflineSkins(profile);
  const ticketsBefore = ticketsFromLevels(profile.level);
  const tiersBefore = new Map<string, MasteryTier>(
    Object.entries(profile.creatureMastery ?? {}).map(([id, e]) => [id, getMasteryTier(e).tier]),
  );
  const shiniesBefore = new Set(POKEMON_SKINS.filter((s) => isShinyUnlocked(profile, s.id)).map((s) => s.id));
  const enemyControllers = (config?.teams ?? []).filter((t) => t.id !== humanTeamId).map((t) => t.controller);
  const humanTeamsInMatch = (config?.teams ?? []).filter((t) => t.controller === 'human').length;
  // Same-device multiplayer: the profile belongs to the device, not to one of the players, so the match
  // is a friendly: it counts as played (and for «Sofá y Risas») but no one's win, stats or streak.
  const friendly = !isOnline && humanTeamsInMatch >= 2;
  // Only a solo match against the CPU tells the adaptive difficulty how hard the CPU should be
  const vsCpuSolo = !isOnline && !friendly && enemyControllers.some((c) => c !== 'human');
  const won = !friendly && !summary.isDraw && summary.winnerTeamId === humanTeamId;
  const teamStat = summary.teamStats.find((t) => t.teamId === humanTeamId);
  const enemyDrownings = summary.teamStats
    .filter((t) => t.teamId !== humanTeamId)
    .reduce((acc, t) => acc + t.drownings, 0);

  profile.matchesPlayed += 1;
  if (won) profile.matchesWon += 1;
  if (vsCpuSolo && won) {
    profile.offlineStreak = profile.offlineStreak >= 0 ? profile.offlineStreak + 1 : 1;
    if (profile.offlineStreak >= 3) {
      profile.adaptiveAiDelta = Math.min(2, profile.adaptiveAiDelta + 1);
      profile.offlineStreak = 0;
    }
  } else if (vsCpuSolo && !summary.isDraw) {
    profile.offlineStreak = profile.offlineStreak <= 0 ? profile.offlineStreak - 1 : -1;
    if (profile.offlineStreak <= -2) {
      profile.adaptiveAiDelta = Math.max(-2, profile.adaptiveAiDelta - 1);
      profile.offlineStreak = 0;
    }
  }

  const humanWeaponUses = summary.teamWeaponUses?.[humanTeamId] ?? {};
  const weaponsThisMatch = Object.keys(humanWeaponUses).filter((k) => (humanWeaponUses[k] ?? 0) > 0);
  const humanWorms = (summary.wormStats ?? []).filter((w) => w.teamId === humanTeamId);
  if (config?.biome) {
    profile.biomesPlayed = Array.from(new Set([...(profile.biomesPlayed ?? []), config.biome]));
  }
  if (!friendly) {
    profile.totalKos += teamStat?.kos ?? 0;
    profile.totalDrownings += enemyDrownings;
    profile.totalSuperEffective += teamStat?.superEffectiveHits ?? 0;
    profile.totalDamage = (profile.totalDamage ?? 0) + Math.round(teamStat?.totalDamageDealt ?? 0);
    profile.totalCombos = (profile.totalCombos ?? 0) + (summary.combosTriggered ?? 0);
    if (summary.isDailyChallenge && won) profile.dailyWins = (profile.dailyWins ?? 0) + 1;
    profile.weaponsUsed = Array.from(new Set([...(profile.weaponsUsed ?? []), ...weaponsThisMatch]));

    // Update per-creature mastery progress (only the Poké-Worms on the player's team)
    // Aggregate by skin only AFTER filtering by team. Mirror matches share skinTelemetry.
    const mastery = { ...profile.creatureMastery };
    for (const id of new Set(humanWorms.map(w => w.skinId))) {
      const members = humanWorms.filter(w => w.skinId === id);
      const prev = mastery[id] ?? { matches: 0, kos: 0, damage: 0 };
      mastery[id] = {
        matches: prev.matches + 1,
        kos: prev.kos + members.reduce((sum, w) => sum + w.kos, 0),
        damage: prev.damage + members.reduce((sum, w) => sum + Math.round(w.damageDealt), 0),
        wins: (prev.wins ?? 0) + (won ? 1 : 0),
        bestShot: Math.max(prev.bestShot ?? 0, ...members.map(w => Math.round(w.bestShot))),
      };
    }
    profile.creatureMastery = mastery;
  }

  let streakTicket = 0;
  const xpBreakdown: MatchProgressionReward['xpBreakdown'] = [];
  const award = (label: string, xp: number) => {
    if (xp > 0) xpBreakdown.push({ label, xp });
  };
  award(won ? 'Victoria' : 'Participación', won ? 110 : 45);
  if (!friendly) {
    award('Daño', Math.min(80, Math.round((teamStat?.totalDamageDealt ?? 0) * 0.2)));
    award('KO', (teamStat?.kos ?? 0) * 20);
    award('Combos de la partida', (summary.combosTriggered ?? 0) * 15);
    award('Jugadas de la partida', Math.min(250, summary.skillshotBonusXp ?? 0));
    if (summary.isDailyChallenge && won) award('Reto diario', 85);
    // Daily streak: +10 XP per day of streak (max 70) and a Capture Ticket on milestone days
    if (summary.isDailyChallenge && summary.dailyStreak && summary.dailyStreak > 0) {
      award(`Racha diaria · día ${summary.dailyStreak}`, Math.min(70, summary.dailyStreak * 10));
      if (STREAK_TICKET_DAYS.includes(summary.dailyStreak)) {
        profile.bonusTickets = Math.max(0, Math.floor(profile.bonusTickets ?? 0)) + 1;
        streakTicket = 1;
      }
    }
    if (summary.nemesisRevenge && summary.nemesisRevenge > 0) {
      award('Venganza contra tu Némesis', Math.min(2, summary.nemesisRevenge) * 40);
    }
  }
  const masteryUps: NonNullable<MatchProgressionReward['masteryUps']> = [];
  for (const [id, entry] of Object.entries(profile.creatureMastery ?? {})) {
    const { tier } = getMasteryTier(entry);
    const previous = MASTERY_RANK[tiersBefore.get(id) ?? 'none'];
    if (MASTERY_RANK[tier] <= previous) continue;
    const skinId = id as PokemonSkinId;
    masteryUps.push({ skinId, tier });
    // Cumulative milestones pay each rank once, even when skipping a tier.
    const cumulative = [0, 20, 60, 140];
    award('Maestría de ' + getSkinById(skinId).name, cumulative[MASTERY_RANK[tier]] - cumulative[previous]);
  }

  const unlockedSet = new Set(profile.unlockedAchievements);
  const newlyUnlockedAchievements: AchievementDef[] = [];

  const check = (id: string, condition: boolean) => {
    if (!condition || unlockedSet.has(id)) return;
    // A friendly only earns its own achievement: every other one would credit one player's feat to the device
    if (friendly && id !== 'hotseat') return;
    if (cpuPlayedForYou && id !== 'online_match') return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    unlockedSet.add(id);
    profile.unlockedAchievements.push(id);
    newlyUnlockedAchievements.push(def);
    award(def.title, def.xpReward);
  };

  const wt = summary.weaponTelemetry ?? {};
  // Per-player best shot: prefer the per-worm breakdown so a CPU's great shot never counts for you
  const humanBestShot = humanWorms.length > 0
    ? Math.max(0, ...humanWorms.map((w) => w.bestShot))
    : (summary.bestShot?.damage ?? 0);
  const humanTeamColor = config?.teams.find((t) => t.id === humanTeamId)?.color ?? teamStat?.color;
  const usedByHuman = (id: string) =>
    summary.teamWeaponUses ? (humanWeaponUses[id] ?? 0) > 0 : (wt[id as keyof typeof wt]?.uses ?? 0) > 0;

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
  const totalXp = () => xpBreakdown.reduce((sum, row) => sum + row.xp, 0);
  const res = grantTrainerXp(totalXp(), profile);

  // Totals, level and collection achievements depend on the post-XP profile
  const after = evaluateProfileAchievements(res.profile);
  for (const def of after.newlyUnlocked) {
    newlyUnlockedAchievements.push(def);
    award(def.title, def.xpReward);
  }

  const finalProfile = after.profile;
  const levelRewards = levelRewardsBetween(prevLevel, finalProfile.level);
  const newShinies = POKEMON_SKINS.filter((s) => !shiniesBefore.has(s.id) && isShinyUnlocked(finalProfile, s.id)).map(
    (s) => s.id,
  );

  return {
    xpEarned: totalXp(),
    xpBreakdown,
    leveledUp: finalProfile.level > prevLevel,
    newLevel: finalProfile.level,
    newlyUnlockedAchievements,
    // Diff against the start of the match so achievement-gifted Poké-Worms are reported too
    newlyUnlockedSkins: newlyAdded(skinsBefore, getUnlockedOfflineSkins(finalProfile)),
    levelRewards,
    newShinies,
    masteryUps,
    ticketsGained: Math.max(0, ticketsFromLevels(finalProfile.level) - ticketsBefore) + streakTicket,
    profile: finalProfile,
  };
}
