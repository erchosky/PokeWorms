import '../../src/data/story/storyLevels';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/data/weapons';
import {
  buildStoryMatchConfig,
  chapterLevelIds,
  findStoryLevel,
  STORY_CHAPTERS,
} from '../../src/data/story/storyCampaign';
import type { StoryLevelDef, StoryRosterMember } from '../../src/data/story/storyTypes';
import { GameEngine } from '../../src/engine/GameEngine';
import { triggerExplosion } from '../../src/engine/game/combat';
import { groundSurfaceY } from '../../src/engine/story/StoryRuntime';
import { FIXED_DT, INITIAL_WATER_LEVEL, WORLD_WIDTH, WORM_HALF_H } from '../../src/engine/types';

/**
 * Whole-campaign audit: every level of every chapter is checked for broken references,
 * impossible objectives/stars and spawns or props that land in the water, inside the rock or
 * off the map. Chapter 1 has its own behaviour tests in storyMode.test.ts.
 */

const STARTERS: StoryRosterMember[] = [
  { skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false },
  { skinId: 'blastworm', name: 'Blastworm', hpFrac: 1, wounded: false },
  { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, wounded: false },
];

const levels: StoryLevelDef[] = STORY_CHAPTERS.flatMap((c) =>
  chapterLevelIds(c).map((id) => {
    const l = findStoryLevel(id);
    if (!l) throw new Error(`Chapter ${c.id} lists unknown level ${id}`);
    return l;
  }),
);

const FIRE_WEAPONS = new Set(WEAPONS.filter((w) => w.type === 'fire').map((w) => w.id));

