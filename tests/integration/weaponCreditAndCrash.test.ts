import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyMatchProgression } from '../../src/data/progression';
import type { WeaponId } from '../../src/data/weapons';
import { CombatResolver } from '../../src/engine/CombatResolver';
import { GameEngine } from '../../src/engine/GameEngine';
import * as combatSys from '../../src/engine/game/combat';
import * as wormSys from '../../src/engine/game/wormSystem';
import { handlePhaseEnter } from '../../src/engine/game/turnFlow';
import { EngineEvent, FIXED_DT, MatchConfig } from '../../src/engine/types';

type Member = [skinId: string, heldItem?: string];
function match(red: Member[], blue: Member[], extra: Partial<MatchConfig> = {}): GameEngine {
  const team = (id: string, color: string, members: Member[]) => ({
    id, name: id, color, controller: 'human' as const,
    members: members.map(([skinId, heldItem], i) => ({ name: `${id}${i}`, skinId, heldItem: heldItem ?? 'none', ownerPlayerId: `p_${id}` })),
  });
  const engine = new GameEngine({
    seed: 5, biome: 'kanto_meadow', topography: 'hills', scheme: 'classic', turnTime: 30, suddenDeathTurn: 0,
    crateFrequency: 0, weatherEnabled: false, humanFirst: true,
    teams: [team('red', '#f00', red), team('blue', '#00f', blue)], ...extra,
  } as MatchConfig);
  for (let i = 0; i < 90; i++) engine.fixedStep(FIXED_DT);
  expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
  return engine;
}

function fire(engine: GameEngine, weapon: WeaponId): void {
  const team = engine.getActiveTeam()!;
  const worm = engine.getActiveWorm()!;
  team.ammo[weapon] = 5;
  team.selectedWeapon = weapon;
  worm.facing = 1;
  worm.aimAngle = 0;
  if (weapon === 'thunder') engine.handleMapClick(worm.x + 200, worm.y);
  else engine.setInput({ fireJustPressed: true });
  engine.fixedStep(FIXED_DT);
}

const hit = (wormId: string, damage: number) => ({
  wormId, damage, knockbackVx: 0, knockbackVy: 0, effectivenessLabel: null, effectivenessCategory: 'neutral' as const,
  typeMultiplier: 1, appliedStatus: null, passiveTriggered: null,
});

describe('every weapon reports its own use', () => {
  it.each<WeaponId>(['iron_tail', 'rolling_voltorb', 'dig', 'hyper_beam', 'thunder', 'rain_dance', 'sunny_day', 'protect'])(
    '%s counts as a shot of the worm that fired it', (weapon) => {
      const engine = match([['charizorm']], [['venuworm']]);
      fire(engine, weapon);
      expect(engine.stats.weaponUsesByTeam('red', weapon)).toBe(1);
      expect(engine.lastFiredWeaponId).toBe(weapon);
      expect(engine.lastFiredWormId).toBe(engine.worms[0].id);
      expect(engine.stats.exportState().wormShots?.[engine.worms[0].id]).toBe(1);
    });

  it('credits a melee hit to Iron Tail, not to the previous shot', () => {
    const engine = match([['charizorm']], [['venuworm']]);
    engine.lastFiredWeaponId = 'flamethrower';
    const [me, foe] = engine.worms;
    foe.x = foe.prevX = me.x + 24;
    foe.y = foe.prevY = me.y;
    fire(engine, 'iron_tail');
    expect(engine.combatLog[0]).toMatchObject({ attackerName: 'red0', weaponName: 'Cola Férrea' });
    expect(engine.stats.bestShot?.weaponId).toBe('iron_tail');
  });

  it('charges Life Orb recoil on attacks only', () => {
    const attack = match([['charizorm', 'life_orb']], [['venuworm']]);
    const before = attack.worms[0].hp;
    fire(attack, 'hyper_beam');
    expect(before - attack.worms[0].hp).toBe(8);
    const support = match([['charizorm', 'life_orb']], [['venuworm']]);
    fire(support, 'protect');
    expect(support.worms[0].hp).toBe(before);
  });

  it('counts Vine Whip as used without spending a shot', () => {
    const engine = match([['charizorm']], [['venuworm']]);
    fire(engine, 'vine_whip');
    expect(engine.stats.weaponUsesByTeam('red', 'vine_whip')).toBe(1);
    expect(engine.stats.exportState().wormShots?.[engine.worms[0].id]).toBeUndefined();
  });
});

