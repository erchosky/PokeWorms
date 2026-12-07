import { create } from 'zustand';

interface TutorialStoreState {
  /** Index into TUTORIAL_STEPS of the step being played. */
  stepIndex: number;
  /** Brief "step cleared" flash between steps. */
  stepJustCleared: boolean;
  /** The finisher landed: show the end card. */
  finished: boolean;

  reset: () => void;
  setStep: (index: number) => void;
  flashCleared: (on: boolean) => void;
  finish: () => void;
}

export const useTutorialStore = create<TutorialStoreState>((set) => ({
  stepIndex: 0,
  stepJustCleared: false,
  finished: false,

  reset: () => set({ stepIndex: 0, stepJustCleared: false, finished: false }),
  setStep: (stepIndex) => set({ stepIndex }),
  flashCleared: (stepJustCleared) => set({ stepJustCleared }),
  finish: () => set({ finished: true, stepJustCleared: false }),
}));
