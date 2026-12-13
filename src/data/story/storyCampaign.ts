import { getSkinById, type PokemonSkinId } from '../pokemonSkins';
import type { MatchConfig, TeamConfig } from '../../engine/types';
import type {
  StoryBetDef,
  StoryBetId,
  StoryChapterId,
  StoryLevelDef,
  StoryLevelId,
  StoryMatchConfig,
  StoryRosterMember,
} from './storyTypes';

/** A node of the chapter map: one level, or a fork between a hard and an easy one. */
export type StoryMapStep = { level: StoryLevelId } | { fork: readonly [StoryLevelId, StoryLevelId] };

export type StoryActId = 1 | 2 | 3 | 4;

export interface StoryActDef {
  id: StoryActId;
  roman: string;
  title: string;
  subtitle: string;
  /** First chapter of this act (beating chapter `from - 1` reveals the act). */
  from: StoryChapterId;
  to: StoryChapterId;
  accent: string;
}

export const STORY_ACTS: readonly StoryActDef[] = [
  { id: 1, roman: 'I', title: 'El Juego de Gloomworm', subtitle: 'Jaulas, trampas y resaca en Kanto', from: 1, to: 6, accent: '#a3e635' },
  { id: 2, roman: 'II', title: 'El Coleccionista', subtitle: 'Gas tóxico, embargos y vitrinas PSA 10', from: 7, to: 10, accent: '#f59e0b' },
  { id: 3, roman: 'III', title: 'La Arquitecta', subtitle: 'Fragmentos rotos, glitches y sobrecostes', from: 11, to: 15, accent: '#22d3ee' },
  { id: 4, roman: 'IV', title: 'El Gran Plató', subtitle: 'Telebasura en directo y camerino VIP', from: 16, to: 20, accent: '#ec4899' },
];

export function storyActForChapter(chapterId: StoryChapterId): StoryActDef {
  return STORY_ACTS.find((a) => chapterId >= a.from && chapterId <= a.to) ?? STORY_ACTS[0];
}

/** Static boss skin per chapter (keeps menu/UI synchronous without loading all 120 levels). */
export const CHAPTER_BOSS_SKINS: Readonly<Record<StoryChapterId, PokemonSkinId>> = {
  1: 'torterworm',
  2: 'gyaraworm',
  3: 'incineworm',
  4: 'gengworm',
  5: 'tyranworm',
  6: 'gloomworm',
  7: 'togeworm',
  8: 'greniworm',
  9: 'dragoworm',
  10: 'mewtworm',
  11: 'flygaworm',
  12: 'mimiworm',
  13: 'snorworm',
  14: 'cerulworm',
  15: 'metaworm',
  16: 'alakaworm',
  17: 'zapworm',
  18: 'lucaworm',
  19: 'jigglyworm',
  20: 'sylveworm',
};

export interface StoryChapterDef {
  id: StoryChapterId;
  title: string;
  subtitle: string;
  biomeLabel: string;
  /** Built and playable (chapter 6, the finale, is only designed). */
  playable: boolean;
  steps: readonly StoryMapStep[];
  /** Team at the start of a run; the guardians beaten in earlier chapters join it. */
  startingRoster: readonly StoryRosterMember[];
  /** Largest team you take into this chapter. */
  rosterCap: number;
}

const STARTERS: readonly StoryRosterMember[] = [
  { skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false },
  { skinId: 'blastworm', name: 'Blastworm', hpFrac: 1, wounded: false },
  { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, wounded: false },
];

