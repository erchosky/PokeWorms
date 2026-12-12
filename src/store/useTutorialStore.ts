import type { ElementType } from '../data/typeChart';
import { create } from 'zustand';
import { TUTORIAL_STEPS, TutorialStepDef } from '../data/tutorial';

interface TutorialStoreState {
  practiceHits: readonly ElementType[];
  hitTarget: (type: ElementType) => void;
  resetTargets: () => void;
  /** Steps for this run (depends on the device: see getTutorialSteps). */
  steps: readonly TutorialStepDef[];
  /** Index into `steps` of the step being played. */
  stepIndex: number;
  /** Brief "step cleared" flash between steps. */
  stepJustCleared: boolean;
  /** The finisher landed: show the end card. */
  finished: boolean;

  reset: (steps: readonly TutorialStepDef[]) => void;
  /** The device changed mid-tutorial: new step list, same progress (see remapTutorialStep). */
  setSteps: (steps: readonly TutorialStepDef[], stepIndex: number) => void;
  setStep: (index: number) => void;
  flashCleared: (on: boolean) => void;
  finish: () => void;
}

export const useTutorialStore = create<TutorialStoreState>((set) => ({
  practiceHits: [],
  hitTarget: (type) => set((s) => s.practiceHits.includes(type)
    ? s : { practiceHits: [...s.practiceHits, type] }),
  resetTargets: () => set({ practiceHits: [] }),
  steps: TUTORIAL_STEPS,
  stepIndex: 0,
  stepJustCleared: false,
  finished: false,

  reset: (steps) => set({ steps, stepIndex: 0, stepJustCleared: false, finished: false }),
  setSteps: (steps, stepIndex) => set({ steps, stepIndex }),
  setStep: (stepIndex) => set({ stepIndex }),
  flashCleared: (stepJustCleared) => set({ stepJustCleared }),
  finish: () => set({ finished: true, stepJustCleared: false }),
}));
