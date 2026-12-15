import { TurnPhase } from './types';

export function canSwitchWeapon(phase: TurnPhase): boolean {
  return phase === 'PLAYER_CONTROL' || phase === 'TURN_INTRO';
}

export interface TurnMachineConfig {
  turnTime: number;
  suddenDeathTurn: number; // Rounds until Sudden Death (0 = off)
  untimedAim?: boolean;
  disableSafetySuddenDeath?: boolean; // True in Tutorial so round-40 safety net never interferes
}

export interface TurnCallbacks {
  onPhaseEnter: (phase: TurnPhase, prevPhase: TurnPhase) => void;
  onCountdownSecond?: (secondsLeft: number) => void;
  onActionFailsafeTimeout?: () => void;
  hasActiveProjectilesOrActions: () => boolean;
  hasPendingKOs?: () => boolean;
  areAllWormsSettled: () => boolean;
  shouldDropCrate: (turnCount: number, roundCount: number) => boolean;
  isMatchOver: () => boolean;
  isActiveWormAliveForRetreat: () => boolean;
  getActiveWeaponHasNoRetreat: () => boolean;
}

export const TURN_INTRO_DURATION = 1.0;
export const RETREAT_DURATION = 3.0;
export const ACTION_ACTIVE_FAILSAFE_TIMEOUT = 15.0;
export const SETTLING_FAILSAFE_TIMEOUT = 6.0;
export const DAMAGE_RESOLUTION_DURATION = 1.2;
export const DAMAGE_RESOLUTION_MAX_DURATION = 12.0;
export const CRATE_DROP_MAX_DURATION = 7.0;
export const SUDDEN_DEATH_ANIM_DURATION = 1.0;
/** Round at which Sudden Death starts anyway when the option is "Off" (anti-endless-match safety net). */
export const SAFETY_SUDDEN_DEATH_ROUND = 40;

/**
 * Deterministic turn state machine with explicit transitions and failsafe timeouts
 * on both ACTION_ACTIVE (15.0s) and SETTLING (6.0s) to guarantee zero softlocks.
 */
export class TurnMachine {
  phase: TurnPhase = 'TURN_INTRO';
  phaseTimer: number = TURN_INTRO_DURATION;
  turnTimer: number;
  turnCount: number = 1;
  roundCount: number = 1;
  suddenDeathActive: boolean = false;
  private lastCountdownInt: number = 6;
  private damageResolutionElapsed: number = 0;
  /** True while settling the worms knocked around by a sudden-death update (skips crate/SD re-entry). */
  private settlingAfterSuddenDeath: boolean = false;
  private chargingStallTimer: number = 0;
  private config: TurnMachineConfig;
  private callbacks: TurnCallbacks;
  private transitionLog: string[] = [];

  constructor(config: TurnMachineConfig, callbacks: TurnCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
    this.turnTimer = config.turnTime;
  }

  getTransitionLog(): readonly string[] {
    return this.transitionLog;
  }

  startMatch(): void {
    this.turnCount = 1;
    this.roundCount = 1;
    this.suddenDeathActive = false;
    this.transitionTo('TURN_INTRO', TURN_INTRO_DURATION);
  }

  setRoundCount(round: number): void {
    this.roundCount = Math.max(1, round);
  }

  transitionTo(next: TurnPhase, duration: number = 0): void {
    const prev = this.phase;
    this.phase = next;
    this.phaseTimer = duration;
    if (next === 'PLAYER_CONTROL') {
      this.turnTimer = this.config.turnTime;
      this.lastCountdownInt = 6;
    } else if (next === 'DAMAGE_RESOLUTION') {
      this.damageResolutionElapsed = 0;
    } else if (next === 'CHARGING') {
      this.chargingStallTimer = 0;
    }
    this.transitionLog.push(`R${this.roundCount}T${this.turnCount}: ${prev} -> ${next}`);
    if (this.transitionLog.length > 60) {
      this.transitionLog.shift();
    }
    this.callbacks.onPhaseEnter(next, prev);
  }

