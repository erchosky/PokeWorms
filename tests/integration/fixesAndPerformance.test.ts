import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { isPerfectPower, releasePower } from '../../src/engine/charge';
import { emitHudSnapshot } from '../../src/engine/game/hud';
import { practiceArc } from '../../src/renderer/canvas/practiceArc';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT, MatchConfig } from '../../src/engine/types';
import { AccountStore } from '../../server/storage/AccountStore';

function createTwoTeamConfig(): MatchConfig {
  return {
    teams: [
      {
        id: 'team_red',
        name: 'Equipo Rojo',
        color: '#EF4444',
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', ownerPlayerId: 'p_red_1', ownerName: 'Red1' },
          { name: 'Pikaworm', skinId: 'pikaworm', ownerPlayerId: 'p_red_2', ownerName: 'Red2' },
        ],
      },
      {
        id: 'team_blue',
        name: 'Equipo Azul',
        color: '#3B82F6',
        controller: 'human',
        members: [
          { name: 'Blastworm', skinId: 'blastworm', ownerPlayerId: 'p_blue_1', ownerName: 'Blue1' },
          { name: 'Gengworm', skinId: 'gengworm', ownerPlayerId: 'p_blue_2', ownerName: 'Blue2' },
        ],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 133742,
    turnTime: 25,
    suddenDeathTurn: 10,
    crateFrequency: 2,
  };
}

function advanceToPlayerControl(engine: GameEngine, maxSteps = 240): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.fixedStep(FIXED_DT);
    if (engine.turnMachine.phase === 'PLAYER_CONTROL') return;
  }
}

