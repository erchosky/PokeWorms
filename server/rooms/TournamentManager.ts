import type { MatchSummary } from '../../src/engine/types';
import { OnlineRoomMode, TournamentBracketState, TournamentMatchSlot } from '../../src/net/protocol';

export interface TournamentSeedPlayer {
  playerId: string;
  name: string;
  elo?: number;
}

const BRACKET_SEED_ORDER_4 = [0, 3, 1, 2];
const BRACKET_SEED_ORDER_8 = [0, 7, 3, 4, 1, 6, 2, 5];

/**
 * Single-elimination tournament bracket manager (3 to 8 players) for private online rooms.
 * Uses standard ELO seeding so top seeds receive BYEs and NO round-0 match is ever empty-vs-empty,
 * guaranteeing 3, 4, 5, 6, 7, and 8 player brackets always progress cleanly to a champion.
 */
export class TournamentManager {
  private state: TournamentBracketState | null = null;
  private previousRoomMode: OnlineRoomMode | null = null;
  private previousFillWithBots: boolean | null = null;

  isActive(): boolean {
    return Boolean(this.state?.active);
  }

  getPreviousRoomSettings(): { mode: OnlineRoomMode; fillWithBots: boolean } | null {
    if (!this.previousRoomMode || this.previousFillWithBots === null) return null;
    return { mode: this.previousRoomMode, fillWithBots: this.previousFillWithBots };
  }

  setPreviousRoomSettings(mode: OnlineRoomMode, fillWithBots: boolean): void {
    if (!this.previousRoomMode) {
      this.previousRoomMode = mode;
      this.previousFillWithBots = fillWithBots;
    }
  }

  getSnapshot(): TournamentBracketState | null {
    if (!this.state) return null;
    return {
      ...this.state,
      matches: this.state.matches.map((m) => ({ ...m })),
    };
  }

  reset(): void {
    this.state = null;
    this.previousRoomMode = null;
    this.previousFillWithBots = null;
  }

  updatePlayerName(playerId: string, newName: string): void {
    if (!this.state) return;
    if (this.state.championId === playerId) this.state.championName = newName;
    for (const m of this.state.matches) {
      if (m.playerAId === playerId) m.playerAName = newName;
      if (m.playerBId === playerId) m.playerBName = newName;
    }
  }

  start(
    players: TournamentSeedPlayer[],
  ): { ok: true; state: TournamentBracketState; byeCount: number } | { ok: false; error: string } {
    const unique: TournamentSeedPlayer[] = [];
    const seen = new Set<string>();
    for (const p of players) {
      if (!seen.has(p.playerId)) {
        seen.add(p.playerId);
        unique.push(p);
      }
    }
    if (unique.length < 3) {
      return { ok: false, error: 'Se necesitan al menos 3 jugadores conectados para iniciar un torneo.' };
    }
    if (unique.length > 8) {
      return { ok: false, error: 'El torneo admite un máximo de 8 jugadores.' };
    }

    // Shuffle first so tied-ELO guests are seeded fairly rather than by arrival order, then sort by ELO descending
    const shuffled = [...unique];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }
    const seeded = shuffled.sort((a, b) => (b.elo ?? 1000) - (a.elo ?? 1000));
    const size: 4 | 8 = seeded.length <= 4 ? 4 : 8;
    const totalRounds = size === 4 ? 2 : 3;
    const seedOrder = size === 4 ? BRACKET_SEED_ORDER_4 : BRACKET_SEED_ORDER_8;
    const matches: TournamentMatchSlot[] = [];

    const r0Count = size / 2;
    for (let i = 0; i < r0Count; i++) {
      const a = seeded[seedOrder[i * 2]] ?? null;
      const b = seeded[seedOrder[i * 2 + 1]] ?? null;
      matches.push({
        matchId: `r0_m${i}`,
        roundIndex: 0,
        matchIndex: i,
        playerAId: a?.playerId ?? null,
        playerAName: a?.name ?? null,
        playerBId: b?.playerId ?? null,
        playerBName: b?.name ?? null,
        winnerId: null,
        status: 'pending',
      });
    }

