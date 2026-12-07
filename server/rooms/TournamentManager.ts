import { TournamentBracketState, TournamentMatchSlot } from '../../src/net/protocol';

export interface TournamentSeedPlayer {
  playerId: string;
  name: string;
}

/**
 * Single-elimination tournament bracket manager (4 or 8 players) for private online rooms.
 * Pure stateful logic decoupled from Colyseus transport so it can be unit-tested cleanly.
 */
export class TournamentManager {
  private state: TournamentBracketState | null = null;

  isActive(): boolean {
    return Boolean(this.state?.active);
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
  }

  start(players: TournamentSeedPlayer[]): { ok: true; state: TournamentBracketState } | { ok: false; error: string } {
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

    const size: 4 | 8 = unique.length <= 4 ? 4 : 8;
    const totalRounds = size === 4 ? 2 : 3;
    const matches: TournamentMatchSlot[] = [];

    // Round 0 pairings (pad empty slots as BYEs so top seeds advance cleanly)
    const r0Count = size / 2;
    for (let i = 0; i < r0Count; i++) {
      const a = unique[i * 2] ?? null;
      const b = unique[i * 2 + 1] ?? null;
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

    // Subsequent rounds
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

    // Resolve any immediate BYEs in round 0
    this.resolveByes();
    this.selectNextActiveMatch();

    return { ok: true, state: this.getSnapshot()! };
  }

  getCurrentMatch(): TournamentMatchSlot | null {
    if (!this.state || !this.state.active || !this.state.currentMatchId) return null;
    return this.state.matches.find((m) => m.matchId === this.state!.currentMatchId) ?? null;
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

    const nextRound = current.roundIndex + 1;
    const nextMatchIndex = Math.floor(current.matchIndex / 2);
    const nextSlot = this.state.matches.find(
      (m) => m.roundIndex === nextRound && m.matchIndex === nextMatchIndex,
    );

    if (nextSlot) {
      if (current.matchIndex % 2 === 0) {
        nextSlot.playerAId = winnerPlayerId;
        nextSlot.playerAName = winnerName;
      } else {
        nextSlot.playerBId = winnerPlayerId;
        nextSlot.playerBName = winnerName;
      }
      this.resolveByes();
      this.selectNextActiveMatch();
    } else {
      // Final match completed — crown champion!
      this.state.active = false;
      this.state.currentMatchId = null;
      this.state.championId = winnerPlayerId;
      this.state.championName = winnerName;
    }

    return this.getSnapshot();
  }

  private resolveByes(): void {
    if (!this.state) return;
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of this.state.matches) {
        if (m.status !== 'pending' || m.roundIndex > 0) continue;
        if (m.playerAId && !m.playerBId) {
          m.winnerId = m.playerAId;
          m.status = 'done';
          this.propagateWinner(m, m.playerAId, m.playerAName ?? 'Entrenador');
          changed = true;
        } else if (!m.playerAId && m.playerBId) {
          m.winnerId = m.playerBId;
          m.status = 'done';
          this.propagateWinner(m, m.playerBId, m.playerBName ?? 'Entrenador');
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
    if (!this.state) return;
    const nextRound = match.roundIndex + 1;
    const nextMatchIndex = Math.floor(match.matchIndex / 2);
    const nextSlot = this.state.matches.find(
      (m) => m.roundIndex === nextRound && m.matchIndex === nextMatchIndex,
    );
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
    if (!this.state) return;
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
