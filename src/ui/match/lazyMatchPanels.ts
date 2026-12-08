import { lazyWithPreload } from '../lazyWithPreload';

export const OnlineMatchOverlay = lazyWithPreload(() =>
  import('../OnlineMatchOverlay').then((m) => ({ default: m.OnlineMatchOverlay })),
);

export const PauseModal = lazyWithPreload(() =>
  import('../PauseModal').then((m) => ({ default: m.PauseModal })),
);

export const TutorialOverlay = lazyWithPreload(() =>
  import('../TutorialOverlay').then((m) => ({ default: m.TutorialOverlay })),
);

export const WeaponArsenal = lazyWithPreload(() =>
  import('../WeaponArsenal').then((m) => ({ default: m.WeaponArsenal })),
);

/** Warms every in-match panel so the first tap on Pause / Arsenal never waits for a chunk. */
export function preloadMatchPanels(): void {
  void PauseModal.preload();
  void WeaponArsenal.preload();
  void OnlineMatchOverlay.preload();
  void TutorialOverlay.preload();
}
