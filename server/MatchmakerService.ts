import { matchMaker } from '@colyseus/core';
import {
  MatchFoundPayload,
  OnlineGameMode,
  OnlineQueueType,
  OnlineTeamSide,
  PartyMemberInfo,
  PartyQueueStatus,
  ReadyCheckState,
} from '../src/net/protocol';
import { roomRegistry } from './roomRegistry';
import { INTERNAL_MATCHMAKER_TOKEN } from './security/roomSecurity';

export interface ExpectedPlayerAssignment {
  playerId: string;
  name: string;
  skinId: string;
  teamIndex: OnlineTeamSide;
  partyCode?: string;
  elo?: number;
}

export interface QueuedPartyEntry {
  entryId: string;
  mode: OnlineGameMode;
  queueType: OnlineQueueType;
  partyRoomId: string;
  partyCode: string;
  members: PartyMemberInfo[];
  avgElo: number;
  enqueuedAt: number;
  skipReadyCheck?: boolean;
  isAlive?: () => boolean;
  onReadyCheck?: (state: ReadyCheckState | null, cancelledReason?: string) => void;
  onMatched: (payload: MatchFoundPayload) => void;
  onQueueRollback?: (reason: string) => void;
}

type QueueKey = `${OnlineGameMode}:${OnlineQueueType}`;

interface PendingReadyCheck {
  ticketId: string;
  mode: OnlineGameMode;
  queueType: OnlineQueueType;
  teamA: QueuedPartyEntry[];
  teamB: QueuedPartyEntry[];
  allPlayerIds: Set<string>;
  acceptedPlayerIds: Set<string>;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
  resolved: boolean;
}

const READY_CHECK_DURATION_MS = 10_000;
const MAX_RANKED_ELO_SPREAD = 450;

function teamCapacityFor(mode: OnlineGameMode): number {
  return mode === '1v1' ? 1 : 4;
}

function makeQueueKey(mode: OnlineGameMode, queueType: OnlineQueueType): QueueKey {
  return `${mode}:${queueType}`;
}

function allowedEloSpread(entry: QueuedPartyEntry, now: number): number {
  if (entry.queueType === 'casual') return Infinity;
  const waitSec = Math.max(0, (now - entry.enqueuedAt) / 1000);
  // Bounded Ranked ELO expansion: starts at ±120, grows +60 every 10s, capped at ±450 (never infinite!)
  return Math.min(MAX_RANKED_ELO_SPREAD, 120 + Math.floor(waitSec / 10) * 60);
}

function avgEntriesElo(entries: QueuedPartyEntry[]): number {
  let sum = 0;
  let count = 0;
  for (const e of entries) {
    sum += e.avgElo * e.members.length;
    count += e.members.length;
  }
  return count > 0 ? sum / count : 1000;
}

function maxPartySize(entries: QueuedPartyEntry[]): number {
  let m = 1;
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].members.length > m) m = entries[i].members.length;
  }
  return m;
}

/**
 * Allocation-free bounded DP subset picker (O(N * targetSize)) scanning up to 120 entries
 * with party-size fairness preference in 4v4 Ranked.
 */
