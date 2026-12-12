import type { ElementType } from '../data/typeChart';
import { create } from 'zustand';
import { PRACTICE_DUMMY_TYPES, recordPracticeStars, TUTORIAL_STEPS, TutorialStepDef } from '../data/tutorial';

interface TutorialStoreState {
  practiceHits: readonly ElementType[];
  practiceStars: readonly ElementType[];
  hitTarget: (type: ElementType, superEffective?: boolean) => void;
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
  practiceStars: [],
  hitTarget: (type, superEffective) => set((s) => {
    if (!PRACTICE_DUMMY_TYPES.some(target => target === type)) return s;
    const hit = s.practiceHits.includes(type);
    const star = superEffective && !s.practiceStars.includes(type);
    if (hit && !star) return s;
    if (star) recordPracticeStars(s.practiceStars.length + 1);
    return {
      practiceHits: hit ? s.practiceHits : [...s.practiceHits, type],
      practiceStars: star ? [...s.practiceStars, type] : s.practiceStars,
    };
  }),
  resetTargets: () => set({ practiceHits: [], practiceStars: [] }),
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
