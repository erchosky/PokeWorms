/** Tuning constants shared by GameEngine and its systems (src/engine/game/*). */

export const MAX_PICKUP_CRATES = 4;
export const MAX_ACTIVE_MINES = 3;
export const STALE_CRATE_ROUNDS = 6;

/** Turn-start banter waits for the TURN_INTRO banner (1.0 s) to clear before the first bubble. */
export const TURN_START_DIALOGUE_DELAY = 0.95;

/** Quick turn flow: seconds a worm must stand still on the ground before its retreat ends by itself. */
export const RETREAT_IDLE_END = 0.8;