export const STORY_CHAPTERS: readonly StoryChapterDef[] = [
  {
    id: 1,
    title: 'Despertar',
    subtitle: 'Jaulas sin ITV y grifo abierto',
    biomeLabel: 'Pradera Kanto',
    playable: true,
    steps: [{ level: '1-1' }, { level: '1-2' }, { fork: ['1-3A', '1-3B'] }, { level: '1-4' }, { level: '1-5' }],
    startingRoster: [{ skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false }],
    rosterCap: 5,
  },
  {
    id: 2,
    title: 'La marea',
    subtitle: 'Mareas sin socorrista y viento trol',
    biomeLabel: 'Islas Espuma',
    playable: true,
    steps: [{ level: '2-1' }, { level: '2-2' }, { fork: ['2-3A', '2-3B'] }, { level: '2-4' }, { level: '2-5' }],
    startingRoster: STARTERS,
    rosterCap: 4,
  },
  {
    id: 3,
    title: 'Erupción',
    subtitle: 'Grietas con aviso y caldera sin ITV',
    biomeLabel: 'Volcán Canela',
    playable: true,
    steps: [{ level: '3-1' }, { level: '3-2' }, { fork: ['3-3A', '3-3B'] }, { level: '3-4' }, { level: '3-5' }],
    startingRoster: STARTERS,
    rosterCap: 5,
  },
  {
    id: 4,
    title: 'Oscuridad',
    subtitle: 'Luz cortada por impago y okupas',
    biomeLabel: 'Torre Lavanda',
    playable: true,
    steps: [{ level: '4-1' }, { level: '4-2' }, { fork: ['4-3A', '4-3B'] }, { level: '4-4' }, { level: '4-5' }],
    startingRoster: STARTERS,
    rosterCap: 5,
  },
  {
    id: 5,
    title: 'Mecanismos',
    subtitle: 'Palancas trucadas, robos y derrumbes',
    biomeLabel: 'Ruinas Viridian',
    playable: true,
    steps: [{ level: '5-1' }, { level: '5-2' }, { fork: ['5-3A', '5-3B'] }, { level: '5-4' }, { level: '5-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 6,
    title: 'Fin del juego',
    subtitle: 'Portales, petardos y Gloomworm al trapo',
    biomeLabel: 'Cueva Celeste',
    playable: true,
    steps: [{ level: '6-1' }, { level: '6-2' }, { fork: ['6-3A', '6-3B'] }, { level: '6-4' }, { level: '6-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 7,
    title: 'La huida',
    subtitle: 'Tufo tóxico y embargo de Hacienda',
    biomeLabel: 'Pradera Marchita',
    playable: true,
    steps: [{ level: '7-1' }, { level: '7-2' }, { fork: ['7-3A', '7-3B'] }, { level: '7-4' }, { level: '7-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 8,
    title: 'El archipiélago',
    subtitle: 'Portales, fardos e islas a la deriva',
    biomeLabel: 'Islas a la Deriva',
    playable: true,
    steps: [{ level: '8-1' }, { level: '8-2' }, { fork: ['8-3A', '8-3B'] }, { level: '8-4' }, { level: '8-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 9,
    title: 'Fuego y hielo',
    subtitle: 'Volcán helado, grietas y Correos Exprés',
    biomeLabel: 'Volcán Helado',
    playable: true,
    steps: [{ level: '9-1' }, { level: '9-2' }, { fork: ['9-3A', '9-3B'] }, { level: '9-4' }, { level: '9-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 10,
    title: 'El Coleccionista',
    subtitle: 'Vitrinas PSA 10 y todas las trampas',
    biomeLabel: 'Cumbre del Tablero',
    playable: true,
    steps: [{ level: '10-1' }, { level: '10-2' }, { fork: ['10-3A', '10-3B'] }, { level: '10-4' }, { level: '10-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 11,
    title: 'Sin peso',
    subtitle: 'Gravedad de chiste y vuelos a Cuenca',
    biomeLabel: 'Fragmento Ingrávido',
    playable: true,
    steps: [{ level: '11-1' }, { level: '11-2' }, { fork: ['11-3A', '11-3B'] }, { level: '11-4' }, { level: '11-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 12,
    title: 'Error de lectura',
    subtitle: 'Lagazos del SEPE y tragaperras de armas',
    biomeLabel: 'Fragmento Glitch',
    playable: true,
    steps: [{ level: '12-1' }, { level: '12-2' }, { fork: ['12-3A', '12-3B'] }, { level: '12-4' }, { level: '12-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 13,
    title: 'Asedio',
    subtitle: 'Torretas-radar de la DGT y spa público',
    biomeLabel: 'Fragmento Fortaleza',
    playable: true,
    steps: [{ level: '13-1' }, { level: '13-2' }, { fork: ['13-3A', '13-3B'] }, { level: '13-4' }, { level: '13-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 14,
    title: 'Desmoronamiento',
    subtitle: 'Edificio sin ITE cayéndose por los lados',
    biomeLabel: 'Fragmento que se Deshace',
    playable: true,
    steps: [{ level: '14-1' }, { level: '14-2' }, { fork: ['14-3A', '14-3B'] }, { level: '14-4' }, { level: '14-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 15,
    title: 'Planos',
    subtitle: 'Sobrecoste de obra y cierre definitivo',
    biomeLabel: 'Taller de la Arquitecta',
    playable: true,
    steps: [{ level: '15-1' }, { level: '15-2' }, { fork: ['15-3A', '15-3B'] }, { level: '15-4' }, { level: '15-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 16,
    title: 'Audiciones',
    subtitle: 'Telebasura en directo y aplausómetro',
    biomeLabel: 'Plató de Audiciones',
    playable: true,
    steps: [{ level: '16-1' }, { level: '16-2' }, { fork: ['16-3A', '16-3B'] }, { level: '16-4' }, { level: '16-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 17,
    title: 'La Gran Carrera',
    subtitle: 'Grand Prix sin antidoping ni freno',
    biomeLabel: 'Circuito del Plató',
    playable: true,
    steps: [{ level: '17-1' }, { level: '17-2' }, { fork: ['17-3A', '17-3B'] }, { level: '17-4' }, { level: '17-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 18,
    title: 'Uno contra uno',
    subtitle: 'Duelos de madrugada y equipo contado',
    biomeLabel: 'Plató de Duelos',
    playable: true,
    steps: [{ level: '18-1' }, { level: '18-2' }, { fork: ['18-3A', '18-3B'] }, { level: '18-4' }, { level: '18-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 19,
    title: 'En directo',
    subtitle: 'Focos nerviosos, sponsors turbios y humo',
    biomeLabel: 'Plató de Prime Time',
    playable: true,
    steps: [{ level: '19-1' }, { level: '19-2' }, { fork: ['19-3A', '19-3B'] }, { level: '19-4' }, { level: '19-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
  {
    id: 20,
    title: 'La Gran Final',
    subtitle: 'Camerino VIP, guionazos y cierre de gala',
    biomeLabel: 'Gran Final del Plató',
    playable: true,
    steps: [{ level: '20-1' }, { level: '20-2' }, { fork: ['20-3A', '20-3B'] }, { level: '20-4' }, { level: '20-5' }],
    startingRoster: STARTERS,
    rosterCap: 6,
  },
];

/** Last chapter of the story: beating its boss breaks the board. */
export const FINAL_CHAPTER = 20;

/**
 * Level data lives in its own chunk (./storyLevels: twenty hand-made chapters) so it never weighs
 * on the first paint. Everything that plays or draws a level awaits loadStoryLevels() first: the
 * story screen, its actions and the tests. Chapter metadata above stays available synchronously.
 */
const LEVELS = new Map<StoryLevelId, StoryLevelDef>();
let loading: Promise<void> | null = null;

/** Called by ./storyLevels when its chunk evaluates. */
export function registerStoryLevels(levels: readonly StoryLevelDef[]): void {
  for (const level of levels) LEVELS.set(level.id, level);
}

export function storyLevelsLoaded(): boolean {
  return LEVELS.size > 0;
}

/** Fetches (once) and registers every story level. */
export function loadStoryLevels(): Promise<void> {
  if (storyLevelsLoaded()) return Promise.resolve();
  loading ??= import('./storyLevels').then(
    () => undefined,
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** The guardian a chapter's boss level recruits (its skin), if any. */
export function chapterBossSkin(chapterId: StoryChapterId): PokemonSkinId | undefined {
  for (const l of LEVELS.values()) {
    if (l.chapter === chapterId && l.reward === 'recruit_boss') return l.enemies?.members.find((m) => m.boss)?.skinId;
  }
  return CHAPTER_BOSS_SKINS[chapterId];
}

export function getStoryLevel(id: StoryLevelId): StoryLevelDef {
  const level = LEVELS.get(id);
  if (!level) throw new Error(storyLevelsLoaded() ? `Unknown story level ${id}` : `Story levels not loaded (${id})`);
  return level;
}

export function findStoryLevel(id: string | undefined): StoryLevelDef | undefined {
  return id ? LEVELS.get(id) : undefined;
}

export function getStoryChapter(id: StoryChapterId): StoryChapterDef | undefined {
  return STORY_CHAPTERS.find((c) => c.id === id);
}

/** Every level of a chapter in map order (both branches of a fork). */
export function chapterLevelIds(chapter: StoryChapterDef): StoryLevelId[] {
  return chapter.steps.flatMap((s) => ('level' in s ? [s.level] : [...s.fork]));
}

export const STORY_BETS: readonly StoryBetDef[] = [
  { id: 'thick_shell', label: 'Coraza gruesa', description: 'Enemigos dopaos (+30 % de vida, sin antidoping)', tokens: 1 },
  { id: 'wild_wind', label: 'Viento loco', description: 'Vendaval borrachuzo y aleatorio en cada turno', tokens: 1 },
  { id: 'one_less', label: 'Uno menos', description: 'Un gusano se pilla la baja: sales con uno menos', tokens: 2 },
];

/** Experience granted per Gloomworm token when a level with bets is won. */
export const TOKEN_XP = 40;

export const WOUNDED_HP_FRAC = 0.35;

export function availableBets(level: StoryLevelDef, roster: readonly StoryRosterMember[]): StoryBetDef[] {
  return STORY_BETS.filter((b) => {
    if (b.id === 'one_less') return roster.length >= 2 && !level.squadLimit;
    if (b.id === 'thick_shell') return Boolean(level.enemies);
    // Puzzle levels lock the wind on purpose: no "wild wind" bet there
    if (b.id === 'wild_wind') return level.initialWind === undefined;
    return true;
  });
}

export function betTokens(bets: readonly StoryBetId[]): number {
  return bets.reduce((sum, id) => sum + (STORY_BETS.find((b) => b.id === id)?.tokens ?? 0), 0);
}

export const STORY_PLAYER_TEAM_ID = 'story_player';
export const STORY_ENEMY_TEAM_ID = 'story_enemy';

/**
 * Builds the match for one story level. Player team: the chapter roster (minus one with the
 * "one less" bet) followed by the level's captives. Everything the engine needs to rebuild the
 * level deterministically travels inside the config.
 */
/**
 * Gloomworm's memory and the consequences of earlier forks come from the saves (storyMemory.ts):
 * the app registers that reader at start-up so this file stays free of save imports. Tests and the
 * simulator build configs without it.
 */
export type StoryContextProvider = (
  levelId: StoryLevelId,
  roster: readonly StoryRosterMember[],
) => Pick<StoryMatchConfig, 'memoryLine' | 'consequences'>;

let storyContextProvider: StoryContextProvider | null = null;

export function setStoryContextProvider(provider: StoryContextProvider | null): void {
  storyContextProvider = provider;
}

export function buildStoryMatchConfig(
  levelId: StoryLevelId,
  roster: readonly StoryRosterMember[],
  bets: readonly StoryBetId[],
  relaxed: boolean,
): MatchConfig {
  const level = getStoryLevel(levelId);
  const allowed = new Set(availableBets(level, roster).map((b) => b.id));
  const activeBets = bets.filter((b) => allowed.has(b));
  // Duels: only the first worms of the roster take part
  const squad = (activeBets.includes('one_less') ? roster.slice(0, -1) : [...roster]).slice(0, level.squadLimit ?? roster.length);

  const playerTeam: TeamConfig = {
    id: STORY_PLAYER_TEAM_ID,
    name: 'Tu equipo',
    color: '#EF4444',
    controller: 'human',
    members: [
      ...squad.map((m) => ({ name: m.name, skinId: m.skinId, heldItem: m.heldItem ?? 'none' })),
      ...(level.captives ?? []).map((c) => ({
        name: c.name ?? getSkinById(c.skinId).name,
        skinId: c.skinId,
        heldItem: c.heldItem ?? 'none',
      })),
    ],
  };
  const teams: TeamConfig[] = [playerTeam];
  if (level.enemies) {
    teams.push({
      id: STORY_ENEMY_TEAM_ID,
      name: level.enemies.name,
      color: level.enemies.color,
      controller: level.enemies.controller,
      // Mirror room: every enemy takes the skin of one of your worms
      members: level.enemies.members.map((m, i) => {
        const mirrored = level.enemies?.mirror && squad.length > 0 ? squad[i % squad.length] : undefined;
        const skinId = mirrored?.skinId ?? m.skinId;
        return {
          name: mirrored ? `Reflejo de ${mirrored.name}` : m.name ?? getSkinById(skinId).name,
          skinId,
          heldItem: mirrored?.heldItem ?? m.heldItem ?? 'none',
        };
      }),
    });
  }

  return {
    teams,
    biome: level.biome,
    topography: 'islands',
    seed: level.seed,
    turnTime: level.turnTime,
    suddenDeathTurn: 0,
    crateFrequency: 0,
    scheme: 'classic',
    legendaryEventEnabled: false,
    weatherEnabled: false,
    humanFirst: true,
    timeOfDay: level.timeOfDay,
    story: {
      levelId,
      bets: activeBets,
      relaxed,
      rosterCount: squad.length,
      rosterHpFrac: squad.map((m) => (m.wounded ? WOUNDED_HP_FRAC : Math.max(0.05, Math.min(1, m.hpFrac)))),
      ...(storyContextProvider?.(levelId, squad) ?? {}),
    },
  };
}