/** Static problems of a level definition (empty = clean). */
function staticIssues(level: StoryLevelDef): string[] {
  const out: string[] = [];
  const props = level.props ?? [];
  const byId = new Map(props.map((p) => [p.id, p]));
  const count = (kind: string) => props.filter((p) => p.kind === kind).length;
  const twists = level.twists ?? [];
  const actions = twists.flatMap((t) => t.actions);
  const captives = level.captives ?? [];
  const members = level.enemies?.members ?? [];
  const playerWorms = Math.min(level.squadLimit ?? 99, STARTERS.length) + captives.length;

  if (byId.size !== props.length) out.push('duplicate prop ids');
  if (!level.code.startsWith(`${level.chapter}-`)) out.push(`code ${level.code} outside chapter ${level.chapter}`);
  if (level.intro.length !== 2) out.push('intro must have two lines');
  if (!level.hint.trim() || !level.outro.trim()) out.push('missing hint or outro');

  for (const c of captives) {
    if (c.cageId && byId.get(c.cageId)?.kind !== 'cage') out.push(`captive ${c.skinId} cage ${c.cageId} missing`);
  }
  const cagesUsed = captives.map((c) => c.cageId).filter(Boolean);
  if (new Set(cagesUsed).size !== cagesUsed.length) out.push('two captives share a cage');
  for (const p of props) {
    if (p.kind === 'portal') {
      const pair = p.pair ? byId.get(p.pair) : undefined;
      if (!pair || pair.kind !== 'portal') out.push(`portal ${p.id} pair ${p.pair} missing`);
    }
    if (p.kind === 'cage' && !captives.some((c) => c.cageId === p.id)) out.push(`empty cage ${p.id}`);
  }
  const bells = props.filter((p) => p.kind === 'bell').map((p) => p.order ?? 0).sort((a, b) => a - b);
  if (bells.some((o, i) => o !== i + 1)) out.push(`bell orders ${bells.join(',')} not 1..n`);

  for (const a of actions) {
    if (a.kind === 'activate_props') for (const id of a.ids) if (!byId.has(id)) out.push(`activate_props unknown ${id}`);
    if (a.kind === 'move_prop' && !byId.has(a.id)) out.push(`move_prop unknown ${a.id}`);
    if (a.kind === 'wake' && !members.some((m) => m.dormant === a.group)) out.push(`wake unknown group ${a.group}`);
    if ((a.kind === 'boss_relocate' || a.kind === 'boss_hop' || a.kind === 'boss_swap') && !members.some((m) => m.boss)) {
      out.push(`${a.kind} without a boss`);
    }
    if (a.kind === 'swap_mirror' && !level.enemies?.mirror) out.push('swap_mirror without a mirror team');
    if (a.kind === 'defect' && !level.enemies) out.push('defect without enemies');
  }
  for (const m of members) {
    if (m.dormant && !actions.some((a) => a.kind === 'wake' && a.group === m.dormant)) out.push(`dormant group ${m.dormant} never wakes`);
  }
  const hiddenIds = props.filter((p) => p.hidden).map((p) => p.id);
  for (const id of hiddenIds) {
    if (!actions.some((a) => a.kind === 'activate_props' && a.ids.includes(id))) out.push(`hidden prop ${id} never activates`);
  }

  for (const t of twists) {
    const tr = t.trigger;
    if ('effigiesBroken' in tr && tr.effigiesBroken > count('effigy')) out.push(`trigger effigiesBroken ${tr.effigiesBroken} > effigies`);
    if ('cagesBroken' in tr && tr.cagesBroken > count('cage')) out.push(`trigger cagesBroken ${tr.cagesBroken} > cages`);
    if ('bossPhase' in tr && !level.boss) out.push('bossPhase trigger without boss');
    if ('leverPulled' in tr && byId.get(tr.leverPulled)?.kind !== 'lever') out.push(`trigger lever ${tr.leverPulled} missing`);
    if ('flagsReached' in tr && tr.flagsReached > count('flag')) out.push(`trigger flagsReached ${tr.flagsReached} > flags`);
    if ('candlesLit' in tr && tr.candlesLit > count('candle')) out.push(`trigger candlesLit ${tr.candlesLit} > candles`);
    if ('armorBroken' in tr && !level.boss?.armor) out.push('armorBroken trigger without armour');
    if (t.onlyIfAlive && count(t.onlyIfAlive) === 0) out.push(`onlyIfAlive ${t.onlyIfAlive} without props`);
  }

  const ammo = level.playerAmmo;
  const has = (w: string) => !ammo || (ammo as Record<string, number>)[w] > 0;
  const hasFire = [...FIRE_WEAPONS].some((w) => has(w) && !(level.playerBanned ?? []).includes(w));
  const crateTotal = (level.crates ?? []).filter((c) => c.kind !== 'trap').length;
  const gifts = actions.filter((a) => a.kind === 'gift_crate').length;

  for (const o of level.objectives) {
    switch (o.kind) {
      case 'eliminate':
        if (!members.length) out.push('eliminate without enemies');
        break;
      case 'free_captives':
        if (!captives.some((c) => c.cageId)) out.push('free_captives without caged captives');
        break;
      case 'destroy_effigies':
        if (!count('effigy')) out.push('destroy_effigies without effigies');
        break;
      case 'destroy_kind':
        if (!count(o.prop)) out.push(`destroy_kind ${o.prop} without props`);
        break;
      case 'defeat_boss':
        if (!members.some((m) => m.boss) || !level.boss) out.push('defeat_boss without boss');
        break;
      case 'reach_flag':
        if (!count('flag')) out.push('reach_flag without flags');
        if (typeof o.count === 'number' && o.count > playerWorms) out.push(`reach_flag ${o.count} > worms ${playerWorms}`);
        break;
      case 'visit_flags':
        if (!count('flag')) out.push('visit_flags without flags');
        break;
      case 'light_candles':
        if (!count('candle')) out.push('light_candles without candles');
        if (!hasFire) out.push('light_candles without a fire weapon');
        break;
      case 'ring_bells':
        if (!count('bell')) out.push('ring_bells without bells');
        break;
      case 'collect_crates':
        if (o.count > crateTotal + gifts) out.push(`collect_crates ${o.count} > crates ${crateTotal}`);
        break;
      case 'hold_zone':
        if (!count('zone')) out.push('hold_zone without zone');
        break;
      case 'escort':
        if (!captives.some((c) => c.vip)) out.push('escort without vip');
        if (!count('flag')) out.push('escort without flag');
        break;
      default:
        break;
    }
  }

  for (const s of level.stars) {
    switch (s.kind) {
      case 'free_all_by_round':
      case 'rescue_all':
        if (!captives.some((c) => c.cageId)) out.push(`star ${s.kind} without caged captives`);
        break;
      case 'grab_crate':
        if (!level.goldCrate) out.push('star grab_crate without gold crate');
        break;
      case 'multi_break':
        if (count('effigy') < 2) out.push('star multi_break needs two effigies');
        break;
      case 'drown_enemies':
        if (s.count > members.length) out.push(`star drown_enemies ${s.count} > enemies`);
        break;
      case 'boss_heal_under':
        if (!count('sprout')) out.push('star boss_heal_under without sprouts');
        break;
      case 'all_reach':
        if (!count('flag')) out.push('star all_reach without flags');
        break;
      case 'collect_all':
        if (!crateTotal) out.push('star collect_all without crates');
        break;
      case 'eruption_kos':
        if (!actions.some((a) => a.kind === 'eruptions')) out.push('star eruption_kos without eruptions');
        break;
      case 'props_before_round':
        if (!count(s.prop)) out.push(`star props_before_round without ${s.prop}`);
        break;
      case 'candles_by_round':
        if (!count('candle')) out.push('star candles_by_round without candles');
        break;
      case 'no_wrong_bell':
        if (!count('bell')) out.push('star no_wrong_bell without bells');
        break;
      case 'pull_levers':
        if (s.count > count('lever')) out.push(`star pull_levers ${s.count} > levers`);
        break;
      case 'recover_weapons':
        if (!actions.some((a) => a.kind === 'steal_weapons')) out.push('star recover_weapons without thefts');
        break;
      case 'bomb_kos':
        if (!count('bomb')) out.push('star bomb_kos without bombs');
        break;
      case 'vip_hp':
        if (!captives.some((c) => c.vip)) out.push('star vip_hp without vip');
        break;
      case 'no_gas_damage':
        if (!actions.some((a) => a.kind === 'gas_rise')) out.push('star no_gas_damage without gas');
        break;
      default:
        break;
    }
  }

  const xs = [
    ...level.playerSpawns,
    ...captives.map((c) => c.x),
    ...members.map((m) => m.x),
    ...props.map((p) => p.x),
    ...(level.crates ?? []).map((c) => c.x),
    ...(level.goldCrate ? [level.goldCrate.x] : []),
  ];
  for (const x of xs) if (x < 40 || x > WORLD_WIDTH - 40) out.push(`x ${x} off the map`);
  return out;
}