  beginCharging(): void {
    if (this.phase === 'PLAYER_CONTROL') {
      this.transitionTo('CHARGING', 0);
    }
  }

  /**
   * Cancel a charge and go back to free control WITHOUT a full phase entry (a normal transition into
   * PLAYER_CONTROL would refill the turn timer and re-run the turn-start hooks).
   */
  cancelChargingToControl(): void {
    if (this.phase !== 'CHARGING') return;
    this.phase = 'PLAYER_CONTROL';
    this.chargingStallTimer = 0;
    this.transitionLog.push(`R${this.roundCount}T${this.turnCount}: CHARGING -> PLAYER_CONTROL (cancel)`);
    if (this.transitionLog.length > 60) {
      this.transitionLog.shift();
    }
  }

  beginAction(): void {
    if (this.phase === 'PLAYER_CONTROL' || this.phase === 'CHARGING') {
      this.transitionTo('ACTION_ACTIVE', ACTION_ACTIVE_FAILSAFE_TIMEOUT);
    }
  }

  /** Ends the retreat now (the player fired again or stood still): the turn moves on to settling. */
  endRetreatEarly(): void {
    if (this.phase === 'RETREAT') {
      this.turnTimer = 0;
      this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
    }
  }

  notifyActiveWormLost(): void {
    if (
      this.phase === 'PLAYER_CONTROL' ||
      this.phase === 'CHARGING' ||
      this.phase === 'RETREAT'
    ) {
      this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
    }
  }

  update(dt: number): void {
    if (this.phase === 'MATCH_OVER') return;

    switch (this.phase) {
      case 'TURN_INTRO': {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.transitionTo('PLAYER_CONTROL', 0);
        }
        break;
      }

      case 'PLAYER_CONTROL': {
        if (!this.callbacks.isActiveWormAliveForRetreat()) {
          this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          break;
        }
        if (this.config.untimedAim) break;
        this.turnTimer -= dt;
        const ceilSec = Math.ceil(this.turnTimer);
        if (ceilSec <= 5 && ceilSec >= 1 && ceilSec < this.lastCountdownInt) {
          this.lastCountdownInt = ceilSec;
          this.callbacks.onCountdownSecond?.(ceilSec);
        }
        if (this.turnTimer <= 0) {
          this.turnTimer = 0;
          this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
        }
        break;
      }

      case 'CHARGING': {
        if (!this.callbacks.isActiveWormAliveForRetreat()) {
          this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          break;
        }
        if (this.config.untimedAim) break;
        this.turnTimer -= dt;
        if (this.turnTimer <= 0) {
          this.turnTimer = 0;
          this.chargingStallTimer += dt;
          if (this.chargingStallTimer >= 0.35) {
            this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          }
        }
        break;
      }

      case 'ACTION_ACTIVE': {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          // Anti-softlock failsafe: force-terminate stalled projectiles/actions
          this.callbacks.onActionFailsafeTimeout?.();
          this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          break;
        }
        if (!this.callbacks.hasActiveProjectilesOrActions()) {
          if (
            this.callbacks.getActiveWeaponHasNoRetreat() ||
            !this.callbacks.isActiveWormAliveForRetreat()
          ) {
            this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          } else {
            this.transitionTo('RETREAT', RETREAT_DURATION);
          }
        }
        break;
      }

      case 'RETREAT': {
        this.phaseTimer -= dt;
        this.turnTimer = Math.max(0, this.phaseTimer);
        if (!this.callbacks.isActiveWormAliveForRetreat() || this.phaseTimer <= 0) {
          this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
        }
        break;
      }

      case 'SETTLING': {
        this.phaseTimer -= dt;
        const settled =
          !this.callbacks.hasActiveProjectilesOrActions() &&
          this.callbacks.areAllWormsSettled();
        if (settled || this.phaseTimer <= 0) {
          this.transitionTo('DAMAGE_RESOLUTION', DAMAGE_RESOLUTION_DURATION);
        }
        break;
      }

