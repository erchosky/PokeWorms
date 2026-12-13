import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import { GameEngine } from '../../src/engine/GameEngine';
import { CombatResolver } from '../../src/engine/CombatResolver';
import { GamepadPoller, sanitizeKeyBindings } from '../../src/engine/InputManager';
import { PRNG } from '../../src/engine/PRNG';
import { TERRAIN_EARTH, TerrainMask } from '../../src/engine/TerrainMask';
import { isLocalDevHost } from '../../src/net/onlineStorage';
import { GuestSessionResponse, LobbySnapshot, MatchInitPayload, PROTOCOL_VERSION } from '../../src/net/protocol';
import { useGameStore } from '../../src/store/useGameStore';
import { mountApiRoutes } from '../../server/apiRoutes';
import { presenceRegistry } from '../../server/presenceRegistry';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { PartyRoom } from '../../server/rooms/PartyRoom';
import { TournamentManager } from '../../server/rooms/TournamentManager';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { rateLimiter } from '../../server/security/RateLimiter';
import { maskProfanity, safeSlice, validatePasswordStrength } from '../../server/security/textSanitizer';
import { accountStore } from '../../server/storage/AccountStore';

const AUDIT_PORT = 2697;

async function issueGuest(): Promise<GuestSessionResponse> {
  const res = await fetch(`http://localhost:${AUDIT_PORT}/api/guest/session`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as GuestSessionResponse;
}

function waitForMsg<T>(
  room: { onMessage: (type: string, cb: (msg: T) => void) => void },
  type: string,
  predicate?: (msg: T) => boolean,
  timeoutMs: number = 6000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeoutMs);
    room.onMessage(type, (msg: T) => {
      if (!predicate || predicate(msg)) {
        clearTimeout(timer);
        resolve(msg);
      }
    });
  });
}

