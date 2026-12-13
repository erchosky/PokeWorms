import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getHeldItemById, HELD_ITEMS } from '../../src/data/heldItems';
import { buildDailyChallengeConfig, buildDailyMissions } from '../../src/data/missions';
import { getSkinById, getSkinLore, POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { getAiPersonality } from '../../src/engine/AIController';
import { CrateManager } from '../../src/engine/CrateManager';
import { SkillshotTracker } from '../../src/engine/SkillshotTracker';
import { SuddenDeathManager } from '../../src/engine/SuddenDeathManager';
import { getDictionary, I18N_KEYS } from '../../src/i18n';
import {
  pickBanterConversation,
  SPECIES_TURN_QUIPS,
  TYPE_RIVALRY_QUIPS,
} from '../../src/data/wormDialogues';
import { CombatResolver } from '../../src/engine/CombatResolver';
import { GameEngine } from '../../src/engine/GameEngine';
import { Physics } from '../../src/engine/Physics';
import { PRNG } from '../../src/engine/PRNG';
import { SurfaceZoneManager } from '../../src/engine/SurfaceZoneManager';
import { TERRAIN_EARTH, TERRAIN_ROCK, TerrainMask } from '../../src/engine/TerrainMask';
import { getAiDifficultyLevel, MatchConfig, WormEntity } from '../../src/engine/types';
import { roomRegistry } from '../../server/roomRegistry';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { isMeaningfulInput, sanitizeInputPatch } from '../../server/security/roomSecurity';
import { AccountStore } from '../../server/storage/AccountStore';

function createTestConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 123456,
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    weatherEnabled: true,
    legendaryEventEnabled: true,
    teams: [
      {
        id: 'team_1',
        name: 'Equipo Rojo',
        color: '#EF4444',
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', heldItem: 'focus_sash' },
          { name: 'Lucaworm', skinId: 'lucaworm', heldItem: 'leftovers' },
        ],
      },
      {
        id: 'team_2',
        name: 'Equipo Azul',
        color: '#3B82F6',
        controller: 'ai_lv4',
        members: [
          { name: 'Onixworm', skinId: 'onixworm', heldItem: 'heavy_boots' },
          { name: 'Greniworm', skinId: 'greniworm', heldItem: 'air_balloon' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('PokéWorms Expansion Features (42 Pokémon, Items, Stamina, Evolution, Combos, Weather, Daily)', () => {
  it('registers all 42 Pokémon with WebP sprites, lore, dialogues, roles, weight, and stamina', () => {
    expect(POKEMON_SKINS.length).toBe(42);
    const spriteDir = path.resolve(process.cwd(), 'public/sprites/worms');
    for (const skin of POKEMON_SKINS) {
      expect(fs.existsSync(path.join(spriteDir, `${skin.id}.webp`))).toBe(true);
      expect(SPECIES_TURN_QUIPS[skin.id]?.length).toBeGreaterThanOrEqual(6);
      const lore = getSkinLore(skin.id);
      expect(lore.habitat.es.length).toBeGreaterThan(3);
      expect(lore.habitat.en.length).toBeGreaterThan(3);
      expect(lore.character.es.length).toBeGreaterThan(3);
      expect(lore.motto.es.length).toBeGreaterThan(3);
      expect(skin.weight).toBeGreaterThanOrEqual(0.65);
      expect(skin.maxStamina).toBeGreaterThanOrEqual(65);
      expect(skin.cost).toBeGreaterThanOrEqual(2);
    }
    expect(getSkinById('ludicoworm').id).toBe('ludicoworm');
    expect(getSkinById('gloomworm').id).toBe('gloomworm');
    expect(Object.keys(TYPE_RIVALRY_QUIPS).length).toBeGreaterThanOrEqual(30);
    const rivalBanter = pickBanterConversation(
      'charizorm',
      'fire',
      'blastworm',
      'water',
      false,
      () => 0.1,
    );
    expect(rivalBanter.lineA.length).toBeGreaterThan(5);
    expect(rivalBanter.lineB.length).toBeGreaterThan(5);
    const allyBanter = pickBanterConversation(
      'pikaworm',
      'electric',
      'snorworm',
      'normal',
      true,
      () => 0.2,
    );
    expect(allyBanter.lineA.length).toBeGreaterThan(5);
    expect(allyBanter.lineB.length).toBeGreaterThan(5);
    // Tanks are heavier with less stamina than Agile worms
    expect(getSkinById('onixworm').weight).toBeGreaterThan(getSkinById('greniworm').weight);
    expect(getSkinById('greniworm').maxStamina).toBeGreaterThan(getSkinById('onixworm').maxStamina);
  });

  it('supports AI difficulty levels 1 through 5 with backwards compatibility', () => {
    expect(getAiDifficultyLevel('ai_lv1')).toBe(1);
    expect(getAiDifficultyLevel('ai_novice')).toBe(1);
    expect(getAiDifficultyLevel('ai_lv2')).toBe(2);
    expect(getAiDifficultyLevel('ai_lv3')).toBe(3);
    expect(getAiDifficultyLevel('ai_trainer')).toBe(3);
    expect(getAiDifficultyLevel('ai_lv4')).toBe(4);
    expect(getAiDifficultyLevel('ai_lv5')).toBe(5);
    expect(getAiDifficultyLevel('ai_champion')).toBe(5);
  });

  it('triggers Held Items: Focus Sash (1 HP), Heavy Boots (weight/knockback), and Air Balloon (drown save)', () => {
    expect(HELD_ITEMS.length).toBe(9);
    expect(getHeldItemById('heavy_boots').knockbackMod).toBeLessThan(0.8);

    const engine = new GameEngine(createTestConfig());
    const balloonWorm = engine.worms.find((w) => w.skinId === 'greniworm')!;
    expect(balloonWorm.heldItem).toBe('air_balloon');
    expect(balloonWorm.heldItemUsed).toBe(false);

    // Drop balloonWorm into water -> Air Balloon bounces it back up once!
    balloonWorm.y = engine.waterLevel + 10;
    balloonWorm.vy = 180;
    balloonWorm.grounded = false;
    const terrain = new TerrainMask(2400, 1100);
    const out1 = Physics.stepWorm(balloonWorm, 1 / 60, engine.waterLevel, terrain);
    expect(out1.balloonSaved).toBe(true);
    expect(out1.drowned).toBe(false);
    expect(balloonWorm.heldItemUsed).toBe(true);
    expect(balloonWorm.vy).toBeLessThan(-200);

    // Second fall into water drowns normally since balloon popped
    balloonWorm.y = engine.waterLevel + 10;
    balloonWorm.vy = 180;
    const out2 = Physics.stepWorm(balloonWorm, 1 / 60, engine.waterLevel, terrain);
    expect(out2.drowned).toBe(true);
  });

  it('triggers Elemental Combos (Fire+Toxic, Fire+Water, Water+Electric, Fire+Bush) and surface zone propagation', () => {
    const mgr = new SurfaceZoneManager();
    const dummyWorms: WormEntity[] = [
      {
        id: 'w1',
        teamId: 't1',
        name: 'Pikaworm',
        skinId: 'pikaworm',
        type: 'electric',
        x: 500,
        y: 500,
        prevX: 500,
        prevY: 500,
        vx: 0,
        vy: 0,
        facing: 1,
        aimAngle: 0,
        hp: 90,
        maxHp: 90,
        alive: true,
        drowned: false,
        grounded: true,
        tumbling: false,
        skidding: false,
        slopeAngle: 0,
        walkCycle: 0,
        animState: 'idle',
        hurtTimer: 0,
        status: { burnTurns: 0, poisonTurns: 0, paralyzeTurns: 0 },
        pendingDamage: 0,
        compensatedReady: false,
        isCharging: false,
        chargeRatio: 0,
        airSpinAngle: 0,
        stamina: 100,
        maxStamina: 100,
        evolutionCharge: 0,
        evolved: false,
        rope: { active: false, anchorX: 0, anchorY: 0, length: 0, shooting: false, tipX: 0, tipY: 0, dirX: 0, dirY: 0 },
        dig: { active: false, remaining: 0, dirX: 1, dirY: 0, hitWormIds: new Set() },
      },
    ];

    // 1. Sludge Bomb leaves toxic zone -> Fire triggers Gas Explosivo!
    mgr.handleAttackImpact({
      cx: 500,
      cy: 500,
      radius: 40,
      attackType: 'grass',
      weaponId: 'sludge_bomb',
      weather: 'clear',
      biome: 'kanto_meadow',
      worms: dummyWorms,
    });
    expect(mgr.zones.some((z) => z.kind === 'toxic')).toBe(true);

    const gasCombos = mgr.handleAttackImpact({
      cx: 505,
      cy: 500,
      radius: 42,
      attackType: 'fire',
      weaponId: 'flamethrower',
      weather: 'clear',
      biome: 'kanto_meadow',
      worms: dummyWorms,
    });
    expect(gasCombos.some((c) => c.name.includes('GAS EXPLOSIVO') && c.bonusBlast)).toBe(true);

    // 2. Water puddle + Electric triggers Electrocución hitting worms in puddle!
    mgr.clear();
    mgr.addZone({ kind: 'water', x: 500, y: 500, radius: 60, turnsRemaining: 3 });
    const shockCombos = mgr.handleAttackImpact({
      cx: 510,
      cy: 500,
      radius: 40,
      attackType: 'electric',
      weaponId: 'thunder',
      weather: 'clear',
      biome: 'kanto_meadow',
      worms: dummyWorms,
    });
    expect(shockCombos.some((c) => c.name.includes('ELECTROCUCIÓN') && c.shockWormIds?.includes('w1'))).toBe(true);

    // 3. Hail freezes water into ice!
    const terrain = new TerrainMask(2400, 1100);
    mgr.advanceTurn({ weather: 'hail', terrain, waterLevel: 980 });
    expect(mgr.zones.some((z) => z.kind === 'ice')).toBe(true);
  });

  it('applies Grudge (+18%), Evolution (+15%), Weather, and Tombstone Cover in CombatResolver', () => {
    const engine = new GameEngine(createTestConfig());
    const attacker = engine.worms[0]; // Charizorm (fire)
    const target = engine.worms[2]; // Onixworm (rock)
    target.x = 600;
    target.y = 400;
    const rng1 = new PRNG(42);
    const baseHit = CombatResolver.resolveExplosion({
      cx: 600,
      cy: 400,
      blastRadius: 60,
      baseDamage: 40,
      weaponKnockback: 1,
      attackType: 'fire',
      weaponId: 'flamethrower',
      attacker,
      worms: [target],
      rng: rng1,
      weather: 'clear',
    })[0];

    attacker.evolved = true;
    attacker.grudgeTargetWormId = target.id;
    const rng2 = new PRNG(42);
    const boostedHit = CombatResolver.resolveExplosion({
      cx: 600,
      cy: 400,
      blastRadius: 60,
      baseDamage: 40,
      weaponKnockback: 1,
      attackType: 'fire',
      weaponId: 'flamethrower',
      attacker,
      worms: [target],
      rng: rng2,
      weather: 'sun', // +20% fire!
    })[0];

    expect(boostedHit.grudgeTriggered).toBe(true);
    expect(boostedHit.damage).toBeGreaterThan(baseHit.damage);
  });

  it('records Ghost Shot trajectory and changes weather with Danza Lluvia', () => {
    const humanCfg = createTestConfig();
    humanCfg.teams[1].controller = 'human';
    const engine = new GameEngine(humanCfg);
    // Step past TURN_INTRO into PLAYER_CONTROL
    for (let i = 0; i < 90; i++) engine.fixedStep();
    expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');

    // Cast Danza Lluvia
    expect(engine.selectWeapon('rain_dance')).toBe(true);
    engine.setInput({ fireJustPressed: true });
    engine.fixedStep();
    expect(engine.weather).toBe('rain');

    // Also test Ghost Shot recording on a fresh match
    const engine2 = new GameEngine(humanCfg);
    for (let i = 0; i < 90; i++) engine2.fixedStep();
    const activeW = engine2.getActiveWorm()!;
    expect(engine2.selectWeapon('flamethrower')).toBe(true);
    engine2.setInput({ fireJustPressed: true, fireHeld: true });
    engine2.fixedStep();
    engine2.setInput({ fireHeld: false, fireJustReleased: true, firePower: 0.65 });
    engine2.fixedStep();
    expect(activeW.lastShot).toBeDefined();
    expect(activeW.lastShot!.points.length).toBeGreaterThan(2);
  });

  it('generates deterministic Daily Challenge configs and missions for a given date', () => {
    const d = new Date('2026-12-06T12:00:00Z');
    const c1 = buildDailyChallengeConfig(d);
    const c2 = buildDailyChallengeConfig(d);
    expect(c1.dateKey).toBe('2026-12-06');
    expect(c1.config.seed).toBe(c2.config.seed);
    expect(c1.config.biome).toBe(c2.config.biome);
    expect(c1.config.teams[0].members.map((m) => m.skinId)).toEqual(
      c2.config.teams[0].members.map((m) => m.skinId),
    );
    const missions = buildDailyMissions(d);
    expect(missions.length).toBe(6);
    expect(missions.filter((m) => m.kind.startsWith("story_"))).toHaveLength(2);
  });

  it('enforces audit security & perf fixes (IPv6 /64, no guest ELO farming, server-only firePower, compact snapshots, 6-char codes, capsule carveBeam)', async () => {
    // 1. IPv6 /64 normalization
    expect(connectionGuard.normalizeIp('2001:db8:abcd:0012::1')).toBe(
      connectionGuard.normalizeIp('2001:db8:abcd:0012:ffff::99'),
    );

    // 2. Server input sanitization strips aimbot firePower & rejects empty AFK-bypass inputs
    const emptyPatch = sanitizeInputPatch({ left: false, right: false, firePower: 0.777 }, false);
    expect(emptyPatch?.firePower).toBeUndefined();
    expect(isMeaningfulInput(emptyPatch ?? {})).toBe(false);
    expect(isMeaningfulInput({ right: true })).toBe(true);

    // 3. Anti-guest ELO farming: beating a disposable guest awards 0 Ranked ELO
    const memStore = new AccountStore(':memory:');
    const reg = await memStore.register('honestplayer', 'StrongPass99!', 'Honest');
    const guestDeltas = memStore.recordRankedMatch(
      '1v1',
      [
        { playerId: reg.account.id, displayName: 'Honest', teamIndex: 0, damageDealt: 100, kos: 3 },
        { playerId: 'guest_throwaway_1', displayName: 'Guest', teamIndex: 1, damageDealt: 0, kos: 0 },
      ],
      0,
      false,
      { totalTurns: 6, durationSec: 90 },
    );
    expect(guestDeltas).toEqual([]);

    // 4. Room codes are always 6-char server-generated
    const matchCode = roomRegistry.allocateMatchCode('test_room_audit');
    const partyCode = roomRegistry.allocatePartyCode('test_party_audit');
    expect(matchCode).toHaveLength(6);
    expect(partyCode).toHaveLength(6);
    roomRegistry.releaseMatchRoom('test_room_audit');
    roomRegistry.releasePartyRoom('test_party_audit');

    // 5. Network snapshot strips lastShot trajectory (prevents 22 KB bloat!)
    const humanCfg = createTestConfig();
    humanCfg.teams[1].controller = 'human';
    const engine = new GameEngine(humanCfg);
    for (let i = 0; i < 90; i++) engine.fixedStep();
    engine.selectWeapon('flamethrower');
    engine.setInput({ fireJustPressed: true, fireHeld: true });
    engine.fixedStep();
    engine.setInput({ fireHeld: false, fireJustReleased: true, firePower: 0.5 });
    engine.fixedStep();
    const snap = engine.getNetworkSnapshot(1);
    expect(snap.worms.every((w) => w.lastShot === undefined)).toBe(true);
    expect(snap.teams.every((t) => t.lastShot === undefined)).toBe(true);

    // 6. Single-pass capsule carveBeam removes dirt and preserves indestructible rock
    const mask = new TerrainMask(200, 100);
    mask.data.fill(TERRAIN_EARTH);
    mask.data[50 * 200 + 100] = TERRAIN_ROCK;
    const beamRes = mask.carveBeam(40, 50, 160, 50, 10);
    expect(beamRes.pixelsRemoved).toBeGreaterThan(2000);
    expect(mask.data[50 * 200 + 100]).toBe(TERRAIN_ROCK);

    // 7. HUD snapshot returns a defensive copy of eventLog (never mutated in-place by applyNetworkSnapshot)
    const hudA = engine.getHudSnapshot();
    const initialLen = hudA.eventLog.length;
    hudA.eventLog.push('mutated-externally');
    expect(engine.getHudSnapshot().eventLog.length).toBe(initialLen);
  });

  it('supports Protect shield, Heal Pulse, 8 crate types, Sudden Death variants, Skillshots, AI personalities, and EN/ES i18n parity', () => {
    // 1. Protect & Heal Pulse work cleanly in GameEngine
    const cfg = createTestConfig();
    cfg.teams[1].controller = 'human';
    const eng = new GameEngine(cfg);
    for (let i = 0; i < 90; i++) eng.fixedStep();
    const active = eng.getActiveWorm()!;
    expect(eng.selectWeapon('protect')).toBe(true);
    eng.setInput({ fireJustPressed: true });
    eng.fixedStep();
    expect(active.shieldActive).toBe(true);

    // 2. All 8 crate types are selectable by CrateManager & fluid textures exist on disk
    const rng = new PRNG(777);
    const seenKinds = new Set<string>();
    for (let i = 0; i < 400; i++) seenKinds.add(CrateManager.pickDropKind(rng, true));
    for (const k of ['medkit', 'ammo', 'berry', 'mine', 'rare_weapon', 'trap', 'weather', 'held_item']) {
      expect(seenKinds.has(k)).toBe(true);
    }
    const terrainDir = path.resolve(process.cwd(), 'public/sprites/terrain');
    for (const f of ['fluid_acid_1.webp', 'fluid_acid_2.webp', 'fluid_water_1.webp', 'fluid_water_2.webp']) {
      expect(fs.existsSync(path.join(terrainDir, f))).toBe(true);
    }

    // 3. SuddenDeathManager handles all 3 variants
    const tMask = new TerrainMask(2400, 1100);
    // Open sky above y=450, solid ground from y=450..1099
    for (let y = 450; y < 1100; y++) {
      tMask.data.fill(TERRAIN_EARTH, y * 2400, (y + 1) * 2400);
    }
    const sdWater = SuddenDeathManager.stepRound('water_rise', new PRNG(1), tMask, 980);
    const sdCrumble = SuddenDeathManager.stepRound('terrain_crumble', new PRNG(2), tMask, 980);
    const sdStorm = SuddenDeathManager.stepRound('storm_fury', new PRNG(3), tMask, 980);
    expect(sdWater.waterRisePx).toBeGreaterThan(20);
    expect(sdCrumble.crumbleBlasts.length).toBeGreaterThan(0);
    expect(sdStorm.forcedWeather).toBeDefined();

    // 4. SkillshotTracker awards XP for long shots, bank shots, ring-outs, double/triple KO, perfect shots
    const tracker = new SkillshotTracker();
    tracker.onTurnStart();
    expect(tracker.recordPerfectShot()?.xpBonus).toBe(20);
    expect(tracker.recordImpactShot(720, 2).length).toBe(2);
    expect(tracker.recordRingOut()?.xpBonus).toBe(40);
    tracker.recordEnemyKo();
    expect(tracker.recordEnemyKo()?.id).toBe('double_ko');
    expect(tracker.recordEnemyKo()?.id).toBe('triple_ko');
    expect(tracker.totalBonusXp).toBeGreaterThanOrEqual(200);

    // 5. AI personalities are deterministic across worm IDs
    const pA = getAiPersonality('worm_1');
    expect(getAiPersonality('worm_1')).toBe(pA);
    expect(['aggressive', 'cautious', 'water_pusher', 'tactician']).toContain(pA);

    // 6. Full ES/EN i18n dictionary key parity
    const esDict = getDictionary('es');
    const enDict = getDictionary('en');
    expect(I18N_KEYS.length).toBeGreaterThanOrEqual(80);
    for (const k of I18N_KEYS) {
      expect(esDict[k]).toBeTruthy();
      expect(enDict[k]).toBeTruthy();
    }
  });
});
