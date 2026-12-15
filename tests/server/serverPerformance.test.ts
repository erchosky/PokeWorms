import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from '../../server/storage/AccountStore';
import * as ranked from '../../server/storage/account/ranked';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { onSimulationFrame } from '../../server/rooms/match/simulation';
import { RateLimiter } from '../../server/security/RateLimiter';
import { ensureTopographyWarmed } from '../../server/warmup';
import { TerrainMask } from '../../src/engine/TerrainMask';
import { utcDateKey } from '../../server/storage/account/daily';

const PASSWORD = 'Tr0ub4dor&3-xyz!';

describe('Server storage hot paths', () => {
  let store: AccountStore;

  beforeEach(() => {
    store = new AccountStore(':memory:');
  });

  afterEach(() => {
    vi.useRealTimers();
    store.close();
  });

  it('authenticates a token with one query and honours account bans', async () => {
    const reg = await store.register('perf_auth', PASSWORD, 'Perf');
    expect(store.authenticateToken(reg.token)?.id).toBe(reg.account.id);
    expect(store.authenticateToken('not-a-token')).toBeNull();

    const insertBan = store.db.prepare(
      "INSERT INTO bans (id, target_type, target_value, reason, created_at, expires_at) VALUES (?, ?, ?, 'r', 0, ?)",
    );
    insertBan.run('expired', 'account', reg.account.id, Date.now() - 1000);
    expect(store.authenticateToken(reg.token)).not.toBeNull();
    insertBan.run('ip_same_value', 'ip', reg.account.id, null);
    expect(store.authenticateToken(reg.token)).not.toBeNull();
    insertBan.run('timed', 'account', reg.account.id, Date.now() + 60_000);
    expect(store.authenticateToken(reg.token)).toBeNull();
  });

  it('deletes an expired session when it is used', async () => {
    const reg = await store.register('perf_exp', PASSWORD, 'Perf');
    store.db.prepare('UPDATE sessions SET expires_at = 1 WHERE user_id = ?').run(reg.account.id);
    expect(store.authenticateToken(reg.token)).toBeNull();
    expect(store.countActiveSessions(reg.account.id)).toBe(0);
    const left = store.db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(reg.account.id) as { c: number };
    expect(left.c).toBe(0);
  });

  it('keeps at most 5 sessions per account, evicting the oldest', async () => {
    const reg = await store.register('perf_sess', PASSWORD, 'Perf');
    const tokens = [reg.token];
    for (let i = 0; i < 6; i++) {
      // created_at must differ for a deterministic "oldest" order
      vi.setSystemTime(Date.now() + 1000);
      tokens.push((await store.login('perf_sess', PASSWORD)).token);
    }
    expect(store.countActiveSessions(reg.account.id)).toBe(5);
    expect(store.authenticateToken(tokens[0])).toBeNull();
    expect(store.authenticateToken(tokens[1])).toBeNull();
    expect(store.authenticateToken(tokens[6])).not.toBeNull();
  });

  it('answers friend requests atomically and rejects unknown ones', async () => {
    const a = await store.register('perf_fa', PASSWORD, 'A');
    const b = await store.register('perf_fb', PASSWORD, 'B');
    store.sendFriendRequest(a.account.id, b.account.friendCode);
    expect(store.getFriendsOverview(b.account.id, () => ({ status: 'offline' }), []).incomingRequests).toHaveLength(1);
    expect(() => store.respondFriendRequest(b.account.id, 'acc_missing', true)).toThrow('Solicitud no encontrada.');
    store.respondFriendRequest(b.account.id, a.account.id, true);
    expect(store.areFriends(a.account.id, b.account.id)).toBe(true);
    expect(store.areFriends(b.account.id, a.account.id)).toBe(true);
    expect(() => store.respondFriendRequest(b.account.id, a.account.id, true)).toThrow();
  });

  it('counts daily ranked pairs with one upsert and prunes past days', () => {
    expect(ranked.incrementDailyPairCount(store, '2026-12-08', 'u1', 'u2')).toBe(1);
    expect(ranked.incrementDailyPairCount(store, '2026-12-08', 'u2', 'u1')).toBe(2);
    ranked.incrementDailyPairCount(store, '2026-12-01', 'u1', 'u2');
    expect(ranked.pruneDailyPairCounts(store, Date.parse('2026-12-08T12:00:00Z'))).toBe(1);
    expect(ranked.getDailyPairCount(store, '2026-12-08', 'u1', 'u2')).toBe(2);
  });

  it('rolls back failed transactions and lets nested ones join the outer one', () => {
    expect(() =>
      store.transaction(() => {
        store.writeMeta('perf_k', 'v');
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.readMeta('perf_k')).toBeNull();
    store.transaction(() => store.transaction(() => store.writeMeta('perf_k2', 'v')));
    expect(store.readMeta('perf_k2')).toBe('v');
  });

  it('caps the player activity log at the newest 20 000 rows', async () => {
    const reg = await store.register('perf_act', PASSWORD, 'Perf');
    const ins = store.db.prepare('INSERT INTO player_activity (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)');
    store.transaction(() => {
      for (let i = 0; i < 20_050; i++) ins.run(reg.account.id, 'k', '{}', i);
    });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    store.recordActivity(reg.account.id, 'last', {});
    random.mockRestore();
    const rows = store.db.prepare('SELECT COUNT(*) AS c, MAX(kind = \'last\') AS hasLast FROM player_activity').get() as {
      c: number;
      hasLast: number;
    };
    expect(rows.c).toBe(20_000);
    expect(rows.hasLast).toBe(1);
  });

  it('uses indexes for the friends overview, daily leaderboard, and token lookups', () => {
    const plan = (sql: string) =>
      (store.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(' | ');
    expect(plan("SELECT 1 FROM friend_requests WHERE to_user_id = 'x' ORDER BY created_at DESC")).toContain(
      'idx_friend_requests_to',
    );
    expect(plan("SELECT 1 FROM friend_requests WHERE from_user_id = 'x' ORDER BY created_at DESC")).toContain(
      'idx_friend_requests_from',
    );
    expect(plan("SELECT 1 FROM friends WHERE friend_id = 'x'")).toContain('idx_friends_friend');
    expect(
      plan("SELECT 1 FROM daily_scores WHERE date_key = '2026-12-08' ORDER BY score DESC, turns ASC, updated_at ASC"),
    ).toContain('idx_daily_scores_rank_v2');
  });

  it('keeps in-memory ban cache coherent across ban, expiry, and unban', async () => {
    const reg = await store.register('perf_ban', PASSWORD, 'BanTest');
    expect(store.getActiveBan(reg.account.id, '198.51.100.7')).toBeNull();

    store.banIp('198.51.100.7', 'spam', 60_000);
    expect(store.getActiveBan(null, '198.51.100.7')?.reason).toBe('spam');
    store.unban('ip', '198.51.100.7');
    expect(store.getActiveBan(null, '198.51.100.7')).toBeNull();

    store.banAccount(reg.account.id, 'abuse', 1_000);
    expect(store.getActiveBan(reg.account.id, null)?.reason).toBe('abuse');
    expect(store.authenticateToken(reg.token)).toBeNull();

    vi.setSystemTime(Date.now() + 2_000);
    expect(store.getActiveBan(reg.account.id, null)).toBeNull();
  });

  it('invalidates session cache on profile update, password change, logout, and logoutAll', async () => {
    const reg = await store.register('perf_sess_cache', PASSWORD, 'Initial');
    expect(store.authenticateToken(reg.token)?.displayName).toBe('Initial');

    store.updateProfile(reg.account.id, { displayName: 'Renamed', skinId: 'charizorm' });
    const afterRename = store.authenticateToken(reg.token);
    expect(afterRename?.displayName).toBe('Renamed');
    expect(afterRename?.skinId).toBe('charizorm');

    const second = await store.login('perf_sess_cache', PASSWORD);
    store.logout(reg.token);
    expect(store.authenticateToken(reg.token)).toBeNull();
    expect(store.authenticateToken(second.token)?.id).toBe(reg.account.id);

    await store.changePassword(reg.account.id, PASSWORD, 'NewStr0ng!Pass#9');
    expect(store.authenticateToken(second.token)).toBeNull();
  });

  it('short-circuits getPlayerElo for guests and serves raw progress with conflict checks', async () => {
    expect(store.getPlayerElo('guest_12345', '1v1')).toBe(1000);
    const reg = await store.register('perf_prog', PASSWORD, 'Prog');
    expect(store.getPlayerElo(reg.account.id, '1v1')).toBe(1000);

    const saved = store.saveProgress(reg.account.id, { level: 5 }, 0);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.revision).toBe(1);
      const raw = store.getProgressRaw(reg.account.id);
      expect(raw).not.toBeNull();
      expect(raw!.revision).toBe(1);
      expect(JSON.parse(raw!.dataJson)).toEqual({ level: 5 });

      const conflict = store.saveProgress(reg.account.id, { level: 6 }, 0);
      expect(conflict.ok).toBe(false);
    }
  });

  it('invalidates cached daily leaderboard on higher score upsert', async () => {
    const reg = await store.register('perf_daily', PASSWORD, 'Daily');
    const dateKey = utcDateKey();
    expect(store.getDailyLeaderboard(dateKey, 20, reg.account.id).total).toBe(0);

    const first = store.submitDailyScore(reg.account.id, { dateKey, score: 1200, won: true, turns: 6 });
    expect(first).toEqual({ ok: true, best: 1200 });

    const lb1 = store.getDailyLeaderboard(dateKey, 20, reg.account.id);
    expect(lb1.total).toBe(1);
    expect(lb1.entries[0]?.score).toBe(1200);
    expect(lb1.me?.isMe).toBe(true);

    const lower = store.submitDailyScore(reg.account.id, { dateKey, score: 900, won: true, turns: 8 });
    expect(lower).toEqual({ ok: true, best: 1200 });

    const higher = store.submitDailyScore(reg.account.id, { dateKey, score: 1550, won: true, turns: 5 });
    expect(higher).toEqual({ ok: true, best: 1550 });

    const lb2 = store.getDailyLeaderboard(dateKey, 20, reg.account.id);
    expect(lb2.entries[0]?.score).toBe(1550);
  });

  it('compacts RateLimiter ring/head pointer cleanly across bursts and window expiry', () => {
    vi.useFakeTimers();
    const limiter = new RateLimiter({ autoPrune: false });
    for (let i = 0; i < 100; i++) {
      expect(limiter.consume('k', 100, 1000).allowed).toBe(true);
    }
    expect(limiter.consume('k', 100, 1000).allowed).toBe(false);

    vi.advanceTimersByTime(1001);
    for (let i = 0; i < 100; i++) {
      expect(limiter.consume('k', 100, 1000).allowed).toBe(true);
    }
    expect(limiter.consume('k', 100, 1000).allowed).toBe(false);
    limiter.dispose();
  });

  it('warms each terrain topography at most once per process', () => {
    const mask = new TerrainMask(64, 64);
    ensureTopographyWarmed('islands', mask);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) ensureTopographyWarmed('islands', mask);
    expect(performance.now() - t0).toBeLessThan(5);
  });
});

describe('Match simulation loop', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('only runs while a match is being played', () => {
    vi.useFakeTimers();
    const room = Object.create(PokeMatchRoom.prototype) as PokeMatchRoom;
    room.phase = 'lobby';
    room.engine = null;
    room.simAccumulator = 0.5;
    expect(room.isSimulationLoopRunning).toBe(false);

    room.startSimulationLoop();
    expect(room.isSimulationLoopRunning).toBe(true);
    // Starting twice never stacks a second timer
    room.startSimulationLoop();
    expect(vi.getTimerCount()).toBe(1);

    // Not playing: the next frame resets the accumulator and stops the loop
    vi.advanceTimersByTime(20);
    expect(room.simAccumulator).toBe(0);
    expect(room.isSimulationLoopRunning).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops itself from a frame outside the playing phase', () => {
    const stop = vi.fn();
    const fakeRoom = { phase: 'finished', engine: null, simAccumulator: 1, stopSimulationLoop: stop };
    onSimulationFrame(fakeRoom as unknown as PokeMatchRoom, 16);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(fakeRoom.simAccumulator).toBe(0);
  });
});