/** Problems that only show once the terrain is built. */
function placementIssues(level: StoryLevelDef): string[] {
  const out: string[] = [];
  const engine = new GameEngine(buildStoryMatchConfig(level.id, STARTERS, [], false));
  const story = engine.story;
  if (!story) return ['no story runtime'];
  const t = engine.terrain;
  for (const w of engine.worms) {
    if (story.isBenched(w.id)) continue;
    if (w.y > INITIAL_WATER_LEVEL - 20) out.push(`worm ${w.name} spawns in the water (y ${Math.round(w.y)})`);
    if (t.isSolid(Math.round(w.x), Math.round(w.y - 4))) out.push(`worm ${w.name} spawns inside rock at x ${Math.round(w.x)}`);
    if (!t.isSolid(Math.round(w.x), Math.round(w.y + WORM_HALF_H + 4))) out.push(`worm ${w.name} floats at x ${Math.round(w.x)}`);
  }
  const alive = engine.worms.filter((w) => !story.isBenched(w.id));
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      if (Math.hypot(alive[i].x - alive[j].x, alive[i].y - alive[j].y) < 14) out.push(`worms ${alive[i].name} / ${alive[j].name} overlap`);
    }
  }
  for (const p of story.props) {
    if (!t.isSolid(Math.round(p.x), Math.round(p.y + 1))) out.push(`prop ${p.id} floats`);
    if (p.kind !== 'portal' && p.y > INITIAL_WATER_LEVEL - 10) out.push(`prop ${p.id} under water (y ${Math.round(p.y)})`);
  }
  if (engine.getActiveTeam()?.id !== 'story_player') out.push('player does not open the level');
  if (story.isCaged(engine.activeWormId) || story.isBenched(engine.activeWormId)) out.push('first worm cannot act');
  if (engine.findStateCorruption()) out.push(`corrupt start: ${engine.findStateCorruption()}`);
  // A dry spot for at least one flag
  for (const p of story.props.filter((pp) => pp.kind === 'flag')) {
    if (groundSurfaceY(t, p.x) > INITIAL_WATER_LEVEL && p.y > INITIAL_WATER_LEVEL) out.push(`flag ${p.id} drowned`);
  }
  return out;
}

