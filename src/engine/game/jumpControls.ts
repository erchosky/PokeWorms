import { computeWormJumpMult, computeWormWalkSpeedMult } from '../MovementPhysics';
import type { GameEngine } from '../GameEngine';
import type { InputState, WormEntity } from '../types';

type Jump = 'forward' | 'back';
const LEDGE_GRACE = 0.1;
const LANDING_BUFFER = 0.15;
const BACKFLIP_WINDOW = 0.26;

/** One active player. All deadlines use simulation seconds, including during slow motion. */
export class JumpControls {
  private owner = '';
  private ledgeUntil = -1;
  private flipUntil = -1;
  private pending: Jump | null = null;
  private pendingUntil = 0;
  private voluntary = false;

  reset() {
    this.owner = '';
    this.ledgeUntil = this.flipUntil = this.pendingUntil = -1;
    this.pending = null;
    this.voluntary = false;
  }

  update(engine: GameEngine, worm: WormEntity, input: InputState, walkedOff: boolean) {
    if (this.owner !== worm.id || worm.tumbling) {
      this.reset();
      this.owner = worm.id;
    }
    const now = engine.elapsedTime;
    if (walkedOff && !engine.isActiveWormAI()) this.ledgeUntil = now + LEDGE_GRACE;
    if (worm.grounded) {
      this.ledgeUntil = this.flipUntil = -1;
      if (Math.abs(worm.vx) < 25) this.voluntary = false;
    }

    const pressed = input.jumpForward ? 'forward' : input.jumpBack ? 'back' : null;
    if (now > this.pendingUntil) this.pending = null;
    const jump = pressed ?? this.pending;
    if (!jump) return;

    const human = !engine.isActiveWormAI();
    // A quick second tap redirects the original jump without spending stamina twice.
    const upgrade = pressed === 'back' && !worm.grounded && worm.vy < 0 && now <= this.flipUntil;
    // A normal landing may retain horizontal speed. Never cancel a blast or wall bounce.
    const canLaunch = worm.grounded
      ? Math.abs(worm.vx) < 25 || this.voluntary
      : walkedOff || (now <= this.ledgeUntil && worm.vy >= 0 && Math.abs(worm.vx) < 25);
    if (!upgrade && !canLaunch) {
      if (pressed && human && !worm.tumbling && !worm.grounded && worm.vy > 0) {
        this.pending = pressed;
        this.pendingUntil = now + LANDING_BUFFER;
      }
      return;
    }

    this.pending = null;
    if (!upgrade && worm.stamina < 10) return;
    const normalize = Boolean(engine.config.normalizeStats);
    const forward = jump === 'forward';
    const speed = computeWormWalkSpeedMult(worm, engine.surfaceZones, normalize);
    const height = computeWormJumpMult(worm, normalize);
    if (!upgrade) worm.stamina = Math.max(0, worm.stamina - 16);
    this.ledgeUntil = -1;
    this.flipUntil = forward ? now + BACKFLIP_WINDOW : -1;
    this.voluntary = human;
    worm.grounded = false;
    worm.skidding = false;
    worm.vx = worm.facing * (forward ? 155 : -75) * speed;
    worm.vy = (forward ? -275 : -370) * height;
    if (human) engine.stats.humanMovedThisMatch = true;
    engine.emitEvent({ type: 'jump', x: worm.x, y: worm.y });
    if (!upgrade) engine.camera.follow(worm.x, worm.y, true);
  }
}