describe('Audit Regression Suite (Security, Spectators, Tournaments, Save/Resume, Girder, Stats)', () => {
  let gameServer: Server;

  beforeAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    gameServer = new Server({
      gracefullyShutdown: false,
      transport: new WebSocketTransport({ maxPayload: 4096 }),
      express: (app) => {
        mountApiRoutes(app, true);
        app.get('/assets/test.js', (_req, res) => res.type('js').send('export {};'));
      },
    });
    gameServer.define('poke_match', PokeMatchRoom);
    gameServer.define('party_lobby', PartyRoom);
    await gameServer.listen(AUDIT_PORT);
  });

  afterAll(async () => {
    await gameServer.gracefullyShutdown(false);
  });

  it('blocks __proto__ prototype pollution on /api/telemetry/balance and rejects fake/empty keys', async () => {
    const g = await issueGuest();
    const res = await fetch(`http://localhost:${AUDIT_PORT}/api/telemetry/balance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${g.guestToken}`,
      },
      body: '{"weapons":{"__proto__":{"shots":99,"totalDamage":999},"invented_gun":{"shots":5}}}',
    });
    expect(res.status).toBe(400);
    // Object.prototype must remain 100% unpolluted!
    expect(({} as Record<string, unknown>).shots).toBeUndefined();
    expect(({} as Record<string, unknown>).totalDamage).toBeUndefined();
  });

  it('validates strict RFC-1918 IPv4 in isLocalDevHost, rejects abc123de, masks spaced profanity, and slices emojis safely', () => {
    expect(isLocalDevHost('localhost')).toBe(true);
    expect(isLocalDevHost('127.0.0.1')).toBe(true);
    expect(isLocalDevHost('192.168.1.42')).toBe(true);
    expect(isLocalDevHost('10.0.0.12')).toBe(true);
    expect(isLocalDevHost('10.evil.com')).toBe(false);
    expect(isLocalDevHost('192.168.attacker.com')).toBe(false);
    expect(isLocalDevHost('172.16.evil.org')).toBe(false);

    expect(validatePasswordStrength('abc123de')).not.toBeNull();
    expect(validatePasswordStrength('P0keWorms!2026')).toBeNull();

    expect(maskProfanity('eres un p u t a')).not.toContain('p u t a');
    const emojiStr = '🔥🔥🔥🔥🔥abc';
    const sliced = safeSlice(emojiStr, 3);
    expect(sliced).toBe('🔥🔥🔥');
    expect(sliced.length).toBe(6); // 3 full surrogate pairs, zero broken code units
  });

  it('lets a spectator join a 1v1 room without stealing the second player slot AND lets a spectator watch a full 2/2 match', async () => {
    const g1 = await issueGuest();
    const g2 = await issueGuest();
    const gSpec = await issueGuest();
    const sdk1 = new Client(`ws://localhost:${AUDIT_PORT}`);
    const sdk2 = new Client(`ws://localhost:${AUDIT_PORT}`);
    const sdkSpec = new Client(`ws://localhost:${AUDIT_PORT}`);

    const r1 = await sdk1.create('poke_match', {
      mode: '1v1',
      privacy: 'public',
      fillWithBots: false,
      guestToken: g1.guestToken,
      name: 'P1',
      protocolVersion: PROTOCOL_VERSION,
    });
    r1.onMessage('chat_msg', () => {});
    r1.onMessage('session_identity', () => {});
    r1.onMessage('state_sync', () => {});
    r1.onMessage('engine_events', () => {});
    // Listen BEFORE anyone else joins: the "2 players + 1 spectator" lobby_state can arrive within
    // milliseconds of P2's join, and a listener added afterwards would miss it (flaky when fast).
    const lobbySnapP = waitForMsg<LobbySnapshot>(
      r1,
      'lobby_state',
      (s) => s.players.length === 2 && (s.spectatorsCount ?? 0) === 1,
    );

    // Spectator joins lobby FIRST — must NOT block Player 2 from joining 1v1!
    const rSpec = await sdkSpec.joinById(r1.roomId, {
      guestToken: gSpec.guestToken,
      name: 'Spec1',
      protocolVersion: PROTOCOL_VERSION,
      spectate: true,
    });
    rSpec.onMessage('chat_msg', () => {});
    rSpec.onMessage('state_sync', () => {});
    rSpec.onMessage('engine_events', () => {});

    // Player 2 joins the 1v1 room cleanly despite spectator already inside!
    const r2 = await sdk2.joinById(r1.roomId, {
      guestToken: g2.guestToken,
      name: 'P2',
      protocolVersion: PROTOCOL_VERSION,
    });
    r2.onMessage('chat_msg', () => {});
    r2.onMessage('session_identity', () => {});
    r2.onMessage('state_sync', () => {});
    r2.onMessage('engine_events', () => {});

    const lobbySnap = await lobbySnapP;
    expect(lobbySnap.players.length).toBe(2);
    expect(lobbySnap.spectatorsCount).toBe(1);

    // Start the full 2/2 match and confirm spectator receives live match_init
    const specInitP = waitForMsg<MatchInitPayload>(rSpec, 'match_init');
    r1.send('start_match');
    const specInit = await specInitP;
    expect(specInit.snapshot.worms.length).toBe(6); // 3v3 in 1v1

    await rSpec.leave();
    await r2.leave();
    await r1.leave();
  });

  it('completes 5-player and 6-player tournaments cleanly to a champion with ELO-seeded BYEs', () => {
    for (const count of [5, 6, 7]) {
      const tm = new TournamentManager();
      const players = Array.from({ length: count }, (_, i) => ({
        playerId: `p${i + 1}`,
        name: `Player${i + 1}`,
        elo: 1500 - i * 80,
      }));
      const start = tm.start(players);
      expect(start.ok).toBe(true);
      if (!start.ok) continue;
      expect(start.byeCount).toBe(8 - count);

      let safety = 0;
      while (tm.isActive() && safety < 12) {
        safety++;
        const cur = tm.getCurrentMatch();
        expect(cur).not.toBeNull();
        expect(cur!.playerAId).toBeTruthy();
        expect(cur!.playerBId).toBeTruthy();
        tm.recordWinner(cur!.playerAId!);
      }
      const finalSnap = tm.getSnapshot()!;
      expect(finalSnap.active).toBe(false);
      expect(finalSnap.championId).toBe('p1'); // #1 ELO seed wins every match cleanly
    }
  });

  it('preserves exact terrain craters and PRNG state across exportLocalSaveState / restoreLocalSaveState', () => {
    const cfg = {
      seed: 777123,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'classic' as const,
      teams: [
        { id: 't1', name: 'R', color: '#EF4444', controller: 'human' as const, members: [{ name: 'A', skinId: 'charizorm' as const }] },
        { id: 't2', name: 'B', color: '#3B82F6', controller: 'human' as const, members: [{ name: 'B', skinId: 'blastworm' as const }] },
      ],
    };
    const eng1 = new GameEngine(cfg);
    // Carve a big crater directly into solid terrain and advance RNG
    const w0 = eng1.worms[0];
    eng1.terrain.carveCircle(w0.x, w0.y + 24, 52);
    eng1.rng.next();
    eng1.rng.next();
    eng1.aiRng.next();
    eng1.dialogueRng.next();
    eng1.lastFiredWeaponId = 'seed_bomb';
    eng1.lastFiredWormId = w0.id;
    eng1.lastFiredPower = .79;
    eng1.stats.recordWeaponUse('seed_bomb', w0.teamId);
    eng1.stats.recordWeaponUse('seed_bomb', w0.teamId);
    const saved = JSON.parse(JSON.stringify(eng1.exportLocalSaveState()));
    const expectedNextRng = eng1.rng.next();
    expect(saved.terrainRle && saved.terrainRle.length).toBeGreaterThan(10);

    // Restore into a brand-new GameEngine instance
    const eng2 = new GameEngine(cfg);
    eng2.restoreLocalSaveState(saved);
    expect(eng2.terrain.isSolid(w0.x, w0.y + 24)).toBe(false);
    expect(eng2.rng.next()).toBe(expectedNextRng);
    expect(eng2.aiRng.next()).toBe(eng1.aiRng.next());
    expect(eng2.dialogueRng.next()).toBe(eng1.dialogueRng.next());
    expect(eng2.lastFiredWormId).toBe(w0.id);
    expect(eng2.lastFiredWeaponId).toBe('seed_bomb');
    expect(eng2.lastFiredPower).toBe(.79);
    expect(eng2.stats.weaponUsesByTeam(w0.teamId, 'seed_bomb')).toBe(2);
  });

  it('prevents Rock Girder from trapping worms across its full 92px span and normalizes all Ranked stats', () => {
    const cfg = {
      seed: 55501,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'competitive' as const,
      normalizeStats: true,
      teams: [
        { id: 't1', name: 'R', color: '#EF4444', controller: 'human' as const, members: [{ name: 'Pika', skinId: 'pikaworm' as const }] },
        { id: 't2', name: 'B', color: '#3B82F6', controller: 'human' as const, members: [{ name: 'Snor', skinId: 'snorworm' as const }] },
      ],
    };
    const eng = new GameEngine(cfg);
    eng.turnMachine.phase = 'PLAYER_CONTROL';
    const w = eng.getActiveWorm()!;
    eng.selectWeapon('rock_girder', false);

    // Click 42px horizontally from worm center — inside 92px girder half-length (46px)! MUST be rejected!
    const ok = eng.handleMapClick(w.x + 42, w.y, false, 0);
    expect(ok).toBe(false);

    // Normalized stats equal weight, knockback, stamina, and status immunity across Pikaworm & Snorworm
    expect(CombatResolver.getEffectiveWeight(eng.worms[0])).toBe(CombatResolver.getEffectiveWeight(eng.worms[1]));
    expect(CombatResolver.getEffectiveKnockbackMod(eng.worms[0])).toBe(CombatResolver.getEffectiveKnockbackMod(eng.worms[1]));
    expect(eng.worms[0].maxStamina).toBe(eng.worms[1].maxStamina);
    expect(CombatResolver.canApplyStatus(eng.worms[0], 'paralyze')).toBe(true);
  });

  it('allows CORS preflight with X-Protocol-Version header from frontend origin', async () => {
    const res = await fetch(`http://localhost:${AUDIT_PORT}/api/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'Content-Type, Authorization, X-Protocol-Version',
      },
    });
    expect(res.status).toBe(204);
    const allowed = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    expect(allowed).toContain('x-protocol-version');
  });

  it('serves same-origin app assets on the listening port and keeps the API policy', async () => {
    const origin = `http://localhost:${AUDIT_PORT}`;
    const asset = await fetch(`${origin}/assets/test.js`, { headers: { Origin: origin } });
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('javascript');
    expect(asset.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");

    const health = await fetch(`${origin}/api/health`, { headers: { Origin: origin } });
    expect(health.status).toBe(200);
    expect(health.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('0-HP active worm switches to a living teammate instead of skipping the whole team turn', () => {
    const cfg = {
      seed: 91234,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'classic' as const,
      teams: [
        {
          id: 't1',
          name: 'Rojo',
          color: '#EF4444',
          controller: 'human' as const,
          members: [
            { name: 'W1', skinId: 'charizorm' as const },
            { name: 'W2', skinId: 'pikaworm' as const },
          ],
        },
        {
          id: 't2',
          name: 'Azul',
          color: '#3B82F6',
          controller: 'human' as const,
          members: [
            { name: 'B1', skinId: 'blastworm' as const },
            { name: 'B2', skinId: 'venuworm' as const },
          ],
        },
      ],
    };
    const eng = new GameEngine(cfg);
    const w1 = eng.getActiveWorm()!;
    w1.hp = 0; // Active worm hits 0 HP right before PLAYER_CONTROL
    eng.turnMachine.transitionTo('PLAYER_CONTROL', 0);

    // Team must NOT lose its turn: living teammate W2 takes control in PLAYER_CONTROL!
    expect(eng.turnMachine.phase).toBe('PLAYER_CONTROL');
    expect(eng.getActiveWorm()?.id).not.toBe(w1.id);
    expect(eng.getActiveWorm()?.alive).toBe(true);
    expect(eng.getActiveWorm()?.hp).toBeGreaterThan(0);
    expect(w1.alive).toBe(false);
  });

  it('TerrainMask incremental coarse cache detects detached chunks identically for beam/small carves and RLE restore', () => {
    const mask = new TerrainMask(320, 240);
    // Build a tall pillar grounded at bottom (y=239) with an upper block joined by a thin neck
    for (let y = 160; y < 240; y++) {
      for (let x = 140; x < 180; x++) mask.set(x, y, TERRAIN_EARTH);
    }
    for (let y = 120; y < 160; y++) {
      for (let x = 152; x < 168; x++) mask.set(x, y, TERRAIN_EARTH);
    }
    for (let y = 70; y < 120; y++) {
      for (let x = 136; x < 184; x++) mask.set(x, y, TERRAIN_EARTH);
    }

    // Prime the incremental cache via an unrelated check first
    expect(mask.extractDetachedChunks(40, 40, 20).length).toBe(0);

    // Now sever the neck with carveBeam (Dig / Hyper Beam) and call extractDetachedChunks with a small radius
    mask.carveBeam(130, 140, 190, 140, 12);
    const chunks = mask.extractDetachedChunks(160, 140, 14);
    expect(chunks.length).toBe(1);
    expect(chunks[0].pixelCount).toBeGreaterThan(500);
  });

  it('post-resume continuation preserves sudden death round, entity IDs, MatchStats, prevX/prevY, lastShot, and PRNG(0)', () => {
    const prng = new PRNG(1);
    prng.setState(0);
    expect(prng.getState()).toBe(0);

    const cfg = {
      seed: 314159,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 1,
      crateFrequency: 0.4,
      scheme: 'classic' as const,
      teams: [
        { id: 't1', name: 'R', color: '#EF4444', controller: 'human' as const, members: [{ name: 'A', skinId: 'charizorm' as const }] },
        { id: 't2', name: 'B', color: '#3B82F6', controller: 'human' as const, members: [{ name: 'B', skinId: 'blastworm' as const }] },
      ],
    };
    const eng1 = new GameEngine(cfg);
    eng1.stats.recordDamage('t1', eng1.worms[0].id, 't2', 42, true);
    eng1.worms[0].lastShot = {
      weaponId: 'flamethrower',
      points: [{ x: 100, y: 100 }],
      impactX: 200,
      impactY: 150,
      facing: 1,
      aimAngle: 0.5,
      power: 0.7,
    };
    // Trigger SUDDEN_DEATH_UPDATE once in round 1
    eng1.turnMachine.transitionTo('SUDDEN_DEATH_UPDATE', 1.0);
    const waterAfterFirstSD = eng1.waterLevel;
    const hpAfterFirstSD = eng1.worms[0].hp;

    const saved = eng1.exportLocalSaveState();
    const eng2 = new GameEngine(cfg);
    eng2.restoreLocalSaveState(saved);

    // 1) prevX/prevY snapped so frame 1 has 0px jump
    expect(eng2.worms[0].prevX).toBe(eng2.worms[0].x);
    expect(eng2.worms[0].prevY).toBe(eng2.worms[0].y);
    // 2) lastShot restored
    expect(eng2.worms[0].lastShot?.power).toBe(0.7);
    // 3) Re-entering SUDDEN_DEATH_UPDATE in the SAME round does NOT rise water or drain HP a second time!
    eng2.turnMachine.transitionTo('VICTORY_CHECK', 0);
    eng2.turnMachine.transitionTo('SUDDEN_DEATH_UPDATE', 1.0);
    expect(eng2.waterLevel).toBe(waterAfterFirstSD);
    expect(eng2.worms[0].hp).toBe(hpAfterFirstSD);
    // 4) MatchStats survived resume
    const summary = eng2.stats.buildSummary(eng2.teams, eng2.worms, eng2.turnMachine.turnCount);
    expect(summary.teamStats.find((t) => t.teamId === 't1')?.totalDamageDealt).toBe(42);
  });

  it('prevents spectators from receiving Red Team XP in finishMatch, deduplicates KeyBindings, and fixes Gamepad Start + dual-pad drift', () => {
    // 1) Keybind deduplication: { moveLeft: 'KeyD' } MUST NOT leave KeyD duplicated on moveRight!
    const kb = sanitizeKeyBindings({ moveLeft: 'KeyD' });
    const values = Object.values(kb);
    expect(new Set(values).size).toBe(values.length);
    expect(kb.moveLeft).toBe('KeyD');
    expect(kb.moveRight).not.toBe('KeyD');

    // 2) Gamepad Start does NOT double-fire across reset(false), and button-press pad beats stick-drift pad!
    const origGetGamepads = (navigator as unknown as { getGamepads?: unknown }).getGamepads;
    let pads: Array<{ connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[] }> = [
      { connected: true, mapping: 'standard', axes: [0.45, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) },
      { connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, (_, idx) => ({ pressed: idx === 0, value: idx === 0 ? 1 : 0 })) },
    ];
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => pads,
    });
    try {
      const gp = new GamepadPoller();
      const f1 = gp.poll();
      expect(f1?.fireHeld).toBe(true); // Pad 1 pressing Fire beats Pad 0 stick drift!
      expect(f1?.right).toBe(false);

      // Hold Start on frame 1, call reset(false), keep holding Start on frame 2 -> pausePressed MUST be false on frame 2!
      pads = [
        { connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, (_, idx) => ({ pressed: idx === 9, value: idx === 9 ? 1 : 0 })) },
      ];
      const p1 = gp.poll();
      expect(p1?.pausePressed).toBe(true);
      gp.reset(false);
      const p2 = gp.poll();
      expect(p2?.pausePressed).toBe(false);
    } finally {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: origGetGamepads,
      });
    }

    // 3) Online spectator finishMatch MUST NOT earn Red Team XP/progression!
    useGameStore.setState({
      activeMatchConfig: {
        seed: 1,
        biome: 'kanto_meadow',
        topography: 'islands',
        turnTime: 30,
        suddenDeathTurn: 12,
        crateFrequency: 0.4,
        scheme: 'classic',
        teams: [
          { id: 'team_1', name: 'Rojo', color: '#EF4444', controller: 'human', members: [{ name: 'A', skinId: 'charizorm', ownerPlayerId: 'player_red' }] },
          { id: 'team_2', name: 'Azul', color: '#3B82F6', controller: 'human', members: [{ name: 'B', skinId: 'blastworm', ownerPlayerId: 'player_blue' }] },
        ],
      },
    });
    useGameStore.getState().finishMatch(
      {
        winnerTeamId: 'team_1',
        winnerTeamName: 'Rojo',
        winnerColor: '#EF4444',
        isDraw: false,
        totalTurns: 6,
        teamStats: [
          { teamId: 'team_1', teamName: 'Rojo', color: '#EF4444', aliveWorms: 2, totalDamageDealt: 200, superEffectiveHits: 2, kos: 3, drownings: 0, terrainDestroyed: 100 },
          { teamId: 'team_2', teamName: 'Azul', color: '#3B82F6', aliveWorms: 0, totalDamageDealt: 50, superEffectiveHits: 0, kos: 1, drownings: 0, terrainDestroyed: 40 },
        ],
        survivorSkins: [{ name: 'A', skinId: 'charizorm' }],
        awards: [],
      },
      'spectator_xyz',
    );
    expect(useGameStore.getState().lastProgressionReward).toBeNull();
  });

  it('PresenceRegistry hides private room codes and resets matched rooms reliably by roomId', () => {
    presenceRegistry.setStatus(
      'priv_user_1',
      'in_lobby',
      'En sala 1V1',
      { kind: 'room', code: 'SECRET', isPrivate: true },
      'room_priv_99',
    );
    const status = presenceRegistry.getStatus('priv_user_1');
    expect(status.joinableCode).toBeUndefined();
    expect(status.detail).not.toContain('SECRET');

    presenceRegistry.setOnlineIfRoomMatches('priv_user_1', '', 'room_priv_99');
    expect(presenceRegistry.getStatus('priv_user_1').status).toBe('online');
  });

  it('supports GDPR account deletion via DELETE /api/auth/account and automatic season soft-reset', async () => {
    const regRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'gdpr_user_1',
        password: 'StrongPassword!99',
        displayName: 'GDPRTester',
      }),
    });
    expect(regRes.status).toBe(201);
    const { token } = (await regRes.json()) as { token: string };

    const delRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ password: 'StrongPassword!99' }),
    });
    expect(delRes.status).toBe(200);

    // Token is immediately invalid after deletion
    const meRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meRes.status).toBe(401);

    // Season transition helper executes cleanly
    const transitioned = accountStore.ensureCurrentSeason('S2-2026');
    expect(transitioned).toBe(true);
    expect(accountStore.ensureCurrentSeason('S2-2026')).toBe(false);
  });
});