describe('story campaign audit', () => {
  it('every level file is reachable from a chapter map and has a unique id', () => {
    const ids = levels.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of STORY_CHAPTERS) {
      for (const id of chapterLevelIds(c)) expect(findStoryLevel(id)?.chapter).toBe(c.id);
      for (const s of c.steps) {
        if ('fork' in s) {
          const branches = s.fork.map((id) => findStoryLevel(id)?.branch).sort();
          expect(branches, `chapter ${c.id} fork`).toEqual(['easy', 'hard']);
        }
      }
      const last = findStoryLevel(chapterLevelIds(c).at(-1));
      expect(last?.reward, `chapter ${c.id} finale`).toBe('recruit_boss');
    }
  });

  it.each(levels.map((l) => [l.id, l] as const))('%s data is consistent', (_id, level) => {
    expect(staticIssues(level)).toEqual([]);
  });

  it.each(levels.map((l) => [l.id, l] as const))('%s places worms and props on dry, solid ground', (_id, level) => {
    expect(placementIssues(level)).toEqual([]);
  });
});

function engineFor(id: string) {
  return new GameEngine(buildStoryMatchConfig(id, STARTERS, [], false));
}

function step(engine: GameEngine, seconds: number) {
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && !engine.matchSummary; i++) engine.fixedStep(FIXED_DT);
}

describe('story audit regressions', () => {
  it('"collect every crate" ignores trap crates (6-3B, 8-2, 19-3B)', () => {
    const engine = engineFor('8-2');
    step(engine, 1.5);
    const story = engine.story!;
    const me = engine.worms.find((w) => w.id === engine.activeWormId)!;
    for (const c of engine.crates.filter((cc) => cc.kind !== 'trap')) {
      c.alive = false;
      story.onCratePicked(c, me);
    }
    expect(story.evaluate()).toBe('victory');
    expect(story.buildResult().stars).toEqual([true, true, true]);
  });

  it('an enemy shoved onto an objective crate leaves it there (8-2 lost in round 1)', () => {
    const engine = engineFor('8-2');
    step(engine, 1.5);
    const medkit = engine.crates.find((c) => c.kind === 'medkit')!;
    const enemy = engine.worms.find((w) => w.teamId === 'story_enemy')!;
    enemy.x = medkit.x;
    enemy.y = medkit.y;
    enemy.hp = 20;
    step(engine, 0.5);
    expect(medkit.alive).toBe(true);
    expect(enemy.hp).toBe(20);
    expect(engine.matchSummary).toBeNull();
  });

  it.each(['3-3B', '9-3B'])('%s: reaching the flag on foot wins a puzzle that has no clock', (id) => {
    const engine = engineFor(id);
    step(engine, 1.5);
    expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
    const flag = engine.story!.props.find((p) => p.kind === 'flag')!;
    const me = engine.worms.find((w) => w.id === engine.activeWormId)!;
    me.x = flag.x;
    me.y = flag.y - WORM_HALF_H - 1;
    step(engine, 5);
    expect(engine.matchSummary?.story?.outcome).toBe('victory');
    // No shot was needed, so the "no shots" star of 9-3B is still there
    expect(engine.matchSummary?.story?.shots).toBe(0);
  });

  it('11-5: a guardian whose floating slab is blown away is fished out onto dry ground', () => {
    const engine = engineFor('11-5');
    step(engine, 1.5);
    const story = engine.story!;
    const boss = engine.worms.find((w) => story.isBoss(w.id))!;
    const hp = boss.hp;
    // Blow the whole slab away: the boss falls into the sea
    for (let dx = -130; dx <= 130; dx += 40) {
      triggerExplosion(engine, {
        cx: boss.x + dx,
        cy: boss.y + 30,
        blastRadius: 60,
        baseDamage: 0,
        weaponKnockback: 0,
        attackType: 'normal',
        weaponId: 'hyper_beam',
        attackerTeamId: 'story_player',
        destroysTerrain: true,
      });
    }
    step(engine, 6);
    expect(boss.alive).toBe(true);
    // The rescue costs 15 % of its max HP (on top of whatever the blasts did)
    expect(boss.hp).toBeLessThanOrEqual(hp - Math.round(boss.maxHp * 0.15));
    expect(boss.hp).toBeGreaterThan(0);
    expect(boss.y).toBeLessThan(engine.waterLevel - 40);
    expect(engine.terrain.isSolid(Math.round(boss.x), Math.round(boss.y + WORM_HALF_H + 4))).toBe(true);
  });
});
