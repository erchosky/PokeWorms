import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from '../../server/storage/AccountStore';
import * as ranked from '../../server/storage/account/ranked';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { onSimulationFrame } from '../../server/rooms/match/simulation';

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

  it('uses indexes for the friends overview and token lookups', () => {
    const plan = (sql: string) =>
      (store.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(' | ');
    expect(plan("SELECT 1 FROM friend_requests WHERE to_user_id = 'x' ORDER BY created_at DESC")).toContain(
      'idx_friend_requests_to',
    );
    expect(plan("SELECT 1 FROM friends WHERE friend_id = 'x'")).toContain('idx_friends_friend');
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