      case 'DAMAGE_RESOLUTION': {
        this.damageResolutionElapsed += dt;
        const hasPendingKOs = this.callbacks.hasPendingKOs?.() ?? false;
        const busyWithChain =
          hasPendingKOs || this.callbacks.hasActiveProjectilesOrActions();

        if (!busyWithChain) {
          this.phaseTimer -= dt;
        }
        if (
          this.phaseTimer <= 0 ||
          this.damageResolutionElapsed >= DAMAGE_RESOLUTION_MAX_DURATION
        ) {
          if (this.callbacks.isMatchOver() || this.settlingAfterSuddenDeath) {
            // Second pass after sudden-death tremors: KOs resolved, go straight to the next turn
            this.settlingAfterSuddenDeath = false;
            this.transitionTo('VICTORY_CHECK', 0);
          } else if (this.callbacks.shouldDropCrate(this.turnCount, this.roundCount)) {
            this.transitionTo('CRATE_DROP', CRATE_DROP_MAX_DURATION);
          } else {
            this.advanceToSuddenDeathOrVictory();
          }
        }
        break;
      }

      case 'CRATE_DROP': {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.callbacks.hasActiveProjectilesOrActions()) {
            // Wait for any triggered mine explosion to resolve cleanly
            this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          } else {
            this.advanceToSuddenDeathOrVictory();
          }
        }
        break;
      }

      case 'SUDDEN_DEATH_UPDATE': {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          const busy =
            !this.callbacks.isMatchOver() &&
            (this.callbacks.hasActiveProjectilesOrActions() ||
              !this.callbacks.areAllWormsSettled() ||
              (this.callbacks.hasPendingKOs?.() ?? false));
          if (busy) {
            // Tremor blasts / attrition moved worms or queued KOs: let everything land and
            // resolve BEFORE the next player's turn starts (never hand over a turn mid-fall).
            this.settlingAfterSuddenDeath = true;
            this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
          } else {
            this.transitionTo('VICTORY_CHECK', 0);
          }
        }
        break;
      }

      case 'VICTORY_CHECK': {
        if (this.callbacks.isMatchOver()) {
          this.transitionTo('MATCH_OVER', 0);
        } else {
          this.turnCount += 1;
          this.transitionTo('TURN_INTRO', TURN_INTRO_DURATION);
        }
        break;
      }
    }
  }

  notifyCrateSettled(): void {
    if (this.phase === 'CRATE_DROP') {
      if (this.callbacks.hasActiveProjectilesOrActions()) {
        this.transitionTo('SETTLING', SETTLING_FAILSAFE_TIMEOUT);
      } else {
        this.advanceToSuddenDeathOrVictory();
      }
    }
  }

  /** Rounds left before the configured Sudden Death kicks in (null when off or already active). */
  roundsUntilSuddenDeath(): number | null {
    if (this.suddenDeathActive || this.config.suddenDeathTurn <= 0) return null;
    return Math.max(0, this.config.suddenDeathTurn - this.roundCount);
  }

  private advanceToSuddenDeathOrVictory(): void {
    if (this.config.suddenDeathTurn === 0 && this.config.disableSafetySuddenDeath) {
      this.transitionTo('VICTORY_CHECK', 0);
      return;
    }
    // "Off" still has a safety net in real matches so two stalled teams cannot play forever.
    const sdRound =
      this.config.suddenDeathTurn > 0 ? this.config.suddenDeathTurn : SAFETY_SUDDEN_DEATH_ROUND;
    if (this.roundCount >= sdRound) {
      this.suddenDeathActive = true;
      this.transitionTo('SUDDEN_DEATH_UPDATE', SUDDEN_DEATH_ANIM_DURATION);
    } else {
      this.transitionTo('VICTORY_CHECK', 0);
    }
  }
}