describe('KO credit', () => {
  const kos = (engine: GameEngine, team: string) => engine.stats.exportState().teamCounters[team].kos;

  it('gives a drowning to the worm that caused it', () => {
    const engine = match([['charizorm']], [['venuworm'], ['pikaworm']]);
    const [me, foe] = engine.worms;
    engine.lastFiredWormId = me.id;
    engine.lastFiredWeaponId = 'hydro_pump';
    combatSys.applyHitToWorm(engine, hit(foe.id, 5), me, 'red', 'water', 'hydro_pump');
    wormSys.drownWorm(engine, foe, false);
    const stats = engine.stats.exportState();
    expect(stats.wormKos[me.id]).toBe(1);
    expect(stats.weaponTelemetry.hydro_pump.kos).toBe(1);
  });

  it('does not credit an old enemy hit when a worm blows itself up', () => {
    const engine = match([['charizorm']], [['venuworm'], ['pikaworm']]);
    const [me, foe] = engine.worms;
    combatSys.applyHitToWorm(engine, hit(foe.id, 5), me, 'red', 'fire', 'flamethrower');
    combatSys.applyHitToWorm(engine, hit(foe.id, 999), foe, 'blue', 'grass', 'seed_bomb');
    wormSys.killWormOnLand(engine, foe, foe.lastDamagedByTeamId !== foe.teamId ? foe.lastDamagedByTeamId : undefined);
    expect(foe.lastDamagedByTeamId).toBe('blue');
    expect(kos(engine, 'red')).toBe(0);
  });

  it('forgets a hit from turns ago when a mine finishes the job, but keeps a recent one', () => {
    for (const [age, credited] of [[30, undefined], [2, 'red']] as const) {
      const engine = match([['charizorm']], [['venuworm'], ['pikaworm']]);
      const [me, foe] = engine.worms;
      combatSys.applyHitToWorm(engine, hit(foe.id, 5), me, 'red', 'fire', 'flamethrower');
      engine.elapsedTime += age;
      combatSys.applyHitToWorm(engine, hit(foe.id, 999), undefined, undefined, 'neutral_mine');
      expect(foe.lastDamagedByTeamId).toBe(credited);
      expect(engine.combatLog[0]).toMatchObject({ attackerName: 'Entorno', weaponName: 'Explosión', ko: true });
    }
  });

  it('does not turn one victim into a double KO when it also falls into the water', () => {
    const engine = match([['charizorm']], [['venuworm'], ['pikaworm']]);
    const [me, foe] = engine.worms;
    combatSys.applyHitToWorm(engine, hit(foe.id, 999), me, 'red', 'fire', 'flamethrower');
    wormSys.drownWorm(engine, foe, false);
    expect(engine.skillshots.awards.some((a) => a.id === 'double_ko')).toBe(false);
  });

  it('unlocks «Dos Pájaros de un Tiro» with two KOs of one shot', () => {
    const engine = match([['charizorm']], [['venuworm'], ['pikaworm']]);
    const [me, a, b] = engine.worms;
    engine.shotEnemyKos = 0;
    combatSys.applyHitToWorm(engine, hit(a.id, 999), me, 'red', 'fire', 'flamethrower');
    combatSys.applyHitToWorm(engine, hit(b.id, 999), me, 'red', 'fire', 'flamethrower');
    const summary = engine.stats.buildSummary(engine.teams, engine.worms, 3);
    expect(summary.teamFeats?.red.multiKo).toBe(1);
    expect(summary.bestShot?.kills).toBe(2);
    const config = structuredClone(engine.config);
    config.teams[1].controller = 'ai_lv2';
    const reward = applyMatchProgression({ summary, humanTeamId: 'red', humanInitialWormCount: 1, config });
    expect(reward.newlyUnlockedAchievements.map((a) => a.id)).toContain('double_ko');
  });
});

describe('normalised matches have no species edge', () => {
  it('removes the heal, the blast armour, the floaty gravity and the fire immunity', () => {
    const normal = match([['torterworm'], ['dragoworm']], [['charizorm']]);
    const equal = match([['torterworm'], ['dragoworm']], [['charizorm']], { normalizeStats: true });
    for (const w of equal.worms) {
      expect(CombatResolver.getGravityMod(w)).toBe(1);
      expect(CombatResolver.canApplyStatus(w, 'burn')).toBe(true);
    }
    const blast = (engine: GameEngine) => {
      const w = engine.worms[0];
      return CombatResolver.resolveExplosion({
        cx: w.x, cy: w.y, blastRadius: 60, baseDamage: 50, weaponKnockback: 1, attackType: 'neutral_mine', weaponId: 'mine',
        worms: [w], rng: engine.rng,
      })[0].damage;
    };
    expect(blast(normal)).toBeLessThan(50);
    expect(blast(equal)).toBe(50);
    for (const [engine, heals] of [[normal, true], [equal, false]] as const) {
      const w = engine.getActiveWorm()!;
      w.hp -= 20;
      const hp = w.hp;
      handlePhaseEnter(engine, 'TURN_INTRO', 'TURN_INTRO');
      expect(w.hp > hp).toBe(heals);
    }
  });
});

describe('online: item from a crate', () => {
  it('reaches the clients in the next delta', () => {
    const server = match([['charizorm', 'leftovers']], [['venuworm']]);
    const client = new GameEngine(server.config);
    client.setRemoteControlled(true, 'p_blue');
    client.applyNetworkSnapshot(structuredClone(server.getNetworkSnapshot(1)));
    server.worms[0].heldItem = 'choice_scarf';
    const delta = server.getNetworkDeltaSnapshot(2)!;
    client.applyNetworkDelta(structuredClone(delta));
    expect(client.worms[0].heldItem).toBe('choice_scarf');
  });
});

describe('match start', () => {
  // The engine speaks from its own constructor: a listener that reads the `engine` variable there
  // throws "Cannot access 'engine' before initialization" and the match never opens.
  it('emits turn_start before the constructor returns, so the narrator must not read the engine yet', () => {
    const early: EngineEvent['type'][] = [];
    let built = false;
    const engine = new GameEngine(match([['charizorm']], [['venuworm']]).config, {
      onEvent: (ev) => { if (!built) early.push(ev.type); },
    });
    built = true;
    expect(engine.turnMachine.turnCount).toBe(1);
    expect(early).toContain('turn_start');
    const view = readFileSync(new URL('../../src/ui/match/MatchView.tsx', import.meta.url), 'utf8');
    expect(view).toContain('narratorEngine.setTurnSource(() => liveEngine?.turnMachine.turnCount ?? 1)');
    expect(view.indexOf('liveEngine = engine;')).toBeGreaterThan(view.indexOf('const engine = new GameEngine('));
  });
});