describe('Core Bug Fixes, Delta Sync & UX Mechanics', () => {
  it('blocks NaN in aim, map click, and firePower without corrupting worm HP', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    advanceToPlayerControl(engine);

    const active = engine.getActiveWorm()!;
    const initialAim = active.aimAngle;
    engine.aimTowardWorldPoint(Number.NaN, Number.NaN);
    expect(Number.isFinite(active.aimAngle)).toBe(true);
    expect(active.aimAngle).toBe(initialAim);

    expect(engine.handleMapClick(Number.NaN, 100, false)).toBe(false);

    engine.selectWeapon('seed_bomb', false);
    engine.setInput({ fireJustPressed: true, fireHeld: true });
    engine.fixedStep(FIXED_DT);
    engine.setInput({ fireHeld: false, fireJustReleased: true, firePower: Number.NaN });
    for (let i = 0; i < 90; i++) engine.fixedStep(FIXED_DT);

    for (const w of engine.worms) {
      expect(Number.isFinite(w.hp)).toBe(true);
      expect(Number.isFinite(w.x)).toBe(true);
      expect(Number.isFinite(w.y)).toBe(true);
    }
  });

  it('clears stuck directional input when turn changes so next worm never walks automatically', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    advanceToPlayerControl(engine);

    // Hold right key right up to turn timeout
    engine.setInput({ right: true });
    for (let i = 0; i < 10; i++) engine.fixedStep(FIXED_DT);

    // Force timer to expire and advance into the next player's PLAYER_CONTROL
    engine.turnMachine.turnTimer = 0.01;
    let movedToNextTurn = false;
    const prevWormId = engine.activeWormId;
    for (let i = 0; i < 240; i++) {
      engine.fixedStep(FIXED_DT);
      if (engine.turnMachine.phase === 'PLAYER_CONTROL' && engine.activeWormId !== prevWormId) {
        movedToNextTurn = true;
        break;
      }
    }
    expect(movedToNextTurn).toBe(true);

    const nextWorm = engine.getActiveWorm()!;
    const startX = nextWorm.x;
    for (let i = 0; i < 60; i++) engine.fixedStep(FIXED_DT);
    // Must stay still (no 78px ghost walk!)
    expect(Math.abs(nextWorm.x - startX)).toBeLessThan(2);
  });

  it('uses the release tick for the gold indicator and the actual shot at both edges', () => {
    for (const ratio of [.70, .71, .80, .81]) {
      const engine = new GameEngine(createTwoTeamConfig());
      advanceToPlayerControl(engine);
      engine.selectWeapon('seed_bomb');
      engine.setInput({ fireJustPressed: true, fireHeld: true });
      engine.tick(FIXED_DT);
      const worm = engine.getActiveWorm()!;
      worm.chargeRatio = ratio;
      const preview = practiceArc(engine, worm, engine.getActiveTeam()!);
      expect(preview.power).toBe(releasePower(ratio, false));
      expect(releasePower(ratio, true)).toBe(ratio);
      engine.setInput({ fireHeld: false, fireJustReleased: true });
      engine.tick(FIXED_DT);
      expect(engine.projectiles[0].perfectShot).toBe(isPerfectPower(preview.power));
      expect(preview.shot.perfectShot).toBe(ratio === .71 || ratio === .80);
    }
  });

  it('updates the controls on a camera change between simulation steps', () => {
    const onHudUpdate = vi.fn();
    const engine = new GameEngine(createTwoTeamConfig(), { onHudUpdate });
    emitHudSnapshot(engine);
    onHudUpdate.mockClear();
    engine.camera.toggleOverview();
    emitHudSnapshot(engine);
    emitHudSnapshot(engine);
    expect(onHudUpdate).toHaveBeenCalledTimes(1);
    expect(onHudUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ overview: true }));
    engine.centerCameraOnActiveWorm();
    emitHudSnapshot(engine);
    expect(onHudUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ overview: undefined }));
  });

  it('cancels an active shot charge safely when cancelCharge is sent (tab blur fix)', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    advanceToPlayerControl(engine);

    engine.selectWeapon('seed_bomb', false);
    engine.setInput({ fireJustPressed: true, fireHeld: true });
    for (let i = 0; i < 15; i++) engine.fixedStep(FIXED_DT);
    expect(engine.turnMachine.phase).toBe('CHARGING');

    // Tab switches away -> cancelCharge: true
    engine.setInput({ cancelCharge: true });
    engine.fixedStep(FIXED_DT);

    expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
    expect(engine.projectiles.length).toBe(0);
    expect(engine.getActiveWorm()!.isCharging).toBe(false);
  });

  it('decrements killCamTimer cleanly inside fixedStep() for authoritative online servers', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    advanceToPlayerControl(engine);

    (engine as unknown as { killCamTimer: number }).killCamTimer = 0.6;
    expect(engine.getHudSnapshot().killCamActive).toBe(true);

    // Step 1 second via fixedStep (just like PokeMatchRoom does!)
    for (let i = 0; i < 65; i++) {
      engine.fixedStep(FIXED_DT);
    }

    expect(engine.getHudSnapshot().killCamActive).toBe(false);
  });

  it('produces compact quantized delta snapshots that accurately sync remote clients', () => {
    const cfg = createTwoTeamConfig();
    const serverEngine = new GameEngine(cfg);
    const clientEngine = new GameEngine(cfg);
    clientEngine.setRemoteControlled(true, 'p_red_1');

    advanceToPlayerControl(serverEngine);

    const fullSnap = serverEngine.getNetworkSnapshot(1);
    const fullBytes = JSON.stringify(fullSnap).length;
    clientEngine.applyWireSync(fullSnap);

    // Prime delta baseline
    serverEngine.getNetworkDeltaSnapshot(1);

    // Move active worm slightly on server
    serverEngine.setInput({ right: true });
    for (let i = 0; i < 6; i++) serverEngine.fixedStep(FIXED_DT);
    serverEngine.setInput({ right: false });

    const delta = serverEngine.getNetworkDeltaSnapshot(2);
    expect(delta).not.toBeNull();
    const deltaBytes = JSON.stringify(delta).length;

    // Delta packet should be dramatically smaller than a full snapshot!
    expect(deltaBytes).toBeLessThan(fullBytes * 0.35);

    clientEngine.applyWireSync(delta!);
    const serverWorm = serverEngine.getActiveWorm()!;
    const clientWorm = clientEngine.getActiveWorm()!;
    expect(Math.abs(clientWorm.x - serverWorm.x)).toBeLessThan(0.2);
    expect(clientWorm.hp).toBe(serverWorm.hp);

    // Idle frame with zero state changes returns null (saves 100% bandwidth!)
    const idleDelta = serverEngine.getNetworkDeltaSnapshot(3);
    expect(idleDelta).toBeNull();
  });

  it('honours remote cancellation even with a held fire button on the owning client', () => {
    const cfg = createTwoTeamConfig();
    const server = new GameEngine(cfg);
    const client = new GameEngine(cfg);
    advanceToPlayerControl(server);
    client.setRemoteControlled(true, server.getActiveWorm()!.ownerPlayerId!);
    for (const full of [false, true]) {
      server.setInput({ fireHeld: true, fireJustPressed: true });
      for (let i = 0; i < 10; i++) server.fixedStep(FIXED_DT);
      client.applyWireSync(server.getNetworkSnapshot(1));
      client.setInput({ fireHeld: true });
      expect(client.getActiveWorm()!.isCharging).toBe(true);
      server.setInput({ cancelCharge: true });
      client.applyWireSync(full ? server.getNetworkSnapshot(2) : server.getNetworkDeltaSnapshot(2)!);
      client.tick(FIXED_DT);
      expect(client.getActiveWorm()).toMatchObject({ isCharging: false, chargeRatio: 0 });
      expect(client.turnMachine.phase).toBe('PLAYER_CONTROL');
    }
  });

  it('heals missed shield changes and animates authoritative HP between packets', () => {
    const cfg = createTwoTeamConfig();
    const server = new GameEngine(cfg);
    const client = new GameEngine(cfg);
    client.setRemoteControlled(true, null);
    advanceToPlayerControl(server);
    const source = server.getActiveWorm()!;
    source.shieldActive = true;
    client.applyWireSync(server.getNetworkSnapshot(1));
    const mirror = client.getActiveWorm()!;
    expect(mirror.shieldActive).toBe(true);
    source.shieldActive = false;
    const lost = server.getNetworkDeltaSnapshot(2);
    expect(lost?.w).toContainEqual(expect.objectContaining({ id: source.id, sh: false }));
    client.applyWireSync(server.getNetworkDeltaSnapshot(3, true)!);
    expect(mirror.shieldActive).toBe(false);

    const fullHp = source.hp;
    for (const tick of [4, 5]) {
      source.hp -= 10;
      source.recentDamageTaken = fullHp - source.hp;
      source.recentDamageTimer = 1.9;
      client.applyWireSync(server.getNetworkDeltaSnapshot(tick)!);
      client.tick(0.05);
      expect(mirror.hp).toBe(source.hp);
      expect(mirror.displayHp).toBeGreaterThan(source.hp);
      expect(mirror.displayHp).toBeLessThan(fullHp);
      expect(mirror.recentDamageTaken).toBe(fullHp - source.hp);
    }
    expect(server.getNetworkDeltaSnapshot(6)).toBeNull();
    for (let i = 0; i < 45; i++) client.tick(0.05);
    expect(mirror.displayHp).toBe(source.hp);
    expect(mirror.recentDamageTaken).toBe(0);
    source.hp += 10;
    client.applyWireSync(server.getNetworkDeltaSnapshot(7)!);
    client.tick(0.05);
    expect(mirror.displayHp).toBe(source.hp - 7);
    source.displayHp = source.hp;
    source.recentDamageTaken = source.recentDamageTimer = 0;
    source.shieldActive = true;
    client.applyWireSync(server.getNetworkSnapshot(8));
    expect(client.getActiveWorm()).toMatchObject({
      displayHp: source.hp, recentDamageTaken: 0, recentDamageTimer: 0, shieldActive: true,
    });
  });

  it('records exact per-player stats instead of averaging across teammates', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    advanceToPlayerControl(engine);

    const p1 = engine.worms.find((w) => w.ownerPlayerId === 'p_red_1')!;
    const p2 = engine.worms.find((w) => w.ownerPlayerId === 'p_red_2')!;
    const enemy = engine.worms.find((w) => w.ownerPlayerId === 'p_blue_1')!;

    engine.stats.recordDamage(p1.teamId, p1.id, enemy.teamId, 75, true, p1.ownerPlayerId);
    engine.stats.recordKO(p1.teamId, enemy.teamId, p1.ownerPlayerId);

    const summary = engine.stats.buildSummary(engine.teams, engine.worms, 3);
    expect(summary.playerStats).toBeDefined();
    expect(summary.playerStats!['p_red_1']?.damageDealt).toBe(75);
    expect(summary.playerStats!['p_red_1']?.kos).toBe(1);
    expect(summary.playerStats!['p_red_2']?.damageDealt ?? 0).toBe(0);
    expect(summary.playerStats!['p_red_2']?.kos ?? 0).toBe(0);
    expect(p2.ownerPlayerId).toBe('p_red_2');
  });

  it('normalizes usernames identically on registration and login ("Ash Ketchum" -> ashketchum)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-norm-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const reg = await store.register('Ash Ketchum', 'Pikachu!2026', 'Ash K.', 'pikaworm');
      expect(reg.account.username).toBe('ashketchum');

      // Logging in with spaces/uppercase must succeed just like registration!
      const login = await store.login('Ash Ketchum', 'Pikachu!2026');
      expect(login.account.id).toBe(reg.account.id);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HUD and remote interpolation regressions', () => {
  it('updates the nearest opponent without moving the player and preserves old HUD snapshots', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    const player = engine.getActiveWorm()!;
    const [a, b] = engine.worms.filter(w => w.teamId !== player.teamId);
    a.x = player.x + 10;
    b.x = player.x + 30;
    a.y = b.y = player.y;
    const before = engine.getHudSnapshot();
    expect(before.nearestEnemyName).toBe(a.name);
    a.x += 60;
    const moved = engine.getHudSnapshot();
    expect(moved.nearestEnemyName).toBe(b.name);
    expect(moved.teams).toBe(before.teams);
    b.hp = 0;
    const after = engine.getHudSnapshot();
    expect(after.nearestEnemyName).toBe(a.name);
    const index = engine.teams.findIndex(t => t.id === b.teamId);
    expect(before.teams[index].aliveCount).toBe(2);
    expect(after.teams[index].aliveCount).toBe(1);
    expect(after.teams[1 - index]).toBe(before.teams[1 - index]);
  });

  it('tracks crates by ID across removals, additions, jumps and timer-only packets', () => {
    const engine = new GameEngine(createTwoTeamConfig());
    engine.setRemoteControlled(true);
    const crate = (id: string, x: number) => ({
      id, x, y: 80, kind: 'ammo' as const, alive: true, vy: 0,
      grounded: false, parachute: true, bobPhase: 0,
    });
    engine.crates = [crate('a', 5), crate('b', 60), crate('c', 90)];
    engine.applyNetworkDelta({ d: 1, tk: 3, et: 0, cr: [crate('b', 80), crate('d', 10), crate('c', 300)] });
    expect(engine.crates.map(c => c.prevX)).toEqual([60, 10, 300]);
    engine.remoteInterpolateElapsed = engine.remoteSnapshotInterval / 2;
    engine.applyNetworkDelta({ d: 1, tk: 6, et: 0.1, tt: 24 });
    expect(engine.crates[0].prevX).toBe(70);
    engine.remoteInterpolateElapsed = engine.remoteSnapshotInterval;
    engine.applyNetworkDelta({ d: 1, tk: 9, et: 0.2, tt: 23.5 });
    expect(engine.crates[0].prevX).toBe(80);
  });
});
