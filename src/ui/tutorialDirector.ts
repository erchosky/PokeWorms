import {
  getTutorialSteps,
  isTutorialStepComplete,
  markTutorialCompleted,
  remapTutorialStep,
  TutorialStepDef,
} from '../data/tutorial';
import { quickSlotKey } from '../data/weapons';
import { isGamepadConnected, isTouchUi, TOUCH_UI_QUERIES } from './inputMode';
import { soundEngine } from '../audio/SoundEngine';
import { GameEngine } from '../engine/GameEngine';
import { EngineEvent } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { useTutorialStore } from '../store/useTutorialStore';

/** Pause between a cleared step and the next hint, so the "✓" is readable. */
const CLEARED_FLASH_MS = 700;
/** After the KO, let the victory moment breathe before the end card. */
const FINISH_DELAY_MS = 1600;

export interface TutorialDirector {
  onEvent: (ev: EngineEvent) => void;
  onFrame: () => void;
  dispose: () => void;
}

/**
 * Drives the guided tutorial for one local match: listens to engine events, polls the few things
 * that have no event (walking distance, selected weapon) and advances the steps.
 */
export function createTutorialDirector(engine: GameEngine): TutorialDirector {
  const store = useTutorialStore;
  // The steps depend on the device, so they're recomputed if it changes mid-tutorial (see refreshSteps)
  const stepsForDevice = () =>
    getTutorialSteps({
      touch: isTouchUi(),
      pad: isGamepadConnected(),
      flamethrowerSlotKey: quickSlotKey('flamethrower', useGameStore.getState().favoriteWeapons),
    });
  let steps = stepsForDevice();
  store.getState().reset(steps);

  const humanTeam = engine.teams.find((t) => t.controller === 'human');
  const dummy = engine.worms.find((w) => w.teamId !== humanTeam?.id);

  let stepIndex = 0;
  let stepStartedAt = performance.now();
  let stepStartX = engine.getActiveWorm()?.x ?? 0;
  let advancing = false;
  /** Thunder step: the reticle + camera were set on the dummy for the current player turn. */
  let thunderFramed = false;
  const timers: number[] = [];

  const later = (fn: () => void, ms: number) => {
    timers.push(window.setTimeout(fn, ms));
  };

  const beginStep = (index: number) => {
    stepIndex = index;
    const step: TutorialStepDef | undefined = steps[index];
    if (!step) return;
    stepStartedAt = performance.now();
    stepStartX = engine.getActiveWorm()?.x ?? stepStartX;
    if (step.loadout) engine.setTutorialLoadout(step.loadout.weapons, step.loadout.select);
    thunderFramed = false;
    engine.hideMatchupHints = Boolean(step.hideMatchup);
    if (step.dropShield) engine.tutorialEnemyShield = false;
    store.getState().setStep(index);
  };

  const completeStep = () => {
    if (advancing) return;
    const step = steps[stepIndex];
    if (!step) return;
    advancing = true;
    if (step.id === 'finisher') {
      markTutorialCompleted();
      useGameStore.getState().triggerLiveAchievement('tutorial_done');
      // Welcome gift: a Capture Ticket so the first reward is a choice of your own
      useGameStore.getState().grantTutorialGift();
      later(() => store.getState().finish(), FINISH_DELAY_MS);
      return;
    }
    soundEngine.handleEngineEvent({ type: 'crate_pickup' });
    store.getState().flashCleared(true);
    later(() => {
      store.getState().flashCleared(false);
      advancing = false;
      beginStep(stepIndex + 1);
    }, CLEARED_FLASH_MS);
  };

  /**
   * Thunder step: once the player's turn is live, put the reticle right above the dummy and frame
   * it on screen (the turn start resets both to the player's worm, and the dummy may sit off screen
   * or under the weapon card). Redone each turn, in case the first strike missed.
   */
  const frameThunderTarget = () => {
    if (steps[stepIndex]?.id !== 'thunder' || !dummy?.alive) return;
    if (engine.turnMachine.phase !== 'PLAYER_CONTROL' || engine.isActiveWormAI()) {
      thunderFramed = false;
      return;
    }
    if (thunderFramed) return;
    thunderFramed = true;
    engine.targetCursorX = dummy.x;
    engine.targetCursorY = Math.max(100, dummy.y - 60);
    const worm = engine.getActiveWorm();
    const cam = engine.camera;
    const viewW = cam.viewportWidth / cam.zoom;
    // Both worms when they fit comfortably, else the dummy (the one to click) in the middle
    const fitsBoth = worm && Math.abs(dummy.x - worm.x) < viewW * 0.55;
    const cx = fitsBoth ? (worm.x + dummy.x) / 2 : dummy.x;
    const cy = fitsBoth ? (worm.y + dummy.y) / 2 - 40 : dummy.y - 40;
    cam.jumpToWorldPoint(cx, cy);
  };

  const check = (event?: EngineEvent) => {
    if (advancing) return;
    const step = steps[stepIndex];
    if (!step) return;
    const worm = engine.getActiveWorm();
    const done = isTutorialStepComplete(step, {
      event,
      movedPx: worm ? Math.abs(worm.x - stepStartX) : 0,
      selectedWeapon: humanTeam?.selectedWeapon ?? null,
      dummyId: dummy?.id ?? null,
      dummyX: dummy?.x ?? 0,
      dummyY: dummy?.y ?? 0,
      elapsedMs: performance.now() - stepStartedAt,
    });
    if (done) completeStep();
  };

  /** A pad was plugged in / unplugged or the window crossed the touch width: adapt the remaining steps. */
  const refreshSteps = () => {
    const next = stepsForDevice();
    if (next.length === steps.length && next.every((s, i) => s.id === steps[i].id)) return;
    const { index, removed } = remapTutorialStep(steps, next, stepIndex);
    steps = next;
    if (removed && !advancing) {
      // The step on screen no longer applies (e.g. the quick swap once a pad is in): go to its replacement
      store.getState().setSteps(steps, index);
      beginStep(index);
    } else {
      // Mid "✓" flash, the pending beginStep(stepIndex + 1) must land on the replacement
      stepIndex = removed ? index - 1 : index;
      store.getState().setSteps(steps, Math.max(0, stepIndex));
    }
  };

  const detachDeviceListeners: (() => void)[] = [];
  if (typeof window !== 'undefined') {
    window.addEventListener('gamepadconnected', refreshSteps);
    window.addEventListener('gamepaddisconnected', refreshSteps);
    detachDeviceListeners.push(() => {
      window.removeEventListener('gamepadconnected', refreshSteps);
      window.removeEventListener('gamepaddisconnected', refreshSteps);
    });
    if (window.matchMedia) {
      for (const q of TOUCH_UI_QUERIES) {
        const mq = window.matchMedia(q);
        mq.addEventListener?.('change', refreshSteps);
        detachDeviceListeners.push(() => mq.removeEventListener?.('change', refreshSteps));
      }
    }
  }

  beginStep(0);

  return {
    onEvent: (ev) => check(ev),
    onFrame: () => {
      frameThunderTarget();
      check();
    },
    dispose: () => {
      for (const t of timers) window.clearTimeout(t);
      timers.length = 0;
      for (const detach of detachDeviceListeners) detach();
      detachDeviceListeners.length = 0;
    },
  };
}
