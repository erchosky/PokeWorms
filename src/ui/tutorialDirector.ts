import {
  isTutorialStepComplete,
  markTutorialCompleted,
  TUTORIAL_STEPS,
  TutorialStepDef,
} from '../data/tutorial';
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
  store.getState().reset();

  const humanTeam = engine.teams.find((t) => t.controller === 'human');
  const dummy = engine.worms.find((w) => w.teamId !== humanTeam?.id);

  let stepIndex = 0;
  let stepStartedAt = performance.now();
  let stepStartX = engine.getActiveWorm()?.x ?? 0;
  let advancing = false;
  const timers: number[] = [];

  const later = (fn: () => void, ms: number) => {
    timers.push(window.setTimeout(fn, ms));
  };

  const beginStep = (index: number) => {
    stepIndex = index;
    const step: TutorialStepDef | undefined = TUTORIAL_STEPS[index];
    if (!step) return;
    stepStartedAt = performance.now();
    stepStartX = engine.getActiveWorm()?.x ?? stepStartX;
    if (step.loadout) engine.setTutorialLoadout(step.loadout.weapons, step.loadout.select);
    if (step.id === 'thunder' && dummy) {
      // Start the Thunder reticle right above the dummy: on touch / pad, FIRE shows the reticle
      // and a second FIRE drops the strike, so it must never start on the wrong side.
      engine.targetCursorX = dummy.x;
      engine.targetCursorY = Math.max(100, dummy.y - 60);
    }
    if (step.dropShield) engine.tutorialEnemyShield = false;
    store.getState().setStep(index);
  };

  const completeStep = () => {
    if (advancing) return;
    const step = TUTORIAL_STEPS[stepIndex];
    if (!step) return;
    advancing = true;
    if (step.id === 'finisher') {
      markTutorialCompleted();
      useGameStore.getState().triggerLiveAchievement('tutorial_done');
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

  const check = (event?: EngineEvent) => {
    if (advancing) return;
    const step = TUTORIAL_STEPS[stepIndex];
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

  beginStep(0);

  return {
    onEvent: (ev) => check(ev),
    onFrame: () => check(),
    dispose: () => {
      for (const t of timers) window.clearTimeout(t);
      timers.length = 0;
    },
  };
}
