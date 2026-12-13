import type { BiomeId } from '../biomes';
import type { HeldItemId } from '../heldItems';
import type { PokemonSkinId } from '../pokemonSkins';
import type { WeaponId } from '../weapons';
import type { ControllerType, TimeOfDay } from '../../engine/types';

/**
 * Story mode data model. A level is plain data: hand-made terrain, spawns, props, objectives,
 * scripted twists ("Gloomworm changes the rules") and star conditions. The engine's StoryRuntime
 * reads it; nothing here depends on the DOM, so tests and the engine share it.
 */

export type StoryLevelId = string;
export type StoryChapterId = number;

/** Hand-made terrain. Every coordinate is in world units (2400 × 1100, water at 980). */
export interface StoryTerrainDef {
  /** Solid ground masses: a surface polyline (smoothed) filled down to the sea bed. */
  islands: {
    points: readonly (readonly [number, number])[];
    /** Width of the sloped shore added at both ends (default 110). */
    shore?: number;
  }[];
  /** Floating slabs (earth unless `rock`). */
  platforms?: readonly { x: number; y: number; w: number; h: number; rock?: boolean }[];
  /** Indestructible rock blobs (pillars, anchors under key props). */
  rocks?: readonly { x: number; y: number; r: number }[];
  /** Carved hollows (overhangs, small caves). */
  hollows?: readonly { x: number; y: number; r: number }[];
}

export type StoryPropKind = 'cage' | 'effigy' | 'sprout';

export interface StoryPropDef {
  id: string;
  kind: StoryPropKind;
  x: number;
  /** Hidden props (a boss's sprouts) appear later through an `activate_props` twist. */
  hidden?: boolean;
  hp?: number;
}

export interface StoryMemberDef {
  skinId: PokemonSkinId;
  name?: string;
  x: number;
  heldItem?: HeldItemId;
  /** Max HP multiplier (escorts at 0.7, a boss at 3). */
  hpMul?: number;
  boss?: boolean;
}

export interface StoryCaptiveDef extends StoryMemberDef {
  /** Prop id of the cage that holds this ally. */
  cageId: string;
  /** Joins the chapter roster when freed and alive at the end of a won level. */
  joinsRoster: boolean;
}

export interface StoryEnemyTeamDef {
  name: string;
  color: string;
  controller: ControllerType;
  members: readonly StoryMemberDef[];
  /** Exact enemy arsenal (every other weapon at 0). Omitted = the normal arsenal. */
  ammo?: Partial<Record<WeaponId, number>>;
}

export type StoryObjectiveDef =
  | { kind: 'eliminate' }
  | { kind: 'free_captives' }
  | { kind: 'destroy_effigies' }
  | { kind: 'defeat_boss' };

export type StoryStarDef =
  | { kind: 'free_all_by_round'; round: number }
  | { kind: 'min_hp'; hp: number }
  | { kind: 'grab_crate' }
  | { kind: 'win_by_round'; round: number }
  | { kind: 'rescue_all' }
  | { kind: 'max_shots'; shots: number }
  | { kind: 'multi_break' }
  | { kind: 'drown_enemies'; count: number }
  | { kind: 'no_losses' }
  | { kind: 'boss_heal_under'; hp: number };

export type StoryTwistTrigger =
  | { round: number }
  | { effigiesBroken: number }
  | { cagesBroken: number }
  | { bossPhase: 2 | 3 };

export type StoryTwistAction =
  | { kind: 'say'; text: string }
  | { kind: 'banner'; text: string; color?: string }
  | { kind: 'wind'; value: number }
  | { kind: 'wild_wind' }
  | { kind: 'water_rise'; perRound: number; maxLevel: number }
  | { kind: 'mines_near_player'; count: number }
  | { kind: 'boss_relocate'; x: number }
  | { kind: 'activate_props'; ids: readonly string[] };

