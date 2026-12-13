import type { TurnPhase } from '../../../src/engine/types';

/**
 * How long a player who dropped (Wi-Fi blip, switching to 4G, a browser hiccup) keeps their worms
 * before the CPU plays for them. The client reconnects silently from 0.8 s on, so a short cut no
 * longer hands the current shot to the AI. Leaving on purpose skips the grace period.
 */
export const DISCONNECT_GRACE_MS = 6_000;

export interface AfkVerdict {
  playerId: string;
  /** First idle turn: warn. Second in a row: the AI takes over until the player acts again. */
  action: 'warn' | 'takeover';
}

/**
 * Who is idle or disconnected in a running match, and when the CPU must cover for them.
 * Pure bookkeeping: the room applies the verdicts (engine overrides, chat lines).
 */
export class AfkTracker {
  /** Players whose worms the AI took over for being AFK (cleared when they act again). */
  readonly takenOver = new Set<string>();
  private strikes = new Map<string, number>();
  private lastTrackedTurn = -1;
  private turnOwnerId: string | undefined;
  private turnHadInput = false;
  private graceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** New match / back to lobby. */
  reset(): void {
    this.takenOver.clear();
    this.strikes.clear();
    this.lastTrackedTurn = -1;
    this.turnOwnerId = undefined;
    this.turnHadInput = false;
    this.cancelAllDisconnectGrace();
  }

  /** Human owner of the turn being played (undefined while the CPU plays it). */
  get currentTurnOwnerId(): string | undefined {
    return this.turnOwnerId;
  }

  /** The turn owner did something meaningful: the turn counts as played and the streak resets. */
  noteInput(playerId: string): void {
    if (playerId !== this.turnOwnerId) return;
    this.turnHadInput = true;
    this.strikes.delete(playerId);
  }

  /** A returning player starts from a clean streak. */
  forgetStrikes(playerId: string): void {
    this.strikes.delete(playerId);
  }

  /** The player took their worms back from the AI. */
  reclaim(playerId: string): void {
    this.takenOver.delete(playerId);
    this.strikes.delete(playerId);
    if (playerId === this.turnOwnerId) this.turnHadInput = true;
  }

  /**
   * Feed every turn-machine phase change. Returns a verdict when a connected human let their
   * control phase run out without acting.
   */
  onPhaseChange(
    prev: TurnPhase | string,
    cur: TurnPhase | string,
    turn: number,
    activeOwner: { playerId?: string; botControlled: boolean } | null,
    isConnected: (playerId: string) => boolean,
  ): AfkVerdict | null {
    if (cur === 'PLAYER_CONTROL' && turn !== this.lastTrackedTurn) {
      this.lastTrackedTurn = turn;
      this.turnOwnerId =
        activeOwner && !activeOwner.botControlled ? activeOwner.playerId : undefined;
      this.turnHadInput = false;
      return null;
    }
    if (prev !== 'PLAYER_CONTROL' || cur !== 'SETTLING' || !this.turnOwnerId || this.turnHadInput) {
      return null;
    }
    const playerId = this.turnOwnerId;
    if (!isConnected(playerId)) return null;
    const strikes = (this.strikes.get(playerId) ?? 0) + 1;
    this.strikes.set(playerId, strikes);
    if (strikes === 1) return { playerId, action: 'warn' };
    this.takenOver.add(playerId);
    return { playerId, action: 'takeover' };
  }

  /** Starts (or restarts) the reconnection window; `onExpire` hands the worms to the CPU. */
  startDisconnectGrace(playerId: string, onExpire: () => void, ms: number = DISCONNECT_GRACE_MS): void {
    this.cancelDisconnectGrace(playerId);
    this.graceTimers.set(
      playerId,
      setTimeout(() => {
        this.graceTimers.delete(playerId);
        onExpire();
      }, ms),
    );
  }

  /** True while a dropped player still has time to come back before the CPU covers them. */
  isInDisconnectGrace(playerId: string): boolean {
    return this.graceTimers.has(playerId);
  }

  cancelDisconnectGrace(playerId: string): void {
    const t = this.graceTimers.get(playerId);
    if (t) clearTimeout(t);
    this.graceTimers.delete(playerId);
  }

  cancelAllDisconnectGrace(): void {
    for (const t of this.graceTimers.values()) clearTimeout(t);
    this.graceTimers.clear();
  }
}
