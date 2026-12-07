import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/engine/GameEngine';
import { AIController } from '../src/engine/AIController';
import { isEditableEventTarget, DEFAULT_KEY_BINDINGS, matchesActionKey } from '../src/engine/InputManager';
import { MatchConfig, MatchSummary, FIXED_DT } from '../src/engine/types';
import { createInitialAmmo, getWeaponById } from '../src/data/weapons';
import { getHeldItemById } from '../src/data/heldItems';
import { filterDialogueText, pickRivalryQuip } from '../src/data/wormDialogues';
import {
  applyMatchProgression,
  computeLevelFromXp,
  getUnlockedOfflineSkins,
  loadTrainerProfile,
  STARTER_UNLOCKED_SKINS,
} from '../src/data/progression';
import { TournamentManager } from '../server/rooms/TournamentManager';

function createBaseConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    seed: 202607,
    biome: 'kanto_meadow',
    topography: 'islands',
    turnTime: 30,
    suddenDeathTurn: 12,
    crateFrequency: 0.4,
    scheme: 'classic',
    teams: [
      {
        id: 'team_1',
        name: 'Equipo Rojo',
        color: '#EF4444',
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', heldItem: 'life_orb' },
          { name: 'Pikaworm', skinId: 'pikaworm', heldItem: 'choice_scarf' },
        ],
      },
      {
        id: 'team_2',
        name: 'Equipo Azul',
        color: '#3B82F6',
        controller: 'human',
        members: [
          { name: 'Blastworm', skinId: 'blastworm', heldItem: 'assault_vest' },
          { name: 'Snorworm', skinId: 'snorworm', heldItem: 'rocky_helmet' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('Determinism, Balance, Edge Cases, AI & Progression', () => {
  it('produces bit-identical state across two GameEngines with same seed and inputs (determinism)', () => {
    const cfg = createBaseConfig({ seed: 991122 });
    const a = new GameEngine(cfg);
    const b = new GameEngine(cfg);

    const script = (eng: GameEngine) => {
      for (let i = 0; i < 40; i++) {
        eng.setInput({
          right: i < 18,
          fireHeld: i >= 20 && i < 34,
          fireJustPressed: i === 20,
          fireJustReleased: i === 34,
        });
        eng.tick(FIXED_DT);
      }
      eng.setInput({ right: false, fireHeld: false, fireJustPressed: false, fireJustReleased: false });
      for (let i = 0; i < 120; i++) {
        eng.tick(FIXED_DT);
      }
    };

    script(a);
    script(b);

    expect(a.wind).toBe(b.wind);
    expect(a.terrainVersion).toBe(b.terrainVersion);
    expect(a.turnMachine.phase).toBe(b.turnMachine.phase);
    expect(a.worms.length).toBe(b.worms.length);
    for (let i = 0; i < a.worms.length; i++) {
      expect(a.worms[i].x).toBe(b.worms[i].x);
      expect(a.worms[i].y).toBe(b.worms[i].y);
      expect(a.worms[i].hp).toBe(b.worms[i].hp);
      expect(a.worms[i].alive).toBe(b.worms[i].alive);
    }
  });

  it('enforces rebalanced infinite vs limited weapons and rock_girder construction', () => {
    const flame = getWeaponById('flamethrower');
    const seed = getWeaponById('seed_bomb');
    const shadow = getWeaponById('shadow_ball');
    const sludge = getWeaponById('sludge_bomb');
    const girder = getWeaponById('rock_girder');

    const initAmmo = createInitialAmmo();
    expect(initAmmo.flamethrower).toBe(Infinity);
    expect(flame.baseDamage).toBeLessThanOrEqual(32);
    expect(initAmmo.seed_bomb).toBe(Infinity);
    expect(seed.baseDamage).toBeLessThanOrEqual(34);
    expect(shadow.piercePx ?? 0).toBeGreaterThanOrEqual(40);
    expect(sludge.statusEffect?.chance).toBe(1);
    expect(girder.category).toBe('utility');
    expect(girder.categoryLabel).toBe('Construcción');
    expect(girder.initialAmmo).toBeGreaterThanOrEqual(2);

    // Stamp a rock girder into open air and confirm solid pixels exist
    const engine = new GameEngine(createBaseConfig());
    const openX = 900;
    const openY = 220;
    const before = engine.terrain.isSolid(openX, openY);
    const rect = engine.terrain.stampGirder(openX, openY, 48, 8, 0);
    expect(rect.maxX - rect.minX).toBeGreaterThan(60);
    expect(before).toBe(false);
    expect(engine.terrain.isSolid(openX, openY)).toBe(true);
  });

  it('handles edge cases: simultaneous death draw, invalid rock teleport, Infinity ammo sync & new held items', () => {
    // 1. Simultaneous death of last worm on both teams -> draw without softlock
    const drawCfg = createBaseConfig({
      teams: [
        { id: 'team_1', name: 'A', color: '#EF4444', controller: 'human', members: [{ name: 'A1', skinId: 'charizorm' }] },
        { id: 'team_2', name: 'B', color: '#3B82F6', controller: 'human', members: [{ name: 'B1', skinId: 'blastworm' }] },
      ],
    });
    const engDraw = new GameEngine(drawCfg);
    for (const w of engDraw.worms) {
      w.hp = 1;
      w.y = engDraw.waterLevel + 30;
    }
    for (let i = 0; i < 360 && !engDraw.matchSummary; i++) engDraw.tick(FIXED_DT);
    expect(engDraw.matchSummary).not.toBeNull();
    expect(engDraw.matchSummary?.isDraw).toBe(true);

    // 2. Teleport into solid rock is rejected safely (worm stays put, ammo preserved)
    const engTp = new GameEngine(createBaseConfig());
    const active = engTp.getActiveWorm()!;
    const activeTeam = engTp.getActiveTeam()!;
    engTp.selectWeapon('teleport', false);
    const ammoBefore = activeTeam.ammo.teleport;
    const startX = active.x;
    const startY = active.y;
    let solidX = 600;
    let solidY = 700;
    outer: for (let x = 200; x < 1600; x += 24) {
      for (let y = 300; y < 860; y += 16) {
        if (
          engTp.terrain.isSolid(x, y) &&
          engTp.terrain.isSolid(x, y - 10) &&
          engTp.terrain.isSolid(x, y + 10)
        ) {
          solidX = x;
          solidY = y;
          break outer;
        }
      }
    }
    engTp.handleMapClick(solidX, solidY);
    expect(active.x).toBe(startX);
    expect(active.y).toBe(startY);
    expect(activeTeam.ammo.teleport).toBe(ammoBefore);

    // 3. Infinity ammo survives network snapshot serialization cleanly
    const snap = engTp.getNetworkSnapshot(1);
    const serialized = JSON.parse(JSON.stringify(snap));
    const clientEng = new GameEngine(createBaseConfig());
    clientEng.applyNetworkSnapshot(serialized);
    expect(clientEng.teams[0].ammo.flamethrower).toBe(Infinity);

    // 4. New held items have expected combat trade-offs
    expect(getHeldItemById('life_orb').damageDealtMod).toBeGreaterThan(1.2);
    expect(getHeldItemById('assault_vest').damageTakenMod).toBeLessThan(0.85);
    expect(getHeldItemById('choice_scarf').speedMod).toBeGreaterThan(1.1);
    expect(getHeldItemById('rocky_helmet').reflectRatio).toBeGreaterThan(0);
  });

  it('honors humanFirst in Quick Match and normalizeStats/disableRng in Competitive mode', () => {
    const cfg = createBaseConfig({
      humanFirst: true,
      teams: [
        { id: 'team_cpu', name: 'CPU', color: '#3B82F6', controller: 'ai_trainer', members: [{ name: 'Bot', skinId: 'snorworm' }] },
        { id: 'team_hum', name: 'Human', color: '#EF4444', controller: 'human', members: [{ name: 'Player', skinId: 'pikaworm' }] },
      ],
    });
    const eng = new GameEngine(cfg);
    expect(eng.getActiveTeam()?.controller).toBe('human');

    // normalizeStats equalizes base HP across disparate skins (Pikaworm 92 vs Snorworm 124 -> both 100!)
    const compEng = new GameEngine(
      createBaseConfig({
        normalizeStats: true,
        disableRng: true,
        teams: [
          { id: 'team_1', name: 'A', color: '#EF4444', controller: 'human', members: [{ name: 'Pika', skinId: 'pikaworm', heldItem: 'none' }] },
          { id: 'team_2', name: 'B', color: '#3B82F6', controller: 'human', members: [{ name: 'Snor', skinId: 'snorworm', heldItem: 'none' }] },
        ],
      }),
    );
    for (const w of compEng.worms) {
      expect(w.maxHp).toBe(100);
      expect(w.hp).toBe(100);
    }
  });

  it('AIController considers newly taught weapons (rolling_voltorb, hyper_beam, rain_dance, sunny_day, vine_whip)', () => {
    const ai = new AIController();
    const eng = new GameEngine(
      createBaseConfig({
        teams: [
          { id: 'team_1', name: 'CPU', color: '#EF4444', controller: 'ai_champion', members: [{ name: 'Charizorm', skinId: 'charizorm' }] },
          { id: 'team_2', name: 'Target', color: '#3B82F6', controller: 'human', members: [{ name: 'Blastworm', skinId: 'blastworm' }] },
        ],
      }),
    );
    const activeTeam = eng.teams[0];
    activeTeam.turnsTaken = 6;
    for (const k of Object.keys(activeTeam.ammo)) {
      activeTeam.ammo[k as keyof typeof activeTeam.ammo] = 0;
    }
    activeTeam.ammo.rolling_voltorb = 2;
    activeTeam.ammo.hyper_beam = 1;
    activeTeam.ammo.sunny_day = 1;
    // Place enemy within clear line of sight so hyper_beam / rolling_voltorb / sunny_day are valid
    // Clear terrain corridor, keep worms grounded, and zero stamina so AI immediately enters weapon planning
    eng.terrain.carveBeam(660, 260, 920, 260, 48);
    eng.worms[0].x = 700;
    eng.worms[0].y = 260;
    eng.worms[0].grounded = true;
    eng.worms[0].stamina = 0;
    eng.worms[1].x = 880;
    eng.worms[1].y = 260;
    eng.worms[1].grounded = true;

    // Run several AI planning turns to verify CPU selects newly taught weapons (hyper_beam / sunny_day / rolling_voltorb)
    const picked = new Set<string>();
    for (let trial = 0; trial < 12; trial++) {
      ai.reset();
      for (let i = 0; i < 120; i++) {
        const cmd = ai.update({
          dt: FIXED_DT,
          turnCount: 8 + trial,
          controller: 'ai_champion',
          worm: eng.worms[0],
          team: activeTeam,
          worms: eng.worms,
          terrain: eng.terrain,
          wind: eng.wind,
          weather: 'rain',
          waterLevel: eng.waterLevel,
          rng: eng.rng,
          isCharging: false,
          crates: eng.crates,
        });
        if (cmd.selectWeapon) {
          picked.add(cmd.selectWeapon);
          break;
        }
      }
    }
    expect(
      picked.has('hyper_beam') || picked.has('sunny_day') || picked.has('rolling_voltorb'),
    ).toBe(true);
  });

  it('tracks Trainer XP, levels, offline unlocks, dialogue filter, keybinds & Tournament brackets', () => {
    const profile = loadTrainerProfile();
    expect(getUnlockedOfflineSkins(profile).size).toBeGreaterThanOrEqual(STARTER_UNLOCKED_SKINS.length);

    const mockSummary: MatchSummary = {
      winnerTeamId: 'team_1',
      winnerTeamName: 'Equipo Rojo',
      winnerColor: '#EF4444',
      isDraw: false,
      totalTurns: 6,
      survivorSkins: [{ name: 'Charizorm', skinId: 'charizorm' }],
      awards: [],
      maxDrownedInOneTurn: 3,
      humanMovedThisMatch: false,
      tombstoneKills: 1,
      combosTriggered: 2,
      teamStats: [
        {
          teamId: 'team_1',
          teamName: 'Equipo Rojo',
          color: '#EF4444',
          aliveWorms: 2,
          totalDamageDealt: 320,
          superEffectiveHits: 3,
          kos: 3,
          drownings: 0,
          terrainDestroyed: 420,
        },
        {
          teamId: 'team_2',
          teamName: 'Equipo Azul',
          color: '#3B82F6',
          aliveWorms: 0,
          totalDamageDealt: 40,
          superEffectiveHits: 0,
          kos: 0,
          drownings: 3,
          terrainDestroyed: 120,
        },
      ],
    };

    const res = applyMatchProgression({
      summary: mockSummary,
      humanTeamId: 'team_1',
      humanInitialWormCount: 2,
    });
    expect(res.xpEarned).toBeGreaterThan(150);
    expect(computeLevelFromXp(res.profile.xp).level).toBeGreaterThanOrEqual(1);
    const unlockedIds = res.newlyUnlockedAchievements.map((a) => a.id);
    expect(unlockedIds).toContain('first_victory');
    expect(unlockedIds).toContain('drown_3_one_turn');
    expect(unlockedIds).toContain('win_no_move');
    expect(unlockedIds).toContain('tombstone_kill');

    // Dialogue filter + type rivalry quips
    expect(filterDialogueText('¡Joder, qué cabrón eres!', true)).not.toMatch(/joder|cabrón/i);
    expect(filterDialogueText('¡Joder, qué cabrón eres!', false)).toContain('Joder');
    expect(pickRivalryQuip('water', 'fire', () => 0.1)).toBeTruthy();

    // Editable target guard + keybind matching
    expect(isEditableEventTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'CANVAS' })).toBe(false);
    expect(matchesActionKey('KeyR', 'repeatShot', DEFAULT_KEY_BINDINGS)).toBe(true);

    // 4-player single-elimination TournamentManager (with explicit ELO seeds)
    const tm = new TournamentManager();
    const started = tm.start([
      { playerId: 'p1', name: 'Ash', elo: 1500 },
      { playerId: 'p2', name: 'Gary', elo: 1400 },
      { playerId: 'p3', name: 'Misty', elo: 1300 },
      { playerId: 'p4', name: 'Brock', elo: 1200 },
    ]);
    expect(started.ok).toBe(true);
    if (started.ok) {
      expect(started.state.size).toBe(4);
      // Standard seeding: #1 (p1) vs #4 (p4), #2 (p2) vs #3 (p3)
      const m1 = tm.getCurrentMatch()!;
      expect(m1.playerAId).toBe('p1');
      expect(m1.playerBId).toBe('p4');
      tm.recordWinner('p1');
      const m2 = tm.getCurrentMatch()!;
      expect(m2.playerAId).toBe('p2');
      expect(m2.playerBId).toBe('p3');
      tm.recordWinner('p2');
      const finalMatch = tm.getCurrentMatch()!;
      expect(finalMatch.roundIndex).toBe(1);
      expect(finalMatch.playerAId).toBe('p1');
      expect(finalMatch.playerBId).toBe('p2');
      const done = tm.recordWinner('p1')!;
      expect(done.active).toBe(false);
      expect(done.championId).toBe('p1');
      expect(done.championName).toBe('Ash');
    }
  });
});