    for (let r = 1; r < totalRounds; r++) {
      const count = size / Math.pow(2, r + 1);
      for (let i = 0; i < count; i++) {
        matches.push({
          matchId: `r${r}_m${i}`,
          roundIndex: r,
          matchIndex: i,
          playerAId: null,
          playerAName: null,
          playerBId: null,
          playerBName: null,
          winnerId: null,
          status: 'pending',
        });
      }
    }

    this.state = {
      active: true,
      size,
      currentRound: 0,
      currentMatchId: null,
      championId: null,
      championName: null,
      matches,
    };

    this.resolveByes();
    this.selectNextActiveMatch();

    return { ok: true, state: this.getSnapshot()!, byeCount: size - seeded.length };
  }

  getCurrentMatch(): TournamentMatchSlot | null {
    if (!this.state || !this.state.active || !this.state.currentMatchId) return null;
    return this.state.matches.find((m) => m.matchId === this.state!.currentMatchId) ?? null;
  }

  isActiveDuelist(playerId: string): boolean {
    const cur = this.getCurrentMatch();
    if (!cur) return false;
    return cur.playerAId === playerId || cur.playerBId === playerId;
  }

  /**
   * Who advances from the duel whose match just ended. Draws get a deterministic tiebreaker
   * (still connected > more damage > better seed) so brackets never deadlock, and a player who
   * is gone never advances on a CPU win while the rival is still here.
   */
  resolveDuelWinner(
    summary: Pick<MatchSummary, 'isDraw' | 'winnerTeamId' | 'teamStats'>,
    isConnected: (playerId: string) => boolean,
  ): { winnerId: string | null; winnerName: string | null; tieReason: string } {
    const cur = this.getCurrentMatch();
    const none = { winnerId: null, winnerName: null, tieReason: '' };
    if (!cur) return none;
    const aConnected = Boolean(cur.playerAId && isConnected(cur.playerAId));
    const bConnected = Boolean(cur.playerBId && isConnected(cur.playerBId));
    let winnerId: string | null = null;
    let tieReason = '';

    if (summary.isDraw) {
      const dmgA = summary.teamStats.find((t) => t.teamId === 'team_1')?.totalDamageDealt ?? 0;
      const dmgB = summary.teamStats.find((t) => t.teamId === 'team_2')?.totalDamageDealt ?? 0;
      if (aConnected && !bConnected && cur.playerAId) {
        winnerId = cur.playerAId;
        tieReason = 'por conexión activa';
      } else if (!aConnected && bConnected && cur.playerBId) {
        winnerId = cur.playerBId;
        tieReason = 'por conexión activa';
      } else if (dmgA !== dmgB) {
        winnerId = dmgA > dmgB ? cur.playerAId : cur.playerBId;
        tieReason = `por mayor daño (${Math.max(dmgA, dmgB)} vs ${Math.min(dmgA, dmgB)})`;
      } else if (cur.playerAId) {
        winnerId = cur.playerAId;
        tieReason = 'por mejor cabeza de serie';
      }
    } else {
      const aWon = summary.winnerTeamId === 'team_1';
      const rawWinnerId = aWon ? cur.playerAId : cur.playerBId;
      const otherId = aWon ? cur.playerBId : cur.playerAId;
      const rawWinnerConnected = aWon ? aConnected : bConnected;
      const otherConnected = aWon ? bConnected : aConnected;
      if (!rawWinnerConnected && otherConnected && otherId) {
        winnerId = otherId;
        tieReason = 'por desconexión del rival (CPU no clasifica)';
      } else {
        winnerId = rawWinnerId ?? null;
      }
    }
    if (!winnerId) return none;
    const winnerName = winnerId === cur.playerAId ? cur.playerAName : cur.playerBName;
    return { winnerId, winnerName: winnerName ?? null, tieReason };
  }

  recordWinner(winnerPlayerId: string): TournamentBracketState | null {
    if (!this.state || !this.state.active) return null;
    const current = this.getCurrentMatch();
    if (!current) return this.getSnapshot();

    const winnerName =
      winnerPlayerId === current.playerAId
        ? current.playerAName
        : winnerPlayerId === current.playerBId
          ? current.playerBName
          : null;
    if (!winnerName) return this.getSnapshot();

    current.winnerId = winnerPlayerId;
    current.status = 'done';

    const nextSlot = this.findNextSlot(current);
    if (nextSlot) {
      this.propagateWinner(current, winnerPlayerId, winnerName);
      this.resolveByes();
      this.selectNextActiveMatch();
    } else {
      this.state.active = false;
      this.state.currentMatchId = null;
      this.state.championId = winnerPlayerId;
      this.state.championName = winnerName;
    }

    return this.getSnapshot();
  }

  private findNextSlot(match: TournamentMatchSlot): TournamentMatchSlot | undefined {
    if (!this.state) return undefined;
    const nextRound = match.roundIndex + 1;
    const nextMatchIndex = Math.floor(match.matchIndex / 2);
    return this.state.matches.find(
      (m) => m.roundIndex === nextRound && m.matchIndex === nextMatchIndex,
    );
  }

  private areFeedersDone(match: TournamentMatchSlot): boolean {
    if (!this.state || match.roundIndex === 0) return true;
    const f0 = this.state.matches.find(
      (m) => m.roundIndex === match.roundIndex - 1 && m.matchIndex === match.matchIndex * 2,
    );
    const f1 = this.state.matches.find(
      (m) => m.roundIndex === match.roundIndex - 1 && m.matchIndex === match.matchIndex * 2 + 1,
    );
    return Boolean((!f0 || f0.status === 'done') && (!f1 || f1.status === 'done'));
  }

  private resolveByes(): void {
    if (!this.state) return;
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of this.state.matches) {
        if (m.status !== 'pending') continue;
        if (!this.areFeedersDone(m)) continue;

        if (m.playerAId && !m.playerBId) {
          m.winnerId = m.playerAId;
          m.status = 'done';
          const next = this.findNextSlot(m);
          if (next) {
            this.propagateWinner(m, m.playerAId, m.playerAName ?? 'Entrenador');
          } else {
            this.state.active = false;
            this.state.currentMatchId = null;
            this.state.championId = m.playerAId;
            this.state.championName = m.playerAName ?? 'Entrenador';
          }
          changed = true;
        } else if (!m.playerAId && m.playerBId) {
          m.winnerId = m.playerBId;
          m.status = 'done';
          const next = this.findNextSlot(m);
          if (next) {
            this.propagateWinner(m, m.playerBId, m.playerBName ?? 'Entrenador');
          } else {
            this.state.active = false;
            this.state.currentMatchId = null;
            this.state.championId = m.playerBId;
            this.state.championName = m.playerBName ?? 'Entrenador';
          }
          changed = true;
        } else if (!m.playerAId && !m.playerBId) {
          m.status = 'done';
          changed = true;
        }
      }
    }
  }

  private propagateWinner(
    match: TournamentMatchSlot,
    winnerId: string,
    winnerName: string,
  ): void {
    const nextSlot = this.findNextSlot(match);
    if (!nextSlot) return;
    if (match.matchIndex % 2 === 0) {
      nextSlot.playerAId = winnerId;
      nextSlot.playerAName = winnerName;
    } else {
      nextSlot.playerBId = winnerId;
      nextSlot.playerBName = winnerName;
    }
  }

  private selectNextActiveMatch(): void {
    if (!this.state || !this.state.active) return;
    const next = this.state.matches.find(
      (m) => m.status === 'pending' && m.playerAId && m.playerBId,
    );
    if (next) {
      next.status = 'active';
      this.state.currentRound = next.roundIndex;
      this.state.currentMatchId = next.matchId;
    } else {
      this.state.currentMatchId = null;
    }
  }
}
