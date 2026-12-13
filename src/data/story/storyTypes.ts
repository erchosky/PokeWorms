import type { BiomeId } from '../biomes';
import type { HeldItemId } from '../heldItems';
import type { PokemonSkinId } from '../pokemonSkins';
import type { ElementType } from '../typeChart';
import type { WeaponId } from '../weapons';
import type { WeatherId } from '../weather';
import type { ControllerType, CrateKind, TimeOfDay } from '../../engine/types';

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
  /** Floating slabs (earth unless `rock` or `ice`). */
  platforms?: readonly { x: number; y: number; w: number; h: number; rock?: boolean; ice?: boolean }[];
  /** Indestructible rock blobs (pillars, anchors under key props). */
  rocks?: readonly { x: number; y: number; r: number }[];
  /** Carved hollows (overhangs, small caves). */
  hollows?: readonly { x: number; y: number; r: number }[];
}

/**
 * cage: holds an ally · effigy / bellows: destroy them · sprout: heals the boss · flag: reach it ·
 * candle: light it with Fire · bell: ring it in order · lever: hit it to trigger a twist ·
 * portal: carries any worm to its pair · bomb: blows up when hit or when its timer runs out ·
 * zone: hold it with your worms at the end of the round.
 */
export type StoryPropKind =
  | 'cage'
  | 'effigy'
  | 'sprout'
  | 'flag'
  | 'candle'
  | 'bell'
  | 'lever'
  | 'bellows'
  | 'portal'
  | 'bomb'
  | 'zone'
  /** Enemy turret: marks your nearest worm and fires there at the end of the round. */
  | 'turret'
  /** Healing spring: heals every worm standing in it at the end of the round. */
  | 'spring';

export interface StoryPropDef {
  id: string;
  kind: StoryPropKind;
  x: number;
  /** Search the surface from this height (props on tower floors / floating slabs). */
  fromY?: number;
  /** Hidden props (a boss's sprouts) appear later through an `activate_props` twist. */
  hidden?: boolean;
  hp?: number;
  /** Bells: position in the melody (1 = first). */
  order?: number;
  /** Flags: small label shown above it ("Faro", "Mural 2"...). */
  label?: string;
  /** Portals: id of the portal it leads to. */
  pair?: string;
  /** Bombs: rounds before it blows up on its own. */
  timer?: number;
}

export interface StoryMemberDef {
  skinId: PokemonSkinId;
  name?: string;
  x: number;
  /** Search the surface from this height (spawns on tower floors / floating slabs). */
  fromY?: number;
  heldItem?: HeldItemId;
  /** Max HP multiplier (escorts at 0.7, a boss at 3). */
  hpMul?: number;
  boss?: boolean;
  /** Reinforcement: waits off the map until a `wake` twist with this group. */
  dormant?: string;
}

export interface StoryCaptiveDef extends StoryMemberDef {
  /** Prop id of the cage that holds this ally (omit for a free guest that fights with you). */
  cageId?: string;
  /** Escort target: losing it loses the level. */
  vip?: boolean;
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
  /** Mirror room: the members take the skins of your own team ("Reflejo de …"). */
  mirror?: boolean;
}

export type StoryObjectiveDef =
  | { kind: 'eliminate' }
  | { kind: 'free_captives' }
  | { kind: 'destroy_effigies' }
  | { kind: 'defeat_boss' }
  /** Worms that touch a flag: a number, or every worm still standing. */
  | { kind: 'reach_flag'; count: number | 'all' }
  | { kind: 'visit_flags' }
  | { kind: 'light_candles' }
  | { kind: 'ring_bells' }
  | { kind: 'collect_crates'; count: number }
  | { kind: 'survive'; rounds: number }
  /** Hold the zone (only your worms inside) at the end of this many rounds. */
  | { kind: 'hold_zone'; rounds: number }
  /** The escorted worm reaches a flag. */
  | { kind: 'escort' }
  /** Fill the applause meter: damage, super-effective hits, KOs, ring-outs and combos. */
  | { kind: 'hype'; amount: number }
  | { kind: 'destroy_kind'; prop: StoryPropKind; label: string };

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
  | { kind: 'boss_heal_under'; hp: number }
  | { kind: 'all_reach' }
  | { kind: 'collect_all' }
  | { kind: 'eruption_kos'; count: number }
  | { kind: 'props_before_round'; prop: StoryPropKind; round: number }
  | { kind: 'candles_by_round'; round: number }
  | { kind: 'no_wrong_bell' }
  | { kind: 'no_friendly_fire' }
  | { kind: 'pull_levers'; count: number }
  | { kind: 'recover_weapons'; count: number }
  | { kind: 'combo' }
  | { kind: 'bomb_kos'; count: number }
  | { kind: 'vip_hp'; hp: number }
  | { kind: 'no_gas_damage' }
  | { kind: 'hype'; amount: number };

