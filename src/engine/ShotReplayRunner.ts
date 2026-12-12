import { EngineListeners, GameEngine } from './GameEngine';
import { ShotReplayRecord } from './ShotReplay';

/** Hard stop for a replay, whatever happens on screen. */
export const SHOT_REPLAY_MAX_SECONDS = 14;
/** Keep rolling this long once the dust settles (damage numbers, KO animation). */
const SETTLE_TAIL_SECONDS = 1.4;

export interface ShotReplaySession {
  engine: GameEngine;
  /** Advances the replay; returns false once it has finished. */
  step: (dt: number) => boolean;
  readonly elapsed: number;
}

/**
 * Rebuilds the world exactly as it was right before the shot and pulls the trigger again.
 * Every team is switched to manual control so no CPU acts while the shot plays out.
 */
export function startShotReplay(record: ShotReplayRecord, listeners: EngineListeners = {}): ShotReplaySession {
  // Listeners stay muted while the engine boots and restores (no intro sounds / banners).
  let live = false;
  const muted: EngineListeners = {};
  for (const key of Object.keys(listeners) as (keyof EngineListeners)[]) {
    const fn = listeners[key] as ((...args: unknown[]) => void) | undefined;
    if (fn) (muted as Record<string, unknown>)[key] = (...args: unknown[]) => {
      if (live) fn(...args);
    };
  }

  // Restoration reuses nested objects such as rope and status. Give every replay
  // its own copy so a second viewing starts from exactly the same state.
  const save = structuredClone(record.save);
  const engine = new GameEngine(save.config, muted);
  engine.restoreLocalSaveState(save);
  for (const team of engine.teams) team.controller = 'human';
  for (const worm of engine.worms) worm.botControlled = false;
  // Old chatter from before the shot would only cover the action
  engine.speechBubbles.length = 0;
  engine.pendingSpeechReplies = [];
  engine.resetInputs();
  live = true;

  const shooter = engine.worms.find((w) => w.id === record.wormId);
  const team = shooter ? engine.teamById.get(shooter.teamId) : undefined;
  if (shooter && team) {
    engine.camera.snapTo(shooter.x, shooter.y);
    const host = engine.getWeaponHost();
    const action = record.action;
    if (action.kind === 'charged') {
      engine.weaponExecutor.fireChargedWeapon(host, shooter, team, action.power);
    } else if (action.kind === 'instant') {
      engine.weaponExecutor.fireInstantWeapon(host, shooter, team);
    } else {
      engine.handleMapClick(action.x, action.y, true);
    }
  }

  let elapsed = 0;
  let settledFor = 0;
  const session: ShotReplaySession = {
    engine,
    get elapsed() {
      return elapsed;
    },
    step: (dt) => {
      if (elapsed >= SHOT_REPLAY_MAX_SECONDS || settledFor >= SETTLE_TAIL_SECONDS) return false;
      const delta = Math.min(dt, SHOT_REPLAY_MAX_SECONDS - elapsed);
      engine.tick(delta);
      elapsed += delta;
      const phase = engine.turnMachine.phase;
      const busy = phase === 'CHARGING' || phase === 'ACTION_ACTIVE' || engine.isShotSettling();
      settledFor = busy ? 0 : settledFor + delta;
      return elapsed < SHOT_REPLAY_MAX_SECONDS && settledFor < SETTLE_TAIL_SECONDS;
    },
  };
  return session;
}