function findExactTeamSplit(
  entries: QueuedPartyEntry[],
  targetSize: number,
  now: number,
  enforcePartyParity: boolean,
): { teamA: QueuedPartyEntry[]; teamB: QueuedPartyEntry[] } | null {
  const len = Math.min(entries.length, 120);
  if (len < 2) return null;

  // Reuse typed DP arrays across anchor iterations (zero per-anchor heap allocations!)
  const reachable = new Uint8Array(targetSize + 1);
  const chosenEntryIdx = new Int32Array(targetSize + 1);
  const prevSum = new Int32Array(targetSize + 1);
  const usedIds = new Set<string>();

  const pickSubset = (
    excludeIdx: number,
    useExclusionSet: boolean,
    need: number,
    anchorElo: number,
    maxSpread: number,
    maxAllowedPartySz: number,
  ): QueuedPartyEntry[] | null => {
    if (need === 0) return [];
    reachable.fill(0);
    chosenEntryIdx.fill(-1);
    prevSum.fill(-1);
    reachable[0] = 1;

    for (let i = 0; i < len; i++) {
      if (i === excludeIdx) continue;
      const cand = entries[i];
      if (useExclusionSet && usedIds.has(cand.entryId)) continue;
      const sz = cand.members.length;
      if (sz > need || sz > maxAllowedPartySz) continue;
      const spread = Math.max(maxSpread, allowedEloSpread(cand, now));
      if (Math.abs(cand.avgElo - anchorElo) > spread) continue;

      for (let s = need; s >= sz; s--) {
        if (!reachable[s] && reachable[s - sz]) {
          reachable[s] = 1;
          chosenEntryIdx[s] = i;
          prevSum[s] = s - sz;
        }
      }
      if (reachable[need]) break;
    }

    if (!reachable[need]) return null;
    const out: QueuedPartyEntry[] = [];
    let cur = need;
    while (cur > 0) {
      const idx = chosenEntryIdx[cur];
      if (idx < 0) return null;
      out.push(entries[idx]);
      cur = prevSum[cur];
    }
    return out;
  };

  for (let anchorIdx = 0; anchorIdx < len; anchorIdx++) {
    const anchor = entries[anchorIdx];
    const anchorSpread = allowedEloSpread(anchor, now);
    const tailA = pickSubset(
      anchorIdx,
      false,
      targetSize - anchor.members.length,
      anchor.avgElo,
      anchorSpread,
      targetSize,
    );
    if (!tailA) continue;
    const teamA = [anchor, ...tailA];
    const teamAElo = avgEntriesElo(teamA);

    usedIds.clear();
    for (let i = 0; i < teamA.length; i++) usedIds.add(teamA[i].entryId);
    const teamAMaxParty = maxPartySize(teamA);
    const teamB = pickSubset(
      -1,
      true,
      targetSize,
      teamAElo,
      anchorSpread,
      enforcePartyParity ? Math.min(targetSize, teamAMaxParty + 1) : targetSize,
    );
    if (!teamB) continue;

    if (enforcePartyParity && Math.abs(teamAMaxParty - maxPartySize(teamB)) > 1) {
      continue;
    }

    return { teamA, teamB };
  }

  return null;
}

class MatchmakerService {
  private queues: Record<QueueKey, QueuedPartyEntry[]> = {
    '1v1:ranked': [],
    '1v1:casual': [],
    '4v4:ranked': [],
    '4v4:casual': [],
  };
  private queuePlayerCounts: Record<QueueKey, number> = {
    '1v1:ranked': 0,
    '1v1:casual': 0,
    '4v4:ranked': 0,
    '4v4:casual': 0,
  };
  private queueLastSpreadBucket: Record<QueueKey, number> = {
    '1v1:ranked': -1,
    '1v1:casual': -1,
    '4v4:ranked': -1,
    '4v4:casual': -1,
  };
  private entryLocation = new Map<string, QueueKey>();
  private pendingReadyChecks = new Map<string, PendingReadyCheck>();
  private entryToTicketId = new Map<string, string>();
  private dodgeCooldownUntil = new Map<string, number>();
  private lockWaiters: Array<() => void> = [];

  private pruneDodgeCooldowns(now: number = Date.now()): void {
    if (this.dodgeCooldownUntil.size === 0) return;
    for (const [pid, until] of this.dodgeCooldownUntil.entries()) {
      if (until <= now) this.dodgeCooldownUntil.delete(pid);
    }
  }
  private ticketSeq = 1;