export type StoryTwistTrigger =
  | { round: number }
  | { effigiesBroken: number }
  | { cagesBroken: number }
  | { bossPhase: 2 | 3 }
  | { leverPulled: string }
  | { flagsReached: number }
  | { candlesLit: number }
  | { armorBroken: true }
  /** The applause meter reaches this value. */
  | { hype: number };

export type EruptionStyle = 'lava' | 'rock' | 'burrow';

export type StoryTwistAction =
  | { kind: 'say'; text: string }
  | { kind: 'banner'; text: string; color?: string }
  | { kind: 'wind'; value: number }
  | { kind: 'wild_wind' }
  /** Wind follows this list round after round; the HUD announces the next one (and lies once). */
  | { kind: 'wind_cycle'; values: readonly number[]; lieAtRound?: number }
  | { kind: 'water_rise'; perRound: number; maxLevel: number }
  /** Toxic gas that rises every round and hurts whoever is under it at the end of the round. */
  | { kind: 'gas_rise'; perRound: number; maxLevel: number; damage: number; startLevel?: number }
  /** High and low tide alternate every round. */
  | { kind: 'tide'; amplitude: number; startHigh?: boolean }
  | { kind: 'mines_near_player'; count: number }
  | { kind: 'boss_relocate'; x: number }
  /** The boss jumps to the next spot every round (the following one is marked). */
  | { kind: 'boss_hop'; spots: readonly number[] }
  /** Every round the boss swaps places with one of your worms. */
  | { kind: 'boss_swap' }
  | { kind: 'activate_props'; ids: readonly string[] }
  /** Marks spots that blow up at the end of the round (lava, falling rocks, a burrowing boss). */
  | { kind: 'eruptions'; count: number; radius: number; damage: number; style: EruptionStyle; nearPlayer: boolean }
  | { kind: 'stop_eruptions' }
  /** Terrain blasts at the end of the round (floors, ramps, ceilings). */
  | { kind: 'collapse'; points: readonly { x: number; y: number; r: number }[]; damage?: number }
  | { kind: 'bridge'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'damage_all'; amount: number; text: string }
  | { kind: 'confiscate'; weapons: readonly WeaponId[] }
  | { kind: 'give_enemy'; weapon: WeaponId; count: number }
  | { kind: 'unlight'; count: number }
  | { kind: 'wake'; group: string }
  | { kind: 'darkness'; radius: number }
  /** Worms feel this fraction of gravity (weightless rooms); 1 restores it. */
  | { kind: 'gravity'; scale: number }
  /** The map's edges crumble inward every round. */
  | { kind: 'erode'; perRound: number }
  /** Every `every` rounds every worm is teleported to a random spot. */
  | { kind: 'glitch'; every: number }
  /** Every turn lasts at most this many seconds (0 restores the level's time). */
  | { kind: 'turn_time'; seconds: number }
  /** Every worm on the map is set to this HP (capped at its max). */
  | { kind: 'set_hp_all'; hp: number }
  /** A zone, spring or flag moves to another spot. */
  | { kind: 'move_prop'; id: string; x: number; fromY?: number }
  /** The audience drops a crate next to one of your worms. */
  | { kind: 'gift_crate'; crate: CrateKind; weaponId?: WeaponId }
  /** Every round your arsenal is replaced by `count` random weapons (plus Cola Férrea). */
  | { kind: 'roulette'; count: number }
  /** Every `every` rounds Gloomworm steals your most used weapon and hides it in a crate. */
  | { kind: 'steal_weapons'; every: number }
  /** Your mirror copies swap places with you. */
  | { kind: 'swap_mirror' }
  /** An enemy changes sides and joins your team. */
  | { kind: 'defect'; count: number };