export interface StoryTwistDef {
  trigger: StoryTwistTrigger;
  actions: readonly StoryTwistAction[];
}

export interface StoryBossDef {
  name: string;
  /** HP ratio thresholds for phases 2 and 3. */
  phase2At: number;
  phase3At: number;
  /** Phase 1: only super-effective hits get through. */
  shieldLabel: string;
  sproutHeal: number;
}

export type StoryLevelReward = 'none' | 'heal_team' | 'recruit_boss';

export interface StoryLevelDef {
  id: StoryLevelId;
  chapter: StoryChapterId;
  /** "1-3A" style label shown on the map. */
  code: string;
  title: string;
  /** One line under the title on the map and the rules card. */
  tagline: string;
  branch?: 'hard' | 'easy';
  biome: BiomeId;
  timeOfDay: TimeOfDay;
  seed: number;
  turnTime: number;
  /** Puzzle levels: aiming has no clock (like free practice). */
  untimed?: boolean;
  terrain: StoryTerrainDef;
  /** X of each chapter-roster worm, in roster order (extra roster worms reuse the last ones). */
  playerSpawns: readonly number[];
  captives?: readonly StoryCaptiveDef[];
  enemies?: StoryEnemyTeamDef;
  /** Exact player ammo (every other weapon at 0). Omitted = the normal arsenal. */
  playerAmmo?: Partial<Record<WeaponId, number>>;
  props?: readonly StoryPropDef[];
  /** A golden crate resting on the map from the start. */
  goldCrate?: { x: number; weaponId: WeaponId };
  /** Wind locked from the first turn (puzzles start calm). */
  initialWind?: number;
  objectives: readonly StoryObjectiveDef[];
  /** Losing every captive is a defeat (rescue levels). */
  defeatIfCaptivesLost?: boolean;
  twists?: readonly StoryTwistDef[];
  /** Stars 2 and 3 (star 1 is always "complete the level"). */
  stars: readonly [StoryStarDef, StoryStarDef];
  boss?: StoryBossDef;
  reward: StoryLevelReward;
  /** Gloomworm's two lines on the rules card. */
  intro: readonly string[];
  /** Offered after two defeats in a row. */
  hint: string;
  /** Gloomworm's line on the result screen when you win. */
  outro: string;
}

export type StoryBetId = 'thick_shell' | 'wild_wind' | 'one_less';

export interface StoryBetDef {
  id: StoryBetId;
  label: string;
  description: string;
  tokens: number;
}

/** What the engine receives inside MatchConfig.story. */
export interface StoryMatchConfig {
  levelId: StoryLevelId;
  bets: StoryBetId[];
  relaxed: boolean;
  /** Player-team members that come from the chapter roster (the rest are the level's captives). */
  rosterCount: number;
  /** Starting HP fraction per roster member (wounded worms start low). */
  rosterHpFrac: number[];
}

export interface StoryRosterMember {
  skinId: PokemonSkinId;
  name: string;
  hpFrac: number;
  wounded: boolean;
  heldItem?: HeldItemId;
}

export interface StoryObjectiveHud {
  label: string;
  done: boolean;
  progress?: string;
}

export interface StoryHud {
  levelCode: string;
  title: string;
  objectives: StoryObjectiveHud[];
  /** Short warnings: rising water, wind lock, shots left. */
  alerts: string[];
  boss?: { name: string; hp: number; maxHp: number; phase: number; shield: boolean; shieldLabel: string };
  version: number;
}

export interface StoryLevelResult {
  levelId: StoryLevelId;
  outcome: 'victory' | 'defeat';
  defeatReason?: string;
  /** [complete, star 2, star 3]. */
  stars: [boolean, boolean, boolean];
  rounds: number;
  shots: number;
  /** Every player-team worm at the end, in config order. */
  playerWorms: { skinId: PokemonSkinId; name: string; hpFrac: number; alive: boolean; fromRoster: boolean; joinsRoster: boolean; freed: boolean }[];
}