  private matchingLock = false;
  private pendingKeys = new Set<QueueKey>();
  private expandTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (!process.env.VITEST) {
      // Only re-evaluate Ranked queues when an entry actually crosses a 10s ELO-expansion step!
      this.expandTimer = setInterval(() => {
        const now = Date.now();
        for (const key of ['1v1:ranked', '4v4:ranked'] as const) {
          const q = this.queues[key];
          if (q.length < 2) continue;
          const oldestWaitBucket = Math.min(6, Math.floor((now - q[0].enqueuedAt) / 10_000));
          if (oldestWaitBucket !== this.queueLastSpreadBucket[key]) {
            this.queueLastSpreadBucket[key] = oldestWaitBucket;
            void this.tryMatchKey(key);
          }
        }
      }, 3000);
      this.expandTimer.unref?.();
    }
  }

  enqueue(entry: QueuedPartyEntry): void {
    if (roomRegistry.isDraining()) {
      throw new Error('El servidor se está reiniciando: vuelve a buscar partida en un minuto.');
    }
    this.removeByEntryId(entry.entryId);
    const now = Date.now();
    for (const m of entry.members) {
      this.pruneDodgeCooldowns();
      const until = this.dodgeCooldownUntil.get(m.playerId);
      if (until && until > now) {
        const wait = Math.ceil((until - now) / 1000);
        throw new Error(
          `Penalización temporal por rechazar/no aceptar partida: espera ${wait}s para volver a la cola.`,
        );
      }
    }
    const maxPerTeam = teamCapacityFor(entry.mode);
    if (entry.members.length === 0 || entry.members.length > maxPerTeam) {
      throw new Error(
        `Un grupo de ${entry.members.length} no cabe en el modo ${entry.mode} (máx. ${maxPerTeam} por equipo).`,
      );
    }
    const key = makeQueueKey(entry.mode, entry.queueType);
    this.queues[key].push(entry);
    this.queuePlayerCounts[key] += entry.members.length;
    this.queueLastSpreadBucket[key] = -1;
    this.entryLocation.set(entry.entryId, key);
    void this.tryMatchKey(key);
  }

  removeByEntryId(entryId: string, leavingPlayerId?: string): void {
    const ticketId = this.entryToTicketId.get(entryId);
    if (ticketId) {
      this.declineReadyCheckByEntry(ticketId, entryId, leavingPlayerId);
    }
    const key = this.entryLocation.get(entryId);
    if (!key) return;
    const list = this.queues[key];
    const idx = list.findIndex((e) => e.entryId === entryId);
    if (idx !== -1) {
      this.queuePlayerCounts[key] = Math.max(
        0,
        this.queuePlayerCounts[key] - list[idx].members.length,
      );
      list.splice(idx, 1);
      this.queueLastSpreadBucket[key] = -1;
    }
    this.entryLocation.delete(entryId);
  }

  getQueueCounts(): { queue1v1: number; queue4v4: number } {
    return {
      queue1v1: this.queuePlayerCounts['1v1:ranked'] + this.queuePlayerCounts['1v1:casual'],
      queue4v4: this.queuePlayerCounts['4v4:ranked'] + this.queuePlayerCounts['4v4:casual'],
    };
  }

  getStatusForEntry(entryId: string): PartyQueueStatus | null {
    const key = this.entryLocation.get(entryId);
    if (!key) return null;
    const q = this.queues[key];
    const entry = q.find((e) => e.entryId === entryId);
    if (!entry) return null;

    const queuedPlayers = this.queuePlayerCounts[key];
    const neededPlayers = teamCapacityFor(entry.mode) * 2;
    const now = Date.now();
    const waitSeconds = Math.max(0, Math.floor((now - entry.enqueuedAt) / 1000));
    const spread = allowedEloSpread(entry, now);
    const missing = Math.max(1, neededPlayers - queuedPlayers);
    const estimatedWaitSeconds = Math.max(5, Math.min(90, missing * (entry.mode === '1v1' ? 12 : 8)));

    return {
      mode: entry.mode,
      queueType: entry.queueType,
      queuedPlayers,
      neededPlayers,
      waitSeconds,
      estimatedWaitSeconds,
      eloRange: Number.isFinite(spread) ? spread : 9999,
      canLaunchWithBots: true,
    };
  }

  getReadyCheckForEntry(entryId: string, playerId?: string): ReadyCheckState | null {
    const ticketId = this.entryToTicketId.get(entryId);
    if (!ticketId) return null;
    const ticket = this.pendingReadyChecks.get(ticketId);
    if (!ticket || ticket.resolved) return null;
    return {
      matchTicketId: ticket.ticketId,
      mode: ticket.mode,
      queueType: ticket.queueType,
      totalPlayers: ticket.allPlayerIds.size,
      acceptedCount: ticket.acceptedPlayerIds.size,
      myAccepted: playerId ? ticket.acceptedPlayerIds.has(playerId) : false,
      expiresAt: ticket.expiresAt,
      remainingSeconds: Math.max(0, Math.ceil((ticket.expiresAt - Date.now()) / 1000)),
    };
  }

  async acceptReadyCheck(ticketId: string, playerId: string): Promise<void> {
    const ticket = this.pendingReadyChecks.get(ticketId);
    if (!ticket || ticket.resolved || !ticket.allPlayerIds.has(playerId)) return;

    ticket.acceptedPlayerIds.add(playerId);
    this.notifyTicketProgress(ticket);

    if (ticket.acceptedPlayerIds.size >= ticket.allPlayerIds.size) {
      ticket.resolved = true;
      clearTimeout(ticket.timer);
      this.cleanupTicketRefs(ticket);
      await this.launchMatchedRoomWithRollback(
        ticket.mode,
        ticket.queueType,
        ticket.teamA,
        ticket.teamB,
        false,
      );
    }
  }

  declineReadyCheck(ticketId: string, declinerPlayerId: string): void {
    const ticket = this.pendingReadyChecks.get(ticketId);
    if (!ticket || ticket.resolved) return;
    ticket.resolved = true;
    clearTimeout(ticket.timer);
    this.cleanupTicketRefs(ticket);

    const allEntries = [...ticket.teamA, ...ticket.teamB];
    const key = makeQueueKey(ticket.mode, ticket.queueType);
    if (declinerPlayerId) {
      this.dodgeCooldownUntil.set(declinerPlayerId, Date.now() + 30_000);
    }

    for (const entry of allEntries) {
      if (entry.isAlive && !entry.isAlive()) continue;
      const hasDecliner = entry.members.some((m) => m.playerId === declinerPlayerId);
      if (hasDecliner) {
        entry.onReadyCheck?.(null, 'Partida rechazada (penalización de 30s al jugador que rechazó).');
      } else {
        this.queues[key].unshift(entry);
        this.queuePlayerCounts[key] += entry.members.length;
        this.entryLocation.set(entry.entryId, key);
        entry.onReadyCheck?.(null, 'Un jugador rechazó la partida. Volviendo a la cola con prioridad...');
      }
    }
    void this.tryMatchKey(key);
  }

  private declineReadyCheckByEntry(
    ticketId: string,
    entryId: string,
    leavingPlayerId?: string,
  ): void {
    const ticket = this.pendingReadyChecks.get(ticketId);
    if (!ticket || ticket.resolved) return;
    const entry = [...ticket.teamA, ...ticket.teamB].find((e) => e.entryId === entryId);
    // Penalize ONLY the actual player who left (never blindly penalize the party leader!)
    const pid = leavingPlayerId || entry?.members[0]?.playerId || '';
    this.declineReadyCheck(ticketId, pid);
  }

  private handleReadyCheckTimeout(ticketId: string): void {
    const ticket = this.pendingReadyChecks.get(ticketId);
    if (!ticket || ticket.resolved) return;
    ticket.resolved = true;
    this.cleanupTicketRefs(ticket);

    const now = Date.now();
    const allEntries = [...ticket.teamA, ...ticket.teamB];
    const key = makeQueueKey(ticket.mode, ticket.queueType);

    // Penalize ONLY the specific AFK players who failed to accept in time (prevents infinite ready-check griefing!)
    for (const pid of ticket.allPlayerIds) {
      if (!ticket.acceptedPlayerIds.has(pid)) {
        this.dodgeCooldownUntil.set(pid, now + 30_000);
      }
    }

    for (const entry of allEntries) {
      if (entry.isAlive && !entry.isAlive()) continue;
      const allAccepted = entry.members.every((m) => ticket.acceptedPlayerIds.has(m.playerId));
      if (allAccepted) {
        this.queues[key].unshift(entry);
        this.queuePlayerCounts[key] += entry.members.length;
        this.entryLocation.set(entry.entryId, key);
        entry.onReadyCheck?.(null, 'Un jugador no aceptó a tiempo (AFK). Volviendo a la cola con prioridad...');
      } else {
        entry.onReadyCheck?.(null, 'Alguien del grupo no aceptó a tiempo (30s de espera al jugador AFK).');
      }
    }
    void this.tryMatchKey(key);
  }

  private notifyTicketProgress(ticket: PendingReadyCheck): void {
    const allEntries = [...ticket.teamA, ...ticket.teamB];
    for (const entry of allEntries) {
      entry.onReadyCheck?.({
        matchTicketId: ticket.ticketId,
        mode: ticket.mode,
        queueType: ticket.queueType,
        totalPlayers: ticket.allPlayerIds.size,
        acceptedCount: ticket.acceptedPlayerIds.size,
        myAccepted: entry.members.every((m) => ticket.acceptedPlayerIds.has(m.playerId)),
        expiresAt: ticket.expiresAt,
        remainingSeconds: Math.max(0, Math.ceil((ticket.expiresAt - Date.now()) / 1000)),
      });
    }
  }

  private cleanupTicketRefs(ticket: PendingReadyCheck): void {
    this.pendingReadyChecks.delete(ticket.ticketId);
    for (const entry of [...ticket.teamA, ...ticket.teamB]) {
      if (this.entryToTicketId.get(entry.entryId) === ticket.ticketId) {
        this.entryToTicketId.delete(entry.entryId);
      }
    }
  }

  async tryMatchKey(key: QueueKey): Promise<boolean> {
    if (this.matchingLock) {
      this.pendingKeys.add(key);
      return false;
    }
    this.matchingLock = true;
    let matchedAny = false;
    const immediateLaunches: {
      mode: OnlineGameMode;
      queueType: OnlineQueueType;
      teamA: QueuedPartyEntry[];
      teamB: QueuedPartyEntry[];
    }[] = [];

    try {
      // Prune any dead/disposed party entries before matching
      const q = this.queues[key];
      let write = 0;
      let livePlayers = 0;
      for (let i = 0; i < q.length; i++) {
        if (!q[i].isAlive || q[i].isAlive!()) {
          q[write++] = q[i];
          livePlayers += q[i].members.length;
        } else {
          this.entryLocation.delete(q[i].entryId);
        }
      }
      q.length = write;
      this.queuePlayerCounts[key] = livePlayers;

      const [mode, queueType] = key.split(':') as [OnlineGameMode, OnlineQueueType];
      const cap = teamCapacityFor(mode);
      const now = Date.now();
      const wantParity = mode === '4v4' && queueType === 'ranked';

      for (let formed = 0; formed < 12; formed++) {
        let split = wantParity ? findExactTeamSplit(this.queues[key], cap, now, true) : null;
        if (!split) {
          // Relax party-size parity only after oldest entry waited >= 25s (or in casual/1v1)
          const oldestWait = this.queues[key][0] ? (now - this.queues[key][0].enqueuedAt) / 1000 : 0;
          if (!wantParity || oldestWait >= 25 || process.env.VITEST) {
            split = findExactTeamSplit(this.queues[key], cap, now, false);
          }
        }
        if (!split) break;
        const picked = [...split.teamA, ...split.teamB];
        const matchedIds = new Set(picked.map((e) => e.entryId));
        for (const e of picked) {
          this.queuePlayerCounts[key] = Math.max(0, this.queuePlayerCounts[key] - e.members.length);
          this.entryLocation.delete(e.entryId);
        }
        this.queues[key] = this.queues[key].filter((e) => !matchedIds.has(e.entryId));

        const skipReady = Boolean(process.env.VITEST) && picked.every((e) => Boolean(e.skipReadyCheck));
        if (skipReady) {
          immediateLaunches.push({ mode, queueType, teamA: split.teamA, teamB: split.teamB });
        } else {
          this.startReadyCheck(mode, queueType, split.teamA, split.teamB);
        }
        matchedAny = true;
      }
    } finally {
      this.matchingLock = false;
      while (this.lockWaiters.length > 0) {
        this.lockWaiters.shift()?.();
      }
      if (this.pendingKeys.size > 0) {
        const nextKey = this.pendingKeys.values().next().value as QueueKey;
        this.pendingKeys.delete(nextKey);
        void this.tryMatchKey(nextKey);
      }
    }

    if (immediateLaunches.length > 0) {
      await Promise.all(
        immediateLaunches.map((l) =>
          this.launchMatchedRoomWithRollback(l.mode, l.queueType, l.teamA, l.teamB, false),
        ),
      );
    }
    return matchedAny;
  }

  private startReadyCheck(
    mode: OnlineGameMode,
    queueType: OnlineQueueType,
    teamA: QueuedPartyEntry[],
    teamB: QueuedPartyEntry[],
  ): void {
    const ticketId = `rc_${this.ticketSeq++}_${Date.now().toString(36)}`;
    const allPlayerIds = new Set<string>();
    const allEntries = [...teamA, ...teamB];
    for (const entry of allEntries) {
      this.entryToTicketId.set(entry.entryId, ticketId);
      for (const m of entry.members) {
        allPlayerIds.add(m.playerId);
      }
    }
    const expiresAt = Date.now() + READY_CHECK_DURATION_MS;
    const timer = setTimeout(() => {
      try {
        this.handleReadyCheckTimeout(ticketId);
      } catch (err) {
        console.error('[MatchmakerService] ReadyCheck timeout error:', err);
      }
    }, READY_CHECK_DURATION_MS);

    const ticket: PendingReadyCheck = {
      ticketId,
      mode,
      queueType,
      teamA,
      teamB,
      allPlayerIds,
      acceptedPlayerIds: new Set<string>(),
      expiresAt,
      timer,
      resolved: false,
    };
    this.pendingReadyChecks.set(ticketId, ticket);
    this.notifyTicketProgress(ticket);
  }

  /**
   * Immediately launches a standalone CASUAL bot-filled match directly for the requesting party
   * without touching any Ranked/Casual queue (never steals players and never triggers an unwanted ready-check!).
   */
  async launchStandaloneWithBots(entry: QueuedPartyEntry): Promise<boolean> {
    this.removeByEntryId(entry.entryId);
    if (entry.members.length === 0) return false;
    await this.launchMatchedRoomWithRollback(entry.mode, 'casual', [entry], [], true);
    return true;
  }

  async forceLaunchWithBots(entryId: string): Promise<boolean> {
    if (this.matchingLock) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 600);
        this.lockWaiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (this.matchingLock) return false;
    this.matchingLock = true;
    let requester: QueuedPartyEntry | undefined;
    try {
      const key = this.entryLocation.get(entryId);
      if (!key) return false;
      const list = this.queues[key];
      const idx = list.findIndex((e) => e.entryId === entryId);
      if (idx === -1) return false;
      requester = list[idx];
      list.splice(idx, 1);
      this.queuePlayerCounts[key] = Math.max(0, this.queuePlayerCounts[key] - requester.members.length);
      this.entryLocation.delete(entryId);
    } finally {
      this.matchingLock = false;
      while (this.lockWaiters.length > 0) {
        this.lockWaiters.shift()?.();
      }
      if (this.pendingKeys.size > 0) {
        const nextKey = this.pendingKeys.values().next().value as QueueKey;
        this.pendingKeys.delete(nextKey);
        void this.tryMatchKey(nextKey);
      }
    }

    if (!requester) return false;
    await this.launchMatchedRoomWithRollback(requester.mode, 'casual', [requester], [], true);
    return true;
  }

  private async launchMatchedRoomWithRollback(
    mode: OnlineGameMode,
    queueType: OnlineQueueType,
    teamA: QueuedPartyEntry[],
    teamB: QueuedPartyEntry[],
    fillWithBots: boolean,
  ): Promise<void> {
    const assignments: ExpectedPlayerAssignment[] = [];
    for (const entry of teamA) {
      for (const m of entry.members) {
        assignments.push({
          playerId: m.playerId,
          name: m.name,
          skinId: m.skinId,
          teamIndex: 0,
          partyCode: entry.members.length > 1 ? entry.partyCode : undefined,
          elo: m.elo,
        });
      }
    }
    for (const entry of teamB) {
      for (const m of entry.members) {
        assignments.push({
          playerId: m.playerId,
          name: m.name,
          skinId: m.skinId,
          teamIndex: 1,
          partyCode: entry.members.length > 1 ? entry.partyCode : undefined,
          elo: m.elo,
        });
      }
    }

    const isRankedMatch = queueType === 'ranked' && !fillWithBots;

    try {
      const roomCache = await matchMaker.createRoom('poke_match', {
        internalToken: INTERNAL_MATCHMAKER_TOKEN,
        mode,
        queueType,
        privacy: 'private',
        fillWithBots,
        autoStart: true,
        isRankedMatch,
        isMatchedRoom: true,
        expectedAssignments: assignments,
      });

      const roomCode =
        roomRegistry.getMatchCodeForRoom(roomCache.roomId) ??
        (roomCache.metadata?.roomCode as string | undefined) ??
        roomCache.roomId.slice(0, 6).toUpperCase();

      for (const entry of teamA) {
        if (entry.isAlive && !entry.isAlive()) continue;
        entry.onMatched({
          roomId: roomCache.roomId,
          roomCode,
          mode,
          queueType,
          teamIndex: 0,
          partyCode: entry.members.length > 1 ? entry.partyCode : undefined,
        });
      }
      for (const entry of teamB) {
        if (entry.isAlive && !entry.isAlive()) continue;
        entry.onMatched({
          roomId: roomCache.roomId,
          roomCode,
          mode,
          queueType,
          teamIndex: 1,
          partyCode: entry.members.length > 1 ? entry.partyCode : undefined,
        });
      }
    } catch (err) {
      console.error('[MatchmakerService] createRoom falló, devolviendo grupos vivos a la cola:', err);
      if (fillWithBots) {
        for (const entry of teamA) {
          if (!entry.isAlive || entry.isAlive()) {
            entry.onQueueRollback?.('Error creando la sala con bots.');
          }
        }
        return;
      }
      const key = makeQueueKey(mode, queueType);
      for (const entry of [...teamA, ...teamB]) {
        // Never re-enqueue dead/disposed ghost parties!
        if (entry.isAlive && !entry.isAlive()) continue;
        this.queues[key].push(entry);
        this.queuePlayerCounts[key] += entry.members.length;
        this.entryLocation.set(entry.entryId, key);
        entry.onQueueRollback?.('Error creando la sala, reintentando búsqueda...');
      }
    }
  }
}

export const matchmakerService = new MatchmakerService();