export interface StoryTwistDef {
  trigger: StoryTwistTrigger;
  actions: readonly StoryTwistAction[];
  /** Only fires while at least one prop of this kind still stands (forge bellows). */
  onlyIfAlive?: StoryPropKind;
}

export interface StoryBossDef {
  name: string;
  /** HP ratio thresholds for phases 2 and 3. */
  phase2At: number;
  phase3At: number;
  /** Phase 1: only super-effective hits get through (the chapter 1 guardian). */
  shield?: boolean;
  shieldLabel: string;
  /** Armour points that only these attack types chip away; the boss takes no damage meanwhile. */
  armor?: { hp: number; types: readonly ElementType[] };
  /** Untouchable until the applause meter reaches this value ("the audience is not with you yet"). */
  hypeGate?: number;
  sproutHeal: number;
}

export type StoryLevelReward =
  | 'none'
  | 'heal_team'
  | 'recruit_boss'
  | { item: HeldItemId; label: string };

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
  weather?: WeatherId;
  seed: number;
  turnTime: number;
  /** Puzzle levels: aiming has no clock (like free practice). */
  untimed?: boolean;
  terrain: StoryTerrainDef;
  /** X of each chapter-roster worm, in roster order (extra roster worms reuse the last ones). */
  playerSpawns: readonly number[];
  /** Search height for the roster spawns (tower floors). */
  playerFromY?: number;
  captives?: readonly StoryCaptiveDef[];
  enemies?: StoryEnemyTeamDef;
  /** Exact player ammo (every other weapon at 0). Omitted = the normal arsenal. */
  playerAmmo?: Partial<Record<WeaponId, number>>;
  /** Weapons Gloomworm confiscates from you for the whole level. */
  playerBanned?: readonly WeaponId[];
  /** Running out of the limited arsenal loses the level (shooting puzzles). */
  defeatOnNoAmmo?: boolean;
  props?: readonly StoryPropDef[];
  /** A golden crate resting on the map from the start. */
  goldCrate?: { x: number; weaponId: WeaponId };
  /** Crates placed on the map from the start (collect objectives). */
  crates?: readonly { x: number; kind: CrateKind; weaponId?: WeaponId }[];
  /** Wind locked from the first turn (puzzles start calm). */
  initialWind?: number;
  /** Only your worms and lit candles light the room. */
  darkness?: number;
  /** Weightless room from the first turn (fraction of normal gravity for worms). */
  gravity?: number;
  /** Only this many of your worms take part (duels). */
  squadLimit?: number;
  /** Every turn lasts at most this many seconds from the start. */
  turnTimeCap?: number;
  /** Losing after this many rounds. */
  roundLimit?: number;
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
  /** What Gloomworm remembers of you (said when the level starts; see storyMemory.ts). */
  memoryLine?: string;
  /** Effects of forks chosen in earlier chapters (see storyMemory.ts). */
  consequences?: StoryConsequence[];
}

/** A fork chosen in an earlier chapter coming back in this level. */
export interface StoryConsequence {
  /** Fork that caused it ("1-3A"). */
  from: StoryLevelId;
  /** Shown on the rules card and said by Gloomworm when the level starts. */
  text: string;
  /** Enemies start with this share of their HP (0.85 = 15 % less). */
  enemyHpMul?: number;
  /** Extra HP share for every roster worm at the start (capped at full). */
  playerHeal?: number;
  /** Extra shots for your team. */
  bonusAmmo?: Partial<Record<WeaponId, number>>;
  /** A first-aid crate next to your first worm. */
  medkit?: boolean;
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
  boss?: {
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    shield: boolean;
    shieldLabel: string;
    armor?: { hp: number; max: number };
  };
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
  /** Fossils dug out during the level (ids from storyFossils.ts), win or lose. */
  fossilsFound?: string[];
  /** Every player-team worm at the end, in config order. */
  playerWorms: { skinId: PokemonSkinId; name: string; hpFrac: number; alive: boolean; fromRoster: boolean; joinsRoster: boolean; freed: boolean }[];
}
